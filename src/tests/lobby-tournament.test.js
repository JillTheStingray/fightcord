// node --test tests/      lobby tournaments (lobby-tournament.js + lobbies.js, 4.2)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const TN = require('../lobby-tournament.js');
const L = require('../lobbies.js');
const { Room: Room219 } = require('./fixtures/room-2.19.js');

const P = (n) => Array.from({ length: n }, (x, i) => 'p' + (i + 1));
const both = (a, b, w, l, at) => [{ pk: a, o: b, w, l, at }, { pk: b, o: a, w: l, l: w, at: at + 1 }];
const br = (n, sets, results, ft) => TN.bracket({ order: P(n), ft: ft || 3, start: 100, sets: sets || [], results: results || [] });
const pairs = (r) => r.map(m => m.state === 'bye' ? [m.win] : [m.a, m.b]);
const at = (b, k) => b.rounds.reduce((o, r) => o.concat(r), []).find(m => m.m === k);

test('seeding: 1 and 2 only meet in the final, and byes go to the best', () => {
    assert.deepEqual(TN.seedPlaces(8), [1, 8, 4, 5, 2, 7, 3, 6]);
    assert.deepEqual(pairs(br(3).rounds[0]), [['p1'], ['p2', 'p3']]);
    assert.deepEqual(pairs(br(5).rounds[0]), [['p1'], ['p4', 'p5'], ['p2'], ['p3']]);
    for (let n = 3; n <= 16; n++) {
        const b = br(n), first = b.rounds[0];
        assert.equal(b.rounds.length, Math.ceil(Math.log2(n)), n + ' players');
        const all = first.reduce((o, m) => o.concat([m.a, m.b]), []).filter(Boolean);
        assert.deepEqual(all.slice().sort(), P(n).sort(), 'everyone once');
        assert.equal(first.filter(m => m.state === 'bye').length, Math.pow(2, b.rounds.length) - n);
        assert.ok(first.every(m => m.a || m.b), 'no empty match');
        assert.equal(b.champ, '');
    }
});

// play every open match, the better seed winning
function playOut(n) {
    const sets = [];
    let t = 200, b = br(n, sets);
    for (let i = 0; i < 40 && !b.champ; i++) {
        const m = b.rounds.reduce((o, r) => o.concat(r), []).find(x => x.state === 'open');
        assert.ok(m, 'something to play');
        const [w, l] = m.sa < m.sb ? [m.a, m.b] : [m.b, m.a];
        sets.push(both(w, l, 3, 1, t += 10));
        b = br(n, sets);
    }
    return { b, sets };
}
test('3, 5, 8 and 16 players play to the end from set reports alone', () => {
    [3, 5, 8, 16].forEach(n => {
        const { b, sets } = playOut(n);
        assert.equal(b.champ, 'p1');
        assert.equal(b.second, 'p2');
        assert.equal(sets.length, n - 1);
        // the reports arriving in another order: the same bracket
        assert.deepEqual(br(n, sets.slice().reverse().map(x => x.slice().reverse())), b);
    });
});

test('a set counts when it came after the match opened and reached the first-to', () => {
    assert.equal(at(br(4, [both('p1', 'p4', 3, 0, 50)]), '0-0').state, 'open', 'before the start');
    assert.equal(at(br(4, [both('p1', 'p4', 2, 0, 150)]), '0-0').state, 'open', 'a short set');
    assert.equal(at(br(4, [both('p1', 'p4', 5, 4, 150)]), '0-0').state, 'done', 'a longer one is fine');
    assert.equal(at(br(4, [both('p1', 'p2', 3, 0, 150)]), '1-0').state, 'wait', 'they don’t meet yet');
    // the final's players already played each other: only a set after both semifinals counts
    const semis = [both('p1', 'p4', 3, 0, 200), both('p2', 'p3', 3, 0, 300)];
    assert.equal(br(4, semis.concat([both('p2', 'p1', 3, 0, 250)])).champ, '');
    assert.equal(br(4, semis.concat([both('p2', 'p1', 3, 0, 250), both('p1', 'p2', 3, 2, 400)])).champ, 'p1');
});

test('who has to report: both, or the loser; the winner alone waits', () => {
    const one = (r) => at(br(4, [[r]]), '0-0');
    let m = one({ pk: 'p1', o: 'p4', w: 3, l: 1, at: 150 });
    assert.equal(m.state, 'check'); assert.equal(m.check, 'other'); assert.equal(m.from, 'p4');
    m = one({ pk: 'p4', o: 'p1', w: 1, l: 3, at: 150 });
    assert.equal(m.state, 'done'); assert.equal(m.win, 'p1'); assert.deepEqual(m.s, [3, 1]);
    // they both say they won
    m = at(br(4, [[{ pk: 'p1', o: 'p4', w: 3, l: 1, at: 150 }, { pk: 'p4', o: 'p1', w: 3, l: 1, at: 151 }]]), '0-0');
    assert.equal(m.state, 'check'); assert.equal(m.check, 'clash');
    // they play it again: that one counts
    m = at(br(4, [[{ pk: 'p1', o: 'p4', w: 3, l: 1, at: 150 }], both('p4', 'p1', 3, 2, 170)]), '0-0');
    assert.equal(m.win, 'p4'); assert.deepEqual(m.s, [2, 3]);
});

test('a moderator’s word: a result, a walkover, a correction, taking it back', () => {
    const r = (m, w, l, t, o) => Object.assign({ m, w, l, s: null, wo: false, auto: false, at: t }, o);
    let b = br(4, [both('p1', 'p4', 3, 1, 150)], [r('0-0', 'p4', 'p1', 160)]);
    assert.equal(at(b, '0-0').win, 'p4', 'over the reports'); assert.equal(at(b, '0-0').by, 'mod');
    b = br(4, [], [r('0-1', 'p2', 'p3', 160, { wo: true })]);
    assert.equal(at(b, '0-1').win, 'p2'); assert.equal(at(b, '0-1').wo, true);
    // an auto record never beats a moderator, whichever came later
    b = br(4, [], [r('0-0', 'p4', 'p1', 160), r('0-0', 'p1', 'p4', 170, { auto: true, s: [3, 0] })]);
    assert.equal(at(b, '0-0').win, 'p4');
    assert.equal(at(b, '0-0').by, 'mod');
    b = br(4, [], [r('0-0', 'p1', 'p4', 150, { auto: true, s: [3, 0] }), r('0-0', 'p4', 'p1', 160)]);
    assert.equal(at(b, '0-0').win, 'p4');
    // taken back: the set that decided it no longer does, a new one can
    const sets = [both('p1', 'p4', 3, 1, 150)];
    b = br(4, sets, [r('0-0', '', '', 160)]);
    assert.equal(at(b, '0-0').state, 'open');
    b = br(4, sets.concat([both('p4', 'p1', 3, 1, 170)]), [r('0-0', '', '', 160)]);
    assert.equal(at(b, '0-0').win, 'p4');
    // someone who isn't in the match can't win it
    assert.equal(at(br(4, [], [r('0-0', 'p2', 'p1', 160)]), '0-0').state, 'open');
    assert.equal(at(br(4, [], [r('1-0', 'p1', 'p2', 160)]), '1-0').state, 'wait');
});

test('correcting an earlier match starts the later ones over', () => {
    const { sets } = playOut(4);
    const fix = { m: '0-0', w: 'p4', l: 'p1', s: null, at: 900 }, old = { m: '1-0', w: 'p1', l: 'p2', s: [3, 1], auto: true, at: 800 };
    const b = br(4, sets, [old, fix]);
    assert.equal(b.champ, '');
    assert.deepEqual([at(b, '1-0').a, at(b, '1-0').b, at(b, '1-0').state], ['p4', 'p2', 'open']);
});

/* ------------------------------------------------------------- through a lobby */

let n = 0;
const id = () => 't' + (n++);
const NAMES = [['own1', 'Owner'], ['mod1', 'Mo'], ['aa', 'Ann'], ['bb', 'Ben'], ['cc', 'Cy']];
const info = (mods, t) => ({ id: id(), pk: 'own1', at: t || 100, b: { t: 'info', name: 'FNF', mods, members: NAMES }, ok: true });
const ev = (pk, t, b, ok) => ({ id: id(), pk, at: t, b, ok: ok !== false });
function story() {
    return [info(['mod1']), ev('mod1', 200, { t: 'tn', k: 'c1', name: 'Friday <b>cup</b>', ft: 3 }),
        ev('aa', 210, { t: 'tn-in', k: 'c1', on: true }), ev('bb', 211, { t: 'tn-in', k: 'c1', on: true }), ev('cc', 212, { t: 'tn-in', k: 'c1', on: true })];
}
const room = (evs) => { const r = L.Room({ pre: 'own' }); evs.forEach(e => r.apply(e)); return r; };

test('sign-up: join, leave, a moderator puts in and takes out; strangers can’t start one', () => {
    const r = room(story());
    let [t] = TN.tournaments(r);
    assert.equal(t.state, 'signup'); assert.deepEqual(t.players, ['aa', 'bb', 'cc']); assert.equal(t.by, 'mod1');
    r.apply(ev('bb', 220, { t: 'tn-in', k: 'c1', on: false }));
    r.apply(ev('own1', 221, { t: 'tn-add', k: 'c1', pk: 'mod1', on: true }));
    r.apply(ev('mod1', 222, { t: 'tn-add', k: 'c1', pk: 'cc', on: false }));
    r.apply(ev('cc', 223, { t: 'tn-in', k: 'c1', on: true }));
    r.apply(ev('aa', 224, { t: 'tn-add', k: 'c1', pk: 'bb', on: true }));               // a member: no
    r.apply(ev('own1', 225, { t: 'tn-add', k: 'c1', pk: 'nobody', on: true }));          // not in the lobby
    assert.deepEqual(TN.tournaments(r)[0].players, ['aa', 'mod1']);
    r.apply(ev('aa', 230, { t: 'tn', k: 'c2', name: 'Mine', ft: 1 }));
    r.apply(ev('own1', 231, { t: 'tn', k: 'c3', name: 'Forged', ft: 1 }, false));
    r.apply(ev('own1', 232, { t: 'tn-go', k: 'c1', order: ['aa', 'mod1'] }));
    [t] = TN.tournaments(r);
    assert.equal(TN.tournaments(r).length, 1); assert.equal(t.state, 'signup', 'two players is no tournament');
});

test('the whole thing, in any order the messages arrive', () => {
    const evs = story().concat([
        ev('mod1', 300, { t: 'tn-go', k: 'c1', order: [['bb', 'Ben'], ['aa', 'Ann'], ['cc', 'Cy']] }),
        ev('own1', 305, { t: 'tn-go', k: 'c1', order: [['cc', 'Cy'], ['aa', 'Ann'], ['bb', 'Ben']] }),       // too late: the first counts
        ev('dd', 306, { t: 'tn-in', k: 'c1', on: true }),
        ev('aa', 400, { t: 'set', q: 'q1', o: 'cc', w: 1, l: 3 }), ev('cc', 401, { t: 'set', q: 'q1', o: 'aa', w: 3, l: 1 }),
        ev('bb', 500, { t: 'set', q: 'q2', o: 'cc', w: 2, l: 3 })
    ]);
    const want = TN.tournaments(room(evs))[0];
    assert.equal(want.state, 'done'); assert.equal(want.br.champ, 'cc'); assert.deepEqual(want.players, ['bb', 'aa', 'cc']);
    for (let i = 0; i < 40; i++) {
        const mix = TN.shuffled(evs);
        const got = TN.tournaments(room(mix))[0];
        assert.deepEqual(got.br, want.br);
        assert.equal(got.state, 'done');
    }
});

test('what the organizer writes down: once, and enough for someone who never saw the sets', () => {
    const evs = story().concat([ev('mod1', 300, { t: 'tn-go', k: 'c1', order: [['bb', 'Ben'], ['aa', 'Ann'], ['cc', 'Cy']] })]);
    const sets = [ev('aa', 400, { t: 'set', q: 'q1', o: 'cc', w: 1, l: 3 }), ev('bb', 500, { t: 'set', q: 'q2', o: 'cc', w: 2, l: 3 })];
    const r = room(evs.concat(sets));
    const notes = TN.unsaved(TN.tournaments(r)[0]);
    assert.deepEqual(notes.map(x => [x.m, x.w, x.l, x.s]), [['0-1', 'cc', 'aa', [3, 1]], ['1-0', 'cc', 'bb', [3, 2]]]);
    const saved = notes.map((b, i) => ev('mod1', 510 + i, b));
    saved.forEach(e => r.apply(e));
    assert.deepEqual(TN.unsaved(TN.tournaments(r)[0]), []);
    const late = TN.tournaments(room(evs.concat(saved)))[0];                              // no set reports
    assert.equal(late.br.champ, 'cc'); assert.equal(late.state, 'done');
    assert.deepEqual(late.br.rounds[1][0].s, [2, 3]);
});

test('cancelled is gone, and a moderator who isn’t one any more doesn’t count', () => {
    const r = room(story());
    r.apply(ev('own1', 400, { t: 'tn-x', k: 'c1' }));
    assert.deepEqual(TN.tournaments(r), []);
    const q = room(story());
    assert.ok(q.visible().some(m => m.sys === 'tn'));
    q.apply(info([], 500));
    assert.deepEqual(TN.tournaments(q), []);
    assert.ok(!q.visible().some(m => m.sys === 'tn'));
});

test('nonsense in the messages is cleaned or dropped', () => {
    const r = room([info(['mod1'])]);
    [{ t: 'tn', k: '<x>', name: 'a' }, { t: 'tn', name: 'a' }, { t: 'tn-go', k: 'c9', order: 'abc' }].forEach(b => r.apply(ev('own1', 200, b)));
    assert.deepEqual(TN.tournaments(r), []);
    r.apply(ev('own1', 201, { t: 'tn', k: 'c4', name: 7, ft: 'x' }));
    r.apply(ev('own1', 202, { t: 'tn-go', k: 'c4', order: [['aa', {}], ['aa', 'again'], ['bb'], ['<i>', 'x'], ['cc', 'x'.repeat(99)]] }));
    r.apply(ev('own1', 203, { t: 'tn-res', k: 'c4', m: '0-1', w: 'bb', l: 'cc', s: [1, 9] }));
    r.apply(ev('own1', 204, { t: 'tn-res', k: 'c4', m: { x: 1 }, w: 'aa', l: 'bb' }));
    const [t] = TN.tournaments(r);
    assert.equal(t.name, '?'); assert.equal(t.ft, 1); assert.deepEqual(t.players, ['aa', 'bb', 'cc']);
    assert.equal(t.names.get('cc').length, 40);
    assert.equal(t.br.rounds[0][1].win, 'bb'); assert.equal(t.br.rounds[0][1].s, null);
});

test('an older Fightcord ignores it all and keeps the leaderboard', () => {
    const r = Room219({ pre: 'own' });
    story().concat([ev('mod1', 300, { t: 'tn-go', k: 'c1', order: ['aa', 'bb', 'cc'] }), ev('aa', 301, { t: 'msg', x: 'hi', n: 'Ann' })]).forEach(e => r.apply(e));
    assert.equal(r.visible().filter(m => !m.sys).length, 1);
});

test('seeds: the rating first, then those without a set', () => {
    assert.deepEqual(TN.byRating(['a', 'b', 'c', 'd'], [{ pk: 'c' }, { pk: 'x' }, { pk: 'a' }]), ['c', 'a', 'b', 'd']);
    assert.deepEqual(TN.shuffled(['a', 'b', 'c']).sort(), ['a', 'b', 'c']);
});

test('the copy on this PC keeps a tournament through a busy week', () => {
    const list = story().slice(1).map(e => ({ id: e.id, pk: e.pk, at: e.at, b: e.b }));
    for (let i = 0; i < 2000; i++) list.push({ id: 'm' + i, pk: 'aa', at: 1000 + i, b: i % 2 ? { t: 'msg', x: 'x' } : { t: 'pin', m: 'm1', on: true } });
    assert.equal(L.trimCache(list).filter(x => /^tn/.test(x.b.t)).length, 4);
});

/* ------------------------------------------------------------------ on screen */

test('the pages: names are escaped, only moderators get the tools, and news comes once', () => {
    const toasts = [], posted = [];
    const T = (s, p) => String(s).replace(/\{(\w+)\}/g, (m, k) => (p && k in p ? p[k] : m));
    T.plural = (k, a, b, p) => T(k === 1 ? a : b, Object.assign({ n: k }, p));
    const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const api = TN.start({ t: T, fmt: { esc, ago: () => 'now' }, own() {}, ui: { style() {}, icon: () => '', btn: (l, o) => `[${l}|${(o && o.act) || ''}]`, empty: (o) => o.title + (o.action || ''), toast: (t) => toasts.push(t) } });
    const r = room(story().concat([ev('mod1', 300, { t: 'tn-go', k: 'c1', order: [['bb', 'Ben'], ['aa', '<img src=x>'], ['cc', 'Cy']] })]));
    r.members.delete('aa');
    const lob = (pk) => ({ lb: { id: 'l1' }, room: r, pk });
    const H = { nameOf: (x, pk, nn) => (r.members.get(pk) || {}).n || nn, avatarOf: () => '', statusOf: () => ({ on: true }), canMod: (x) => r.canMod(x.pk),
        modPost: (i, b) => posted.push(b), memberPost() {}, save() {}, loaded: () => true };
    const seen = api.paneHtml(lob('cc'), H), staff = api.paneHtml(lob('mod1'), H);
    assert.ok(!/<img|<b>cup/.test(seen + staff));
    assert.ok(/tn-play/.test(seen) && !/tn-set|tn-cancel/.test(seen));
    assert.ok(/tn-set/.test(staff) && /tn-cancel/.test(staff));
    const me = lob('cc');
    api.tick(me, H, 400); api.tick(me, H, 500);
    assert.deepEqual(toasts, ['Your match is ready: <img src=x>'], 'once (the toast escapes it itself)');
    api.tick(lob('cc'), H, 300 + 48 * 3600000);
    assert.equal(toasts.length, 1, 'old news stays quiet');
    r.apply(ev('aa', 600, { t: 'set', q: 'q1', o: 'cc', w: 0, l: 3 }));
    api.tick(lob('own1'), H, 700);
    assert.equal(posted.length, 0, 'only the organizer writes it down');
    api.tick(lob('mod1'), H, 700);
    assert.equal(posted.length, 1);
    assert.equal(api.paneHtml({ lb: { id: 'l1', dm: {} }, room: r, pk: 'cc' }, H), 'No tournaments yet');
});
