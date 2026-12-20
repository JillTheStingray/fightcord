// node --test tests/      combo trials: 3rd Strike moves, the notation, and turning inputs into notation (trial-moves.js)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const M = require('../trial-moves.js');

// a stick path as direction changes: [[dir, frame], ...]
const H = (pairs) => pairs.map(([d, f]) => ({ d, f }));

test('trial moves: the character ids are the game\'s, and names / aliases find them', () => {
    assert.equal(M.charName(16), 'Chun-Li');
    assert.equal(M.charName('11'), 'Ken');
    assert.equal(M.charName('gouki'), 'Akuma');
    assert.equal(M.charName('chunli'), 'Chun-Li');
    assert.equal(M.charId('Remy'), 20);
    assert.equal(M.charName(0), null, 'Gill is not a pick');
    assert.equal(M.charName(15), null);
    assert.equal(M.chars().length, 19);
    assert.ok(M.chars().every(c => M.MOVES[c.name]), 'every pick has a move list');
});

test('trial moves: every move in the lists is valid notation', () => {
    for (const [name, m] of Object.entries(M.MOVES)) {
        for (const kind of ['command', 'special', 'super', 'other']) {
            for (const mv of m[kind] || []) assert.ok(M.parse(mv[1]), name + ' ' + mv[0] + ': ' + mv[1]);
        }
        assert.equal((m.super || []).length, 3, name + ' has three Super Arts');
    }
    for (const s of M.SYSTEM) assert.ok(M.parse(s[1]), s[0]);
});

test('trial moves: notation reads both spellings and writes one', () => {
    assert.equal(M.canon('cr.MK'), '2MK');
    assert.equal(M.canon('2MK'), '2MK');
    assert.equal(M.canon('st.HP'), 'HP');
    assert.equal(M.canon('5HP'), 'HP');
    assert.equal(M.canon(' 236 HP '), '236HP');
    assert.equal(M.canon('j.hk'), 'j.HK');
    assert.equal(M.canon('[4]6K'), '[4]6K');
    assert.equal(M.canon('Dash'), '66');
    assert.equal(M.canon('low parry'), 'lparry');
    for (const bad of ['', 'x9', '236', 'HPX', 'j.']) assert.equal(M.parse(bad), null, JSON.stringify(bad));
    assert.equal(M.label('2MK'), 'cr.MK');
    assert.equal(M.label('LP+LK'), 'Throw');
    assert.equal(M.label('236HP'), '236 HP');
    assert.equal(M.compile('j.HK'), ':HK:j');
    assert.equal(M.compile('236HP'), '236:HP:');
    assert.equal(M.compile('parry'), 'parry::');
    // close-range steps carry a flag, so the built-in player walks in close enough
    assert.equal(M.compile('cl.HP'), ':HP:c');
    assert.equal(M.compile('5HP'), ':HP:');
});

test('trial moves: inputs become notation, the strongest motion first', () => {
    // a quick fireball motion, HP on frame 10
    assert.equal(M.detect(H([[2, 2], [3, 5], [6, 8]]), 10, 'HP'), '236HP');
    // forward, down, down-forward: a dragon punch, not a fireball
    assert.equal(M.detect(H([[6, 1], [2, 4], [3, 7]]), 9, 'LP'), '623LP');
    // two quarter circles: a super
    assert.equal(M.detect(H([[2, 1], [3, 3], [6, 5], [2, 9], [3, 11], [6, 13]]), 15, 'P'), '236236P');
    // half circle back
    assert.equal(M.detect(H([[6, 1], [3, 3], [2, 5], [1, 7], [4, 9]]), 11, 'K'), '63214K');
    // a charge held 45 frames, then forward
    assert.equal(M.detect(H([[4, 10], [6, 55]]), 57, 'K'), '[4]6K');
    // held too short: just a forward kick
    assert.equal(M.detect(H([[4, 10], [6, 30]]), 32, 'MK'), '6MK');
    // too slow: the motion ended long ago, so it's a plain button
    assert.equal(M.detect(H([[2, 1], [3, 4], [6, 7], [5, 9]]), 60, 'HP'), 'HP');
    // a full turn
    assert.equal(M.detect(H([[6, 1], [3, 3], [2, 5], [1, 7], [4, 9], [7, 11], [8, 13]]), 15, 'P'), '360P');
    // down held a long time first, then a quick 3, 6: still a fireball
    assert.equal(M.detect(H([[2, 1], [3, 50], [6, 53]]), 55, 'HP'), '236HP');
    // a charge split over down-back and back still adds up
    assert.equal(M.detect(H([[1, 10], [4, 30], [6, 55]]), 56, 'P'), '[4]6P');
    // holding down: a crouching normal; nothing held: standing
    assert.equal(M.detect(H([[2, 1]]), 40, 'MK'), '2MK');
    assert.equal(M.detect([], 40, 'MK'), 'MK');
});

test('trial moves: a press counts for a step the way a player means it', () => {
    assert.ok(M.matches('2MK', '2MK'));
    assert.ok(M.matches('cr.MK', '3MK'), 'down-forward is still crouching');
    assert.ok(M.matches('236P', '236HP'), 'P is any punch');
    assert.ok(!M.matches('236P', '236PP'), 'EX is its own step');
    assert.ok(M.matches('236PP', '236PPP'));
    assert.ok(M.matches('236HP', '236236HP'), 'a super motion also made the fireball');
    assert.ok(M.matches('236HP', '41236HP'));
    assert.ok(M.matches('j.HK', '9HK') && M.matches('j.HK', 'HK'), 'any direction in the air');
    assert.ok(M.matches('cl.HP', 'HP'), 'close or far is the game\'s choice');
    assert.ok(!M.matches('2MK', 'MK'));
    assert.ok(!M.matches('236HP', '214HP'));
    assert.ok(!M.matches('6MP', 'MP'), 'a command normal needs its direction');
    assert.ok(M.matches('parry', 'parry') && !M.matches('parry', 'lparry'));
});

test('trial moves: a recorded press gets its move\'s name', () => {
    assert.equal(M.nameFor('Ryu', '236HP'), 'Hadoken (HP)');
    assert.equal(M.nameFor('Ken', '623PP'), 'Shoryuken (EX)');
    assert.equal(M.nameFor('Chun-Li', '[2]8KK'), 'Spinning Bird Kick (EX)');
    assert.equal(M.nameFor(11, '236236K'), 'Shinryuken');
    assert.equal(M.nameFor('Ken', '236236K', 3), 'Shippu Jinraikyaku', 'the picked Super Art wins a shared input');
    assert.equal(M.nameFor('Ken', '236236K', 1), 'Shinryuken', 'not the picked one: the first that fits');
    assert.equal(M.nameFor('Ryu', '6MP'), 'Collarbone Breaker');
    assert.equal(M.nameFor('Ryu', '2MK'), 'cr.MK');
    assert.equal(M.nameFor('Akuma', '623PPP'), 'Ashura Senku');
    assert.equal(M.nameFor('nobody', '2MK'), 'cr.MK');
});

test('inputs are drawn as icons and badges, with no numbers left in what people read', () => {
    const visible = (h) => h.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '');
    for (const n of ['2MK', '236HP', '623P', '[4]6K', '63214K', '236236K', '360P', '720P', 'j.HK', '6MK', '66', '28', 'parry', 'lparry', 'LP+LK', '41236HK', '[2]8K', '222P']) {
        const h = M.inputHtml(n);
        assert.ok(!/\d/.test(visible(h)), n + ' shows no numbers: ' + visible(h));
        assert.ok(/class="tcIn"/.test(h), n);
    }
    assert.equal((M.motionHtml('236236').match(/<svg/g) || []).length, 2, 'a double quarter circle is two arcs');
    assert.ok((M.motionHtml('236').match(/L/g) || []).length > 8, 'a quarter circle is a smooth curve');
    assert.equal((M.motionHtml('623').match(/L/g) || []).length, 5, 'a dragon punch is a zig-zag through three directions (3 lines + the arrowhead)');
    assert.match(M.motionHtml('[4]6'), /class="hold"/, 'a charge has the hold ring');
    assert.match(M.buttonsHtml('HP'), /tcBt h">HP</);
    assert.match(M.buttonsHtml('LP+LK'), /tcPl/);
    assert.ok(!/[<>"]/.test(M.inputHtml('<img src=x onerror=1>').replace(/<\/?span[^>]*>/g, '')), 'odd text is stripped, not drawn as HTML');
});
