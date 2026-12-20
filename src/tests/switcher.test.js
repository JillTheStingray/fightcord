// node --test tests/      Fightcord 4.0 part 2: the quick switcher's search, the shortcuts' key matching,
// the after-set plate's window, the member row's signature
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const SW = require('../switcher.js');
const L4 = require('../layout4.js');
const ML = require('../member-list.js');

const items = [
    { kind: 'action', id: 'find', label: 'Find a match' },
    { kind: 'game', id: 'sfiii3nr1', label: 'Street Fighter III 3rd Strike', words: 'sfiii3nr1' },
    { kind: 'game', id: 'kof98', label: 'The King of Fighters 98', words: 'kof98' },
    { kind: 'player', id: 'Kira', label: 'Kira' },
    { kind: 'player', id: 'tech_kid', label: 'tech_kid' },
    { kind: 'player', id: 'Akimbo', label: 'Akimbo' },
    { kind: 'setting', id: 'appearance/layout3', label: 'Layout', words: 'Fightcord 4.0 Fightcord 3.0 Classic' }
];
const ids = (list) => list.map(x => x.id);

test('quick switcher: whole word beats a prefix beats a word start beats inside', () => {
    assert.equal(SW.scoreWord('Kira', 'kira'), 100);
    assert.equal(SW.scoreWord('Kira', 'ki'), 80);
    assert.equal(SW.scoreWord('tech_kid', 'ki'), 60, 'after an underscore counts as a word start');
    assert.equal(SW.scoreWord('Akimbo', 'ki'), 40);
    assert.equal(SW.scoreWord('Akimbo', 'zz'), 0);
    assert.equal(SW.scoreWord('a.b(c', 'b('), 60, 'odd characters are matched as text, not a pattern');
    const r = ids(SW.search(items, 'ki'));
    assert.equal(r[0], 'Kira');
    assert.ok(r.indexOf('tech_kid') < r.indexOf('Akimbo'), 'a word start before a match inside');
    assert.ok(r.indexOf('kof98') < r.indexOf('Akimbo'), '"King" starts a word');
});

test('quick switcher: every word has to match; extra words count less than the label', () => {
    assert.deepEqual(ids(SW.search(items, 'street 3rd')), ['sfiii3nr1']);
    assert.deepEqual(ids(SW.search(items, 'sfiii3')), ['sfiii3nr1'], 'the rom name is one of its words');
    assert.deepEqual(ids(SW.search(items, 'classic')), ['appearance/layout3']);
    assert.deepEqual(ids(SW.search(items, 'street zz')), []);
});

test('quick switcher: an empty box shows your recent picks first, then actions and games', () => {
    const r = SW.search(items, '  ', [{ kind: 'player', id: 'Akimbo' }, { kind: 'game', id: 'kof98' }, { kind: 'player', id: 'gone' }]);
    assert.deepEqual(ids(r), ['Akimbo', 'kof98', 'find', 'sfiii3nr1']);
    assert.ok(r[0].recent && r[1].recent && !r[2].recent);
    let rec = [];
    for (let i = 0; i < 12; i++) rec = SW.remember(rec, { kind: 'player', id: 'p' + i });
    assert.equal(rec.length, SW.RECENT_MAX);
    assert.equal(rec[0].id, 'p11');
    rec = SW.remember(rec, { kind: 'player', id: 'p5' });
    assert.equal(rec[0].id, 'p5');
    assert.equal(rec.filter(x => x.id === 'p5').length, 1, 'picked again: moved to the front, not twice');
});

test('shortcuts: the combo has to match exactly, Cmd counts as Ctrl', () => {
    const k = (key, o) => Object.assign({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false }, o || {});
    assert.ok(SW.matchKey(k('k', { ctrlKey: true }), 'Ctrl+K'));
    assert.ok(SW.matchKey(k('k', { metaKey: true }), 'Ctrl+K'));
    assert.ok(!SW.matchKey(k('k', { ctrlKey: true, shiftKey: true }), 'Ctrl+K'));
    assert.ok(!SW.matchKey(k('k'), 'Ctrl+K'));
    assert.ok(SW.matchKey(k('M', { ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+M'));
    assert.ok(SW.matchKey(Object.assign(k('µ', { ctrlKey: true, shiftKey: true }), { code: 'KeyM' }), 'Ctrl+Shift+M'), 'another keyboard layout: the key position');
    assert.ok(SW.matchKey(k('ArrowUp', { altKey: true }), 'Alt+ArrowUp'));
    assert.ok(!SW.matchKey(k('ArrowUp', { altKey: true, shiftKey: true }), 'Alt+ArrowUp'));
    assert.ok(SW.matchKey(k('/', { ctrlKey: true }), 'Ctrl+/'));
    assert.ok(!SW.matchKey(k('/', { ctrlKey: true, altKey: true }), 'Ctrl+/'));
    // every shortcut Fightcord handles itself has Ctrl or Alt in it (the chat box is usually focused)
    SW.KEYS.filter(x => x.own).forEach(x => assert.ok(/^(Ctrl|Alt)\+/.test(x.combo), x.combo));
});

test('shortcuts: typing somewhere, and stepping through your game channels', () => {
    assert.ok(SW.typing({ tagName: 'INPUT' }));
    assert.ok(SW.typing({ tagName: 'textarea' }));
    assert.ok(SW.typing({ tagName: 'DIV', isContentEditable: true }));
    assert.ok(!SW.typing({ tagName: 'DIV' }));
    assert.ok(!SW.typing(null));
    assert.equal(SW.stepChannel(['a', 'b', 'c'], 'b', 1), 'c');
    assert.equal(SW.stepChannel(['a', 'b', 'c'], 'c', 1), 'a', 'wraps round');
    assert.equal(SW.stepChannel(['a', 'b', 'c'], 'a', -1), 'c');
    assert.equal(SW.stepChannel(['a', 'b', 'c'], 'lobby', 1), 'a', 'from somewhere else: the first');
    assert.equal(SW.stepChannel(['a'], 'a', 1), '', 'nowhere to go');
    assert.equal(SW.stepChannel([], 'a', 1), '');
});

test('after a set: on top until the next set starts, you dismiss it, or ten minutes pass', () => {
    const set = { opp: 'Kira', result: 'won' };
    assert.ok(L4.afterShows({ set, seen: 1000 }, 1000 + 60e3));
    assert.ok(!L4.afterShows({ set, seen: 1000 }, 1000 + L4.AFTER_MS));
    assert.ok(!L4.afterShows({ set, seen: 1000, dismissed: true }, 2000));
    assert.ok(!L4.afterShows({ set, seen: 1000, next: true }, 2000));
    assert.ok(!L4.afterShows(null, 0));
    assert.ok(!L4.afterShows({ seen: 1000 }, 2000));
});

test('member row: what it shows is its signature (4.0, the rank and their main redraw it)', () => {
    const base = { country: 'Japan', flagCss: '', ping: 40, net: '', top: null, bars: true, gameTxt: '', friend: false, noteDots: '', live: '', pres: '', vs: null, quick: true, mate: '', status: '' };
    const a = ML.rowSig(base);
    assert.equal(ML.rowSig(Object.assign({}, base)), a);
    assert.notEqual(ML.rowSig(Object.assign({}, base, { four: true })), a, '3.0 -> 4.0 redraws');
    const four = ML.rowSig(Object.assign({}, base, { four: true, rank: 'A' }));
    assert.notEqual(ML.rowSig(Object.assign({}, base, { four: true, rank: 'A', main: 'Ken' })), four, 'a main found redraws');
    assert.notEqual(ML.rowSig(Object.assign({}, base, { four: true, rank: 'S' })), four);
});

test('settings: the features list in groups, every feature in exactly one, App last', () => {
    const { groupPlugins, PLUGINS } = require('../fightcord.js')._groups;
    const groups = groupPlugins(PLUGINS);
    const files = groups.reduce((a, g) => a.concat(g[1].map(p => p[0])), []);
    assert.equal(files.length, PLUGINS.length);
    assert.equal(new Set(files).size, PLUGINS.length);
    assert.equal(groups[groups.length - 1][0], 'App');
    assert.ok(groups.every(g => g[1].length > 0), 'no empty group');
    const few = groupPlugins([['chat-extras.js', 'Chat extras'], ['nope.js', 'Nope']]);
    assert.deepEqual(few.map(g => g[0]), ['Chat', 'App']);
});
