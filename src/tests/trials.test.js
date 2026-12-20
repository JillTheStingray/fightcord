// node --test tests/      matchup trials (trials.js): the request, the addon list, the trial script's limits, a start
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TR = require('../trials.js');

test('trials: found by game and opponent, any rom of the game and any case', () => {
    assert.equal(TR.forMatchup('sfiii3nr1', 'Chun-Li')[0].id, '3s-chun-crmk');
    assert.equal(TR.forMatchup('sfiii3', 'chun-li').length, 1);
    assert.equal(TR.forMatchup('sfiii3nr1', 'Ken').length, 0);
    assert.equal(TR.forMatchup('kof98', 'Chun-Li').length, 0);
});

test('trials: the request is plain key=value lines, and the progress file reads back', () => {
    const t = TR.TRIALS[0];
    const req = TR.requestText(t, { auto: 'parry', hint: 'line\nbreak = here' });
    assert.match(req, /^trial=3s-chun-crmk$/m);
    assert.match(req, /^char=16$/m);
    assert.match(req, /^auto=parry$/m);
    assert.match(req, /^hint=line break   here$/m, 'no newline or "=" can break a value');
    const r = TR.parseOut('trial=3s-chun-crmk\r\nstatus=passed\r\nstreak=5\r\nbest=7\r\npassed=1\r\n');
    assert.deepEqual([r.trial, r.status, r.streak, r.best, r.passed], ['3s-chun-crmk', 'passed', 5, 7, 1]);
});

test('trials: other game addons stay listed; ours is added once', () => {
    assert.equal(TR.addonsText(null), TR.ADDONS);
    const theirs = 'addons_run = {\r\n\t"combo-trainer.lua",\r\n}\r\n';
    const both = TR.addonsText(theirs);
    assert.ok(both.startsWith(theirs.trim()) && /table\.insert\(addons_run, "fightcord-trial\.lua"\)/.test(both));
    assert.equal(TR.addonsText(both), both, 'already there: unchanged');
});

test('the trial script: quiet without a request, and it never takes over the training script or the system', () => {
    const lua = TR.LUA;
    assert.match(lua, /if not req then return end/, 'no request: nothing happens in normal training');
    assert.match(lua, /os\.remove\(REQ\)/, 'the request is used once');
    assert.ok(!/emu\.register(before|after|exit)|gui\.register\(/.test(lua), 'the training script owns the frame and exit hooks');
    assert.ok(!/os\.execute|io\.popen|loadstring|dofile/.test(lua), 'runs nothing else');
    const writes = lua.match(/memory\.write\w*\([^)]*\)/g) || [];
    assert.deepEqual(writes.sort(), ['memory.writebyte(M_GAUGE, timedSa()', 'memory.writebyte(M_STOCK, maxs)', 'memory.writebyte(M_UPDATE, 1)',
        'memory.writebyte(SA_SEL, sa - 1)', 'memory.writebyte(SEL_ID[1], want1)', 'memory.writebyte(SEL_ID[2], OPP)'],
        'its only memory writes pick the characters (and P1\'s Super Art) and fill P1\'s meter in full-meter trials');
});

test('starting a trial: installs the addon next to the training script, writes the request, opens training mode', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fctrial-'));
    const fb = path.join(root, 'emulator', 'fbneo');
    fs.mkdirSync(path.join(fb, 'fightcade'), { recursive: true });
    const addon = path.join(fb, 'fbneo-training-mode', 'games', 'sfiii3', 'addon');
    fs.mkdirSync(addon, { recursive: true });
    fs.writeFileSync(path.join(addon, 'addons.lua'), 'addons_run = { "mine.lua" }\r\n');
    const opened = [], toasts = [];
    global.window = global.window || {};
    window.__fcdOpenUri = (u) => opened.push(u);
    const data = {};
    const fc = {
        t: (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m)),
        log() {}, emit() {}, tick() {},
        config: () => ({ data, save() {} }),
        emu: { dir: () => path.join(fb, 'fightcade'), running: async () => false },
        ui: { toast: (title) => toasts.push(title) }
    };
    fc.log.error = () => {};
    const api = TR.start(fc);
    try {
        assert.equal(await api.start('3s-chun-crmk', 'sfiii3nr1'), true);
        assert.deepEqual(opened, ['fcade://training/fbneo/sfiii3nr1']);
        assert.match(fs.readFileSync(path.join(addon, 'fightcord-trial.req'), 'utf8'), /^trial=3s-chun-crmk$/m);
        assert.ok(fs.readFileSync(path.join(addon, 'fightcord-trial.lua'), 'utf8').includes('\r\n'), 'Windows line ends');
        const list = fs.readFileSync(path.join(addon, 'addons.lua'), 'utf8');
        assert.ok(list.includes('"mine.lua"') && list.includes('fightcord-trial.lua'));
        // an emulator already open: no trial (the request would be read by the next training session instead)
        fc.emu.running = async () => true;
        assert.equal(await api.start('3s-chun-crmk', 'sfiii3nr1'), false);
        assert.equal(opened.length, 1);
    } finally {
        delete window.__fcdOpenUri;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

/* ---------------------------------------------------------------- 4.1 combo trials */

const KEN = { id: 'ken-bnb', title: 'Ken: cr.MK into fireball', p1: { char: 'Ken', sa: 3 }, dummy: { char: 'Chun-Li', stance: 'crouch', pos: 'corner' },
    meter: 'full', goal: 3, steps: [{ n: '2MK', name: 'cr.MK', join: 'cancel', anim: 'b99c' }, { n: '236HP', name: 'Hadoken (HP)' }, { n: 'bogus!' }] };

test('combo trials: a trial becomes the request the trial script reads', () => {
    const f = TR.comboFields(KEN, 'combo');
    assert.equal(f.mode, 'combo');
    assert.equal(f.p1, 11);
    assert.equal(f.p1name, 'Ken');
    assert.equal(f.char, 16);
    assert.equal([f.stance, f.pos, f.meter, f.goal].join(' '), 'crouch corner full 3');
    assert.equal(f.steps, '2:MK:;236:HP:', 'bad steps are left out');
    assert.equal(f.anims, 'b99c;');
    assert.equal(f.names, 'cr.MK;Hadoken (HP)');
    const req = TR.requestText({ id: f.trial, char: f.char, goal: f.goal, luaTitle: f.title, luaHint: '' }, f);
    assert.match(req, /^steps=2:MK:;236:HP:$/m);
    assert.match(req, /^mode=combo$/m);
    // odd input can't break the request or the panel
    const g = TR.comboFields({ title: 'a=b\nc', goal: 99, steps: [{ n: '2MK', name: 'x;y:z' }], dummy: { stance: 'flying' } }, 'record');
    assert.equal(g.mode, 'record');
    assert.equal(g.goal, 10);
    assert.equal(g.stance, 'stand');
    assert.equal(g.names, 'x y z');
    assert.equal(g.p1, 0, 'any character');
});

test('combo trials: a recording comes back as named steps', () => {
    const r = TR.parseOut('trial=draft\nmode=record\nrecorded=2\nrsteps=2MK;236HP;j.HK\nranims=b99c;36bc;zz\nrhits=3\np1=11\nrsa=3\n');
    const steps = TR.recordedSteps(r);
    assert.deepEqual(steps.map(s => s.n), ['2MK', '236HP', 'j.HK']);
    assert.deepEqual(steps.map(s => s.anim), ['b99c', '36bc', ''], 'only real animation ids');
    assert.deepEqual(steps.map(s => s.name), ['cr.MK', 'Hadoken (HP)', 'j.HK']);
});

test('combo trials: the script has both modes and still only picks the dummy', () => {
    const lua = TR.LUA;
    assert.match(lua, /local MODE = cfg\.mode or "parry"/);
    assert.match(lua, /if MODE == "combo" or MODE == "record" then frame, draw = comboFrame, comboDraw end/);
    assert.ok(!/savestate\./.test(lua), 'nothing jumps back after an attempt: no save states (they also froze the game ~10 frames each)');
    assert.match(lua, /dm\.home/, 'the dummy walks back to its spot between attempts');
    assert.ok(!/savestate\.(save|load)\(\s*\d/.test(lua), 'never the training script\'s numbered slots');
    assert.ok(!/writePlayerOneMeter/.test(lua), 'not the training script\'s meter helper: its maximum is read before character select');
    assert.match(lua, /memory\.writebyte\(M_UPDATE, 1\)/, 'a full meter sets the stocks and tells the game to redraw them');
    assert.match(lua, /if METER ~= "full" or timedOn or attacking\(1\)/, 'never while a timed Super Art runs or a move is out');
});

test('Show me: a recording keeps its inputs, checked before the emulator replays them', () => {
    const r = TR.parseOut('trial=draft\nmode=record\nrecorded=1\nrsteps=2MK;236HP\nranims=b0e8;072c\nrhits=2\np1=11\nrsa=3\nrdemo=5*4,2*2,2e*3,5*2,2*2,3*2,6*2,6c*3\nrdist=69\n');
    assert.deepEqual(TR.recordedDemo(r), { d: '5*4,2*2,2e*3,5*2,2*2,3*2,6*2,6c*3', dist: 69 });
    for (const bad of ['', '5', '0*3', '5*3;rm', '5x*3', '5*3,', '5*1000', Array(400).fill('5*3').join(','), 'abcdefg*1'])
        assert.equal(TR.validDemo({ d: bad, dist: 0 }), false, 'refused: ' + bad.slice(0, 20));
    assert.equal(TR.validDemo({ d: '5abcdef*3' }), true, 'all six buttons at once is fine');
    assert.equal(TR.recordedDemo(TR.parseOut('trial=x\nrdemo=\n')), null, 'nothing recorded: the built-in player shows it instead');
    // it rides along in the request, with each step's join (links are what the timing feedback measures)
    const f = TR.comboFields(Object.assign({}, KEN, { demo: TR.recordedDemo(r), steps: [{ n: '2MK' }, { n: '236HP', join: 'cancel' }, { n: '2LP', join: 'link' }] }), 'combo');
    assert.equal(f.demo, '5*4,2*2,2e*3,5*2,2*2,3*2,6*2,6c*3');
    assert.equal(f.ddist, 69);
    assert.equal(f.joins, ';cancel;link');
    assert.equal(TR.comboFields(Object.assign({}, KEN, { demo: { d: '5*3;os.exit', dist: 1 } }), 'combo').demo, '', 'a bad demo never reaches the emulator');
});

test('the built-in player walks in close for links, lights and close moves, and stops when the bodies touch', () => {
    const L = TR.LUA;
    assert.match(L, /close = \(p\[3\] == "c"\)/);
    assert.match(L, /local NEAR = 70/);
    assert.match(L, /if s\.close or s\.btn == "LP" or s\.btn == "LK" or \(i > 1 and split\(cfg\.joins or "", ";"\)\[i\] == "link"\) then NEAR = 48 end/);
    assert.match(L, /d > NEAR and \(au\.stuck or 0\) < 8/);
    // stuck counts only while the dummy stands still (it may still be walking home)
    assert.match(L, /posx\(2\) == au\.lastx2/);
});

test('the trial script: fail reasons say what went wrong, in words', () => {
    const lua = TR.LUA;
    assert.match(lua, /" early: you were still recovering"/);
    assert.match(lua, /" late: the dummy had recovered"/);
    assert.match(lua, /": you did " \.\. cs\.wrong\.w \.\. ", the trial wants " \.\. stepName/);
    assert.match(lua, /\["236"\] = "qcf"/, 'moves named without numpad numbers');
    assert.ok(!/Wrong move: expected/.test(lua));
    // the demo only presses P1's buttons, waits for a free dummy, and lets the game forget the walk into place
    assert.match(lua, /press\("P1 " \.\. BTN\[ORDER\[string\.byte\(f\.b, k\) - 96\]\]\)/);
    assert.match(lua, /dmo\.t - \(dmo\.walked or 0\) > 25/);
    assert.match(lua, /\(dm\.free or 0\) > 20/);
    assert.ok(!/DBG/.test(lua), 'no debug traces left in');
});

test('starting a combo trial or a recording writes the request and opens training mode', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fccombo-'));
    const fb = path.join(root, 'emulator', 'fbneo');
    fs.mkdirSync(path.join(fb, 'fightcade'), { recursive: true });
    const addon = path.join(fb, 'fbneo-training-mode', 'games', 'sfiii3', 'addon');
    fs.mkdirSync(addon, { recursive: true });
    const opened = [], events = [];
    global.window = global.window || {};
    window.__fcdOpenUri = (u) => opened.push(u);
    let ticker = null, running = false;
    const fc = {
        t: (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m)),
        log() {}, emit: (n, d) => events.push([n, d]), tick: (fn) => { ticker = fn; },
        config: () => ({ data: {}, save() {} }),
        emu: { dir: () => path.join(fb, 'fightcade'), running: async () => running },
        ui: { toast() {} }
    };
    fc.log.error = () => {};
    const api = TR.start(fc);
    try {
        assert.equal(await api.startCombo({ title: 'Empty' }), false, 'no steps: nothing to practise');
        assert.equal(await api.startCombo(KEN), true);
        assert.match(fs.readFileSync(path.join(addon, 'fightcord-trial.req'), 'utf8'), /^p1=11$/m);
        assert.ok(!/^show=/m.test(fs.readFileSync(path.join(addon, 'fightcord-trial.req'), 'utf8')), 'Practice: no demo');
        assert.equal(await api.startCombo(KEN, { show: 1 }), true);
        assert.match(fs.readFileSync(path.join(addon, 'fightcord-trial.req'), 'utf8'), /^show=1$/m, 'Show me: one demo first');
        assert.equal(await api.startCombo({ dummy: { char: 'Ryu' } }, { mode: 'record' }), true, 'recording needs no steps');
        assert.match(fs.readFileSync(path.join(addon, 'fightcord-trial.req'), 'utf8'), /^mode=record$/m);
        assert.equal(opened.length, 3);
        // the emulator writes a recording: the editor hears about it once
        running = true;
        fs.writeFileSync(path.join(addon, 'fightcord-trial.out'), 'trial=draft\nmode=record\nstatus=recorded\nrecorded=1\nrsteps=2MK;236HP\nranims=b99c;36bc\nrhits=2\np1=11\nrdemo=5*3,2e*2\nrdist=60\n');
        await ticker();
        await ticker();
        const rec = events.filter(e => e[0] === 'trial:recorded');
        assert.equal(rec.length, 1);
        assert.equal(rec[0][1].p1, 'Ken');
        assert.deepEqual(rec[0][1].steps.map(s => s.name), ['cr.MK', 'Hadoken (HP)']);
        assert.deepEqual(rec[0][1].demo, { d: '5*3,2e*2', dist: 60 }, 'the inputs come along for Show me');
    } finally {
        delete window.__fcdOpenUri;
        fs.rmSync(root, { recursive: true, force: true });
    }
});
