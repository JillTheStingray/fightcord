/**
 * Saved replays (Fightcord 4.2).
 *
 * The star on a replay (the game hub, a match result card, Your stats) keeps it, with a note if you like:
 * they're in the game hub under Replays → Saved. A set of your own is starred in Your stats at the same
 * time: it's one star, wherever you press it.
 *
 * Kept on this PC (saved-replays-config.json, so the backups have it too), never in a shared setup code.
 */
'use strict';

const MAX = 500, NOTE_MAX = 200;

let fc = null, T = (s) => s, store = null;
const E = (s) => fc.fmt.esc(s);
const lc = (s) => String(s == null ? '' : s).toLowerCase();

// only Fightcade's own replay links are ever kept (they're opened with one click)
function partsOf(url) {
    const m = /^https:\/\/replay\.fightcade\.com\/([a-z0-9_]+)\/([a-z0-9_]+)\/([0-9a-z_-]+)\/?$/i.exec(String(url || ''));
    return m ? { emu: m[1], rom: m[2], q: m[3] } : null;
}
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);

// { replay, a, b, sa, sb, ft, at, game } -> what's kept, or null when it isn't a replay
function entryOf(o, now) {
    const p = partsOf(o && o.replay);
    if (!p) return null;
    return { q: p.q, u: String(o.replay), rom: p.rom, game: String(o.game || '').slice(0, 120), a: String(o.a || '?').slice(0, 40), b: String(o.b || '?').slice(0, 40),
        sa: num(o.sa), sb: num(o.sb), ft: num(o.ft), at: num(o.at), saved: now, note: String(o.note || '').slice(0, NOTE_MAX) };
}
// the list with it on top, or null when it's full (never drop one to make room: it was kept on purpose)
function added(list, entry, max) {
    const rest = list.filter(x => x.q !== entry.q);
    if (rest.length >= (max || MAX)) return null;
    const old = list.find(x => x.q === entry.q);
    return [Object.assign({}, entry, old ? { note: entry.note || old.note, saved: old.saved } : {})].concat(rest);
}
// every word somewhere: names, game or note. rom: only that game
function search(list, words, rom) {
    const w = lc(words).split(/\s+/).filter(Boolean);
    return list.filter(x => (!rom || x.rom === rom) && w.every(t => lc([x.a, x.b, x.game, x.note, x.rom].join(' ')).includes(t)));
}

const all = () => (store && Array.isArray(store.data.list) ? store.data.list : []);
const has = (q) => !!q && all().some(x => x.q === q);
const setOf = (q) => fc.history.all().find(s => s && s.quark && String(s.quark) === String(q));
const starSet = (q, on) => { const s = setOf(q); if (s && !!s.star !== on) fc.history.update(s.quark, { star: on }); };

function save(o, quiet) {
    const e = entryOf(o, Date.now());
    if (!e) { fc.ui.toast(T('This replay has no link to save.'), { kind: 'warning' }); return false; }
    const list = added(all(), e);
    if (!list) { fc.ui.toast(T('You have {n} saved replays, the most there can be', { n: MAX }), { sub: T('Remove one in the game hub: Replays, then Saved.'), kind: 'warning' }); return false; }
    store.data.list = list;
    store.save();
    starSet(e.q, true);
    if (!quiet) fc.ui.toast(T('Replay saved'), { sub: T('It’s in the game hub: Replays, then Saved.'), icon: 'star', actions: [{ label: T('Add a note'), kind: 'sec', fn: () => editNote(e.q) }] });
    fc.emit('saved-replays:changed');
    return true;
}
function remove(q) {
    if (!has(q)) return;
    store.data.list = all().filter(x => x.q !== q);
    store.save();
    starSet(q, false);
    fc.emit('saved-replays:changed');
}
// -> is it saved now?
function toggle(o, quiet) {
    const p = partsOf(o && o.replay);
    if (p && has(p.q)) { remove(p.q); return false; }
    return save(o, quiet);
}
function editNote(q) {
    const x = all().find(y => y.q === q);
    if (!x) return;
    const done = () => {
        const cur = all().find(y => y.q === q);
        if (!cur) return;
        cur.note = m.body.querySelector('input').value.trim().slice(0, NOTE_MAX);
        store.save();
        fc.emit('saved-replays:changed');
    };
    const m = fc.ui.modal({
        title: T('Note on this replay'), width: 420,
        body: `<p class="fc-muted">${E(x.a)} vs ${E(x.b)}</p><input class="fc-input" style="width:100%;box-sizing:border-box" maxlength="${NOTE_MAX}" value="${E(x.note || '')}" placeholder="${E(T('What to look at: the round 3 comeback…'))}">`,
        actions: [{ label: T('Cancel'), kind: 'ghost' }, { label: T('Save'), fn: done }]
    });
    const i = m.body.querySelector('input');
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { done(); m.close(); } else if (e.key === 'Escape') m.close(); });
    setTimeout(() => i.focus(), 30);
}

// the first time: the sets you had starred already
function seed() {
    if (store.data.seeded) return;
    let list = all();
    fc.history.all().filter(s => s && s.star && s.quark).sort((a, b) => a.at - b.at).forEach(s => {
        const e = entryOf(fromSet(s), s.at);
        if (e) list = added(list, e) || list;
    });
    store.data.list = list;
    store.data.seeded = true;
    store.save();
}
function fromSet(s) {
    return { replay: s.emu ? fc.data.replayUrl(s.emu, s.rom, s.quark) : '', a: fc.app.me(), b: s.opp, sa: s.mine, sb: s.theirs, ft: s.ft, at: s.at, game: s.channel || s.game };
}

function start(core) {
    fc = core;
    T = fc.t;
    store = fc.config('saved-replays', { list: [], seeded: false });
    seed();
    return api;
}

const api = {
    list: (words, rom) => search(all(), words || '', rom),
    has, save, remove, toggle, editNote,
    get count() { return all().length; }
};

module.exports = { id: 'saved-replays', name: 'Saved replays', start, partsOf, entryOf, added, search, MAX };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
