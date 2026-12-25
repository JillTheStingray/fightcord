// node --test tests/      Discover's game library (discover-library.js, 4.3): where cases stand, letters, controllers
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../discover-library.js');

const pad = (o) => Object.assign({ mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }, o);
const press = (gp, i) => { gp.buttons[i] = { pressed: true, value: 1 }; return gp; };
const on = (o) => Object.keys(o).filter(k => o[k]);

test('cases: the front one at full size, the rest smaller, further right, behind and darker', () => {
    const at = [0, 1, 2, 3, 4, 5, 6].map(d => L.place(d, 280, 400));
    assert.deepEqual([at[0].x, at[0].s, at[0].o, at[0].dim], [0, 1, 1, 0]);
    for (let i = 1; i < at.length; i++) {
        assert.ok(at[i].x > at[i - 1].x && at[i].s < at[i - 1].s && at[i].z < at[i - 1].z && at[i].dim >= at[i - 1].dim, 'case ' + i);
    }
    assert.ok(at[1].x >= 280, 'the second one never covers the front one');
    const gone = L.place(-1, 280, 400);
    assert.ok(gone.x < 0 && gone.o === 0, 'one you passed leaves to the left');
});

test('how many cases fit: more in a wider window, never none too many', () => {
    assert.ok(L.fits(1400, 280) > L.fits(700, 280));
    assert.ok(L.fits(100000, 280) <= 20, 'there is a cap, however wide');
    assert.equal(L.fits(0, 280), 0);
});

test('the picked place stays inside the line', () => {
    assert.deepEqual([L.clampAt(-3, 5), L.clampAt(9, 5), L.clampAt(2, 5), L.clampAt(4, 0)], [0, 4, 2, 0]);
});

test('typing a letter goes to the next game with it, round to the start', () => {
    const n = ['Garou', 'Street Fighter', 'Samurai Shodown', 'Vampire Savior'];
    assert.equal(L.letterAt(n, 0, 's'), 1);
    assert.equal(L.letterAt(n, 1, 'S'), 2);
    assert.equal(L.letterAt(n, 2, 's'), 1);
    assert.equal(L.letterAt(n, 0, 'g'), 0, 'the only one: stays');
    assert.equal(L.letterAt(n, 0, 'z'), -1);
    assert.equal(L.letterAt([], 0, 'a'), -1);
});

test('controller: d-pad, stick and buttons; a slanted push is one direction', () => {
    assert.deepEqual(on(L.readPad(null)), []);
    assert.deepEqual(on(L.readPad(pad())), []);
    assert.deepEqual(on(L.readPad(press(pad(), 15))), ['right']);
    assert.deepEqual(on(L.readPad(press(press(pad(), 0), 4))), ['a', 'lb']);
    assert.deepEqual(on(L.readPad(pad({ axes: [.9, .7, 0, 0] }))), ['right']);
    assert.deepEqual(on(L.readPad(pad({ axes: [.6, -.95, 0, 0] }))), ['up']);
    assert.deepEqual(on(L.readPad(pad({ axes: [.3, .3, 0, 0] }))), [], 'a loose stick does nothing');
});

test('arcade sticks that report the lever as a hat', () => {
    const hat = (v) => on(L.readPad({ mapping: '', buttons: [], axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, v] }));
    assert.deepEqual(hat(-1), ['up']);
    assert.deepEqual(hat(-1 + 4 / 7), ['right']);
    assert.deepEqual(hat(1 / 7), ['down']);
    assert.deepEqual(hat(5 / 7), ['left']);
    assert.deepEqual(hat(3.2857), [], 'let go');
    assert.deepEqual(hat(0), [], 'before it was ever moved');
});

test('holding a direction repeats, holding a button does not', () => {
    const st = {}, r = { right: true }, a = { a: true };
    assert.deepEqual(L.padActions(st, r, 0), ['right']);
    assert.deepEqual(L.padActions(st, r, 200), [], 'not yet');
    assert.deepEqual(L.padActions(st, r, 400), ['right']);
    assert.deepEqual(L.padActions(st, r, 520), ['right']);
    assert.deepEqual(L.padActions(st, {}, 530), []);
    assert.deepEqual(L.padActions(st, a, 600), ['a']);
    assert.deepEqual(L.padActions(st, a, 5000), [], 'one press joins once');
});

test('coming back from a game with a button held: nothing until it is let go', () => {
    const st = { wait: true };
    assert.deepEqual(L.padActions(st, { a: true }, 0), []);
    assert.deepEqual(L.padActions(st, { a: true }, 900), []);
    assert.deepEqual(L.padActions(st, {}, 950), []);
    assert.deepEqual(L.padActions(st, { a: true }, 1000), ['a']);
});

test('a home row: Fightcade’s four and the next most played ones, never one twice or one you’re in', () => {
    const c = (name, clients) => ({ name, clients });
    const top = [c('A', 90), c('B', 80), c('Mine', 70), c('C', 60), c('D', 50), c('Empty', 0), { name: '', clients: 40 }, c('E', 5)];
    const names = (r) => r.map(x => x.name).join('');
    assert.equal(names(L.fillRow([c('C', 60), c('A', 90)], top, 30, x => x.name === 'Mine')), 'ABCDE', 'most played first, whichever came from where');
    assert.equal(L.fillRow([c('C', 60)], top, 3, () => false).length, 3);
    assert.equal(names(L.fillRow([c('Z', 2), c('Y', 9)], [], 30, () => false)), 'YZ', 'no list came: Fightcade’s own');
    const own = [c('Q', 1), c('R', 1), c('S', 1), c('T', 1)];
    assert.equal(names(L.fillRow(own, top, 2, () => false)), 'QRST', 'its own always stay');
});

/* the list of a search: Fightcade's page holds one answer at a time, and we look at it now and then */
const D = require('../discover.js');
const fresh = () => ({ sig: '', items: [], names: new Set(), pages: new Set(), total: null, stale: null });
const names = (a) => a && a.map(c => c.name);
const page = (sig, channels, o) => Object.assign({ sig, channels, fetching: false, page: 0, total: 3 }, o);

test('a list: an answer that came before we looked counts, the one we saw before does not', () => {
    const old = [{ name: 'old' }], mine = [{ name: 'a' }, { name: 'b' }];
    let R = fresh();
    assert.deepEqual(names(D.takeList(R, 0, old, page('all', mine))), ['a', 'b'], 'already here at the first look');
    assert.equal(D.takeList(R, 300, mine, page('all', mine)), null, 'once');
    R = fresh();
    assert.equal(D.takeList(R, 0, old, page('all', old)), null, 'left from the search before');
    assert.equal(D.takeList(R, 30, old, page('all', [], { fetching: true })), null);
    assert.deepEqual(names(D.takeList(R, 300, old, page('all', mine))), ['a', 'b']);
    assert.deepEqual(names(D.takeList(R, 900, mine, page('all', [{ name: 'b' }, { name: 'c' }], { page: 1 }))), ['c'], 'the next page, no game twice');
});

test('a list: a wrong guess is put right by the real answer', () => {
    const R = fresh(), before = [{ name: 'x' }], mine = [{ name: 'a' }];
    D.takeList(R, 1000, null, page('all', before));
    assert.deepEqual(names(D.takeList(R, 1400, before, page('all', mine))), ['a']);
    assert.deepEqual([...R.names], ['a']);
    assert.equal(D.takeList(R, 1800, mine, page('all', [{ name: 'z' }])), null, 'only that once');
});

test('a list that never came is asked for again, twice, then it says so', () => {
    const none = [], R = fresh();
    const asked = [];
    for (let t = 0; t < 8000; t += 300) { D.takeList(R, t, none, page('all', none)); const p = D.lostPage(R, t); if (p >= 0) asked.push(p); }
    assert.deepEqual(asked, [0, 0]);
    assert.equal(R.failed, true);
    // silent while "fetching" is still on: later, and a page further on never ends in the message
    const Q = fresh(), got = [{ name: 'a' }], more = [];
    D.takeList(Q, 0, none, page('all', got));
    for (let t = 300; t < 40000; t += 300) { D.takeList(Q, t, got, page('all', none, { fetching: true, page: 1 })); const p = D.lostPage(Q, t); if (p >= 0) more.push(p); }
    assert.deepEqual(more, [1, 1]);
    assert.equal(!!Q.failed, false);
    // another search starts over
    D.takeList(R, 9000, none, page('fighters', [], { fetching: true }));
    assert.deepEqual([R.failed, R.tries], [false, 0]);
});
