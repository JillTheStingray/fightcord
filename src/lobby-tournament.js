/**
 * Lobby tournaments (Fightcord 4.2): single elimination, 3 to 16 players, inside a private lobby.
 *
 * The owner or a moderator starts one, members join, and starting it fixes the order in one message.
 * From there everything is worked out, never stored: the same messages give the same bracket on every PC.
 * Winners come from the set reports lobbies already send (so opponents on an older Fightcord count too).
 *
 * The messages (lobbies.js carries them; an older Fightcord ignores them):
 *   signed, from the owner or a moderator, counted only while they are one:
 *     tn      { k, name, ft }          a new tournament, open for sign-up
 *     tn-add  { k, pk, on }            put a player in / take one out (before the start)
 *     tn-go   { k, order: [[pk, name]] }   started: the seeds, best first (the first one counts)
 *     tn-res  { k, m, w, l, s, wo, auto }  a result: match "round-index", winner, loser, [w, l] games;
 *                                      wo: walkover; auto: the organizer's Fightcord wrote down what the
 *                                      set reports said; w '' takes a moderator's result back
 *     tn-x    { k }                    cancelled
 *   anyone: tn-in { k, on }            join / leave the sign-up
 *
 * A set decides a match when it was played after the match opened, reached the first-to, and both players
 * reported it (or the loser did). Only the winner did: the match waits for the other player's report.
 */
'use strict';

const MIN = 3, MAX = 16, FT_MAX = 20;

/* ============================================================== the bracket (pure) */

// seeds by place for a bracket of this size: 1 meets 2 only in the final. seedPlaces(8) -> 1 8 4 5 2 7 3 6
function seedPlaces(size) {
    let p = [1];
    while (p.length < size) { const n = p.length * 2 + 1; p = p.reduce((o, s) => o.concat([s, n - s]), []); }
    return p;
}

// what the set reports say about a match of a against b, open since `since`:
// { win, lose, s: [winner's games, loser's], at } | { check: 'other', by, from, at } | { check: 'clash', at } | null
function fromSets(sets, a, b, ft, since) {
    const found = [];
    (sets || []).forEach(reps => {
        const ra = reps.find(x => x.pk === a && x.o === b), rb = reps.find(x => x.pk === b && x.o === a);
        const one = ra || rb;
        if (!one) return;
        const at = Math.min(ra ? ra.at : Infinity, rb ? rb.at : Infinity);
        if (at < since || Math.max(one.w, one.l) < ft) return;
        const winOf = (x) => (x.w > x.l ? x.pk : x.o);
        if (ra && rb && winOf(ra) !== winOf(rb)) { found.push({ check: 'clash', at }); return; }
        const win = winOf(one), lose = win === a ? b : a;
        if (!(ra && rb) && one.pk === win) { found.push({ check: 'other', by: win, from: lose, at }); return; }
        found.push({ win, lose, s: [Math.max(one.w, one.l), Math.min(one.w, one.l)], at });
    });
    found.sort((x, y) => x.at - y.at);
    return found.find(x => x.win) || found[found.length - 1] || null;
}

/**
 * o: { order: [pk], ft, start, sets: [[{ pk, o, w, l, at }]], results: [{ m, w, l, s, wo, auto, at }] }
 * -> { rounds: [[match]], champ, second }
 * match: { m, a, b (pk, '' = not known yet), sa, sb (seeds), state: 'wait' | 'open' | 'check' | 'done' | 'bye',
 *          win, s: [a's games, b's] | null, wo, by: 'mod' | 'sets', saved, at, open (since when), check, from }
 */
function bracket(o) {
    const n = o.order.length;
    let size = 2;
    while (size < n) size *= 2;
    const seed = new Map(o.order.map((pk, i) => [pk, i + 1]));
    const res = new Map();
    (o.results || []).slice().sort((x, y) => x.at - y.at).forEach(x => { if (!res.has(x.m)) res.set(x.m, []); res.get(x.m).push(x); });
    const slots = seedPlaces(size).map(s => o.order[s - 1] || null);        // null: a bye
    const decide = (m, x) => {
        m.state = 'done'; m.win = x.win; m.at = x.at; m.by = x.by; m.wo = !!x.wo; m.saved = !!x.saved;
        m.s = x.s ? (x.win === m.a ? x.s : [x.s[1], x.s[0]]) : null;
    };
    const rounds = [];
    for (let r = 0, count = size / 2; count >= 1; r++, count /= 2) {
        const round = [];
        for (let i = 0; i < count; i++) {
            const m = { m: r + '-' + i, a: '', b: '', state: 'wait', win: '', s: null, at: 0, open: 0, by: '', wo: false, saved: false, check: '', from: '' };
            if (r === 0) { m.a = slots[i * 2]; m.b = slots[i * 2 + 1]; m.open = o.start; } else {
                const p = rounds[r - 1][i * 2], q = rounds[r - 1][i * 2 + 1];
                m.a = p.win; m.b = q.win; m.open = Math.max(p.at, q.at);
            }
            if (r === 0 && (m.a === null || m.b === null)) {
                m.win = m.a || m.b; m.a = m.a || ''; m.b = m.b || '';
                m.state = 'bye'; m.at = o.start;
            } else if (m.a && m.b) {
                m.state = 'open';
                // a result only counts for these two: after an earlier match is corrected, the later ones start over
                const fits = (x) => (x.w === m.a && x.l === m.b) || (x.w === m.b && x.l === m.a);
                const list = (res.get(m.m) || []).filter(x => !x.w || fits(x));
                const byMod = list.filter(x => !x.auto).pop();
                const auto = list.filter(x => x.auto && x.w && (!byMod || x.at > byMod.at)).shift();
                const got = byMod && byMod.w ? { win: byMod.w, s: byMod.s, at: byMod.at, by: 'mod', wo: byMod.wo, saved: true }
                    : auto ? { win: auto.w, s: auto.s, at: auto.at, by: 'sets', saved: true }
                    : null;
                if (got) decide(m, got);
                else {
                    const x = fromSets(o.sets, m.a, m.b, o.ft, Math.max(m.open, byMod ? byMod.at : 0));
                    if (x && x.win) decide(m, { win: x.win, s: x.s, at: x.at, by: 'sets' });
                    else if (x) { m.state = 'check'; m.check = x.check; m.from = x.from || ''; }
                }
            }
            m.sa = seed.get(m.a) || 0; m.sb = seed.get(m.b) || 0;
            round.push(m);
        }
        rounds.push(round);
    }
    const last = rounds[rounds.length - 1][0];
    return { rounds, champ: last.win || '', second: last.win ? (last.win === last.a ? last.b : last.a) : '', at: last.at };
}
// the match someone has to play now (or that waits for a report)
const matchOf = (br, pk) => { for (const r of br.rounds) for (const m of r) if ((m.state === 'open' || m.state === 'check') && (m.a === pk || m.b === pk)) return m; return null; };
const allMatches = (br) => br.rounds.reduce((o, r) => o.concat(r), []);

/* ======================================================== a room's tournaments (pure) */

const isKey = (x) => typeof x === 'string' && /^[0-9a-z]{1,64}$/i.test(x);
const isId = (x) => typeof x === 'string' && /^[\w-]{1,80}$/.test(x);
const clip = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');
const cleanFt = (x) => Math.min(FT_MAX, Math.max(1, Math.floor(+x) || 1));
function cleanScore(s) {
    if (!Array.isArray(s) || s.length !== 2) return null;
    const [w, l] = s.map(x => Math.floor(+x));
    return w > l && l >= 0 && w < 100 ? [w, l] : null;
}
function cleanOrder(list) {
    const seen = new Set(), out = [];
    (Array.isArray(list) ? list : []).forEach(x => {
        const pk = Array.isArray(x) ? x[0] : x;
        if (isKey(pk) && !seen.has(pk) && out.length < MAX) { seen.add(pk); out.push([pk, clip(Array.isArray(x) ? x[1] : '', 40)]); }
    });
    return out;
}

/**
 * room: a lobbies.js Room (modded(type), tnIns, sets, out, active()). Newest first:
 * { k, name, ft, by, at, state: 'signup' | 'on' | 'done', players: [pk], names: Map, start, br }
 */
function tournaments(room) {
    const of = (type) => room.modded(type).filter(x => isId(x.b.k)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    const gone = new Set(of('tn-x').map(x => x.b.k)), seen = new Set();
    const adds = of('tn-add'), goes = of('tn-go'), ress = of('tn-res');
    const sets = [...room.sets.values()];
    const out = [];
    of('tn').forEach(x => {
        const k = x.b.k;
        if (gone.has(k) || seen.has(k)) return;
        seen.add(k);
        const t = { k, name: clip(x.b.name, 60) || '?', ft: cleanFt(x.b.ft), by: x.pk, at: x.at, state: 'signup', players: [], names: new Map(), start: 0, br: null };
        const go = goes.find(g => g.b.k === k && cleanOrder(g.b.order).length >= MIN);
        if (go) {
            const order = cleanOrder(go.b.order);
            t.players = order.map(p => p[0]);
            order.forEach(p => t.names.set(p[0], p[1]));
            t.start = go.at;
            t.br = bracket({ order: t.players, ft: t.ft, start: go.at, sets,
                results: ress.filter(r => r.b.k === k && typeof r.b.m === 'string').map(r => ({ m: r.b.m, w: isKey(r.b.w) ? r.b.w : '', l: isKey(r.b.l) ? r.b.l : '', s: cleanScore(r.b.s), wo: !!r.b.wo, auto: !!r.b.auto, at: r.at })) });
            t.state = t.br.champ ? 'done' : 'on';
        } else {
            // in: they joined (their last word counts), or a moderator put them in. Taken out by a moderator: out
            const act = new Set(room.active().map(m => m.pk));
            const who = new Map();
            (room.tnIns.get(k) || new Map()).forEach((v, pk) => { if (v.on) who.set(pk, v.at); });
            const last = new Map();
            adds.filter(a => a.b.k === k && isKey(a.b.pk)).forEach(a => last.set(a.b.pk, a));
            last.forEach((a, pk) => { if (!a.b.on) who.delete(pk); else if (!who.has(pk)) who.set(pk, a.at); });
            t.players = [...who].filter(p => act.has(p[0])).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(p => p[0]).slice(0, MAX);
        }
        out.push(t);
    });
    return out.reverse();
}

// what the organizer's Fightcord still has to write down: decided by set reports, in no message yet
const unsaved = (t) => (t.br ? allMatches(t.br).filter(m => m.state === 'done' && !m.saved)
    .map(m => ({ t: 'tn-res', k: t.k, m: m.m, w: m.win, l: m.win === m.a ? m.b : m.a, s: m.win === m.a ? m.s : [m.s[1], m.s[0]], auto: 1 })) : []);

// seeds: the lobby's rating (the leaderboard), best first; those without a set after them, as they joined
function byRating(players, board) {
    const pos = new Map((board || []).map((x, i) => [x.pk, i]));
    return players.map((pk, i) => [pk, pos.has(pk) ? pos.get(pk) : 1000 + i]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
}
function shuffled(players, rnd) {
    const a = players.slice(), r = rnd || Math.random;
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
}

/* =========================================================================== the UI */

// lobbies.js draws the page and hands over the lobby (L) and its helpers (H)
let fc = null, T = (s) => s;
const E = (s) => fc.fmt.esc(s);
const EVENT_NEW = 24 * 3600000;                     // older news isn't worth a pop-up

const listOf = (L) => (L && !L.lb.dm && !L.lb.group ? tournaments(L.room) : []);
const live = (list) => list.filter(t => t.state !== 'done');
const nm = (L, H, t, pk) => H.nameOf(L, pk, t.names.get(pk) || '?');
const face = (L, H, t, pk, size) => { const m = L.room.members.get(pk) || {}; return H.avatarOf(m.n || t.names.get(pk) || '?', m.g || '', size); };
function roundName(size) {
    return size === 1 ? T('Final') : size === 2 ? T('Semifinals') : size === 4 ? T('Quarterfinals') : T('Round of {n}', { n: size * 2 });
}

function matchHtml(L, H, t, m, mod) {
    const mine = !!L.pk && (m.a === L.pk || m.b === L.pk);
    const row = (pk, sd, i) => {
        if (!pk) return `<div class="p none">${E(m.state === 'bye' ? T('Bye') : T('To be decided'))}</div>`;
        return `<div class="p${m.win === pk && m.state !== 'bye' ? ' win' : m.state === 'done' ? ' out' : ''}" data-who="${E(pk)}"><span class="sd">${sd}</span>${face(L, H, t, pk, 20)}<b>${E(nm(L, H, t, pk))}</b>` +
            `<span class="sc">${m.s ? m.s[i] : m.wo && m.win === pk ? 'W' : ''}</span></div>`;
    };
    const note = m.state === 'check' ? (m.check === 'clash' ? T('The two results don’t match. A moderator decides.') : T('Waiting for {name}’s report', { name: nm(L, H, t, m.from) }))
        : m.wo ? T('Walkover') : m.state === 'open' && !mine ? T('Ready to play') : '';
    const opp = m.a === L.pk ? m.b : m.a, set = mod && m.a && m.b && m.state !== 'bye';
    return `<div class="tnM ${m.state}${mine ? ' me' : ''}${set ? ' can' : ''}">${row(m.a, m.sa, 0)}${row(m.b, m.sb, 1)}` +
        (note ? `<div class="nt">${E(note)}</div>` : '') +
        (m.state === 'open' && mine ? `<div class="go">${fc.ui.btn('Challenge', { size: 'sm', icon: 'swords', act: 'tn-play', attrs: `data-k="${E(t.k)}" data-pk="${E(opp)}"` })}</div>` : '') +
        (set ? `<button type="button" class="ed" data-act="tn-set" data-k="${E(t.k)}" data-m="${E(m.m)}" title="${E(T('Set the result'))}">${fc.ui.icon('more')}</button>` : '') + '</div>';
}
function bracketHtml(L, H, t, mod) {
    return `<div class="tnBr">${t.br.rounds.map(r => `<div class="tnRd"><h5>${E(roundName(r.length))}</h5><div class="ms">${r.map(m => `<div class="tnW">${matchHtml(L, H, t, m, mod)}</div>`).join('')}</div></div>`).join('')}</div>`;
}
const metaText = (L, H, t) => T('First to {n}, single elimination, by {name}', { n: t.ft, name: nm(L, H, t, t.by) });
function headHtml(L, H, t, tools) {
    return `<div class="tnHd"><span class="tx"><b>${E(t.name)}</b><small>${E(metaText(L, H, t))}</small></span>${tools}</div>`;
}
function signupHtml(L, H, t, mod) {
    const inIt = t.players.indexOf(L.pk) >= 0, full = t.players.length >= MAX, k = `data-k="${E(t.k)}"`;
    const tools = (inIt ? fc.ui.btn('Leave', { kind: 'sec', size: 'sm', act: 'tn-out', attrs: k }) : fc.ui.btn(full ? 'Full' : 'Join', { size: 'sm', icon: full ? '' : 'plus', act: 'tn-in', disabled: full || !L.pk, attrs: k })) +
        (mod ? fc.ui.btn('', { kind: 'ghost', size: 'sm', icon: 'trash', act: 'tn-cancel', title: 'Cancel the tournament', attrs: k }) : '');
    const chip = (pk) => `<span class="tnP">${face(L, H, t, pk, 24)}<b data-who="${E(pk)}">${E(nm(L, H, t, pk))}</b>` +
        (mod ? `<button type="button" data-act="tn-rm" ${k} data-pk="${E(pk)}" title="${E(T('Take {name} out', { name: nm(L, H, t, pk) }))}">${fc.ui.icon('close')}</button>` : '') + '</span>';
    const need = MIN - t.players.length;
    return `<section class="tnBox">${headHtml(L, H, t, tools)}<div class="tnPs">${t.players.map(chip).join('') || `<span class="fc-muted">${E(T('Nobody has joined yet.'))}</span>`}</div>` +
        `<div class="tnFt"><span>${E(T('{n} of {max} players', { n: t.players.length, max: MAX }))}${need > 0 ? '. ' + E(T('It needs at least {n}.', { n: MIN })) : ''}</span>` +
        (mod ? `${fc.ui.btn('Add a player', { kind: 'ghost', size: 'sm', icon: 'userPlus', act: 'tn-add', disabled: full, attrs: k })}${fc.ui.btn('Start', { size: 'sm', icon: 'play', act: 'tn-start', disabled: need > 0, attrs: k })}` : '') + '</div></section>';
}
function runningHtml(L, H, t, mod) {
    const tools = mod ? fc.ui.btn('', { kind: 'ghost', size: 'sm', icon: 'trash', act: 'tn-cancel', title: 'Cancel the tournament', attrs: `data-k="${E(t.k)}"` }) : '';
    return `<section class="tnBox">${headHtml(L, H, t, tools)}${bracketHtml(L, H, t, mod)}</section>`;
}
function doneHtml(L, H, t, mod, open) {
    const win = t.br.champ;
    return `<section class="tnBox done"><div class="tnHd">${fc.ui.icon('trophy')}<span class="tx"><b>${E(t.name)}</b><small>${E(T('Won by {name}, {n} players', { name: nm(L, H, t, win), n: t.players.length }))}</small></span>` +
        `<time>${E(fc.fmt.ago(t.br.at))}</time>${fc.ui.btn(open ? 'Hide' : 'See the bracket', { kind: 'ghost', size: 'sm', act: 'tn-fold', attrs: `data-k="${E(t.k)}" aria-expanded="${open}"` })}</div>${open ? bracketHtml(L, H, t, mod) : ''}</section>`;
}
const openDone = new Set(), shut = new Set();
function paneHtml(L, H) {
    const list = listOf(L), mod = H.canMod(L);
    if (!list.length) {
        return fc.ui.empty({ icon: 'bracket', title: 'No tournaments yet', sub: mod ? 'Start one: members join, and winners move up by themselves as sets are played.' : 'The owner and moderators can start one here.',
            action: mod ? 'Start a tournament' : '', act: 'tn-new' });
    }
    const now = live(list), done = list.filter(t => t.state === 'done').slice(0, 10);
    // the newest finished one shows its bracket when nothing else is on
    const isOpen = (t, i) => openDone.has(t.k) || (!now.length && i === 0 && !shut.has(t.k));
    return `<div class="tnPane">${now.map(t => (t.state === 'signup' ? signupHtml(L, H, t, mod) : runningHtml(L, H, t, mod))).join('')}` +
        (done.length ? `${now.length ? `<h4>${E(T('Finished'))}</h4>` : ''}${done.map((t, i) => doneHtml(L, H, t, mod, isOpen(t, i))).join('')}` : '') + '</div>';
}
// the lobby Home: your next match, or a sign-up that's open
function homeHtml(L, H) {
    return live(listOf(L)).map(t => {
        const signup = t.state === 'signup', see = fc.ui.btn(signup ? 'Details' : 'See the bracket', { kind: 'ghost', size: 'sm', act: 'tn-see' });
        const box = (title, sub, act) => `<div class="tnCard">${fc.ui.icon('bracket')}<span class="tx"><b>${E(title)}</b><small>${E(sub)}</small></span>${act}${see}</div>`;
        if (signup) {
            const inIt = t.players.indexOf(L.pk) >= 0;
            return box(t.name, (inIt ? T('You’re in.') + ' ' : '') + fc.t.plural(t.players.length, '{n} player so far, first to {ft}', '{n} players so far, first to {ft}', { ft: t.ft }),
                inIt || !L.pk || t.players.length >= MAX ? '' : fc.ui.btn('Join', { size: 'sm', icon: 'plus', act: 'tn-in', attrs: `data-k="${E(t.k)}"` }));
        }
        const m = L.pk ? matchOf(t.br, L.pk) : null;
        if (!m) return box(t.name, T('The tournament is on.'), '');
        const opp = m.a === L.pk ? m.b : m.a;
        if (m.state === 'check') return box(t.name, m.check === 'clash' ? T('The two results don’t match. A moderator decides.') : T('Waiting for {name}’s report', { name: nm(L, H, t, m.from) }), '');
        const on = H.statusOf(L, opp).on;
        return box(T('Your match: {name}', { name: nm(L, H, t, opp) }), T(on ? '{title}, first to {n}. They’re online.' : '{title}, first to {n}. They’re offline right now.', { title: t.name, n: t.ft }),
            fc.ui.btn('Challenge', { size: 'sm', icon: 'swords', act: 'tn-play', attrs: `data-k="${E(t.k)}" data-pk="${E(opp)}"` }));
    }).join('');
}
// the sidebar row: { show, n }
function side(L, H) {
    const list = listOf(L);
    return { show: list.length > 0 || H.canMod(L), n: live(list).length };
}
const toolsHtml = (L, H) => (H.canMod(L) && !live(listOf(L)).length ? fc.ui.btn('Start a tournament', { kind: 'sec', size: 'sm', icon: 'plus', act: 'tn-new' }) : '');

const failed = () => { fc.ui.toast(T('That didn’t go through. Try again.'), { kind: 'warning' }); };
function newModal(L, H) {
    const m = fc.ui.modal({
        title: T('Start a tournament'), width: 440,
        body: `<div class="fclbForm"><label><span>${E(T('Name'))}</span><input class="fc-input" data-f="name" maxlength="60" placeholder="${E(T('Friday cup'))}"></label>` +
            `<label><span>${E(T('Matches'))}</span><select class="fc-select" data-f="ft">${[1, 2, 3, 5, 7, 10].map(n => `<option value="${n}"${n === 3 ? ' selected' : ''}>${E(T('First to {n}', { n }))}</option>`).join('')}</select></label>` +
            `<p class="fc-note">${E(T('Members join first, then you start it: 3 to 16 players, single elimination. A set in the lobby’s game that reaches the first-to counts by itself.'))}</p></div>`,
        actions: [{ label: T('Cancel'), kind: 'ghost' }, { label: T('Open sign-up'), fn: (b) => {
            const name = b.querySelector('[data-f="name"]'), k = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            if (!name.value.trim()) { name.focus(); return false; }
            if (!H.modPost(L.lb.id, { t: 'tn', k, name: name.value.trim(), ft: +b.querySelector('[data-f="ft"]').value })) { failed(); return false; }
            H.memberPost(L.lb.id, { t: 'tn-in', k, on: true });
            H.show('cup');
        } }]
    });
    H.keysInside(m.el);
    setTimeout(() => m.body.querySelector('input').focus(), 30);
}
function startModal(L, H, t) {
    const board = L.room.board(0);
    const m = fc.ui.modal({
        title: T('Start {title}?', { title: t.name }), width: 420,
        body: `<div class="fclbForm"><label><span>${E(T('Who meets who'))}</span><select class="fc-select" data-f="by"><option value="rating">${E(T('By lobby rating: the best meet late'))}</option><option value="mix"${board.length ? '' : ' selected'}>${E(T('Shuffled'))}</option></select></label>` +
            `<p class="fc-note">${E(T('{n} players. Nobody can join after this.', { n: t.players.length }))}</p></div>`,
        actions: [{ label: T('Cancel'), kind: 'ghost' }, { label: T('Start'), fn: (b) => {
            const cur = tournaments(L.room).find(x => x.k === t.k);                 // whoever joined meanwhile is in
            if (!cur || cur.state !== 'signup' || cur.players.length < MIN) { failed(); return false; }
            const order = b.querySelector('[data-f="by"]').value === 'mix' ? shuffled(cur.players) : byRating(cur.players, board);
            if (!H.modPost(L.lb.id, { t: 'tn-go', k: t.k, order: order.map(pk => [pk, (L.room.members.get(pk) || {}).n || '']) })) { failed(); return false; }
        } }]
    });
    H.keysInside(m.el);
}
function resultMenu(anchor, L, H, t, m) {
    const na = nm(L, H, t, m.a), nb = nm(L, H, t, m.b);
    const put = (w, l, more) => () => { if (!H.modPost(L.lb.id, Object.assign({ t: 'tn-res', k: t.k, m: m.m, w, l }, more))) failed(); };
    const items = [
        { label: T('{name} won', { name: na }), icon: 'trophy', fn: put(m.a, m.b) }, { label: T('{name} won', { name: nb }), icon: 'trophy', fn: put(m.b, m.a) }, 'sep',
        { label: T('{name} moves on without playing', { name: na }), icon: 'arrowRight', fn: put(m.a, m.b, { wo: 1 }) }, { label: T('{name} moves on without playing', { name: nb }), icon: 'arrowRight', fn: put(m.b, m.a, { wo: 1 }) }
    ];
    if (m.state !== 'open') items.push('sep', { label: T('Take the result back'), icon: 'refresh', danger: true, fn: put('', '') });
    fc.ui.menu(anchor, items, { side: 'bottom' });
}
// -> handled?
function click(act, el, L, H) {
    if (!/^tn-/.test(act || '')) return false;
    if (act === 'tn-new') { if (H.canMod(L)) newModal(L, H); return true; }
    if (act === 'tn-see') { H.show('cup'); return true; }
    const t = tournaments(L.room).find(x => x.k === el.dataset.k);
    if (!t) return true;
    const id = L.lb.id, k = t.k, pk = el.dataset.pk;
    if (act === 'tn-in' || act === 'tn-out') { if (!H.memberPost(id, { t: 'tn-in', k, on: act === 'tn-in' })) failed(); } else if (act === 'tn-play') H.challenge(id, pk, '', t.ft);
    else if (act === 'tn-fold') {
        const open = el.getAttribute('aria-expanded') === 'true';
        if (open) { openDone.delete(k); shut.add(k); } else { openDone.add(k); shut.delete(k); }
        H.redraw();
    } else if (!H.canMod(L)) return true;
    else if (act === 'tn-rm') { if (!H.modPost(id, { t: 'tn-add', k, pk, on: false })) failed(); } else if (act === 'tn-add') {
        const who = L.room.active().filter(m => t.players.indexOf(m.pk) < 0).slice(0, 30);
        if (!who.length) fc.ui.toast(T('Everyone in the lobby is in already'), { icon: 'users' });
        else fc.ui.menu(el, who.map(m => ({ label: H.nameOf(L, m.pk, m.n), icon: 'user', fn: () => { if (!H.modPost(id, { t: 'tn-add', k, pk: m.pk, on: true })) failed(); } })), { side: 'top' });
    } else if (act === 'tn-start') startModal(L, H, t);
    else if (act === 'tn-set') { const m = t.br && allMatches(t.br).find(x => x.m === el.dataset.m); if (m) resultMenu(el, L, H, t, m); } else if (act === 'tn-cancel') {
        fc.ui.confirm(T('Cancel {title}?', { title: t.name }), T('It disappears for everyone, and can’t be brought back.'), { ok: T('Cancel the tournament'), danger: true })
            .then(ok => { if (ok && !H.modPost(id, { t: 'tn-x', k })) failed(); });
    }
    return true;
}

// something changed in a lobby: write down what was decided (the organizer), say your match is ready
function tick(L, H, at) {
    const now = at || Date.now();
    listOf(L).forEach(t => {
        if (!t.br) return;
        if (t.by === L.pk && H.canMod(L) && H.loaded(L)) unsaved(t).forEach(b => H.modPost(L.lb.id, b));
        if (!L.pk || t.players.indexOf(L.pk) < 0) return;
        const m = matchOf(t.br, L.pk);
        const news = t.br.champ === L.pk ? t.k + ':won' : m && m.state === 'open' ? [t.k, m.m, m.a === L.pk ? m.b : m.a].join(':') : '';
        const seen = L.lb.tnSeen || (L.lb.tnSeen = []);
        if (!news || seen.indexOf(news) >= 0) return;
        L.lb.tnSeen = seen.concat([news]).slice(-20);
        H.save();
        if (now - (t.br.champ ? t.br.at : m.open) > EVENT_NEW) return;
        const open = [{ label: T('Open'), fn: () => H.open(L.lb.id) }];
        if (t.br.champ) fc.ui.toast(T('You won {title}!', { title: t.name }), { icon: 'trophy', kind: 'success', actions: open });
        else fc.ui.toast(T('Your match is ready: {name}', { name: nm(L, H, t, m.a === L.pk ? m.b : m.a) }), { icon: 'bracket', sub: T('{title}, first to {n}', { title: t.name, n: t.ft }), actions: open });
    });
}

const CSS = `
.tnPane h4 { margin: 20px 0 8px; color: var(--fc-muted); font: 600 var(--fc-fs-ui)/1.3 var(--fc-font); }
.tnBox { margin: 0 0 12px; padding: 14px 16px; border: 1px solid var(--fc-divider); border-radius: 10px; background: var(--fc-s2); }
.tnHd { display: flex; align-items: center; min-width: 0; }
.tnHd > * + * { margin-left: 8px; }
.tnHd > .fc-ic { flex: none; width: 20px; height: 20px; color: #f0b232; }
.tnHd .tx, .tnCard .tx { flex: 1; min-width: 0; }
.tnHd .tx b, .tnCard .tx b { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--fc-head); font: 700 var(--fc-fs-md)/1.35 var(--fc-font); }
.tnHd .tx small, .tnCard .tx small, .tnHd time { display: block; color: var(--fc-muted); font: var(--fc-fs-ui)/1.35 var(--fc-font); }
.tnHd time { flex: none; }
.tnPs { display: flex; flex-wrap: wrap; margin: 12px 0 4px; }
.tnP { display: flex; align-items: center; height: 32px; margin: 0 8px 8px 0; padding: 0 10px 0 4px; border-radius: 16px; background: var(--fc-tint-2); color: var(--fc-head); font: 600 var(--fc-fs-ui)/1 var(--fc-font); }
.tnP b { margin-left: 8px; font-weight: 600; cursor: pointer; }
.tnP button, .tnM .ed { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: 0 -6px 0 4px; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--fc-muted); cursor: pointer; }
.tnP button:hover, .tnM .ed:hover { background: var(--fc-tint-3); color: var(--fc-head); }
.tnP button .fc-ic { width: 14px; height: 14px; }
.tnFt { display: flex; align-items: center; color: var(--fc-muted); font: var(--fc-fs-ui)/1.4 var(--fc-font); }
.tnFt > span { flex: 1; min-width: 0; }
.tnFt .fc-btn { margin-left: 8px; }
.tnBr { display: flex; margin: 14px -16px 0; padding: 0 16px 6px; overflow-x: auto; }
.tnRd { flex: 1 0 200px; max-width: 280px; display: flex; flex-direction: column; }
.tnRd h5 { margin: 0 14px 4px 0; color: var(--fc-muted); font: 600 var(--fc-fs-ui)/1.3 var(--fc-font); }
.tnRd:not(:first-child) h5 { margin-left: 14px; }
.tnRd .ms { flex: 1; display: flex; flex-direction: column; }
.tnW { position: relative; flex: 1; display: flex; align-items: center; padding: 6px 14px 6px 0; }
.tnRd:not(:first-child) .tnW { padding-left: 14px; }
.tnRd:last-child .tnW { padding-right: 0; }
.tnRd:not(:last-child) .tnW::after { content: ''; position: absolute; right: 0; width: 13px; height: 50%; border-right: 1px solid var(--fc-muted); opacity: .5; }
.tnRd:not(:last-child) .tnW:nth-child(odd)::after { top: 50%; border-top: 1px solid var(--fc-muted); }
.tnRd:not(:last-child) .tnW:nth-child(even)::after { bottom: 50%; border-bottom: 1px solid var(--fc-muted); }
.tnRd:not(:first-child) .tnW::before { content: ''; position: absolute; left: 0; top: 50%; width: 14px; border-top: 1px solid var(--fc-muted); opacity: .5; }
.tnM { position: relative; box-sizing: border-box; width: 100%; min-width: 0; padding: 4px 0; border: 1px solid var(--fc-divider); border-radius: var(--fc-r2); background: var(--fc-tint-1); }
.tnM.open, .tnM.check { border-color: var(--fc-muted); }
.tnM.me.open { border-color: var(--fc-accent); }
.tnM .p { display: flex; align-items: center; height: 28px; padding: 0 10px; color: var(--fc-text); font: 500 var(--fc-fs-ui)/1 var(--fc-font); cursor: pointer; }
.tnM .p.none { color: var(--fc-muted); cursor: default; }
.tnM .p .sd { flex: none; width: 18px; color: var(--fc-muted); font-size: var(--fc-fs-sm); }
.tnM .p b { flex: 1; min-width: 0; margin-left: 8px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 500; line-height: 1.4; }
.tnM .p .sc { flex: none; margin-left: 8px; font-weight: 700; font-variant-numeric: tabular-nums; }
.tnM .p.win { color: var(--fc-head); }
.tnM .p.win b { font-weight: 700; }
.tnM .p.win .sc { color: var(--fc-success, #23a55a); }
.tnM .p.out { color: var(--fc-muted); }
.tnM .nt { padding: 2px 10px 4px; color: var(--fc-muted); font: var(--fc-fs-sm)/1.35 var(--fc-font); }
.tnM.check .nt { color: var(--fc-warning); }
.tnM .go { padding: 4px 10px 6px; }
.tnM.can { padding-right: 28px; }
.tnM .ed { position: absolute; right: 2px; top: 50%; margin: -12px 0 0; border-radius: var(--fc-r1); }
.tnCard { display: flex; align-items: center; margin: 0 0 12px; padding: 12px 16px; border: 1px solid var(--fc-divider); border-radius: 10px; background: var(--fc-s2); }
.tnCard > .fc-ic { flex: none; width: 22px; height: 22px; margin-right: 12px; color: var(--fc-accent); }
.tnCard .fc-btn { margin-left: 8px; }
`;

function start(f) {
    fc = f;
    T = fc.t;
    fc.ui.style('fcTnStyle', CSS);
    fc.own(() => fc.ui.style('fcTnStyle', null));
    return api;
}
const api = { list: (L) => listOf(L), paneHtml, homeHtml, toolsHtml, side, click, tick };

module.exports = { id: 'lobby-tournament', name: 'Lobby tournaments', start: (f) => start(f), seedPlaces, fromSets, bracket, matchOf, tournaments, unsaved, byRating, shuffled, MIN, MAX };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
