/**
 * Fightcord 4.0 layout: a fighting-game client, not a Discord copy
 *
 *   rail | people | chat | MATCH PANEL
 *
 *   - the match panel on the right of every game channel: you (rank, ELO, tonight's sets as a
 *     super-meter), Find a match (and the matchmaking queue), your goals, the live matches here,
 *     and a scout card (your last opponent, or whoever you rest the mouse on in the member list)
 *   - after a set: the result on top (score, ELO change, Rematch, a note on their character or on
 *     them, your goals) until the next set starts, you dismiss it, or 10 minutes pass
 *   - the window in Fightcord's own look: plates with a cut corner, the broadcast display font
 *     (display-font.js) for titles and big numbers, small radii, hard edges
 *
 * Built on layout3.js: 4.0 is that layout (its title bar and your panel at the bottom-left) plus
 * html.l4. Settings -> Appearance -> Layout still has 3.0 and Classic. Under ~1280 px wide the
 * panel folds to a strip of icons and opens over the chat.
 */
'use strict';

let fc = null;
let store = null, cfg = null;            // layout4-config.json
const E = (s) => fc.fmt.esc(s);
const T = (s, v) => fc.t(s, v);
const N_ = (s) => s;
const mod = (id) => fc.modules.get(id);

const TOP = 32;                          // layout3's title bar
const WIDE = 300;                        // the docked panel
const STRIP = 52;                        // the folded panel: a strip of icons
const DOCK_MIN = 1280;                   // narrower windows: the strip
const METER = 10;                        // segments in the super-meter
const SCOUT_TTL = 5 * 60e3;
const AFTER_MS = 10 * 60e3;              // the after-set plate stays this long

/* ---------------------------------------------------------------- pure parts */

// how the panel shows at this window width: 'dock' (300 px beside the chat) or 'strip' (icons; opens over the chat)
function panelState(vw, c) {
    if (c && c.panel === 'strip') return 'strip';
    return (vw || 0) >= DOCK_MIN ? 'dock' : 'strip';
}

// tonight's sets as meter segments: the last METER results, oldest first -> ['w','l','d','u'...] padded with ''
function meterOf(sets, n) {
    const max = n || METER;
    const last = (sets || []).slice(-max).map(s => s.result === 'won' ? 'w' : s.result === 'lost' ? 'l' : s.result === 'draw' ? 'd' : 'u');
    while (last.length < max) last.push('');
    return last;
}

// the live matches in a channel: players sharing a quark -> [{ quark, players: [a, b], port, gameId }]
function liveOf(users, channelId) {
    const q = new Map();
    Object.keys(users || {}).forEach(name => {
        const p = users[name] && users[name].playing;
        if (!p || !p.quarkId || (channelId && p.channelId !== channelId)) return;
        let m = q.get(p.quarkId);
        if (!m) { m = { quark: p.quarkId, players: [], port: p.port, gameId: p.gameId, channel: p.channelId }; q.set(p.quarkId, m); }
        if (m.players.length < 2 && m.players.indexOf(name) < 0) m.players.push(name);
    });
    return [...q.values()].sort((a, b) => a.players.join().localeCompare(b.players.join()));
}

// is the set that just ended still shown on top? a = { set, seen, dismissed, next } (next: a new set started)
function afterShows(a, now) {
    if (!a || !a.set || a.dismissed || a.next) return false;
    return (now || 0) - (a.seen || 0) < AFTER_MS;
}

// mm:ss
function clock(ms) {
    const s = Math.max(0, Math.floor((ms || 0) / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/* ---------------------------------------------------------------- the panel */

const on = () => {
    const l3 = mod('layout3');
    return !!cfg && cfg.enabled !== false && !!(l3 && l3.is4 && l3.is4());
};
// a game channel on screen, nothing of Fightcord's or Fightcade's covering it
function showing() {
    if (!on()) return false;
    const id = fc.app.activeChannelId();
    if (!id || !fc.app.isGameChannel(id)) return false;
    const html = document.documentElement;
    if (html.classList.contains('fcd-browse')) return false;
    return true;
}

let el = null, opened = false;
const SECTIONS = ['after', 'you', 'find', 'goals', 'live', 'scout'];
const STRIP_ICONS = { after: 'flame', you: 'trophy', find: 'sword', goals: 'target', live: 'live', scout: 'search' };
const STRIP_TIPS = { after: N_('Your last set'), you: N_('You'), find: N_('Find a match'), goals: N_('Your goals'), live: N_('Live now'), scout: N_('Scout') };

function ensure() {
    if (el) return el;
    el = document.createElement('aside');
    el.id = 'l4Match';
    el.innerHTML = `<div class="l4Strip">${SECTIONS.map(s => `<span class="l4SBtn" data-l4="strip" data-sec="${s}">${fc.ui.icon(STRIP_ICONS[s])}</span>`).join('')}</div>
        <div class="l4Body">${SECTIONS.map(s => `<section class="l4Sec l4-${s}" data-sec="${s}"></section>`).join('')}</div>
        <span class="l4Fold" data-l4="fold">${fc.ui.icon('arrowRight')}</span>`;
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.addEventListener('click', onClick);
    document.body.appendChild(el);
    return el;
}
function remove() { if (el) { el.remove(); el = null; } opened = false; }
const sec = (s) => el && el.querySelector('.l4Body > .l4-' + s);

// a section's plate: the title, an optional count / right-hand bit
const head = (title, right) => `<div class="l4H"><b>${E(T(title))}</b>${right ? `<span class="r">${right}</span>` : ''}</div>`;

/* ---- after a set: the result, then what to do with it */
let after = null;                        // { set, seen, dismissed, next }
function afterHtml() {
    if (!afterShows(after, Date.now())) return '';
    const st = after.set;
    const res = st.result === 'won' ? 'won' : st.result === 'lost' ? 'lost' : st.result === 'draw' ? 'draw' : '';
    const label = res === 'won' ? T('Win') : res === 'lost' ? T('Loss') : res === 'draw' ? T('Draw') : T('Set over');
    const known = st.mine != null && st.theirs != null && (st.mine || st.theirs);
    const r = st.rom || rom();
    const mg = mod('matchup-guide');
    const face = (ch) => ch && mg && mg.faceHtml ? mg.faceHtml(r, ch, 34) : '';
    const dElo = st.eloStart && st.eloEnd ? st.eloEnd - st.eloStart : 0;
    const ms = mod('match-screens'), nt = mod('notes');
    const rematch = !!(st.opp && ms && ms.challenge && !(ms._config && ms._config.rematch === false));
    // a set from another game than the one on screen says which
    const other = st.channel && st.channel !== fc.app.activeChannelId() ? String(st.channel).replace(/\s*\([^)]*\)\s*$/, '') : '';
    const acts = [];
    if (rematch) acts.push(fc.ui.btn('Rematch', { icon: 'swords', act: 'l4-rematch', cls: 'fc-grow', title: T('Challenge {name} again', { name: st.opp }) }));
    if (nt && nt.editMatchup && st.oppChar) acts.push(fc.ui.btn('', { kind: 'sec', icon: 'note', act: 'l4-munote', title: T('Your note on {char}', { char: st.oppChar }) }));
    if (nt && nt.edit && st.opp) acts.push(fc.ui.btn('', { kind: 'sec', icon: 'user', act: 'l4-pnote', title: T('Notes on {name}', { name: st.opp }) }));
    if (mod('goals') && mod('goals').openPop) acts.push(fc.ui.btn('', { kind: 'sec', icon: 'target', act: 'goals', title: 'Your goals' }));
    return head('Your last set', `<span class="l4X" data-l4="after-x" title="${E(T('Dismiss'))}">${fc.ui.ic('close')}</span>`) +
        `<div class="l4After ${res}">
            <div class="top"><span class="res">${E(label)}</span>${known ? `<b class="score">${st.mine}<i>–</i>${st.theirs}</b>` : ''}${st.ft ? `<em>FT${st.ft}</em>` : ''}</div>
            ${other ? `<div class="game" title="${E(st.channel)}">${E(other)}</div>` : ''}
            <div class="vs">${face(st.myChar)}<span class="v">vs</span>${face(st.oppChar)}<span class="opp"><b>${E(st.opp || '')}</b>${st.oppChar ? `<small>${E(st.oppChar)}</small>` : ''}</span></div>
            ${dElo ? `<div class="elo">ELO ${E(fc.fmt.num(st.eloStart))} → ${E(fc.fmt.num(st.eloEnd))} <em class="${dElo > 0 ? 'up' : 'down'}">${dElo > 0 ? '+' : '−'}${Math.abs(dElo)}</em></div>` : ''}
        </div>` + (acts.length ? `<div class="l4Acts">${acts.join('')}</div>` : '');
}

/* ---- you */
function rom() { const c = fc.app.activeChannel(); return (c && c.gameid) || fc.app.activeGameId() || ''; }
function youHtml() {
    const me = fc.app.me() || '';
    const info = fc.app.userInfo(me) || {};
    const rank = info.rank || 0;
    const letter = fc.data.rankLetter(rank) || '?';
    const r = rom();
    const mine = fc.elo.mine ? fc.elo.mine(r) : null;
    const elo = fc.data.eloFor(me, rank, r ? fc.api.cachedBoard(r) : null, mine && mine.elo);
    const ms = mod('match-screens');
    const sets = ms && ms.session ? ms.session() : [];
    const rec = fc.data.recordOf(sets);
    const st = fc.data.streakOf(sets);
    const fresh = afterShows(after, Date.now()) ? Math.min(sets.length, METER) - 1 : -1;
    const segs = meterOf(sets).map((k, i) => `<i class="${k}${i === fresh ? ' n' : ''}"></i>`).join('');
    const streak = st.n >= 2 ? (st.kind === 'won'
        ? `<span class="hot">${fc.ui.ic('flame', 'fill')}${E(T('{n} win streak', { n: st.n }))}</span>`
        : `<span>${E(T('{n} losses in a row', { n: st.n }))}</span>`) : '';
    // (the letter is on the plate beside it)
    const sub = [elo ? E(fc.data.fmtElo(elo)) + ' ELO' : letter === '?' ? E(T('Unranked')) : ''].filter(Boolean);
    return `<div class="l4Me" data-l4="stats" title="${E(T('Your stats'))}">
            ${fc.ui.avatar(me, { size: 44 })}
            <div class="who"><b>${E(me)}</b><span>${sub.map(s => `<em>${s}</em>`).join('')}</span></div>
            <span class="l4Rk" style="--c:${fc.data.rankColor(rank)}" title="${E(letter === '?' ? T('Unknown rank') : T('Rank {rank}', { rank: letter }))}">${E(letter)}</span>
        </div>
        <div class="l4Meter" data-l4="session" title="${E(T("Tonight's sets"))}">
            <div class="top"><span>${E(T('Tonight'))}</span><b>${sets.length ? E(fc.fmt.wl(rec)) : '–'}</b></div>
            <div class="segs">${segs}</div>
            <div class="foot">${streak || `<span>${E(sets.length ? fc.t.plural(sets.length, '{n} set', '{n} sets') : T('No sets yet tonight'))}</span>`}</div>
        </div>`;
}

/* ---- find a match */
let findBtn = null;
function findHtml() {
    const mm = mod('matchmaking');
    const q = mm && mm.queue ? mm.queue() : null;
    const fm = mod('find-match');
    let btn;
    if (q) {
        btn = `<div class="l4Q"><span class="l4Go on" data-l4="find"><i class="dot"></i>${E(T('Searching'))} <b>${clock(Date.now() - (q.since || Date.now()))}</b></span>` +
            fc.ui.btn('Cancel', { kind: 'sec', act: 'l4-cancel' }) + '</div>';
    } else if (fm && fm.open) {
        btn = `<span class="l4Go" data-l4="find">${fc.ui.icon('target')}${E(T('Find a match'))}</span>`;
    } else return '';
    // three good picks right here (Find a match's own scoring)
    const picks = fm && fm._list ? fm._list().slice(0, 3) : [];
    const rows = picks.map(c => `<div class="l4Row" data-l4="who" data-who="${E(c.name)}">${fc.ui.avatar(c.name, { size: 24, status: 'on' })}` +
        `<span class="nm l4Name">${E(c.name)}</span>${c.rank ? fc.ui.tag(c.rank, '', 16) : ''}` +
        `<span class="sub">${c.ping != null ? c.ping + ' ms' : ''}</span>` +
        `<span class="l4Ic" data-l4="challenge" data-who="${E(c.name)}" title="${E(T('Challenge {name}', { name: c.name }))}">${fc.ui.icon('sword')}</span></div>`).join('');
    const free = fm && fm._list ? fm._list().length : 0;
    return btn + head('Free right now', free ? String(free) : '') +
        (rows ? `<div class="l4List">${rows}</div>` : `<div class="l4None">${E(T('Nobody free right now.'))}</div>`);
}

/* ---- goals */
function goalsHtml() {
    const g = mod('goals');
    const rs = g && g.results ? g.results() : [];
    if (!rs.length) return '';
    const done = rs.filter(x => x.r.done).length;
    return head('Goals', `<b>${done}</b>/${rs.length}`) + `<div class="l4Goals" data-l4="goals">` + rs.slice(0, 3).map(({ g: goal, r }) =>
        `<div class="l4Goal${r.done ? ' done' : ''}" title="${E(r.text + ' · ' + r.detail)}"><div class="t"><span>${E(r.text)}</span><em>${r.done ? fc.ui.ic('check') : Math.round(Math.min(1, r.frac) * 100) + '%'}</em></div>` +
        `<div class="bar"><u style="transform:scaleX(${Math.min(1, Math.max(0, r.frac)).toFixed(3)})"></u></div></div>`).join('') + '</div>';
}

/* ---- live now */
function liveHtml() {
    const id = fc.app.activeChannelId();
    const ch = fc.app.channel(id) || {};
    const all = liveOf(fc.app.users(), id);
    const me = fc.app.me();
    if (!all.length) return head('Live now') + `<div class="l4None">${E(T('No matches on right now.'))}</div>`;
    const rows = all.slice(0, 5).map(m => {
        const [a, b] = m.players;
        const url = ch.spectators !== false && ch.emulator && m.port != null && m.players.indexOf(me) < 0
            ? fc.data.watchUrl({ emu: ch.emulator, rom: m.gameId, quark: m.quark, port: m.port }) : '';
        const ra = (fc.app.userInfo(a) || {}).rank, rb = b ? (fc.app.userInfo(b) || {}).rank : 0;
        return `<div class="l4Row l4Vs"><span class="p l4Name" data-l4="who" data-who="${E(a)}">${E(a)}</span>${ra ? fc.ui.tag(ra, '', 14) : ''}` +
            `<span class="v">${E(T('vs'))}</span>${b ? `<span class="p l4Name" data-l4="who" data-who="${E(b)}">${E(b)}</span>${rb ? fc.ui.tag(rb, '', 14) : ''}` : ''}` +
            (url ? `<span class="l4Ic live" data-l4="watch" data-url="${E(url)}" title="${E(T('Watch'))}">${fc.ui.icon('eye')}</span>` : '') + '</div>';
    }).join('');
    return head('Live now', `<i class="l4Live"></i>${all.length}`) + `<div class="l4List">${rows}</div>` +
        (all.length > 5 ? `<div class="l4None">${E(T('+{n} more', { n: all.length - 5 }))}</div>` : '');
}

/* ---- scout: who you rest the mouse on in the member list, else your last opponent */
let scoutPick = '', scoutWhy = '';
const scoutCache = new Map();             // name -> { data, at, busy }
function lastOpponent() {
    const all = fc.history.all();
    for (let i = all.length - 1; i >= 0; i--) if (all[i] && all[i].opp) return all[i].opp;
    return '';
}
function scoutName() { return scoutPick || lastOpponent(); }
function scoutData(name) {
    const sc = mod('scout');
    if (!name || !sc || !sc.scoutData) return null;
    const hit = scoutCache.get(name);
    if (hit && (hit.busy || Date.now() - hit.at < SCOUT_TTL)) return hit.data;
    const rec = { data: hit ? hit.data : null, at: Date.now(), busy: true };
    scoutCache.set(name, rec);
    sc.scoutData(name).then(d => { rec.data = d; rec.at = Date.now(); rec.busy = false; render(); })
        .catch(err => { rec.data = { error: (err && err.message) || 'error' }; rec.busy = false; render(); });
    if (scoutCache.size > 40) scoutCache.delete(scoutCache.keys().next().value);
    return rec.data;
}
function scoutHtml() {
    const name = scoutName();
    const sc = mod('scout');
    if (!name || !sc || !sc.sectionsHtml) return '';
    const info = fc.app.userInfo(name);
    const why = scoutPick ? (scoutWhy === 'hover' ? T('In this channel') : scoutWhy === 'challenge' ? T('Challenged you') : '') : T('Your last opponent');
    const ms = mod('match-screens');
    const chal = ms && ms.challengeState && !fc.app.isMe(name) ? ms.challengeState(name) : null;
    return head('Scout', scoutPick && lastOpponent() ? `<span class="l4Ic sm" data-l4="unpin" title="${E(T('Back to your last opponent'))}">${fc.ui.icon('close')}</span>` : '') +
        `<div class="l4Who" data-l4="card" data-who="${E(name)}">${fc.ui.avatar(name, { size: 36, status: info ? 'auto' : '' })}` +
        `<div class="who"><b class="l4Name">${E(name)}</b><span>${info && info.country ? fc.ui.flag(info.country, info.countryName || '') : ''}${E(why)}${info && fc.fmt.conn(info) ? ' · ' + fc.fmt.connHtml(info) : ''}</span></div></div>` +
        `<div class="l4Scout">${sc.sectionsHtml(name, scoutData(name))}</div>` +
        (chal ? `<div class="l4Acts">${fc.ui.btn('Challenge', { icon: 'sword', act: 'l4-challenge', cls: 'fc-grow', disabled: !chal.ok, title: chal.ok ? '' : T(chal.why), attrs: 'data-who="' + E(name) + '"' })}` +
            fc.ui.btn('', { kind: 'sec', icon: 'user', act: 'l4-card', title: 'Profile', attrs: 'data-who="' + E(name) + '"' }) + '</div>' : '');
}

const RENDER = { after: afterHtml, you: youHtml, find: findHtml, goals: goalsHtml, live: liveHtml, scout: scoutHtml };

let lastSig = '';
function render() {
    const html = document.documentElement;
    const show = showing();
    html.classList.toggle('l4-mp', show);
    if (!show) { if (el) remove(); return; }
    ensure();
    const state = panelState(window.innerWidth, cfg);
    html.classList.toggle('l4-strip', state === 'strip');
    el.classList.toggle('open', state === 'strip' && opened);
    const sig = state + (opened ? 1 : 0);
    if (sig !== lastSig) { lastSig = sig; el.querySelector('.l4Fold').title = state === 'dock' ? T('Fold the match panel') : opened ? T('Close') : T('Keep it open'); }
    SECTIONS.forEach(s => {
        const box = sec(s);
        let h = '';
        try { h = RENDER[s](); } catch (err) { fc.log('match panel ' + s, err && err.message); }
        if (box.hidden !== !h) box.hidden = !h;
        fc.ui.setHtml(box, h);
        const b = el.querySelector('.l4SBtn[data-sec="' + s + '"]');
        if (b) { b.hidden = !h; b.title = T(STRIP_TIPS[s]); }
    });
    findBtn = el.querySelector('.l4-find .l4Go');
    const q = mod('matchmaking') && mod('matchmaking').queue ? mod('matchmaking').queue() : null;
    const sb = el.querySelector('.l4SBtn[data-sec="find"]');
    if (sb) sb.classList.toggle('on', !!q);
}

function onClick(e) {
    const a = e.target.closest('[data-l4], [data-act]');
    if (!a) return;
    e.stopPropagation();
    const act = a.dataset.l4 || a.dataset.act;
    const who = a.dataset.who;
    if (act === 'fold') { fold(); return; }
    if (act === 'strip') {
        opened = true; render();
        const s = el.querySelector('.l4Body > .l4-' + a.dataset.sec);
        if (s) s.scrollIntoView({ block: 'nearest' });
        return;
    }
    if (act === 'after-x') { if (after) after.dismissed = true; render(); return; }
    if (act === 'l4-rematch' && after && after.set) {
        const st = after.set, ms = mod('match-screens');
        // (the same call as the result screen's Rematch: same FT, same channel)
        const r = ms && ms.challenge ? ms.challenge(st.opp, typeof st.ft === 'number' ? st.ft : undefined, st.channel) : { ok: false, why: T('Match screens are off') };
        if (r.ok) { a.classList.add('sent'); a.title = T('Sent'); }
        else fc.ui.toast(r.why || T('Couldn’t challenge'), { kind: 'warning', icon: 'sword' });
        return;
    }
    if (act === 'l4-munote' && after && after.set) { const nt = mod('notes'); if (nt && nt.editMatchup) nt.editMatchup(after.set.rom || rom(), after.set.oppChar, a.getBoundingClientRect()); return; }
    if (act === 'l4-pnote' && after && after.set) { const nt = mod('notes'); if (nt && nt.edit) nt.edit(after.set.opp, a.getBoundingClientRect()); return; }
    if (act === 'stats') { const st = mod('stats'); if (st && st.open) st.open({}); return; }
    if (act === 'session') { const ms = mod('match-screens'); if (ms && ms.openSession) ms.openSession(a); return; }
    if (act === 'find') { const fm = mod('find-match'); if (fm && fm.open) fm.open(a); return; }
    if (act === 'l4-cancel') { const mm = mod('matchmaking'); if (mm && mm.cancel) mm.cancel(); setTimeout(render, 50); return; }
    if (act === 'goals') { const g = mod('goals'); if (g && g.openPop) g.openPop(a); return; }
    if (act === 'watch') { const u = a.dataset.url; if (u) { if (window.__fcdOpenUri) window.__fcdOpenUri(u); else location.assign(u); } return; }
    if (act === 'unpin') { scoutPick = ''; scoutWhy = ''; render(); return; }
    if (act === 'who') { scoutPick = who; scoutWhy = 'pick'; render(); const s = sec('scout'); if (s) s.scrollIntoView({ block: 'nearest' }); return; }
    if (act === 'card' || act === 'l4-card') { const sc = mod('scout'); if (sc && sc.openCard && who) sc.openCard(who, a.getBoundingClientRect(), 'left'); return; }
    if (act === 'challenge' || act === 'l4-challenge') {
        const ms = mod('match-screens');
        const st = ms && ms.challenge ? ms.challenge(who) : { ok: false, why: T('Match screens are off') };
        if (st.ok) { a.classList.add('sent'); a.title = T('Sent'); }
        else fc.ui.toast(st.why || T('Couldn’t challenge'), { kind: 'warning', icon: 'sword' });
    }
}

// the arrow at the top (and Ctrl+Shift+P): docked -> folded; folded -> opened over the chat, or docked again when there's room
function fold() {
    if (!el) return;
    if (panelState(window.innerWidth, cfg) === 'dock') { cfg.panel = 'strip'; opened = false; }
    else if (opened && window.innerWidth >= DOCK_MIN) { cfg.panel = 'dock'; opened = false; }
    else opened = !opened;
    store.save(); render();
}

// resting the mouse on someone in the member list: the scout card shows them
let hoverT = 0;
function onHover(e) {
    if (!el || !e.target.closest) return;
    const row = e.target.closest('.usersListWrapper .userItem');
    clearTimeout(hoverT);
    if (!row) return;
    const nameEl = row.querySelector('.playerName');
    const name = row.dataset.currentUser || (nameEl && (nameEl.getAttribute('title') || nameEl.textContent.trim())) || '';
    if (!name || fc.app.isMe(name) || name === scoutPick) return;
    hoverT = setTimeout(() => { scoutPick = name; scoutWhy = 'hover'; render(); }, 700);
}

// Find a match / goals opened from their (hidden) header pill: put the pop-over by the panel instead
function anchor(what) {
    if (!el) return null;
    const a = what === 'find' ? findBtn : what === 'goals' ? el.querySelector('.l4Goals') : what === 'session' ? el.querySelector('.l4Meter') : null;
    return a && a.offsetWidth ? a : null;
}

/* -------------------------------------------------------------------- style */

const D = `var(--l4-display)`;
const CUT = (n) => `polygon(0 0, 100% 0, 100% calc(100% - ${n}px), calc(100% - ${n}px) 100%, 0 100%)`;
const CSS = `
:root { --l4-display: 'FC Display', 'Noto Sans', 'Segoe UI', system-ui, sans-serif; }
html.dc-oe-own { --l4-display: 'FC OE District', 'FC Display', 'Noto Sans', 'Segoe UI', sans-serif; }

/* ============ the window (html.l4: layout3's 3.0 parts, in Fightcord's own look) ============ */
html.l4 { --fc-r1: 3px; --fc-r2: 5px; --fc-r3: 7px; --fc-r4: 10px; --l4-w: ${WIDE}px; --l4-cut: ${CUT(10)}; --l4-cut-sm: ${CUT(6)}; }
html.l4.l4-strip { --l4-w: ${STRIP}px; }
/* the title bar: one hard line under it, the place in the display font */
html.l4 #l3Title { background: var(--dc-bg3) !important; box-shadow: inset 0 -1px 0 var(--dc-divider); }
html.l4 #l3Title .l3Ic { border-radius: 3px; }
/* the rail: square plates, the game you're in marked with an accent bar */
html.l4 body .channelItemWrapper .channelItem { border-radius: 8px !important; }
html.l4 body .channelItemWrapper .channelItem.active { box-shadow: 0 0 0 2px var(--dc-bg3), 0 0 0 4px var(--fc-accent) !important; }
html.l4 body #app > .channelWrapper { border-top-left-radius: 0 !important; box-shadow: inset 1px 0 0 var(--dc-divider) !important; }
html.l4 body .cbnBanner { border-top-left-radius: 0 !important; }
/* your panel at the bottom-left: a plate, not a pill */
html.l4 #l3Panel { border-radius: 6px; box-shadow: inset 0 0 0 1px var(--dc-divider), 0 8px 20px rgba(0,0,0,.35); }
html.l4 #l3Panel .l3Av img { border-radius: 6px; }
html.l4 #l3Panel .l3St { border-radius: 2px; }
/* the channel banner: a broadcast plate -- the game in big type over its art */
html.l4 .cbnBanner { height: 84px; }
html.l4 .cbnArt { width: 76px; height: 57px; border-radius: 3px; clip-path: var(--l4-cut-sm); }
html.l4 .cbnName { font: 400 28px/1.05 ${D}; letter-spacing: .01em; text-shadow: 0 2px 0 rgba(0,0,0,.45); }
html.l4 .cbnRanked { font: 700 12px/18px var(--fc-font); letter-spacing: .01em; padding: 0 9px 0 7px; border-radius: 0; vertical-align: 5px;
    color: var(--dc-on-accent, #14100a); background: var(--fc-accent); clip-path: var(--l4-cut-sm); }
html.l4 .cbnBanner.slim { height: 48px; }
html.l4 .cbnBanner.slim .cbnName { font-size: 22px; }
html.l4 .cbnShade { background: linear-gradient(90deg, rgba(8,10,14,.55) 0%, rgba(8,10,14,.72) 50%, rgba(8,10,14,.86) 100%); }
/* the header icons: square, quiet */
html.l4 .fcHdr .fc-hbtn { border-radius: 4px !important; }
/* Find a match, tonight and the goals moved into the match panel */
html.l4.l4-mp .fcHdr > [data-hdr="session"], html.l4.l4-mp .fcHdr > [data-hdr="goals"], html.l4.l4-mp .fcHdr > [data-hdr="findmatch"] { display: none !important; }
/* the chat */
html.l4 body .chatContent .message.chat header .authorAndTime .author { font-weight: 700 !important; letter-spacing: .01em; }
html.l4 body .chatInput input.input { border-radius: 6px !important; height: 50px !important; box-shadow: inset 0 0 0 1px var(--dc-divider) !important; }
html.l4 body .chatInput input.input:focus { box-shadow: inset 0 0 0 1px var(--dc-input-edge), inset 0 -2px 0 var(--fc-accent) !important; }
/* the member list: rows as plates */
html.l4 body .usersListWrapper .userItem.fcm-row, html.l4 body .usersListWrapper .userItem { border-radius: 4px !important; }
html.l4 body .usersListWrapper .userItem .fcm-gh { font: 700 13px/26px var(--fc-font) !important; letter-spacing: .01em !important; }

/* ============ room for the match panel ============ */
html.l4.l4-mp body #app { padding-right: var(--l4-w) !important; box-sizing: border-box !important; }

/* ============ the match panel ============ */
#l4Match { display: none; }
html.l4.l4-mp #l4Match { position: fixed; top: ${TOP}px; right: 0; bottom: 0; width: var(--l4-w); z-index: 16; display: flex; box-sizing: border-box;
    background: var(--l3-side, var(--dc-bg2)); box-shadow: inset 1px 0 0 var(--dc-divider); color: var(--dc-text); font: var(--fc-fs-md)/1.35 var(--fc-font);
    transition: width var(--fc-med) var(--fc-ease), box-shadow var(--fc-med) ease; }
html.l4.l4-mp.l3-covered #l4Match { visibility: hidden; }
#l4Match .l4Body { flex: 1 1 auto; min-width: 0; overflow-y: auto; overflow-x: hidden; padding: 12px 12px 24px; box-sizing: border-box; }
#l4Match .l4Strip { display: none; }
#l4Match .l4Fold { position: absolute; top: 10px; right: 10px; z-index: 2; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;
    border-radius: 4px; color: var(--dc-muted); cursor: pointer; transition: background-color var(--fc-fast) ease, color var(--fc-fast) ease, transform var(--fc-med) var(--fc-ease); }
#l4Match .l4Fold:hover { background: var(--fc-tint-2); color: var(--dc-head); }
#l4Match .l4Fold .fc-ic { width: 16px; height: 16px; }
/* folded: a strip of icons; one opens the whole panel over the chat */
html.l4.l4-strip #l4Match .l4Body { display: none; }
html.l4.l4-strip #l4Match .l4Strip { display: flex; flex-direction: column; align-items: center; width: ${STRIP}px; padding-top: 44px; box-sizing: border-box; }
html.l4.l4-strip #l4Match .l4Fold { right: 14px; transform: rotate(180deg); }
html.l4.l4-strip #l4Match.open { width: ${WIDE + STRIP}px; box-shadow: inset 1px 0 0 var(--dc-divider), -16px 0 32px rgba(0,0,0,.45); }
html.l4.l4-strip #l4Match.open .l4Body { display: block; order: 2; }
html.l4.l4-strip #l4Match.open .l4Fold { transform: none; }
#l4Match .l4SBtn { position: relative; width: 36px; height: 36px; margin-bottom: 6px; display: flex; align-items: center; justify-content: center; border-radius: 5px;
    color: var(--dc-icon); cursor: pointer; transition: background-color var(--fc-fast) ease, color var(--fc-fast) ease; }
#l4Match .l4SBtn:hover { background: var(--fc-tint-2); color: var(--dc-head); }
#l4Match .l4SBtn[hidden] { display: none; }
#l4Match .l4SBtn.on { color: var(--fc-accent); }
#l4Match .l4SBtn .fc-ic { width: 20px; height: 20px; }

#l4Match .l4Sec { margin-bottom: 18px; animation: fcRise var(--fc-med) var(--fc-ease) both; }
#l4Match .l4Sec[hidden] { display: none; }
#l4Match .l4H { display: flex; align-items: center; height: 24px; margin: 0 0 8px; padding-left: 10px; position: relative; }
#l4Match .l4H::before { content: ''; position: absolute; left: 0; top: 5px; bottom: 5px; width: 3px; background: var(--fc-accent); transform: skewX(-12deg); }
#l4Match .l4H b { flex: 1 1 auto; min-width: 0; font: 700 15px/24px var(--fc-font); letter-spacing: .01em; color: var(--dc-head); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#l4Match .l4H .r { flex: none; display: inline-flex; align-items: center; font-size: var(--fc-fs-sm); color: var(--dc-muted); }
#l4Match .l4H .r b { flex: none; font: inherit; color: var(--dc-head); }
#l4Match .l4None { padding: 2px 0 0 10px; font-size: var(--fc-fs-sm); color: var(--dc-muted); }

/* ---- you: the one loud thing (a plate with your rank and tonight's super-meter) */
#l4Match .l4-you { margin: 0 -12px 18px; padding: 4px 12px 0; }
#l4Match .l4Me { display: flex; align-items: center; padding: 12px 12px 12px 12px; margin-right: 26px; cursor: pointer; border-radius: 0;
    background: linear-gradient(120deg, var(--fc-accent-soft), transparent 70%), var(--dc-bg3); clip-path: var(--l4-cut);
    box-shadow: inset 0 1px 0 var(--fc-tint-2); transition: transform var(--fc-fast) var(--fc-ease); }
#l4Match .l4Me:hover { transform: translateY(-1px); }
#l4Match .l4Me .fc-avatar { flex: none; margin-right: 10px; }
#l4Match .l4Me .fc-avatar img { border-radius: 5px !important; }
#l4Match .who { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
#l4Match .l4Me .who > b { font: 400 20px/1.1 ${D}; letter-spacing: .02em; color: var(--dc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#l4Match .who > span { display: flex; flex-wrap: wrap; align-items: center; margin-top: 3px; font-size: var(--fc-fs-sm); color: var(--dc-muted); }
#l4Match .l4Me .who em { font-style: normal; margin-right: 10px; white-space: nowrap; }
#l4Match .l4Rk { flex: none; min-width: 34px; height: 40px; margin-left: 8px; padding: 0 6px; box-sizing: border-box; text-align: center;
    font: 400 32px/40px ${D}; color: #0d0f14; background: var(--c, var(--fc-accent)); transform: skewX(-10deg); box-shadow: 3px 3px 0 rgba(0,0,0,.35); }
#l4Match .l4Meter { margin-top: 10px; padding: 0 2px; cursor: pointer; }
#l4Match .l4Meter .top { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 6px; }
#l4Match .l4Meter .top span { font-size: var(--fc-fs-sm); color: var(--dc-muted); }
#l4Match .l4Meter .top b { font: 400 22px/1 ${D}; letter-spacing: .03em; color: var(--dc-head); }
html.l4 .l4Meter .segs { display: flex; height: 12px; padding-left: 4px; }
html.l4 .l4Meter .segs i { flex: 1 1 0; margin-right: 3px; transform: skewX(-20deg); background: var(--dc-select); box-shadow: inset 0 1px 0 var(--fc-tint-1); }
html.l4 .l4Meter .segs i:last-child { margin-right: 0; }
html.l4 .l4Meter .segs i.w { background: var(--fc-accent); box-shadow: 0 0 8px var(--fc-accent-soft), inset 0 1px 0 rgba(255,255,255,.35); }
html.l4 .l4Meter .segs i.l { background: rgba(255,61,90,.45); }
html.l4 .l4Meter .segs i.d { background: var(--dc-faint); }
html.l4 .l4Meter .segs i.u { background: var(--dc-active); }
#l4Match .l4Meter .foot { margin-top: 6px; font-size: var(--fc-fs-sm); color: var(--dc-muted); }
#l4Match .l4Meter .foot .hot { color: var(--fc-accent); display: inline-flex; align-items: center; }
#l4Match .l4Meter .foot .hot .fc-ic { width: 14px; height: 14px; margin-right: 4px; }

/* ---- find a match: the panel's main button */
#l4Match .l4Go { display: flex; align-items: center; justify-content: center; height: 42px; margin-bottom: 10px; cursor: pointer; user-select: none;
    font: 700 15px/42px var(--fc-font); letter-spacing: .01em; color: var(--dc-on-accent, #11100c); background: var(--fc-accent); clip-path: var(--l4-cut);
    transition: filter var(--fc-fast) ease, transform var(--fc-fast) var(--fc-ease); }
#l4Match .l4Go:hover { filter: brightness(1.1); }
#l4Match .l4Go:active { transform: translateY(1px); }
#l4Match .l4Go .fc-ic { width: 18px; height: 18px; margin-right: 8px; }
#l4Match .l4Q { display: flex; align-items: stretch; margin-bottom: 10px; }
#l4Match .l4Q .l4Go { flex: 1 1 auto; margin: 0 8px 0 0; }
#l4Match .l4Q .fc-btn { height: 42px; }
#l4Match .l4Go.on { background: var(--dc-bg3); color: var(--dc-head); box-shadow: inset 0 0 0 1px var(--fc-accent); clip-path: none; }
#l4Match .l4Go.on b { font-weight: 400; margin-left: 8px; color: var(--fc-accent); }
#l4Match .l4Go .dot { width: 8px; height: 8px; margin-right: 10px; background: var(--fc-accent); transform: rotate(45deg); }
#l4Match .l4List { margin: 0 -4px; }
#l4Match .l4Row { display: flex; align-items: center; height: 32px; padding: 0 4px; border-radius: 4px; transition: background-color var(--fc-fast) ease; }
#l4Match .l4Row:hover { background: var(--fc-tint-1); }
#l4Match .l4Row[data-l4="who"] { cursor: pointer; }
#l4Match .l4Row .fc-avatar { flex: none; margin-right: 8px; }
#l4Match .l4Row .nm { flex: 0 1 auto; min-width: 0; margin-right: 6px; font-weight: 600; color: var(--dc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#l4Match .l4Row .sub { flex: 1 1 auto; margin-left: 8px; font-size: var(--fc-fs-xs); color: var(--dc-muted); white-space: nowrap; }
#l4Match .l4Ic { flex: none; width: 28px; height: 26px; margin-left: auto; display: flex; align-items: center; justify-content: center; border-radius: 4px; cursor: pointer;
    color: var(--dc-icon); opacity: .75; transition: background-color var(--fc-fast) ease, color var(--fc-fast) ease, opacity var(--fc-fast) ease; }
#l4Match .l4Row:hover .l4Ic, #l4Match .l4Ic:hover { opacity: 1; }
#l4Match .l4Ic:hover { background: var(--fc-tint-2); color: var(--dc-head); }
#l4Match .l4Ic.live { color: var(--dc-red); }
#l4Match .l4Ic.sent { color: var(--fc-success); }
#l4Match .l4Ic.sm { width: 22px; height: 22px; }
#l4Match .l4Ic .fc-ic { width: 16px; height: 16px; }

/* ---- goals */
#l4Match .l4Goals { cursor: pointer; padding: 0 2px; }
#l4Match .l4Goal { margin-bottom: 9px; }
#l4Match .l4Goal .t { display: flex; align-items: baseline; margin-bottom: 4px; font-size: var(--fc-fs-sm); }
#l4Match .l4Goal .t span { flex: 1 1 auto; min-width: 0; color: var(--dc-text); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#l4Match .l4Goal .t em { flex: none; margin-left: 8px; font: 700 13px/1 var(--fc-font); font-style: normal; letter-spacing: .01em; color: var(--dc-muted); }
#l4Match .l4Goal .t em .fc-ic { width: 14px; height: 14px; color: var(--fc-success); }
#l4Match .l4Goal .bar { height: 6px; background: var(--dc-select); transform: skewX(-20deg); overflow: hidden; }
#l4Match .l4Goal .bar u { display: block; height: 100%; background: var(--fc-accent); transform-origin: left; transition: transform var(--fc-slow) var(--fc-ease); }
#l4Match .l4Goal.done .bar u { background: var(--fc-success); }

/* ---- live now */
#l4Match .l4H .l4Live { width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: var(--dc-red); box-shadow: 0 0 6px var(--dc-red); }
#l4Match .l4Vs .p { flex: 0 1 auto; min-width: 0; max-width: 92px; font-weight: 600; color: var(--dc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; cursor: pointer; }
#l4Match .l4Vs .p:hover { text-decoration: underline; }
#l4Match .l4Vs .fc-tag { margin-left: 4px; }
#l4Match .l4Vs .v { flex: none; margin: 0 7px; font: 700 12px/1 var(--fc-font); letter-spacing: .01em; color: var(--dc-muted); }

/* ---- scout */
#l4Match .l4Who { display: flex; align-items: center; margin-bottom: 10px; cursor: pointer; }
#l4Match .l4Who .fc-avatar { flex: none; margin-right: 10px; }
#l4Match .l4Who .who > b { font: 700 16px/1.2 var(--fc-font); color: var(--dc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#l4Match .l4Who .who .fc-flag { width: 16px; margin-right: 6px; }
#l4Match .l4Scout .fc-stats { margin: 0; }
#l4Match .l4Scout .fcsc-recent { margin-top: 8px; font-size: var(--fc-fs-sm); }
#l4Match .l4Acts { display: flex; margin-top: 10px; }
#l4Match .l4Acts .fc-btn + .fc-btn { margin-left: 8px; }
#l4Match .l4Acts .fc-grow { flex: 1 1 auto; }

/* ============ Fightcord's own pieces (fc.ui) in the 4.0 look ============ */
html.l4 .fc-btn:not(.sec):not(.ghost):not(.icon):not(.danger):not(.success) { clip-path: var(--l4-cut-sm); border-radius: 0; }
html.l4 .fc-btn { border-radius: 4px; }
/* 4.2: the main button is the accent here (Invite, Accept... were still the old purple) */
html.l4 .fc-btn.brand { background: var(--fc-accent); color: var(--dc-on-accent, #14100a); box-shadow: none; }
/* a DM or lobby is open: it's the one that looks selected, not the game under it */
html.l4.fclb-open body .channelItemWrapper .channelItem.active { box-shadow: none !important; }
html.fclb-open body .channelItemWrapper .channelItem.active::before { height: 0 !important; margin-top: 0 !important; }
html.fclb-open.dc-layout body .channelItemWrapper .channelItem:not(.dc-art).active:not(:hover) { background-color: var(--dc-select) !important; }
html.fclb-open.dc-layout body .channelItemWrapper .channelItem.active:not(:hover) .channelItemName::before { color: var(--dc-text) !important; }
html.l4:not(.dc-dens-compact):not(.dc-dens-spacious) body .chatContent .messageWrapper.chat:not(.fcx-gap):not(.fcx-new-first) { margin-top: 13px; }
html.l4 .fc-page-h .tt { font: 400 26px/1.1 ${D}; letter-spacing: .03em; }
/* pages (stats, game hub, friends...): a taller header plate, the title behind the accent bar, square cards */
html.l4 .fc-page { background: var(--dc-bg1, var(--fc-s3)); }
html.l4 .fc-page-h { height: 60px; padding: 0 20px; background: var(--dc-bg3, var(--fc-s2)); border-bottom: 0; box-shadow: inset 0 -1px 0 var(--dc-divider); }
html.l4 .fc-page-h .t { position: relative; padding-left: 14px; }
html.l4 .fc-page-h .t::before { content: ''; position: absolute; left: 0; top: 4px; bottom: 4px; width: 4px; background: var(--fc-accent); transform: skewX(-12deg); }
html.l4 .fc-page-h .t > .fc-ic { display: none; }
html.l4 .fc-card { border-radius: 5px; box-shadow: inset 0 0 0 1px var(--dc-divider); }
html.l4 .fc-card-h { font: 700 14px/1.2 var(--fc-font); letter-spacing: .01em; color: var(--dc-head); }
html.l4 .fc-tile { border-radius: 5px; }
html.l4 .fc-tabs { border-radius: 4px; }
html.l4 .fc-tab { border-radius: 3px; }
html.l4 .fc-tab.on { border-radius: 0; clip-path: var(--l4-cut-sm); }
html.l4 .fc-tab.on { box-shadow: inset 0 -2px 0 var(--fc-accent); }
html.l4 .fc-modal-h > span { font: 400 24px/1.1 ${D}; letter-spacing: .02em; }
html.l4 .fc-pop, html.l4 .fc-modal { box-shadow: 0 0 0 1px var(--dc-divider), 0 14px 36px rgba(0,0,0,.55) !important; }
html.l4 .fc-tile .v { font-family: ${D}; font-weight: 400; letter-spacing: .02em; }

/* ============ player cards (fc.ui.cardHead: hover card, scout, your own, DMs) ============ */
/* a shorter banner cut at the bottom edge, a square avatar plate, the name in the display font,
   and the rank as the big letter plate from the match panel's You plate */
html.l4 .fc-ch-banner { height: 76px; clip-path: polygon(0 0, 100% 0, 100% 72%, 0 100%); }
html.l4 .fc-ch-body { padding-top: 40px; }
html.l4 .fc-ch.has-bub .fc-ch-body { padding-top: 44px; }
html.l4 .fc-ch-av { top: -52px; padding: 4px; border-radius: 10px; }
html.l4 .fc-ch-av .fc-avatar img { border-radius: 7px !important; }
html.l4 .fc-ch-name { font: 400 26px/30px ${D}; letter-spacing: .02em; padding-right: 48px; }
html.l4 .fc-ch-rk { display: block; position: absolute; right: 16px; top: 6px; min-width: 30px; height: 36px; padding: 0 5px; box-sizing: border-box; text-align: center;
    font: 400 28px/36px ${D}; color: #0d0f14; background: var(--c, var(--fc-accent)); transform: skewX(-10deg); box-shadow: 3px 3px 0 rgba(0,0,0,.35); }
html.l4 .fc-ch.has-bub .fc-ch-rk { top: 10px; }
/* (the plate says the rank: no small badge in the line under the name too) */
html.l4 .fc-ch-rk ~ .fc-ch-meta > .fc-tag { display: none; }
html.l4 .fc-stat em { font-style: normal; font-weight: 500; font-size: var(--fc-fs-xs); color: var(--fc-muted); }
/* your own card: tonight's meter under the numbers */
html.l4 #pcCard .pcMeter { margin: 10px 2px 0; }
html:not(.l4) #pcCard .pcMeter { display: none; }
html.l4 .fc-ch-bub > span, html.l4 .fc-ch-bub::before, html.l4 .fc-ch-bub::after { border-radius: 4px; }
html.l4 .fc-ch-bub { right: 60px; }
html.l4 .fc-ch-sec { border-radius: 5px; }
html.l4 .fc-stat { border-radius: 4px; }
html.l4 .fc-stat > b { font-weight: 700; }
html.l4 .fc-cmsg { border-radius: 4px; }
html.l4 .fc-cardpop { border-radius: 6px !important; box-shadow: 0 0 0 1px var(--dc-divider), 0 16px 40px rgba(0,0,0,.6) !important; }


/* ---- after a set: the result plate (the one moment that moves: it slams in once, the newest meter segment flashes) */
#l4Match .l4-after .l4H { margin-right: 26px; }
#l4Match .l4X { display: inline-flex; width: 22px; height: 22px; align-items: center; justify-content: center; border-radius: 3px; cursor: pointer; color: var(--dc-muted); }
#l4Match .l4X:hover { background: var(--fc-tint-2); color: var(--dc-head); }
#l4Match .l4X .fc-ic { width: 14px; height: 14px; }
#l4Match .l4After { --c: var(--dc-faint, #5c6370); position: relative; padding: 10px 12px 12px; background: var(--dc-bg3); clip-path: var(--l4-cut);
    box-shadow: inset 4px 0 0 var(--c), inset 0 1px 0 var(--fc-tint-2); animation: l4Slam .42s cubic-bezier(.2,.9,.3,1.15) both; }
#l4Match .l4After.won { --c: var(--fc-accent); background: linear-gradient(115deg, var(--fc-accent-soft), transparent 65%), var(--dc-bg3); }
#l4Match .l4After.lost { --c: #ff3d5a; }
#l4Match .l4After .top { display: flex; align-items: center; }
#l4Match .l4After .res { padding: 0 10px; font: 400 26px/34px ${D}; letter-spacing: .04em; color: #fff; background: var(--c); transform: skewX(-10deg); box-shadow: 3px 3px 0 rgba(0,0,0,.35); }
#l4Match .l4After.won .res { color: var(--dc-on-accent, #14100a); }
#l4Match .l4After .score { margin-left: 14px; font: 400 34px/1 ${D}; letter-spacing: .03em; color: var(--dc-head); font-weight: 400; }
#l4Match .l4After .score i { margin: 0 6px; font-style: normal; color: var(--dc-faint, var(--dc-muted)); }
#l4Match .l4After .top em { margin-left: auto; font-style: normal; font-size: var(--fc-fs-sm); color: var(--dc-muted); }
#l4Match .l4After .game { margin-top: 8px; font-size: var(--fc-fs-sm); color: var(--dc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#l4Match .l4After .vs { display: flex; align-items: center; margin-top: 10px; }
#l4Match .l4After .vs .fc-mu-face { border-radius: 4px; }
#l4Match .l4After .vs .v { margin: 0 6px; font: 700 13px/1 var(--fc-font); color: var(--dc-muted); }
#l4Match .l4After .opp { min-width: 0; display: flex; flex-direction: column; margin-left: 10px; }
#l4Match .l4After .opp b { font: 700 15px/1.15 var(--fc-font); letter-spacing: .01em; color: var(--dc-head); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#l4Match .l4After .opp small { font-size: var(--fc-fs-sm); color: var(--dc-muted); }
#l4Match .l4After .elo { margin-top: 8px; font-size: var(--fc-fs-sm); color: var(--dc-muted); }
#l4Match .l4After .elo em { margin-left: 4px; font-style: normal; font-weight: 700; }
#l4Match .l4After .elo em.up { color: var(--fc-success); }
#l4Match .l4After .elo em.down { color: #ff3d5a; }
@keyframes l4Slam { 0% { opacity: 0; transform: translateX(28px) skewX(-6deg); } 70% { opacity: 1; transform: translateX(-3px) skewX(0); } 100% { opacity: 1; transform: none; } }
html.l4 .l4Meter .segs i.n { animation: l4Seg .9s ease-out .25s both; }
@keyframes l4Seg { 0% { transform: skewX(-20deg) scaleY(.2); filter: brightness(2.2); } 60% { transform: skewX(-20deg) scaleY(1.25); filter: brightness(1.6); } 100% { transform: skewX(-20deg); filter: none; } }

html.fc-still #l4Match .l4Sec, html.fc-still #l4Match .l4Goal .bar u, html.fc-still #l4Match .l4After, html.fc-still .l4Meter .segs i.n { animation: none !important; transition: none !important; }
`;

/* ------------------------------------------------------------------- module */

function start(f) {
    fc = f;
    store = fc.config('layout4', { enabled: true, panel: 'auto' });
    cfg = store.data;
    fc.ui.style('l4Style', CSS);
    fc.own(() => {
        remove();
        fc.ui.style('l4Style', null);
        document.documentElement.classList.remove('l4-mp', 'l4-strip');
    });
    fc.watch(render, { selector: '#app' });
    fc.tick(render, 2000);
    // a set just ended: it goes on top; a new one starting takes it away
    fc.on('set:recorded', (st) => { if (st && st.opp) after = { set: st, seen: Date.now() }; });
    fc.on('set:updated', (st) => { if (st && after && after.set && st.quark && st.quark === after.set.quark) after.set = st; });
    fc.on('match:start', () => { if (after) { after.next = true; setTimeout(render, 30); } });
    ['set:recorded', 'set:updated', 'goals:changed', 'elo:real', 'match:character', 'layout:changed', 'friends:changed'].forEach(ev => fc.on(ev, () => setTimeout(render, 30)));
    // whoever challenges you: the scout card shows them
    fc.on('challenge:shown', (d) => { if (d && d.name) { scoutPick = d.name; scoutWhy = 'challenge'; render(); } });
    // the queue's timer ticks every second while you're searching
    fc.tick(() => { const mm = mod('matchmaking'); if (el && mm && mm.queued && mm.queued()) render(); }, 1000);
    window.addEventListener('resize', render);
    fc.own(() => window.removeEventListener('resize', render));
    document.addEventListener('mouseover', onHover, true);
    fc.own(() => document.removeEventListener('mouseover', onHover, true));
    // a click anywhere else closes the opened strip
    const away = (e) => { if (opened && el && !el.contains(e.target)) { opened = false; render(); } };
    document.addEventListener('mousedown', away, true);
    fc.own(() => document.removeEventListener('mousedown', away, true));
    const soon = () => setTimeout(render, 80);
    document.addEventListener('click', soon, true);
    fc.own(() => document.removeEventListener('click', soon, true));
    fc.settings.block({
        id: 'layout4', section: 'appearance', title: 'Match panel', hint: '— the 4.0 layout’s panel beside the chat', store, order: 3,
        fields: [
            { key: 'enabled', type: 'switch', label: 'Show the match panel', hint: 'You, Find a match, your goals, live matches and a scout card, beside every game channel', onChange: () => render() },
            { key: 'panel', type: 'select', label: 'Panel', options: [['auto', N_('Beside the chat when there’s room')], ['strip', N_('Folded to icons')]],
                show: (d) => d.enabled !== false, onChange: () => { opened = false; render(); } }
        ]
    });
    render();
    return api;
}

const api = {
    update: () => render(),
    active: () => !!el,
    anchor: (what) => anchor(what),
    scout: (name) => { scoutPick = name || ''; scoutWhy = name ? 'pick' : ''; render(); },
    meterOf: (sets, n) => meterOf(sets, n),
    fold: () => fold(),
    _after: (st) => { after = st ? { set: st, seen: Date.now() } : null; render(); },
    _el: () => el
};

module.exports = { id: 'layout4', name: 'Match panel (4.0 layout)', needs: ['discord-theme', 'layout3'], start, panelState, meterOf, liveOf, clock, afterShows, AFTER_MS, DOCK_MIN, WIDE, STRIP };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
