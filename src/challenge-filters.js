/**
 * Fightcord challenge filters
 *
 * Rules for incoming challenges, each Off / Warn / Decline:
 *   ping over N ms · Wi-Fi · VPN · country (block some, allow only some, or your region) ·
 *   FT length · rank below a letter · players you haven't played · a block list
 *
 *   Decline -> declined the moment it arrives (Fightcade's own "reject"): no chat row,
 *              no sound, and a small toast says who and why.
 *   Warn    -> let through, with a "⚠ Wi-Fi · 190 ms" tag on the challenge in chat (and
 *              on the challenge card).
 *
 * Runs as the 'filter' step of the core's challenge pipeline (fc.hooks.challenge), so a
 * declined challenge never reaches Fightcade or the other modules.
 *
 *   /filters   the rules and this session's filtered challenges
 */
'use strict';

let fc = null;
let store = null, cfg = null;          // challenge-filters-config.json

const N_ = (s) => s;          // translated where it's shown
const MODES = [['off', N_('Off')], ['warn', N_('Warn')], ['decline', N_('Decline')]];
const RANK_LETTERS = ['E', 'D', 'C', 'B', 'A', 'S'];          // rank number 1..6
const DEFAULT_RULES = {
    ping:    { mode: 'off', max: 150 },
    wifi:    { mode: 'off' },
    vpn:     { mode: 'off' },
    country: { mode: 'off', pick: '', block: '', allow: '' },      // pick: 'block' | 'only' (allow) | 'region'; lists: "nl be de"
    ft:      { mode: 'off', allow: [0, 2, 3, 5, 10] }, // 0 = casual
    rank:    { mode: 'off', min: 'D' },
    stranger:{ mode: 'off' },                        // never played them (your recent sets)
    block:   { mode: 'decline', names: '' }
};

const E = (s) => fc.fmt.esc(s);
const T = (s, v) => fc.t(s, v);
T.plural = (n, one, many, v) => fc.t.plural(n, one, many, v);
const nameList = (txt) => String(txt || '').split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean);

/* ---------------------------------------------------------------- countries */

const lands = () => fc.modules.get('countries');
// before 4.3 there was one box: codes = only those, empty = your own continent
const pickOf = (C) => C.pick || (nameList(C.allow).length ? 'only' : C.mode === 'off' ? 'block' : 'region');
// pick -> the list it uses
const LIST_KEY = { block: 'block', only: 'allow' };

// may someone from cc challenge you? (mine: your own country; an empty list lets everyone through)
function countryOk(C, cc, mine, contOf) {
    const pick = pickOf(C);
    if (pick === 'region') return !contOf || !contOf(mine) || contOf(cc) === contOf(mine);
    const list = nameList(C[LIST_KEY[pick]]);
    return pick === 'only' ? !list.length || list.includes(cc) : !list.includes(cc);
}
function myCountry() {
    const l = fc.app.localUser() || {}, u = fc.app.user(fc.app.me())[1] || {};
    return String((l.country && l.country.iso_code) || (u.country && u.country.iso_code) || '').toLowerCase();
}

/* -------------------------------------------------------------------- rules */

let recent = null;              // Map(lowercased name -> ...) of people you've played
let recentAt = 0;
function refreshRecent() {
    if (cfg.rules.stranger.mode === 'off' || Date.now() - recentAt < 10 * 60000) return;
    recentAt = Date.now();
    const scout = fc.modules.get('scout');
    if (scout && scout.recentOpponents) scout.recentOpponents().then(m => { recent = m; }).catch(() => {});
}

// -> list of reasons this challenge breaks, each {rule, mode, text}
function check(name, channel, ranked) {
    const out = [];
    if (!cfg.enabled || !name) return out;
    const R = cfg.rules;
    const u = fc.app.user(name)[1] || {};
    const add = (rule, text) => { if (R[rule].mode !== 'off') out.push({ rule, mode: R[rule].mode, text }); };
    const lower = name.toLowerCase();

    if (nameList(R.block.names).includes(lower)) add('block', T('on your block list'));
    else if (u.ignored) add('block', T('on your Fightcade ignore list'));      // 3.14.4 (Mushn1k)
    if (typeof u.ping === 'number' && u.ping > 0 && u.ping > +R.ping.max) add('ping', u.ping + ' ms');
    if (u.proxy) add('vpn', 'VPN');
    else if (u.wlan) add('wifi', 'Wi-Fi');

    const cc = String((u.country && u.country.iso_code) || '').toLowerCase();
    if (cc && R.country.mode !== 'off') {
        const L = lands();
        if (!countryOk(R.country, cc, myCountry(), L && L.continentOf)) add('country', (u.country && u.country.full_name) || cc.toUpperCase());
    }

    const ft = +ranked || 0;
    if (R.ft.mode !== 'off' && !R.ft.allow.map(Number).includes(ft)) add('ft', ft ? 'FT' + ft : T('casual'));

    const rank = +((u.channelRank || {})[channel] || 0);
    const min = RANK_LETTERS.indexOf(R.rank.min) + 1;
    if (rank && min && rank < min) add('rank', T('rank {rank}', { rank: RANK_LETTERS[rank - 1] }));

    if (R.stranger.mode !== 'off' && recent && !recent.has(lower)) add('stranger', T("haven't played"));
    return out;
}

/* --------------------------------------------------------------------- hook */

const filtered = [];            // this session's filtered challenges, newest first (not saved)

// the filter step: decline, or attach warnings for the challenge card and the chat tag
function onChallenge(ctx) {
    const reasons = check(ctx.name, ctx.channel, ctx.ranked);
    ctx.filterReasons = reasons;
    if (!reasons.length) return;
    reasons.forEach(r => ctx.warn.push(r.text));
    if (reasons.some(r => r.mode === 'decline')) ctx.decline(reasons.map(r => r.text).join(' · '));
}

// after Fightcade showed it (warn only) / after the core declined it
function onPassed(ctx) {
    const reasons = ctx.filterReasons || [];
    if (!reasons.length) return;
    note(ctx.name, ctx.channel, ctx.ranked, reasons, false);
    setTimeout(() => tagRow(ctx.name, reasons), 60);
}

function onDeclined(ctx) {
    if (ctx.filterReasons && ctx.filterReasons.length) note(ctx.name, ctx.channel, ctx.ranked, ctx.filterReasons, true);
}

function note(name, channel, ranked, reasons, declined) {
    filtered.unshift({ at: Date.now(), name, channel, ft: +ranked || 0, why: reasons.map(r => r.text).join(' · '), declined });
    if (filtered.length > 100) filtered.pop();
    if (declined) fc.ui.toast(T('Declined {name}', { name }) + ' — ' + reasons.map(r => r.text).join(' · '), {
        kind: 'danger', icon: 'shield', ms: 7000, sub: 'They can challenge again. Filters: Settings → Scout & challenges, or /filters' });
    fc.settings.refresh('challenge-filters');
}

// Warn mode: a pill on the challenge in chat (inside its own .userInfo)
function tagRow(name, reasons) {
    const rows = [...document.querySelectorAll('.challengeWrapper .challengeContent .userInfo')]
        .filter(u => ((u.querySelector('.name') || {}).textContent || '').trim() === name);
    const row = rows[rows.length - 1];
    if (!row || row.querySelector('.fcfWarn')) return;
    const pill = document.createElement('span');
    pill.className = 'fcfWarn';
    pill.innerHTML = fc.ui.ic('warn') + fc.fmt.esc(reasons.map(r => r.text).join(' · '));
    pill.title = T('Challenge filters (warn only)');
    row.appendChild(pill);
}

/* ----------------------------------------------------------------- settings */

const RULE_LABELS = [
    ['ping', N_('Ping over')], ['wifi', 'Wi-Fi'], ['vpn', 'VPN'], ['country', N_('Country not allowed')],
    ['ft', N_('FT length not allowed')], ['rank', N_('Rank below')], ['stranger', N_("Players you haven't played")], ['block', N_('Block list')]
];
const FTS = [[0, 'casual'], [2, 'FT2'], [3, 'FT3'], [5, 'FT5'], [10, 'FT10']];

function ruleExtra(k) {
    const R = cfg.rules;
    if (k === 'ping') return `<input type="number" class="fc-input" data-k="ping.max" min="30" max="500" step="10" value="${E(R.ping.max)}" style="width:76px"><span class="fcfUnit">ms</span>`;
    if (k === 'country') return `<button type="button" class="fc-input fcfPick" data-act="countries" title="${E(T('Choose countries'))}">${pickHtml()}</button>`;
    if (k === 'rank') return `<select class="fc-select" data-k="rank.min">${RANK_LETTERS.map(l => `<option${l === R.rank.min ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    if (k === 'block') return `<input type="text" class="fc-input" data-k="block.names" placeholder="${E(T('names, comma-separated'))}" value="${E(R.block.names)}" style="width:200px">`;
    return '';
}

/* ----------------------------------------------------------- country picker */

const cname = (cc) => { const L = lands(); return L ? L.nameOf(cc, fc.t.lang()) : cc.toUpperCase(); };
const flagOf = (cc) => fc.ui.flag(cc).replace('<img ', '<img loading="lazy" ');
const myRegion = () => { const L = lands(); return (L && L.continentOf(myCountry())) || ''; };

// what the button on the rule's row says: the countries that are NOT allowed
function pickHtml() {
    const C = cfg.rules.country, pick = pickOf(C), list = pick === 'region' ? [] : nameList(C[LIST_KEY[pick]]);
    const text = pick === 'region' ? (myRegion() ? T('Outside {region}', { region: T(myRegion()) }) : T('Outside your region'))
        : !list.length ? T('Choose countries')
            : (pick === 'only' ? E(T('All but')) + ' ' : '') + list.slice(0, 3).map(flagOf).join('') + E(list.length === 1 ? cname(list[0]) : T.plural(list.length, '{n} country', '{n} countries'));
    return `<span>${list.length ? text : E(text)}</span>${fc.ui.icon('chevronDown')}`;
}

// how many players you can see from each country
function onlineBy() {
    const n = {}, users = fc.app.users() || {}, me = fc.app.me();
    Object.keys(users).forEach(k => {
        const cc = k !== me && users[k] && users[k].country && String(users[k].country.iso_code || '').toLowerCase();
        if (cc) n[cc] = (n[cc] || 0) + 1;
    });
    return n;
}

const PICKS = [['block', N_('Block these')], ['only', N_('Only allow these')], ['region', N_('My region only')]];
let picker = null;

// what the filter does right now, in one line
function pickSays() {
    const C = cfg.rules.country, pick = pickOf(C);
    if (C.mode === 'off') return pick === 'region' ? T('The country filter is off. Set it to Warn or Decline to use it.') : T('The country filter is off. Picking a country turns it on.');
    const warn = C.mode === 'warn';
    if (pick === 'region') {
        if (!myRegion()) return T('Fightcade doesn’t say where you are, so nobody is filtered.');
        return T(warn ? 'You get a warning for players from outside {region}.' : 'Players from outside {region} are declined.', { region: T(myRegion()) });
    }
    if (!nameList(C[LIST_KEY[pick]]).length) return T('Nothing picked yet, so nobody is filtered.');
    if (pick === 'only') return T(warn ? 'You get a warning for players from any other country.' : 'Players from any other country are declined.');
    return T(warn ? 'You get a warning for players from these countries.' : 'Players from these countries are declined.');
}

// anchor: the row's button; changed(): saved + the row behind follows
function openPicker(anchor, changed) {
    if (picker) { picker.close(); return; }
    const L = lands();
    if (!L) return;
    const C = cfg.rules.country, lang = fc.t.lang(), on = onlineBy();
    const top = Object.keys(on).filter(L.known).sort((a, b) => on[b] - on[a]).slice(0, 6);
    const key = () => LIST_KEY[pickOf(C)], list = () => nameList(C[key()]);
    const box = document.createElement('div');
    box.className = 'fcfCty';
    const row = (cc, has) => `<div class="cr${has.has(cc) ? ' on' : ''}" data-act="cc-${cc}" role="checkbox" aria-checked="${has.has(cc)}"><i class="fl">${flagOf(cc)}</i><span>${E(cname(cc))}</span>` +
        `${on[cc] ? `<small>${E(T('{n} online', { n: on[cc] }))}</small>` : ''}<i class="ck">${fc.ui.icon('check')}</i></div>`;
    const drawList = () => {
        const q = box.querySelector('.q').value, has = new Set(list()), el = box.querySelector('.cl');
        const hits = q.trim() ? L.find(q, lang) : null;
        fc.ui.setHtml(el, hits ? hits.map(cc => row(cc, has)).join('') || `<div class="none">${E(T('No country found'))}</div>`
            : (top.length ? `<div class="h"><b>${E(T('Most players online'))}</b></div>` + top.map(cc => row(cc, has)).join('') : '') +
              L.regions.map(r => `<div class="h"><b>${E(T(r))}</b><span data-act="all-${E(r)}"></span></div>` + L.codesOf(r, lang).map(cc => row(cc, has)).join('')).join(''));
        if (hits) el.scrollTop = 0;
        marks();
    };
    // ticks, chips and the line on top; the list itself stays put, so nothing moves under your mouse
    const marks = () => {
        const pick = pickOf(C), has = new Set(pick === 'region' ? [] : list());
        box.classList.toggle('reg', pick === 'region');
        box.querySelectorAll('[data-pick]').forEach(b => b.classList.toggle('on', b.dataset.pick === pick));
        box.querySelectorAll('.cr').forEach(r => { const y = has.has(r.dataset.act.slice(3)); r.classList.toggle('on', y); r.setAttribute('aria-checked', y); });
        box.querySelectorAll('[data-act^="all-"]').forEach(a => { a.textContent = T(L.codesOf(a.dataset.act.slice(4), lang).every(cc => has.has(cc)) ? 'Clear all' : 'Pick all'); });
        fc.ui.setHtml(box.querySelector('.sub'), E(pickSays()));
        fc.ui.setHtml(box.querySelector('.picked'), has.size ? [...has].map(cc => `<span class="fc-chip" data-act="rm-${E(cc)}" title="${E(T('Remove'))}">${flagOf(cc)}${E(cname(cc))}${fc.ui.icon('close')}</span>`).join('') : `<i>${E(T('Countries you pick show up here.'))}</i>`);
        box.querySelector('[data-act="none"]').style.visibility = has.size ? '' : 'hidden';
    };
    const put = (codes) => {
        const was = list();
        C.pick = pickOf(C);
        C[key()] = codes.join(' ');
        if (C.mode === 'off' && codes.length > was.length) C.mode = 'decline';       // picking one is asking for it
        changed();
        marks();
    };
    const flip = (cc) => { const l = list(); put(l.includes(cc) ? l.filter(x => x !== cc) : l.concat(cc)); };
    box.innerHTML = fc.ui.popHead({ icon: 'globe', title: T('Countries') }) +
        `<div class="fc-pb"><div class="seg">${PICKS.map(([id, label]) => `<span data-act="pick-${id}" data-pick="${id}">${E(T(label))}</span>`).join('')}</div><div class="sub"></div>` +
        `<div class="lst"><input class="fc-input q" maxlength="40" placeholder="${E(T('Search a country'))}" spellcheck="false"><div class="cl"></div><div class="picked"></div></div></div>` +
        fc.ui.popFoot('', fc.ui.btn('Clear', { kind: 'ghost', size: 'sm', act: 'none' }) + fc.ui.btn('Done', { kind: 'brand', size: 'sm', act: 'pop-close' }));
    box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act]'), act = b ? b.dataset.act : '';
        if (act.startsWith('cc-') || act.startsWith('rm-')) flip(act.slice(3));
        else if (act.startsWith('pick-')) { C.pick = act.slice(5); changed(); marks(); }
        else if (act.startsWith('all-')) {
            const codes = L.codesOf(act.slice(4), lang), l = list(), rest = l.filter(x => !codes.includes(x));
            put(codes.every(x => l.includes(x)) ? rest : rest.concat(codes));
        } else if (act === 'none') put([]);
    });
    const q = box.querySelector('.q');
    q.addEventListener('input', drawList);
    // Enter picks the first one found
    q.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing || !q.value.trim()) return;
        const cc = L.find(q.value, lang)[0];
        if (cc) { flip(cc); q.value = ''; drawList(); }
    });
    ['keydown', 'keypress', 'keyup'].forEach(ev => q.addEventListener(ev, (e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); }));
    drawList();
    picker = fc.ui.popover(anchor, box, { side: 'left', width: 400, cls: 'fc-pop-card', onClose: () => { picker = null; } });
    setTimeout(() => { if (picker && pickOf(C) !== 'region') q.focus(); }, 30);
}

function logHtml() {
    return filtered.length
        ? '<b>' + E(T('Filtered this session')) + '</b>' + filtered.slice(0, 20).map(f =>
            `<div>${new Date(f.at).toLocaleTimeString(fc.t.locale(), { hour: '2-digit', minute: '2-digit' })} · ${E(T(f.declined ? 'declined {name}' : 'warned {name}', { name: f.name }))} — ${E(f.why)}</div>`).join('')
        : E(T('Nothing filtered this session.'));
}

function renderBlock(el) {
    const R = cfg.rules;
    const mode = (k) => `<select class="fc-select" data-mode="${k}">${MODES.map(([m, l]) => `<option value="${m}"${R[k].mode === m ? ' selected' : ''}>${E(T(l))}</option>`).join('')}</select>`;
    el.innerHTML = `<div class="fc-set-title">${E(T('Challenge filters'))} <small>${E(T('Warn tags the challenge, Decline turns it down quietly'))} · /filters</small></div>
        <label class="fc-field"><span class="fc-field-text"><b>${E(T('Filter challenges'))}</b></span><input type="checkbox" class="fc-switch-in" data-on="1"${cfg.enabled ? ' checked' : ''}><i class="fc-switch"></i></label>
        <div class="fcfRules"${cfg.enabled ? '' : ' hidden'}>
        ${RULE_LABELS.map(([k, label]) => `<div class="fc-field fcfRule"><span class="fc-field-text"><b>${E(T(label))}</b></span>${ruleExtra(k)}${mode(k)}</div>` +
            (k === 'ft' && R.ft.mode !== 'off' ? `<div class="fcfFt">${FTS.map(([v, l]) =>
                fc.ui.chip(l, { on: R.ft.allow.map(Number).includes(v), act: 'ft' + v, title: R.ft.allow.map(Number).includes(v) ? N_('Allowed') : N_('Not allowed') })).join('')}</div>` : '')).join('')}
        </div>
        <div class="fc-note fcfLog">${logHtml()}</div>`;
}

function wireBlock(el) {
    renderBlock(el);
    const changed = () => { store.save(); refreshRecent(); renderBlock(el); };
    el.addEventListener('change', (e) => {
        const t = e.target;
        if (t.dataset.on) { cfg.enabled = t.checked; changed(); return; }
        if (t.dataset.mode) { cfg.rules[t.dataset.mode].mode = t.value; changed(); return; }
        if (t.dataset.k) {
            const [rule, key] = t.dataset.k.split('.');
            cfg.rules[rule][key] = t.type === 'number' ? Math.max(30, +t.value || 150) : t.value.trim();
            changed();
        }
    });
    // the picker stays open while you pick: only its row changes
    const picked = () => {
        store.save();
        const b = el.querySelector('.fcfPick'), m = el.querySelector('[data-mode="country"]');
        if (b) b.innerHTML = pickHtml();
        if (m) m.value = cfg.rules.country.mode;
    };
    el.addEventListener('click', (e) => {
        const p = e.target.closest('.fcfPick');
        if (p) { openPicker(p, picked); return; }
        const c = e.target.closest('[data-act^="ft"]');
        if (!c) return;
        const v = +c.getAttribute('data-act').slice(2);
        const allow = cfg.rules.ft.allow.map(Number);
        cfg.rules.ft.allow = allow.includes(v) ? allow.filter(x => x !== v) : allow.concat(v).sort((a, b) => a - b);
        changed();
    });
}

const CSS = `
.fcfWarn { display: inline-block; margin-left: 8px; padding: 1px 6px; border-radius: var(--fc-r1); font-size: var(--fc-fs-sm); font-weight: 600;
    color: var(--fc-warning); background: rgba(240,178,50,.14); vertical-align: middle; }
.fcfRules[hidden] { display: none; }
.fcfRule > .fc-input, .fcfRule > .fc-select { height: 30px; margin-left: 8px; font-size: var(--fc-fs-ui); }
.fcfRule .fcfUnit { margin-left: 4px; font-size: var(--fc-fs-sm); color: var(--fc-muted); }
.fcfPick { display: flex; align-items: center; max-width: 230px; cursor: pointer; }
.fcfPick:hover { background: var(--fc-hover); }
.fcfPick > span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fcfPick .fc-flag { margin-right: 5px; }
.fcfPick > .fc-ic { flex: none; width: 14px; height: 14px; margin: 0 -4px 0 6px; color: var(--fc-muted); }
.fcfCty .seg { display: flex; padding: 3px; border-radius: var(--fc-r2); background: var(--fc-input); }
.fcfCty .seg > span { flex: 1; padding: 7px 6px; border-radius: var(--fc-r1); text-align: center; font: 600 var(--fc-fs-ui)/1.2 var(--fc-font); color: var(--fc-muted); cursor: pointer; }
.fcfCty .seg > span:hover { color: var(--fc-text); }
.fcfCty .seg > span.on { background: var(--fc-accent-soft); color: var(--fc-head); box-shadow: inset 0 0 0 1px var(--fc-accent); }
.fcfCty .sub { min-height: 34px; margin: 8px 2px 6px; font: var(--fc-fs-ui)/17px var(--fc-font); color: var(--fc-text); }
.fcfCty .q { width: 100%; height: 34px; }
.fcfCty .cl { height: 246px; margin: 8px -6px; overflow-y: auto; }
.fcfCty .h { display: flex; align-items: center; padding: 10px 8px 4px; font: var(--fc-fs-sm)/1.2 var(--fc-font); color: var(--fc-muted); }
.fcfCty .h > b { flex: 1; font-weight: 600; }
.fcfCty .h > span { color: var(--fc-text); cursor: pointer; }
.fcfCty .h > span:hover { text-decoration: underline; }
.fcfCty .cr { display: flex; align-items: center; height: 34px; padding: 0 8px; border-radius: 6px; font: var(--fc-fs-md)/1 var(--fc-font); color: var(--fc-text); cursor: pointer; }
.fcfCty .cr:hover { background: var(--fc-hover); }
.fcfCty .cr.on { color: var(--fc-head); }
.fcfCty .cr > .fl { display: flex; flex: none; width: 20px; margin-right: 10px; }
.fcfCty .cr > span { flex: 1; min-width: 0; line-height: 1.3; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fcfCty .cr > small { margin: 0 10px; font-size: var(--fc-fs-sm); color: var(--fc-muted); }
.fcfCty .cr .ck { display: flex; align-items: center; justify-content: center; flex: none; width: 20px; height: 20px; border-radius: 6px; box-shadow: inset 0 0 0 2px var(--fc-muted); color: transparent; }
.fcfCty .cr.on .ck { background: var(--fc-accent); box-shadow: none; color: var(--fc-on-accent, #fff); }
.fcfCty .cr .ck .fc-ic { width: 13px; height: 13px; stroke-width: 3; }
.fcfCty .none { padding: 24px 12px; text-align: center; font-size: var(--fc-fs-ui); color: var(--fc-muted); }
.fcfCty .picked { height: 58px; overflow-y: auto; }
.fcfCty .picked > i { font: var(--fc-fs-sm)/24px var(--fc-font); color: var(--fc-muted); }
.fcfCty .picked .fc-chip { margin: 0 6px 4px 0; }
.fcfCty .picked .fc-chip .fc-flag { width: 16px !important; height: 11px !important; margin-right: 5px; }
.fcfCty .picked .fc-chip > .fc-ic { margin: 0 -2px 0 5px; }
.fcfCty.reg .lst, .fcfCty.reg [data-act="none"] { display: none; }
.fcfFt { padding: 6px 0 8px; border-bottom: 1px solid var(--fc-divider); }
.fcfFt .fc-chip { margin: 0 6px 4px 0; }
.fcfLog { max-height: 140px; overflow-y: auto; }
`;

/* -------------------------------------------------------------------- module */

function start(f) {
    fc = f;
    store = fc.config('challenge-filters', { enabled: true, rules: JSON.parse(JSON.stringify(DEFAULT_RULES)) });
    cfg = store.data;
    // rules saved by an older version may miss keys: fill them in
    Object.keys(DEFAULT_RULES).forEach(k => { cfg.rules[k] = Object.assign({}, DEFAULT_RULES[k], cfg.rules[k] || {}); });
    cfg.rules.country.pick = pickOf(cfg.rules.country);         // from here on it's what you chose, whatever Off / Warn / Decline says
    window.__fcFiltersLoaded = true;
    fc.ui.style('fcfStyle', CSS);
    fc.own(() => { if (picker) picker.close(); fc.ui.style('fcfStyle', null); window.__fcFiltersLoaded = false; });

    fc.hooks.challenge(onChallenge, { phase: 'filter' });
    fc.hooks.challenge(onPassed, { order: -10 });
    fc.on('challenge:declined', onDeclined);
    fc.tick(refreshRecent, 60000, { delay: 3000 });

    fc.cmd('filters', 'Challenge filters: the rules and what they filtered', () => {
        const on = Object.keys(cfg.rules).filter(k => cfg.rules[k].mode !== 'off').map(k => k + ': ' + cfg.rules[k].mode);
        fc.ui.toast(T(cfg.enabled ? 'Challenge filters on' : 'Challenge filters off'), { icon: 'filter', ms: 8000,
            sub: (on.length ? on.join(' · ') : T('no rules set')) + (filtered.length ? ' — ' + T('filtered {n} this session', { n: filtered.length }) : '') });
    });
    fc.cmd('filter', 'Challenge filters', () => fc.cmd.run('filters'));

    fc.settings.block({ id: 'challenge-filters', section: 'challenges', order: 30, render: wireBlock,
        refresh: (el) => { const log = el.querySelector('.fcfLog'); if (log) log.innerHTML = logHtml(); } });
    return api;
}

const api = {
    _check: (n, c, r) => check(n, c, r),
    _filtered: filtered,
    get _config() { return cfg; }
};

module.exports = { id: 'challenge-filters', name: 'Challenge filters', start, pickOf, countryOk };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
