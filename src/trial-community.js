/**
 * Fightcord Community combo trials (4.1)
 *
 * Anyone makes a combo trial for 3rd Strike: pick the moves from the character's move list (or press
 * Record and do the combo in training mode), set the dummy up, and publish it. Everyone with Fightcord
 * sees it in the game hub's Trials tab and can practise it (trials.js runs it in Fightcade's training
 * mode, step by step, with the combo counter as the judge).
 *
 * Sharing: one signed nostr event per trial (kind 30552, replaceable by its d tag, so an edit replaces
 * it), on a topic only Fightcord reads. The key is made from your Fightcord ID secret, so your trials
 * stay yours on a linked PC but aren't tied to your ID or your DMs. Each event carries proof of work so
 * the list can't be flooded for free. A clear is an anonymous mark (kind 30553), counted per trial.
 * There is no server and no moderator: Hide and Hide this author are yours alone.
 */
'use strict';

const path = require('path');
const crypto = (() => { try { return require('crypto'); } catch (e) { return null; } })();

let fc = null, store = null, cfg = null;
let V = null, MV = null;
const T = (s, v) => fc ? fc.t(s, v) : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
const E = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ET = (s, v) => E(T(s, v));
const N_ = (s) => s;                      // a string to translate later (the i18n check finds it)
const moves = () => MV || (MV = (fc && fc.modules && fc.modules.get('trial-moves')) || require(path.join(__dirname, 'trial-moves.js')));
const voice = () => V || (V = require(path.join(__dirname, 'voice.js')));

const KIND = 30552;                      // a trial (parameterized replaceable: the d tag is the trial's id)
const CLEAR = 30553;                     // a clear of one trial, one per person
const POW = 16, CLEAR_POW = 12;          // leading zero bits of the id
const MAX = 8192;                        // the trial's JSON
const RELAYS = ['wss://relay.primal.net', 'wss://nostr.mom', 'wss://offchain.pub', 'wss://nos.lol', 'wss://relay.damus.io'];
const WAIT = 12000, FRESH = 10 * 60000;
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const topicOf = (name) => (crypto ? sha(name).toString('hex') : '');
// the real list, and a dev one for trying things out (tests never publish anywhere)
const TOPICS = { live: 'fightcord-trials-v1:sfiii3', dev: 'fightcord-trials-dev:sfiii3' };
const topic = () => topicOf(TOPICS[cfg && cfg.dev ? 'dev' : 'live']);
const clearTopic = () => topicOf((cfg && cfg.dev ? TOPICS.dev : TOPICS.live) + ':clears');

/* ================================================================ the trial */

const ID = /^[a-z0-9][a-z0-9-]{3,40}$/;
const STANCE = ['stand', 'crouch'], POS = ['mid', 'corner'], METER = ['none', 'full'];
const str = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// anything -> a trial everyone can trust the shape of, or null
function clean(t) {
    if (!t || typeof t !== 'object') return null;
    const M = moves();
    const id = String(t.id || '');
    if (!ID.test(id)) return null;
    const p1 = M.charName(t.p1 && t.p1.char), dummy = M.charName(t.dummy && t.dummy.char);
    if (!p1 || !dummy) return null;
    const steps = (Array.isArray(t.steps) ? t.steps : []).slice(0, 30).map((s, i) => {
        const n = s && M.canon(s.n);
        if (!n) return null;
        const o = { n, name: str(s.name, 32) || M.nameFor(p1, n, Number(t.p1.sa)) };
        if (i > 0) o.join = M.JOINS.indexOf(s.join) >= 0 ? s.join : 'link';
        if (/^[0-9a-f]{4}$/.test(s.anim || '')) o.anim = s.anim;
        return o;
    }).filter(Boolean);
    if (!steps.length) return null;
    const out = {
        v: 1, game: 'sfiii3', id, title: str(t.title, 60) || T('Combo trial'), notes: str(t.notes, 400), by: str(t.by, 24),
        p1: { char: p1, sa: [1, 2, 3].indexOf(Number(t.p1.sa)) >= 0 ? Number(t.p1.sa) : 0 },
        dummy: { char: dummy, stance: STANCE.indexOf(t.dummy.stance) >= 0 ? t.dummy.stance : 'stand', pos: POS.indexOf(t.dummy.pos) >= 0 ? t.dummy.pos : 'mid' },
        meter: METER.indexOf(t.meter) >= 0 ? t.meter : 'none',
        goal: Math.max(1, Math.min(10, Math.round(Number(t.goal) || 3))),
        steps
    };
    // the recorded inputs behind "Show me" (only while the steps are still the recorded ones)
    const R = t.demo && ((fc && fc.modules && fc.modules.get('trials')) || require(path.join(__dirname, 'trials.js')));
    if (R && R.validDemo && R.validDemo(t.demo)) out.demo = { d: t.demo.d, dist: Math.max(0, Math.min(400, Math.round(Number(t.demo.dist) || 0))) };
    return JSON.stringify(out).length <= MAX ? out : null;
}

const newId = () => 'tr-' + (crypto ? crypto.randomBytes(5).toString('hex') : Math.random().toString(16).slice(2, 12));
function blank(p1) {
    return { v: 1, game: 'sfiii3', id: newId(), title: '', notes: '', by: '', p1: { char: moves().charName(p1) || 'Ken', sa: 0 },
        dummy: { char: 'Ryu', stance: 'stand', pos: 'mid' }, meter: 'none', goal: 3, steps: [] };
}

// "Ken vs Chun-Li, crouching, in the corner"
function setupLine(t) {
    const bits = [T('{a} vs {b}', { a: t.p1.char, b: t.dummy.char })];
    if (t.p1.sa) bits.push(T('Super Art {n}', { n: ['I', 'II', 'III'][t.p1.sa - 1] }));
    if (t.dummy.stance === 'crouch') bits.push(T('crouching'));
    if (t.dummy.pos === 'corner') bits.push(T('in the corner'));
    if (t.meter === 'full') bits.push(T('full meter'));
    return bits.join(', ');
}
const stepsLine = (t) => (t.steps || []).map(s => s.name || moves().label(s.n)).join('  ›  ');

/* ================================================================ nostr */

const idOf = (ev) => sha(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content])).toString('hex');
function bitsOf(hex) {
    let n = 0;
    for (let i = 0; i < hex.length; i++) {
        const v = parseInt(hex[i], 16);
        if (v === 0) { n += 4; continue; }
        return n + (v < 2 ? 3 : v < 4 ? 2 : v < 8 ? 1 : 0);
    }
    return n;
}
const tagOf = (ev, k) => { const t = (ev.tags || []).find(x => Array.isArray(x) && x[0] === k); return t ? t[1] : null; };
const refOf = (pk, id) => KIND + ':' + pk + ':' + id;

// sign with proof of work, a slice at a time so Fightcade never stalls
async function mine(sk, kind, tags, content, pow, at) {
    const S = voice();
    const pk = S.pubkey(sk).toString('hex');
    const created = at || Math.floor(Date.now() / 1000);
    const base = crypto.randomBytes(4).readUInt32BE(0);
    for (let i = 0; ; i++) {
        const ev = { pubkey: pk, created_at: created, kind, tags: tags.concat([['nonce', String(base + i), String(pow)]]), content };
        const id = idOf(ev);
        if (bitsOf(id) >= pow) return Object.assign({ id, sig: S.sign(Buffer.from(id, 'hex'), sk, crypto.randomBytes(32)).toString('hex') }, ev);
        if (i % 4096 === 4095) await new Promise(r => setTimeout(r, 0));
    }
}

const trialEvent = (sk, t, at, pow) => mine(sk, KIND, [['d', t.id], ['t', topic()], ['c', t.p1.char]], JSON.stringify(t), pow == null ? POW : pow, at);
const deleteEvent = (sk, id) => voice().makeEvent(sk, 5, [['a', refOf(voice().pubkey(sk).toString('hex'), id)], ['t', topic()]], 'deleted');
const clearEvent = (sk, ref, at, pow) => mine(sk, CLEAR, [['d', 'clear:' + ref], ['t', clearTopic()], ['a', ref]], '', pow == null ? CLEAR_POW : pow, at);

function realEvent(ev, kind, pow) {
    return !!(ev && ev.kind === kind && typeof ev.pubkey === 'string' && /^[0-9a-f]{64}$/.test(ev.pubkey) && typeof ev.id === 'string'
        && Number.isFinite(ev.created_at) && ev.created_at < Date.now() / 1000 + 600 && Array.isArray(ev.tags)
        && idOf(ev) === ev.id && bitsOf(ev.id) >= pow && voice().checkEvent(ev));
}

// a trial event -> { trial, pk, at } (null if it isn't a good one)
function fromEvent(ev) {
    if (!realEvent(ev, KIND, POW) || tagOf(ev, 't') !== topic() || typeof ev.content !== 'string' || ev.content.length > MAX) return null;
    let t = null;
    try { t = clean(JSON.parse(ev.content)); } catch (e) { return null; }
    if (!t || tagOf(ev, 'd') !== t.id) return null;
    return { trial: t, pk: ev.pubkey, at: ev.created_at, ref: refOf(ev.pubkey, t.id) };
}

// everything the relays sent -> the newest version of each trial, deleted ones gone, with its clears
function collect(events) {
    const best = new Map(), gone = new Set(), clears = new Map();
    for (const ev of events) {
        if (!ev) continue;
        if (ev.kind === 5 && realEvent(ev, 5, 0)) {
            for (const t of ev.tags) if (t[0] === 'a' && typeof t[1] === 'string' && t[1].split(':')[1] === ev.pubkey) gone.add(t[1]);
        } else if (ev.kind === KIND) {
            const x = fromEvent(ev);
            if (x && (!best.has(x.ref) || best.get(x.ref).at < x.at)) best.set(x.ref, x);
        } else if (ev.kind === CLEAR && realEvent(ev, CLEAR, CLEAR_POW) && tagOf(ev, 't') === clearTopic()) {
            const ref = tagOf(ev, 'a');
            if (ref && tagOf(ev, 'd') === 'clear:' + ref) { if (!clears.has(ref)) clears.set(ref, new Set()); clears.get(ref).add(ev.pubkey); }
        }
    }
    return Array.from(best.values()).filter(x => !gone.has(x.ref)).map(x => Object.assign(x, { clears: clears.has(x.ref) ? clears.get(x.ref).size : 0 }));
}

// one relay: send events (if any), read the filters until it says that's all
function talk(url, W, send, filters, wait) {
    return new Promise((resolve) => {
        const got = [], oks = new Set();
        let ws, finished = false;
        const sub = 'fctr' + Math.random().toString(36).slice(2, 8);
        const finish = (ok) => {
            if (finished) return;
            finished = true; clearTimeout(timer);
            try { if (ws && ws.readyState === 1) { if (filters) ws.send(JSON.stringify(['CLOSE', sub])); ws.close(); } } catch (e) { /* gone */ }
            resolve({ url, ok, events: got, accepted: oks });
        };
        const timer = setTimeout(() => finish(got.length > 0 || oks.size > 0), wait || WAIT);
        try { ws = new W(url); } catch (e) { return finish(false); }
        ws.onopen = () => {
            try {
                for (const ev of send || []) ws.send(JSON.stringify(['EVENT', ev]));
                if (filters) ws.send(JSON.stringify(['REQ', sub].concat(filters)));
                else if (!(send || []).length) finish(true);
            } catch (e) { finish(false); }
        };
        ws.onmessage = (m) => {
            let d;
            try { d = JSON.parse(m.data); } catch (e) { return; }
            if (d[0] === 'OK' && d[2]) { oks.add(d[1]); if (!filters && oks.size >= (send || []).length) finish(true); }
            if (d[1] !== sub) return;
            if (d[0] === 'EVENT' && d[2] && got.length < 5000) got.push(d[2]);
            else if (d[0] === 'EOSE' || d[0] === 'CLOSED') finish(true);
        };
        ws.onerror = () => {};
        ws.onclose = () => finish(got.length > 0 || oks.size > 0);
    });
}

const filters = () => [{ kinds: [KIND], '#t': [topic()], limit: 500 }, { kinds: [5], '#t': [topic()], limit: 500 }, { kinds: [CLEAR], '#t': [clearTopic()], limit: 3000 }];

async function fetchAll(o) {
    const res = await Promise.all((o.relays || RELAYS).map(u => talk(u, o.WS, null, filters(), o.wait)));
    const seen = new Map();
    for (const r of res) for (const ev of r.events) if (ev && typeof ev.id === 'string' && !seen.has(ev.id)) seen.set(ev.id, ev);
    return { items: collect(Array.from(seen.values())), relays: res.filter(r => r.ok).length };
}
async function sendAll(o, evs) {
    const res = await Promise.all((o.relays || RELAYS).map(u => talk(u, o.WS, evs, null, o.wait)));
    return res.filter(r => evs.every(ev => r.accepted.has(ev.id))).length;
}

/* ================================================================ the module's state */

let WS = null;                     // the WebSocket to use (tests put a fake one here)
let list = { at: 0, items: [], relays: 0, busy: null, error: '' };
const hub = { view: 'community', q: '', sort: 'new' };

function myKey() {
    const L = fc.modules.get('lobbies');
    const k = L && L.trialKey ? L.trialKey() : null;
    if (k) return k;
    if (!/^[0-9a-f]{64}$/.test(cfg.sk || '')) { cfg.sk = crypto.randomBytes(32).toString('hex'); store.save(); }
    return Buffer.from(cfg.sk, 'hex');
}
const myPk = () => { try { return voice().pubkey(myKey()).toString('hex'); } catch (e) { return ''; } };
const myName = () => { try { return String(fc.app.me() || ''); } catch (e) { return ''; } };
const changed = () => fc.emit('trials:changed', {});

function refresh(force) {
    if (list.busy) return list.busy;
    if (!force && Date.now() - list.at < FRESH && list.items.length) return Promise.resolve(list);
    list.busy = fetchAll({ WS: WS || (typeof WebSocket !== 'undefined' ? WebSocket : null) }).then((r) => {
        list = Object.assign(list, { at: Date.now(), items: r.items, relays: r.relays, error: r.relays ? '' : T('Couldn’t reach the trial list. Check your connection and try again') });
    }).catch((e) => { list.error = e.message; }).then(() => { list.busy = null; changed(); return list; });
    changed();
    return list.busy;
}

const mine$ = () => cfg.mine || (cfg.mine = []);
const findMine = (id) => mine$().find(t => t.id === id) || null;
function saveMine(t) {
    const all = mine$(), i = all.findIndex(x => x.id === t.id);
    const keep = Object.assign({}, t, { savedAt: Date.now() });
    if (i >= 0) all[i] = Object.assign({}, all[i], keep); else all.unshift(keep);
    store.save();
    changed();
}

async function publish(t0) {
    const t = clean(Object.assign({}, t0, { by: myName() }));
    if (!t) { fc.ui.toast(T('This trial isn’t finished: it needs both characters and at least one step'), { icon: 'warn' }); return false; }
    fc.ui.toast(T('Publishing your trial…'), { icon: 'globe', ms: 4000 });
    try {
        const ev = await trialEvent(myKey(), t);
        const n = await sendAll({ WS: WS || WebSocket }, [ev]);
        if (!n) { fc.ui.toast(T('No trial server took it. Try again in a minute'), { icon: 'warn' }); return false; }
        saveMine(Object.assign({}, t, { publishedAt: Date.now() }));
        list.items = list.items.filter(x => x.ref !== refOf(ev.pubkey, t.id)).concat([{ trial: t, pk: ev.pubkey, at: ev.created_at, ref: refOf(ev.pubkey, t.id), clears: 0 }]);
        fc.ui.toast(T('Published: {title}', { title: t.title }), { icon: 'check', sub: T('It’s in the Community list now') });
        changed();
        return true;
    } catch (e) {
        fc.log.error('trial publish', e);
        fc.ui.toast(T('Couldn’t publish the trial'), { icon: 'warn', sub: e.message });
        return false;
    }
}

async function unpublish(id) {
    try {
        const n = await sendAll({ WS: WS || WebSocket }, [deleteEvent(myKey(), id)]);
        const t = findMine(id);
        if (t) { delete t.publishedAt; store.save(); }
        list.items = list.items.filter(x => x.ref !== refOf(myPk(), id));
        fc.ui.toast(n ? T('Taken out of the Community list') : T('No trial server answered. Try again in a minute'), { icon: n ? 'check' : 'warn' });
        changed();
    } catch (e) { fc.ui.toast(T('Couldn’t take it out'), { icon: 'warn', sub: e.message }); }
}

// you cleared someone's trial: count it (anonymously, once), when you share that you're online
async function countClear(ref) {
    const p = fc.modules.get('presence');
    if (!ref || (cfg.cleared || {})[ref] || !(p && p.visible && p.visible())) return;
    try {
        const L = fc.modules.get('lobbies');
        const sk = (L && L.countKey && L.countKey()) || myKey();
        const ev = await clearEvent(sk, ref, null);
        if (await sendAll({ WS: WS || WebSocket }, [ev])) { (cfg.cleared || (cfg.cleared = {}))[ref] = Date.now(); store.save(); }
    } catch (e) { fc.log('clear not counted', e.message); }
}

/* ================================================================ the Trials tab (game hub) */

const isGame = (rom) => /^sfiii3/i.test(String(rom || ''));
const hiddenSet = () => new Set(cfg.hidden || []);
const hiddenBy = () => new Set(cfg.hiddenAuthors || []);
const tr = () => fc.modules.get('trials');
// the id a community trial's results are kept under on this PC
function runId(x) {
    if (!x.ref) return x.trial.id;
    if (crypto) return 'c-' + crypto.createHash('sha1').update(x.ref).digest('hex').slice(0, 16);
    let h = 0;
    for (let i = 0; i < x.ref.length; i++) h = (h * 31 + x.ref.charCodeAt(i)) >>> 0;
    return 'c-' + h.toString(16);
}

function rowsFor() {
    const q = hub.q.trim().toLowerCase();
    const hit = (t) => !q || [t.title, t.p1.char, t.dummy.char, t.by, stepsLine(t)].join(' ').toLowerCase().indexOf(q) >= 0;
    if (hub.view === 'mine') return mine$().map(t => ({ trial: t, mine: true })).filter(x => hit(x.trial));
    const me = myPk(), hid = hiddenSet(), hidBy = hiddenBy();
    const rows = list.items.filter(x => x.pk !== me && !hid.has(x.ref) && !hidBy.has(x.pk) && hit(x.trial));
    rows.sort(hub.sort === 'clears' ? (a, b) => b.clears - a.clears || b.at - a.at : (a, b) => b.at - a.at);
    return rows;
}

function cardHtml(x, i) {
    const t = x.trial, res = tr() && tr().result ? tr().result(runId(x)) : null;
    const best = res && res.passed ? `<span class="tcMark ok">${fc.ui.ic('trophy')}${ET('Cleared')}</span>`
        : res && res.best ? `<span class="tcMark">${ET('Best {n} of {g}', { n: res.best, g: t.goal })}</span>` : '';
    const meta = [x.mine ? (t.publishedAt ? T('Published') : T('Draft')) : (t.by ? T('by {name}', { name: t.by }) : ''),
        !x.mine && x.clears ? T('{n} cleared it', { n: x.clears }) : '', T('{n} clean in a row', { n: t.goal })].filter(Boolean);
    const acts = (x.mine ? fc.ui.btn('Edit', { kind: 'sec', size: 'sm', icon: 'edit', attrs: `data-tc="edit" data-i="${i}"` }) : '') +
        fc.ui.btn('Show me', { kind: 'sec', size: 'sm', icon: 'eye', attrs: `data-tc="show" data-i="${i}"`, title: 'Watch the combo once, then do it yourself' }) +
        fc.ui.btn('Practice', { size: 'sm', icon: 'play', attrs: `data-tc="play" data-i="${i}"` }) +
        fc.ui.btn('', { kind: 'ghost', size: 'sm', icon: 'more', title: 'More', attrs: `data-tc="more" data-i="${i}"` });
    return `<div class="tcCard" data-i="${i}"><div class="tcMain"><div class="tcTop"><b class="tcTitle">${E(t.title || T('Untitled trial'))}</b>${best}</div>` +
        `<div class="tcSetup">${E(setupLine(t))}</div><div class="tcSteps">${E(stepsLine(t)) || ET('No steps yet')}</div>` +
        `<div class="tcMeta">${meta.map(E).join('<i></i>')}</div></div><div class="tcActs">${acts}</div></div>`;
}

let shown = [];
function hubHtml(rom) {
    if (!isGame(rom)) return fc.ui.empty({ icon: 'target', title: 'Combo trials are for 3rd Strike for now', sub: 'Open a 3rd Strike channel to make, share and practise combo trials.' });
    if (hub.view === 'community') refresh(false);
    const seg = [['community', T('Community')], ['mine', T('Mine')], ['built', T('Built-in')]]
        .map(([k, l]) => `<span data-tc="view" data-v="${k}" class="${hub.view === k ? 'on' : ''}">${E(l)}</span>`).join('');
    const sort = hub.view === 'community' ? `<span class="ghSeg">${[['new', T('Newest')], ['clears', T('Most cleared')]]
        .map(([k, l]) => `<span data-tc="sort" data-v="${k}" class="${hub.sort === k ? 'on' : ''}">${E(l)}</span>`).join('')}</span>` : '';
    const bar = `<div class="ghBar"><span class="ghSeg">${seg}</span><input class="fc-input ghSearch tcSearch" placeholder="${ET('Find a trial…')}" value="${E(hub.q)}">` +
        `${sort}<span class="fc-grow"></span>${fc.ui.btn('New trial', { icon: 'plus', attrs: 'data-tc="new"' })}</div>`;
    if (hub.view === 'built') {
        const t = tr(), items = t && t.list ? t.list() : [];
        shown = [];
        return bar + `<div class="tcList">${items.map(b => `<div class="tcCard"><div class="tcMain"><div class="tcTop"><b class="tcTitle">${ET(b.title)}</b></div>` +
            `<div class="tcSetup">${ET(b.hint)}</div><div class="tcMeta">${ET('Matchup trial: vs {char}', { char: b.opp })}<i></i>${ET('{n} in a row', { n: b.goal })}</div></div>` +
            `<div class="tcActs">${fc.ui.btn('Practice', { size: 'sm', icon: 'play', attrs: `data-tc="builtin" data-id="${E(b.id)}"` })}</div></div>`).join('')}</div>`;
    }
    shown = rowsFor();
    if (!shown.length) {
        if (hub.view === 'mine') return bar + fc.ui.empty({ icon: 'target', title: hub.q ? 'No trial matches that' : 'You haven’t made a trial yet',
            sub: 'Press New trial: pick the moves, or record the combo in training mode.' });
        if (list.busy && !list.items.length) return bar + fc.ui.skeleton(4, 92);
        if (list.error) return bar + fc.ui.empty({ icon: 'warn', title: 'The trial list didn’t load', sub: list.error });
        return bar + fc.ui.empty({ icon: 'target', title: hub.q ? 'No trial matches that' : 'No community trials yet',
            sub: 'Be the first: press New trial and publish one.' });
    }
    return bar + `<div class="tcList">${shown.map(cardHtml).join('')}</div>`;
}

const rowAt = (el) => shown[Number(el.dataset.i)] || null;

function hubClick(e, rerender) {
    const b = e.target.closest('[data-tc]');
    if (!b) return false;
    const a = b.dataset.tc;
    if (a === 'view') { hub.view = b.dataset.v; rerender(); }
    else if (a === 'sort') { hub.sort = b.dataset.v; rerender(); }
    else if (a === 'new') openEditor(null);
    else if (a === 'builtin') { const t = tr(); if (t) t.start(b.dataset.id, 'sfiii3nr1'); }
    else if (a === 'edit') { const x = rowAt(b); if (x) openEditor(x.trial); }
    else if (a === 'play') { const x = rowAt(b); if (x) practise(x); }
    else if (a === 'show') { const x = rowAt(b); if (x) practise(x, 1); }
    else if (a === 'more') { const x = rowAt(b); if (x) moreMenu(b, x, rerender); }
    return true;
}
function hubInput(e, rerender) {
    if (!e.target.classList.contains('tcSearch')) return false;
    hub.q = e.target.value;
    rerender();
    return true;
}

function practise(x, show) {
    const t = tr();
    if (!t || !t.startCombo) return;
    t.startCombo(Object.assign({}, x.trial, { id: runId(x) }), { rom: 'sfiii3nr1', show: show || 0 });
    if (x.ref) cfg.playing = { id: runId(x), ref: x.ref };
}

function moreMenu(anchor, x, rerender) {
    const items = [];
    if (x.mine) {
        items.push({ label: T('Duplicate'), icon: 'copy', fn: () => { saveMine(Object.assign({}, x.trial, { id: newId(), title: T('{title} (copy)', { title: x.trial.title }), publishedAt: 0 })); } });
        if (x.trial.publishedAt) items.push({ label: T('Take out of Community'), icon: 'close', fn: () => unpublish(x.trial.id) });
        items.push({ label: T('Delete'), icon: 'trash', danger: true, fn: () => fc.ui.confirm(T('Delete this trial?'), x.trial.publishedAt
            ? T('It’s also taken out of the Community list.') : T('It’s only on this PC, so it’s gone for good.'), { ok: T('Delete'), danger: true }).then((ok) => {
            if (!ok) return;
            if (x.trial.publishedAt) unpublish(x.trial.id);
            cfg.mine = mine$().filter(t => t.id !== x.trial.id); store.save(); changed();
        }) });
    } else {
        items.push({ label: T('Make my own copy'), icon: 'copy', fn: () => { saveMine(Object.assign({}, x.trial, { id: newId(), by: '', publishedAt: 0 })); hub.view = 'mine'; rerender(); } });
        items.push({ label: T('Hide this trial'), icon: 'eyeOff', fn: () => { (cfg.hidden || (cfg.hidden = [])).push(x.ref); store.save(); rerender(); } });
        items.push({ label: T('Hide everything by {name}', { name: x.trial.by || T('this author') }), icon: 'ban', fn: () => { (cfg.hiddenAuthors || (cfg.hiddenAuthors = [])).push(x.pk); store.save(); rerender(); } });
    }
    fc.ui.menu(anchor, items);
}

/* ================================================================ the editor */

let ed = null;                     // { t, page, tab, custom: { m, b, air } }
const PICK_TABS = [['normals', N_('Normals')], ['specials', N_('Specials')], ['supers', N_('Super Arts')], ['system', N_('Movement')], ['custom', N_('Custom')]];
// the Custom tab's motions, drawn as icons; the label is the button's tooltip
const MOTIONS = [['', N_('No motion')], ['6', N_('Forward')], ['3', N_('Down-forward')], ['2', N_('Down')], ['1', N_('Down-back')], ['4', N_('Back')],
    ['7', N_('Up-back')], ['8', N_('Up')], ['9', N_('Up-forward')], ['236', N_('Quarter circle forward')], ['214', N_('Quarter circle back')],
    ['623', N_('Dragon punch motion')], ['421', N_('Reverse dragon punch motion')], ['41236', N_('Half circle forward')], ['63214', N_('Half circle back')],
    ['236236', N_('Two quarter circles forward')], ['214214', N_('Two quarter circles back')], ['360', N_('Full circle')], ['720', N_('Two full circles')],
    ['[4]6', N_('Charge back, then forward')], ['[2]8', N_('Charge down, then up')], ['222', N_('Down, down, down')]];

function openEditor(t) {
    if (ed && ed.page) ed.page.close();
    const draft = t ? JSON.parse(JSON.stringify(t)) : blank((cfg.lastP1) || 'Ken');
    ed = { t: draft, tab: 'normals', custom: { m: '236', b: 'HP', air: false }, page: null, dirty: !t };
    ed.page = fc.ui.page('trial-editor', {
        title: t ? T('Edit trial') : T('New trial'), icon: 'target', cls: 'tcEdPage',
        tools: fc.ui.btn('Record', { kind: 'sec', icon: 'live', attrs: 'data-ed="record"', title: 'Do the combo in training mode: the steps fill themselves in' }) +
            fc.ui.btn('Test', { kind: 'sec', icon: 'play', attrs: 'data-ed="test"' }) +
            fc.ui.btn('Save', { kind: 'sec', icon: 'check', attrs: 'data-ed="save"' }) +
            fc.ui.btn(t && t.publishedAt ? 'Update' : 'Publish', { icon: 'globe', attrs: 'data-ed="publish"' }),
        onClose: () => { if (ed && ed.dirty && ed.t.steps.length) saveMine(ed.t); ed = null; }
    });
    ed.page.el.id = 'tcEd';
    ed.page.el.addEventListener('click', edClick);
    ed.page.el.addEventListener('input', edInput);
    ed.page.el.addEventListener('change', edInput);
    ed.page.el.addEventListener('keydown', (e) => e.stopPropagation());
    edRender();
}

const opt = (v, l, on) => `<option value="${E(v)}"${on ? ' selected' : ''}>${E(l)}</option>`;
const segHtml = (field, items, cur) => `<span class="ghSeg tcSeg">${items.map(([v, l]) => `<span data-ed="set" data-f="${field}" data-v="${E(v)}" class="${String(cur) === String(v) ? 'on' : ''}">${ET(l)}</span>`).join('')}</span>`;

function setupHtml(t) {
    const M = moves(), chars = M.chars();
    const charSel = (f, cur) => `<select class="fc-input" data-ed-f="${f}">${chars.map(c => opt(c.name, c.name, c.name === cur)).join('')}</select>`;
    return `<div class="tcCol tcSetupCol"><h4>${ET('Setup')}</h4>` +
        `<label>${ET('Title')}<input class="fc-input" data-ed-f="title" maxlength="60" placeholder="${ET('Ken: cr.MK into Shippu')}" value="${E(t.title)}"></label>` +
        `<label>${ET('Notes')}<textarea class="fc-input" data-ed-f="notes" maxlength="400" rows="3" placeholder="${ET('Timing tips, where it works…')}">${E(t.notes)}</textarea></label>` +
        `<label>${ET('You play')}${charSel('p1', t.p1.char)}</label>` +
        `<label>${ET('Super Art')}${segHtml('sa', [[0, N_('Any')], [1, 'I'], [2, 'II'], [3, 'III']], t.p1.sa)}</label>` +
        `<label>${ET('Dummy')}${charSel('dummy', t.dummy.char)}</label>` +
        `<label>${ET('The dummy')}${segHtml('stance', [['stand', N_('Stands')], ['crouch', N_('Crouches')]], t.dummy.stance)}</label>` +
        `<label>${ET('Where')}${segHtml('pos', [['mid', N_('Midscreen')], ['corner', N_('Corner')]], t.dummy.pos)}</label>` +
        `<label>${ET('Your meter')}${segHtml('meter', [['none', N_('As it is')], ['full', N_('Full')]], t.meter)}</label>` +
        `<label>${ET('To clear it')}<select class="fc-input" data-ed-f="goal">${[1, 2, 3, 5, 10].map(n => opt(n, T('{n} clean in a row', { n }), n === t.goal)).join('')}</select></label></div>`;
}

function stepsHtml(t) {
    const M = moves();
    const rows = t.steps.map((s, i) => {
        const join = i ? `<select class="fc-input tcJoin" data-ed-join="${i}">${M.JOINS.map(j => opt(j, T(JOIN_LABEL[j]), (s.join || 'link') === j)).join('')}</select>` : '';
        return `${join}<div class="tcStep"><span class="no">${i + 1}</span><span class="nm">${E(s.name || M.label(s.n))}</span>${M.inputHtml(s.n)}` +
            (s.anim ? `<span class="rec" title="${ET('Recorded: the trial also checks the move that came out')}">${fc.ui.ic('live')}</span>` : '') +
            fc.ui.btn('', { kind: 'ghost', size: 'sm', icon: 'chevronDown', cls: 'tcUp', title: 'Move up', attrs: `data-ed="up" data-i="${i}"`, disabled: !i }) +
            fc.ui.btn('', { kind: 'ghost', size: 'sm', icon: 'chevronDown', title: 'Move down', attrs: `data-ed="down" data-i="${i}"`, disabled: i === t.steps.length - 1 }) +
            fc.ui.btn('', { kind: 'ghost', size: 'sm', icon: 'close', title: 'Remove', attrs: `data-ed="rm" data-i="${i}"` }) + '</div>';
    }).join('');
    return `<div class="tcCol tcStepsCol"><h4>${ET('The combo')}<span class="fc-grow"></span>${t.steps.length ? `<span class="tcCount">${ET('{n} steps', { n: t.steps.length })}</span>` : ''}</h4>` +
        (rows || `<div class="tcNone">${fc.ui.ic('target')}<b>${ET('No steps yet')}</b><span>${ET('Pick moves on the right, or press Record and do the combo once in training mode.')}</span></div>`) + '</div>';
}
const JOIN_LABEL = { link: N_('then (link)'), cancel: N_('cancel into'), chain: N_('chain into'), super: N_('super cancel into'), target: N_('target combo into') };

function pickHtml(t) {
    const M = moves(), m = M.movesOf(t.p1.char);
    const tabs = `<div class="tcPickTabs">${PICK_TABS.map(([k, l]) => `<span data-ed="tab" data-v="${k}" class="${ed.tab === k ? 'on' : ''}">${ET(l)}</span>`).join('')}</div>`;
    const add = (n, label, title) => `<button type="button" class="tcAdd" data-ed="add" data-n="${E(n)}"${title ? ` title="${E(title)}"` : ''}>${E(label)}</button>`;
    let body = '';
    if (ed.tab === 'normals') {
        body = M.STANCES.map(([pre, l]) => `<div class="tcPad"><span class="st">${E(l)}</span>${M.BUTTONS.map(b => add(pre + b, b, l + b)).join('')}</div>`).join('') +
            (m.command.length ? `<div class="tcSub">${ET('Command normals')}</div>` + m.command.map(c => `<div class="tcMove">${add(c[1], c[0])}${M.inputHtml(c[1])}</div>`).join('') : '');
    } else if (ed.tab === 'specials') {
        body = (m.special.concat(m.other)).map(sp => {
            const p = M.parse(sp[1]), kinds = p && /^(P|K)$/.test(p.btn) ? [p.btn === 'P' ? ['LP', 'MP', 'HP'] : ['LK', 'MK', 'HK']][0] : null;
            const strengths = kinds ? kinds.map(b => add(M.format(Object.assign({}, p, { btn: b })), b, sp[0] + ' ' + b)).join('') +
                (sp[2] ? add(M.format(Object.assign({}, p, { btn: p.btn + p.btn })), 'EX', sp[0] + ' EX') : '') : add(sp[1], T('Add'), sp[0]);
            return `<div class="tcMove"><span class="nm">${E(sp[0])}</span>${M.inputHtml(sp[1])}<span class="fc-grow"></span>${strengths}</div>`;
        }).join('') || `<div class="tcNone small">${ET('No specials listed for {char}: use Custom.', { char: t.p1.char })}</div>`;
    } else if (ed.tab === 'supers') {
        body = m.super.map((sp, i) => `<div class="tcMove${t.p1.sa && t.p1.sa !== i + 1 ? ' off' : ''}"><span class="sa">${['I', 'II', 'III'][i]}</span><span class="nm">${E(sp[0])}</span>` +
            `${M.inputHtml(sp[1])}<span class="fc-grow"></span>${add(sp[1], T('Add'), sp[0])}</div>`).join('') +
            `<div class="tcHint">${ET('A Super Art needs meter: set Your meter to Full. The trial picks the Super Art set under Setup for you.')}</div>`;
    } else if (ed.tab === 'system') {
        body = M.SYSTEM.map(sp => `<div class="tcMove"><span class="nm">${ET(sp[0])}</span>${M.inputHtml(sp[1])}<span class="fc-grow"></span>${add(sp[1], T('Add'), sp[0])}</div>`).join('');
    } else {
        const c = ed.custom;
        const n = M.format({ pre: c.air ? 'j.' : '', motion: c.m, btn: c.b });
        body = `<div class="tcCustom"><div class="tcLbl">${ET('Motion')}</div><div class="tcMots">${MOTIONS.map(([x, l]) =>
            `<button type="button" class="tcMot${x === c.m ? ' on' : ''}" data-ed="cm" data-v="${E(x)}" title="${ET(l)}" aria-label="${ET(l)}">${x ? M.motionHtml(x) : ET('None')}</button>`).join('')}</div>` +
            `<label>${ET('Button')}<select class="fc-input" data-ed-c="b">${['LP', 'MP', 'HP', 'LK', 'MK', 'HK', 'P', 'K', 'PP', 'KK', 'PPP', 'KKK'].map(x => opt(x, x, x === c.b)).join('')}</select></label>` +
            `<label class="tcCheck"><input type="checkbox" data-ed-c="air"${c.air ? ' checked' : ''}>${ET('In the air')}</label>` +
            `<div class="tcMove">${M.inputHtml(n)}<span class="nm">${E(M.nameFor(t.p1.char, n, t.p1.sa))}</span><span class="fc-grow"></span>${add(n, T('Add'))}</div></div>` +
            `<div class="tcHint">${ET('Arrows face right, toward the dummy. A ringed arrow means hold it first (a charge).')}</div>`;
    }
    return `<div class="tcCol tcPickCol"><h4>${ET('{char}’s moves', { char: t.p1.char })}</h4>${tabs}<div class="tcPickBody">${body}</div></div>`;
}

function edRender() {
    if (!ed || !ed.page) return;
    const t = ed.t;
    fc.ui.setHtml(ed.page.body, `<div class="tcEd">${setupHtml(t)}${stepsHtml(t)}${pickHtml(t)}</div>`);
}

function touch() { ed.dirty = true; edRender(); }

function edClick(e) {
    if (!ed) return;
    const b = e.target.closest('[data-ed]');
    if (!b || b.disabled) return;
    const a = b.dataset.ed, t = ed.t, i = Number(b.dataset.i);
    const M = moves();
    // changing which moves are in it makes the recorded inputs ("Show me") stale
    if (a === 'add' || a === 'rm' || a === 'up' || a === 'down') delete t.demo;
    if (a === 'add') { t.steps.push({ n: M.canon(b.dataset.n), name: M.nameFor(t.p1.char, b.dataset.n, t.p1.sa), join: t.steps.length ? 'link' : undefined }); touch(); }
    else if (a === 'rm') { t.steps.splice(i, 1); if (t.steps[0]) delete t.steps[0].join; touch(); }
    else if (a === 'up' || a === 'down') {
        const j = a === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= t.steps.length) return;
        const x = t.steps[i]; t.steps[i] = t.steps[j]; t.steps[j] = x;
        delete t.steps[0].join; t.steps.forEach((s, k) => { if (k && !s.join) s.join = 'link'; });
        touch();
    }
    else if (a === 'tab') { ed.tab = b.dataset.v; edRender(); }
    else if (a === 'cm') { ed.custom.m = b.dataset.v; edRender(); }
    else if (a === 'set') {
        const f = b.dataset.f, v = b.dataset.v;
        if (f === 'sa') { t.p1.sa = Number(v); t.steps.forEach(s => { if (!s.anim) s.name = M.nameFor(t.p1.char, s.n, t.p1.sa); }); } else if (f === 'stance') t.dummy.stance = v; else if (f === 'pos') t.dummy.pos = v; else if (f === 'meter') t.meter = v;
        touch();
    }
    else if (a === 'save') { saveMine(t); ed.dirty = false; fc.ui.toast(T('Saved in Mine'), { icon: 'check' }); }
    else if (a === 'test') { if (t.steps.length) { saveMine(t); ed.dirty = false; } const r = tr(); if (r) r.startCombo(t, { rom: 'sfiii3nr1' }); }
    else if (a === 'record') { const r = tr(); if (r) r.startCombo(Object.assign({}, t, { id: 'draft' }), { mode: 'record', rom: 'sfiii3nr1' }); }
    else if (a === 'publish') {
        if (!clean(t)) { fc.ui.toast(T('Add at least one step first'), { icon: 'info' }); return; }
        const name = myName();
        fc.ui.confirm(T('Publish to Community?'), T('Everyone with Fightcord can see and practise it. Your Fightcade name ({name}) is shown with it. You can take it out again any time.', { name: name || T('none') }),
            { ok: T('Publish') }).then((ok) => { if (ok) { saveMine(t); ed.dirty = false; publish(t); } });
    }
}

function edInput(e) {
    if (!ed) return;
    const el = e.target, t = ed.t, M = moves();
    const f = el.dataset.edF, c = el.dataset.edC, j = el.dataset.edJoin;
    if (f === 'title') { t.title = el.value; ed.dirty = true; return; }
    if (f === 'notes') { t.notes = el.value; ed.dirty = true; return; }
    if (e.type !== 'change') return;
    if (f === 'p1') { t.p1.char = el.value; cfg.lastP1 = el.value; store.save(); t.steps.forEach(s => { if (!s.anim) s.name = M.nameFor(t.p1.char, s.n, t.p1.sa); }); }
    else if (f === 'dummy') t.dummy.char = el.value;
    else if (f === 'goal') t.goal = Number(el.value) || 3;
    else if (j != null) { const s = t.steps[Number(j)]; if (s) s.join = el.value; }
    else if (c === 'b') ed.custom.b = el.value;
    else if (c === 'air') ed.custom.air = el.checked;
    else return;
    touch();
}

// a recording came back from training mode: its steps go into the editor
function onRecorded(d) {
    if (!d || !d.steps || !d.steps.length) return;
    if (!ed) openEditor(null);
    const apply = () => {
        const t = ed.t;
        if (d.p1) t.p1.char = d.p1;
        if (d.sa >= 1 && d.sa <= 3) t.p1.sa = d.sa;
        t.steps = d.steps.map((s, i) => Object.assign({ n: s.n, name: s.name, anim: s.anim || undefined }, i ? { join: 'link' } : {}));
        if (d.demo) t.demo = d.demo; else delete t.demo;
        if (!t.title) t.title = T('{char}: {n}-step combo', { char: t.p1.char, n: t.steps.length });
        touch();
    };
    if (ed.t.steps.length && !ed.recordOk) {
        fc.ui.confirm(T('Use the recorded combo?'), T('It replaces the {n} steps you have now.', { n: ed.t.steps.length }), { ok: T('Replace') })
            .then((ok) => { if (ok) { ed.recordOk = true; apply(); } });
    } else apply();
}

/* ================================================================ style */

const CSS = `
#ghHub .tcList { display: flex; flex-direction: column; }
#ghHub .tcCard { display: flex; align-items: center; padding: 12px 14px; border-radius: var(--fc-r2); background: var(--fc-tint-1); }
#ghHub .tcCard + .tcCard { margin-top: 8px; }
#ghHub .tcMain { flex: 1; min-width: 0; }
#ghHub .tcTop { display: flex; align-items: center; }
#ghHub .tcTitle { font-size: 15px; color: var(--fc-text-strong, var(--fc-text)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#ghHub .tcMark { margin-left: 10px; font-size: var(--fc-fs-xs); font-weight: 700; color: var(--fc-muted); white-space: nowrap; }
#ghHub .tcMark.ok { color: var(--fc-success, #3ba55d); }
#ghHub .tcMark .fc-ic { margin-right: 4px; }
#ghHub .tcSetup { margin-top: 2px; font-size: var(--fc-fs-ui); color: var(--fc-muted); }
#ghHub .tcSteps { margin-top: 6px; font: 600 13px/1.35 var(--fc-font); color: var(--fc-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#ghHub .tcMeta { margin-top: 6px; font-size: var(--fc-fs-xs); color: var(--fc-muted); }
#ghHub .tcMeta i { display: inline-block; width: 1px; height: 10px; margin: 0 8px; vertical-align: -1px; background: var(--fc-tint-2, rgba(255,255,255,.15)); }
#ghHub .tcActs { display: flex; align-items: center; margin-left: 14px; }
#ghHub .tcActs > * + * { margin-left: 6px; }
#ghHub .tcSearch { width: 200px; }
html.l4 #ghHub .tcCard { border-radius: 3px; border-left: 3px solid var(--fc-accent); }
html.l4 #ghHub .tcTitle { font: 400 18px/1.1 var(--l4-display); letter-spacing: .02em; }

#tcEd .tcEd { display: grid; grid-template-columns: 250px 1fr 330px; align-items: start; max-width: 1180px; margin: 0 auto; }
#tcEd .tcCol { padding: 14px; border-radius: var(--fc-r2); background: var(--fc-tint-1); min-height: 200px; }
#tcEd .tcCol + .tcCol { margin-left: 12px; }
#tcEd h4 { display: flex; align-items: center; margin: 0 0 12px; font: 700 var(--fc-fs-ui)/1.2 var(--fc-font); color: var(--fc-text-strong, var(--fc-text)); }
#tcEd label { display: block; margin-bottom: 12px; font-size: var(--fc-fs-xs); font-weight: 700; color: var(--fc-muted); }
#tcEd label > .fc-input, #tcEd label > .ghSeg { display: flex; width: 100%; margin-top: 5px; box-sizing: border-box; }
#tcEd textarea.fc-input { display: block; resize: vertical; min-height: 54px; font: 400 var(--fc-fs-ui)/1.4 var(--fc-font); }
#tcEd .ghSeg { display: inline-flex; border-radius: var(--fc-r2); overflow: hidden; background: var(--fc-btn); }
#tcEd .ghSeg span { flex: 1; text-align: center; padding: 0 8px; line-height: 28px; font-size: var(--fc-fs-ui); font-weight: 600; cursor: pointer; color: var(--fc-text); }
#tcEd .ghSeg span.on { background: var(--fc-accent); color: var(--fc-on-accent, #fff); }
#tcEd .tcCount { font-size: var(--fc-fs-xs); color: var(--fc-muted); font-weight: 600; }
#tcEd .tcStep { display: flex; align-items: center; min-height: 40px; padding: 0 6px 0 10px; border-radius: var(--fc-r2); background: var(--fc-bg-2, rgba(0,0,0,.18)); }
#tcEd .tcStep .no { width: 22px; font-weight: 800; color: var(--fc-accent); font-variant-numeric: tabular-nums; }
#tcEd .tcStep .nm { flex: 1; min-width: 0; font-weight: 600; color: var(--fc-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#tcEd .tcIn { display: inline-flex; align-items: center; flex: none; white-space: nowrap; }
#tcEd .tcStep .tcIn { margin: 0 8px; }
#tcEd .tcMove .tcIn { margin-right: 8px; }
#tcEd .tcMo { display: inline-flex; align-items: center; margin-right: 2px; }
#tcEd .tcIco { width: 24px; height: 24px; flex: none; fill: none; stroke: var(--fc-text); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
#tcEd .tcIco .hd { fill: var(--fc-text); stroke: none; }
#tcEd .tcIco .hold { stroke: var(--fc-accent); stroke-width: 1.6; stroke-dasharray: 2.4 2.2; }
#tcEd .tcPre { margin-right: 3px; font-size: var(--fc-fs-ui); font-weight: 600; color: var(--fc-muted); }
#tcEd .tcBt { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 22px; padding: 0 4px; margin-left: 2px;
    border-radius: 11px; font: 800 10px/1 var(--fc-font, inherit); letter-spacing: .02em; color: #10131a; background: #c9ced8; }
#tcEd .tcBt.l { background: #7cc4ff; }
#tcEd .tcBt.m { background: #ffd35c; }
#tcEd .tcBt.h { background: #ff7a6b; }
#tcEd .tcBt.ex { background: var(--fc-accent); }
#tcEd .tcPl { margin: 0 2px; font-style: normal; font-weight: 700; color: var(--fc-muted); }
#tcEd .tcLbl { margin-bottom: 6px; font-size: var(--fc-fs-sm, 12px); font-weight: 600; color: var(--fc-muted); }
#tcEd .tcMots { display: flex; flex-wrap: wrap; margin: 0 -2px 12px; }
#tcEd .tcMot { display: inline-flex; align-items: center; justify-content: center; min-width: 40px; height: 34px; margin: 2px; padding: 0 6px;
    border: 0; border-radius: 5px; cursor: pointer; background: var(--fc-tint-1); color: var(--fc-text); font-size: var(--fc-fs-sm, 12px); font-weight: 600; }
#tcEd .tcMot:hover { background: var(--fc-tint-2, rgba(255,255,255,.12)); }
#tcEd .tcMot.on { background: var(--fc-accent); color: var(--fc-on-accent, #fff); }
#tcEd .tcMot.on .tcIco { stroke: var(--fc-on-accent, #fff); }
#tcEd .tcMot.on .tcIco .hd { fill: var(--fc-on-accent, #fff); }
html.fc-keys #tcEd .tcMot:focus { outline: 2px solid var(--fc-accent); outline-offset: 1px; }
html.l4 #tcEd .tcMot { border-radius: 2px; }
#tcEd .tcUp .fc-ic { transform: rotate(180deg); }
#tcEd .tcStep .rec { display: inline-flex; color: var(--fc-danger, #ed4245); margin-right: 4px; }
#tcEd .tcJoin { display: block; width: auto; height: 24px; margin: 4px 0 4px 32px; padding: 0 6px; font-size: var(--fc-fs-xs); }
#tcEd .tcNone { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 34px 20px; color: var(--fc-muted); font-size: var(--fc-fs-ui); line-height: 1.45; }
#tcEd .tcNone .fc-ic { width: 28px; height: 28px; margin-bottom: 10px; opacity: .6; }
#tcEd .tcNone b { color: var(--fc-text); margin-bottom: 4px; }
#tcEd .tcNone.small { padding: 16px 8px; }
#tcEd .tcPickTabs { display: flex; flex-wrap: wrap; margin: -4px 0 10px; }
#tcEd .tcPickTabs span { padding: 0 9px; margin: 4px 4px 0 0; line-height: 26px; border-radius: 5px; font-size: var(--fc-fs-xs); font-weight: 700; cursor: pointer; color: var(--fc-muted); background: var(--fc-btn); }
#tcEd .tcPickTabs span.on { color: var(--fc-on-accent, #fff); background: var(--fc-accent); }
#tcEd .tcPickBody { max-height: calc(100vh - 230px); overflow-y: auto; }
#tcEd .tcPad { display: flex; align-items: center; margin-bottom: 6px; }
#tcEd .tcPad .st { width: 38px; font-size: var(--fc-fs-xs); font-weight: 700; color: var(--fc-muted); }
#tcEd .tcAdd { min-width: 34px; height: 28px; padding: 0 7px; margin-left: 4px; border: 0; border-radius: 5px; cursor: pointer;
    font: 700 12px/28px var(--fc-font); color: var(--fc-text); background: var(--fc-btn); }
#tcEd .tcAdd:hover { background: var(--fc-accent); color: var(--fc-on-accent, #fff); }
html.fc-keys #tcEd .tcAdd:focus { outline: 2px solid var(--fc-accent); outline-offset: 1px; }
#tcEd .tcMove { display: flex; align-items: center; min-height: 34px; padding: 3px 0; }
#tcEd .tcMove + .tcMove { box-shadow: inset 0 1px 0 var(--fc-tint-1); }
#tcEd .tcMove .nm { min-width: 0; margin-right: 8px; font-size: var(--fc-fs-ui); font-weight: 600; color: var(--fc-text); }
#tcEd .tcMove > .tcAdd:first-child { margin: 0 8px 0 0; }
#tcEd .tcMove.off { opacity: .45; }
#tcEd .tcMove .sa { width: 26px; font-weight: 800; color: var(--fc-accent); }
#tcEd .tcSub { margin: 14px 0 4px; font-size: var(--fc-fs-xs); font-weight: 700; color: var(--fc-muted); }
#tcEd .tcHint { margin-top: 12px; font-size: var(--fc-fs-xs); line-height: 1.45; color: var(--fc-muted); }
#tcEd .tcCustom label { margin-bottom: 10px; }
#tcEd .tcCheck { display: flex !important; align-items: center; color: var(--fc-text) !important; }
#tcEd .tcCheck input { margin: 0 8px 0 0; }
html.l4 #tcEd .tcCol { border-radius: 3px; }
html.l4 #tcEd h4 { font: 700 15px/1.1 var(--fc-font); letter-spacing: .01em; }
html.l4 #tcEd .tcStep { border-radius: 2px; border-left: 3px solid var(--fc-accent); }
html.l4 #tcEd .tcStep .no { font: 400 18px/1 var(--l4-display); }
html.l4 #tcEd .tcPickTabs span, html.l4 #tcEd .tcAdd { border-radius: 2px; }
html.l4 #tcEd .tcPickTabs span.on, html.l4 #tcEd .ghSeg span.on { color: var(--dc-on-accent, #14100a); }
html.l4 #tcEd .tcAdd:hover { color: var(--dc-on-accent, #14100a); }
`;

/* ================================================================ module */

function startModule(f) {
    fc = f;
    store = fc.config('trial-community', { mine: [], hidden: [], hiddenAuthors: [], cleared: {}, dev: false });
    cfg = store.data;
    ['mine', 'hidden', 'hiddenAuthors'].forEach(k => { if (!Array.isArray(cfg[k])) cfg[k] = []; });
    if (!cfg.cleared || typeof cfg.cleared !== 'object') cfg.cleared = {};
    fc.ui.style('fc-trial-community', CSS);
    fc.on('trial:recorded', onRecorded);
    fc.on('trial:passed', (d) => { if (d && cfg.playing && d.id === cfg.playing.id) countClear(cfg.playing.ref); });
    return api;
}

const api = {
    hubHtml, hubClick, hubInput, openEditor, refresh, publish, unpublish,
    mine: () => mine$().slice(),
    _seedTrial: (id) => { const x = list.items.find(i => i.trial.id === id); return x ? JSON.parse(JSON.stringify(x.trial)) : null; },
    // the dev harness: made-up community trials instead of the relays
    _seed: (items) => { list = { at: Date.now(), relays: 1, busy: null, error: '', items: (items || []).map((x, i) => {
        const t = clean(x.trial || x);
        return t ? { trial: t, pk: x.pk || ('0' + i).repeat(32).slice(0, 64), at: x.at || Math.floor(Date.now() / 1000) - i * 3600, ref: refOf(x.pk || String(i).repeat(64).slice(0, 64), t.id), clears: x.clears || 0 } : null;
    }).filter(Boolean) }; changed(); },
    useDev: (on) => { cfg.dev = !!on; store.save(); list = { at: 0, items: [], relays: 0, busy: null, error: '' }; changed(); },
    diag: () => ['Community trials: ' + list.items.length + ' listed from ' + list.relays + ' relays' + (cfg.dev ? ' (dev topic)' : '') + ', ' + mine$().length + ' of mine']
};

module.exports = {
    id: 'trial-community', name: 'Community combo trials', start: startModule,
    KIND, CLEAR, POW, CLEAR_POW, MAX, TOPICS, clean, blank, setupLine, stepsLine, bitsOf, trialEvent, deleteEvent, clearEvent, fromEvent, collect, talk, fetchAll, sendAll,
    _test: { setWS: (w) => { WS = w; }, setCfg: (c) => { cfg = c; }, topic, clearTopic, refOf, runId }
};
Object.keys(api).forEach(k => { if (!(k in module.exports)) Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)); });
