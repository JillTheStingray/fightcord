// node --test tests/      polls in lobbies and group DMs (lobbies.js, 4.2)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lobbies.js');
const { Room: Room219 } = require('./fixtures/room-2.19.js');

let n = 0;
const id = () => 'v' + (n++);
const P = { q: 'Which game?', a: ['3rd Strike', 'KOF 98', 'Vsav'] };
const pollMsg = (at) => ({ id: 'p1', pk: 'aa', at: at || 200, b: { t: 'msg', x: L.pollText(P), n: 'Ann', poll: P } });
const vote = (pk, v, at, m) => ({ id: id(), pk, at, b: { t: 'vote', m: m || 'p1', v } });
function lobby() {
    const r = L.Room({ pre: 'own' });
    r.apply({ id: id(), pk: 'own1', at: 100, b: { t: 'info', name: 'FNF', mods: [], members: [['own1', 'Owner'], ['aa', 'Ann'], ['bb', 'Ben'], ['cc', 'Cy']] }, ok: true });
    return r;
}
const counts = (r) => r.poll(r.visible().find(m => m.id === 'p1')).opts.map(o => o.pks.length);

test('cleaning: a question and 2-6 different answers, or it is a plain message', () => {
    assert.deepEqual(L.cleanPoll({ q: ' a \n b ', a: [' x ', 'X', '', 'y'] }), { q: 'a b', a: ['x', 'y'] });
    assert.equal(L.cleanPoll({ q: 'a', a: ['1', '2', '3', '4', '5', '6', '7', '8'] }).a.length, 6);
    assert.equal(L.cleanPoll({ q: 'q'.repeat(999), a: ['a'.repeat(999), 'b'] }).a[0].length, 80);
    [null, 'x', { q: 'a' }, { q: '', a: ['1', '2'] }, { q: 'a', a: ['1', '1'] }, { q: 'a', a: [1, {}, null] }, { q: 'a', a: 'ab' }].forEach(p => assert.equal(L.cleanPoll(p), null));
    const r = lobby();
    r.apply({ id: 'z', pk: 'aa', at: 150, b: { t: 'msg', x: 'hello', poll: { q: 'a', a: ['1'] } } });
    assert.equal(r.visible().find(m => m.id === 'z').poll, undefined);
});

test('votes: one each, the latest counts, -1 takes it back, in any order', () => {
    const r = lobby();
    r.apply(vote('bb', 1, 300));                      // before the poll arrived
    r.apply(pollMsg());
    assert.deepEqual(counts(r), [0, 1, 0]);
    r.apply(vote('cc', 1, 310));
    r.apply(vote('bb', 0, 320));
    assert.deepEqual(counts(r), [1, 1, 0]);
    assert.equal(r.apply(vote('bb', 2, 305)), '', 'an older one arriving late');
    assert.deepEqual(counts(r), [1, 1, 0]);
    r.apply(vote('cc', -1, 330));
    assert.deepEqual(counts(r), [1, 0, 0]);
    assert.equal(r.poll(r.visible().find(m => m.id === 'p1')).total, 1);
});

test('votes: nonsense, and an answer that is not there, count for nothing', () => {
    const r = lobby();
    r.apply(pollMsg());
    ['x', null, 6, -2, NaN, {}].forEach(v => { if (v !== null) assert.equal(r.apply(vote('bb', v, 300)), ''); });
    assert.equal(r.apply(vote('bb', 0, 300, '<b>')), '');
    r.apply(vote('bb', 5, 301));
    assert.deepEqual(counts(r), [0, 0, 0]);
});

test('someone removed from the lobby no longer counts; a poll can’t be edited, but can be deleted', () => {
    const r = lobby();
    r.apply(pollMsg());
    r.apply(vote('bb', 0, 300));
    r.apply(vote('cc', 0, 301));
    r.apply({ id: id(), pk: 'own1', at: 400, ep: 0, b: { t: 'rekey', epoch: 1, keys: {}, out: ['bb'] }, ok: true });
    assert.deepEqual(counts(r), [1, 0, 0]);
    r.apply({ id: id(), pk: 'aa', at: 410, b: { t: 'ed', m: 'p1', x: 'Different question' }, ok: true });
    assert.equal(r.visible().find(m => m.id === 'p1').x, L.pollText(P), 'votes were for the old question');
    r.apply({ id: id(), pk: 'aa', at: 420, b: { t: 'del', m: 'p1' }, ok: true });
    assert.equal(r.visible().find(m => m.id === 'p1'), undefined);
});

test('an older Fightcord shows the question and answers as text and skips the votes', () => {
    const r = Room219({ pre: 'own' });
    r.apply({ id: id(), pk: 'own1', at: 100, b: { t: 'info', name: 'FNF', members: [['own1', 'Owner'], ['aa', 'Ann']] }, ok: true });
    r.apply(pollMsg());
    assert.equal(r.apply(vote('bb', 1, 300)), '');
    assert.equal(r.visible().find(m => m.id === 'p1').x, '📊 Which game?\n1. 3rd Strike\n2. KOF 98\n3. Vsav');
});

test('the copy on this PC: votes have their own places and never push out messages', () => {
    const list = [];
    for (let i = 0; i < 250; i++) list.push({ id: 'm' + i, pk: 'aa', at: i, b: { t: 'msg', x: 'x' } });
    for (let i = 0; i < 900; i++) list.push({ id: 'w' + i, pk: 'k' + i, at: 1000 + i, b: { t: 'vote', m: 'p1', v: 0 } });
    const kept = L.trimCache(list);
    assert.equal(kept.filter(x => x.b.t === 'msg').length, 250);
    assert.equal(kept.filter(x => x.b.t === 'vote').length, 300);
});
