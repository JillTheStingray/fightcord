// node --test tests/      saved replays (saved-replays.js, 4.2)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sr = require('../saved-replays.js');

const url = (q, rom) => `https://replay.fightcade.com/fbneo/${rom || 'sfiii3nr1'}/${q}`;
const row = (q, o) => Object.assign({ replay: url(q), a: 'Ana', b: 'Bo', sa: 3, sb: 1, ft: 3, at: 1000, game: 'Street Fighter III 3rd Strike' }, o);

function setup(sets, saved) {
    const toasts = [], events = [], store = { data: Object.assign({ list: [], seeded: false }, saved), saves: 0, save() { this.saves++; } };
    const fc = {
        t: (s, p) => String(s).replace(/\{(\w+)\}/g, (m, k) => (p && k in p ? p[k] : m)), fmt: { esc: String }, config: () => store, emit: (n) => events.push(n),
        app: { me: () => 'me' }, data: { replayUrl: (e, r, q) => url(q, r) }, ui: { toast: (t) => toasts.push(t) },
        history: { all: () => sets, update: (q, p) => Object.assign(sets.find(s => s.quark === q), p) }
    };
    return { api: sr.start(fc), store, toasts, events };
}

test('only Fightcade’s own replay links', () => {
    assert.deepEqual(sr.partsOf(url('123-4567.89'.replace('.', '-'))), { emu: 'fbneo', rom: 'sfiii3nr1', q: '123-4567-89' });
    ['', null, 'javascript:alert(1)', 'https://evil.com/fbneo/a/1', 'https://replay.fightcade.com.evil.com/fbneo/a/1', 'http://replay.fightcade.com/fbneo/a/1', url('1') + '?x=1'].forEach(u => {
        assert.equal(sr.partsOf(u), null, String(u));
        assert.equal(sr.entryOf({ replay: u }, 1), null);
    });
});

test('added: newest on top, once each with its note kept, and never past the limit', () => {
    const e = (q, note) => sr.entryOf(row(q, { note }), 50);
    let l = sr.added([], e('1', 'look here'));
    l = sr.added(l, e('2'));
    l = sr.added(l, sr.entryOf(row('1', { sa: 5 }), 99));
    assert.deepEqual(l.map(x => x.q), ['1', '2']);
    assert.equal(l[0].note, 'look here');
    assert.equal(l[0].saved, 50);
    assert.equal(l[0].sa, 5);
    assert.equal(sr.added(l, e('3'), 2), null, 'full: refused, nothing dropped');
    assert.equal(sr.added(l, e('2'), 2).length, 2, 'one it has is fine');
    assert.equal(sr.entryOf(row('9', { note: 'x'.repeat(900), a: 'n'.repeat(99) }), 1).note.length, 200);
});

test('search: every word, in names, game or note; one game or all', () => {
    const l = [sr.entryOf(row('1', { note: 'round 3 comeback' }), 1), sr.entryOf(row('2', { b: 'Kyo', replay: url('2', 'kof98') }), 1)];
    const q = (w, rom) => sr.search(l, w, rom).map(x => x.q);
    assert.deepEqual(q(''), ['1', '2']);
    assert.deepEqual(q('COMEBACK ana'), ['1']);
    assert.deepEqual(q('kyo'), ['2']);
    assert.deepEqual(q('kyo', 'sfiii3nr1'), []);
    assert.deepEqual(q('', 'kof98'), ['2']);
});

test('one star: saving marks your set, removing clears it', () => {
    const sets = [{ quark: '1', at: 5, rom: 'sfiii3nr1' }];
    const { api, store, toasts, events } = setup(sets);
    assert.equal(api.toggle(row('1')), true);
    assert.equal(sets[0].star, true);
    assert.equal(api.has('1'), true);
    assert.equal(toasts.length, 1);
    assert.equal(api.toggle(row('1')), false);
    assert.equal(sets[0].star, false);
    assert.equal(api.count, 0);
    assert.equal(events.length, 2);
    assert.ok(store.saves >= 3);
    assert.equal(api.save(row('1', { replay: 'nope' })), false);
});

test('first start: sets starred before 4.2 are in the list, only once', () => {
    const sets = [{ quark: '1', star: true, at: 5, rom: 'a', emu: 'fbneo', opp: 'X', mine: 2, theirs: 3 }, { quark: '2', at: 6 }, { quark: '3', star: true, at: 7, rom: 'a' }];
    const { api, store } = setup(sets);
    assert.deepEqual(api.list().map(x => [x.q, x.a, x.b, x.sa]), [['1', 'me', 'X', 2]], 'one without an emulator has no link');
    api.remove('1');
    sets[0].star = true;
    assert.equal(setup(sets, store.data).api.count, 0, 'not brought back at the next start');
});
