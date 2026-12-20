// node --test tests/      Fightcord 4.0 layout: which layout, the match panel's width rule, the meter, live matches
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const L3 = require('../layout3.js');
const L4 = require('../layout4.js');

test('layout mode: 4.0 is the new default, an old "Classic" stays Classic, a chosen mode wins', () => {
    assert.equal(L3.modeOf(undefined), '4');
    assert.equal(L3.modeOf({}), '4');
    assert.equal(L3.modeOf({ enabled: true }), '4', 'the 3.x "New" layout moves up to 4.0');
    assert.equal(L3.modeOf({ enabled: false }), 'classic');
    assert.equal(L3.modeOf({ enabled: true, mode: '3' }), '3');
    assert.equal(L3.modeOf({ enabled: false, mode: '4' }), '4', 'the mode is what counts once there is one');
    assert.equal(L3.modeOf({ mode: 'nonsense', enabled: false }), 'classic');
    assert.deepEqual(L3.MODE_ORDER, ['4', '3', 'classic'], 'listed newest first');
    assert.ok(L3.MODE_ORDER.every(k => L3.MODES[k]));
});

test('match panel: beside the chat when there is room, else a strip of icons', () => {
    assert.equal(L4.panelState(1440, {}), 'dock');
    assert.equal(L4.panelState(L4.DOCK_MIN, {}), 'dock');
    assert.equal(L4.panelState(L4.DOCK_MIN - 1, {}), 'strip');
    assert.equal(L4.panelState(1920, { panel: 'strip' }), 'strip', 'folded by hand stays folded');
    assert.equal(L4.panelState(0, null), 'strip');
});

test('super-meter: the last 10 sets oldest first, results as w / l / d / u, empty slots after', () => {
    const sets = [{ result: 'won' }, { result: 'lost' }, { result: 'draw' }, { result: null }];
    assert.deepEqual(L4.meterOf(sets), ['w', 'l', 'd', 'u', '', '', '', '', '', '']);
    const many = Array.from({ length: 14 }, (_, i) => ({ result: i < 4 ? 'lost' : 'won' }));
    const m = L4.meterOf(many);
    assert.equal(m.length, 10);
    assert.ok(m.every(k => k === 'w'), 'only the last 10 count');
    assert.deepEqual(L4.meterOf(null, 3), ['', '', '']);
});

test('live now: players sharing a quark in this channel, two per match', () => {
    const users = {
        a: { playing: { quarkId: 'q1', channelId: 'c1', port: 1, gameId: 'g' } },
        b: { playing: { quarkId: 'q1', channelId: 'c1', port: 1, gameId: 'g' } },
        c: { playing: { quarkId: 'q2', channelId: 'c2' } },
        d: { playing: null },
        e: {}
    };
    const live = L4.liveOf(users, 'c1');
    assert.equal(live.length, 1);
    assert.deepEqual(live[0].players, ['a', 'b']);
    assert.equal(live[0].port, 1);
    assert.equal(L4.liveOf(users, '').length, 2, 'no channel: every match');
    assert.deepEqual(L4.liveOf(null, 'c1'), []);
});

test('the queue timer reads as m:ss', () => {
    assert.equal(L4.clock(0), '0:00');
    assert.equal(L4.clock(43000), '0:43');
    assert.equal(L4.clock(125000), '2:05');
    assert.equal(L4.clock(-5), '0:00');
});
