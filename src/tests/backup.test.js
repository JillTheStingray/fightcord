// node --test tests/      automatic backups (backup.js) and restoring at the next start (fightcord-core.js), 4.2
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// the core keeps its files next to itself: a copy in a temp folder has its own
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fcbackup-'));
['fightcord-core.js', 'backup.js'].forEach(f => fs.copyFileSync(path.join(__dirname, '..', f), path.join(home, f)));
const core = require(path.join(home, 'fightcord-core.js'));
const bk = require(path.join(home, 'backup.js'));
const C = core._test;
const put = (f, v) => fs.writeFileSync(path.join(home, f), JSON.stringify(v));
const get = (f) => JSON.parse(fs.readFileSync(path.join(home, f), 'utf8'));
const has = (f) => fs.existsSync(path.join(home, f));
const at = (y, m, d, h) => new Date(y, m - 1, d, h || 12, 5, 9).getTime();

test('names: a time in, the same time out; anything else is not ours', () => {
    const t = at(2026, 12, 22, 18);
    assert.equal(bk.fileName(t), 'fightcord-2026-12-22_18-05-09.json');
    assert.deepEqual(bk.parseName(bk.fileName(t)), { name: bk.fileName(t), at: t, undo: false });
    assert.equal(bk.parseName(bk.fileName(t, true)).undo, true);
    ['', null, 'notes.json', '../fightcord-2026-12-22_18-05-09.json', 'fightcord-2026-12-22_18-05-09.json.tmp'].forEach(n => assert.equal(bk.parseName(n), null));
});

test('rotation: the last 7 stay, restores’ own copies are counted apart, other files are never touched', () => {
    const autos = Array.from({ length: 10 }, (x, i) => bk.fileName(at(2026, 12, i + 1)));
    const undos = Array.from({ length: 5 }, (x, i) => bk.fileName(at(2026, 12, i + 1), true));
    const gone = bk.tooOld(autos.concat(undos, ['my-own.json', 'fightcord.txt']));
    assert.deepEqual(gone.sort(), autos.slice(0, 3).concat(undos.slice(0, 2)).sort());
    assert.deepEqual(bk.tooOld(autos.slice(0, 7)), []);
});

test('due: once a day; a copy from a restore does not count', () => {
    const now = at(2026, 12, 22, 9);
    assert.equal(bk.due([], now), true);
    assert.equal(bk.due([bk.fileName(at(2026, 12, 22, 1))], now), false);
    assert.equal(bk.due([bk.fileName(at(2026, 12, 21, 23))], now), true);
    assert.equal(bk.due([bk.fileName(at(2026, 12, 22, 1), true)], now), true);
    assert.equal(bk.due([bk.fileName(at(2027, 1, 5))], now), true, 'the clock was set back: still one a day');
});

test('what is in it: settings always, history only when asked', () => {
    put('look-config.json', { color: 'red' });
    put('match-history.json', { v: 2, sets: [{ at: 1, opp: 'A' }] });
    put('rank-history.json', []);
    put('other.json', { no: 1 });
    assert.deepEqual(Object.keys(C.exportAll().files).filter(f => !/^fightcord-core/.test(f)), ['look-config.json'], 'a setup code or old backup never holds history');
    assert.deepEqual(Object.keys(C.exportAll(true).files).sort().filter(f => !/^fightcord-core/.test(f)), ['look-config.json', 'match-history.json', 'rank-history.json']);
});

test('restore: nothing changes until the next start, then it is back, and how it was is saved first', () => {
    const backup = C.exportAll(true);
    put('look-config.json', { color: 'blue' });
    put('match-history.json', { v: 2, sets: [] });
    const undo = path.join(home, 'elsewhere', bk.fileName(Date.now(), true));
    C.queueRestore(backup, undo);
    assert.equal(C.pendingRestore(), true);
    assert.equal(get('look-config.json').color, 'blue', 'not while it runs');

    assert.ok(C.applyRestore() >= 3);
    assert.equal(get('look-config.json').color, 'red');
    assert.equal(get('match-history.json').sets.length, 1);
    assert.equal(C.pendingRestore(), false, 'only once');
    assert.equal(C.applyRestore(), 0);
    const was = JSON.parse(fs.readFileSync(undo, 'utf8'));
    assert.equal(was.files['look-config.json'].color, 'blue', 'the undo copy');
    assert.equal(was.files['match-history.json'].sets.length, 0);
});

test('restore: a start cut short halfway keeps the first undo copy and finishes next time', () => {
    const backup = C.exportAll(true);
    const undo = path.join(home, 'elsewhere', 'cut-short.json');
    fs.writeFileSync(undo, '{"files":{"mark":{}}}');                 // the first try got this far
    put('look-config.json', { color: 'green' });
    C.queueRestore(backup, undo);
    C.applyRestore();
    assert.equal(get('look-config.json').color, 'red');
    assert.ok(JSON.parse(fs.readFileSync(undo, 'utf8')).files.mark, 'not overwritten by the half-restored state');
});

test('restore: only our files, and not a file that is no backup', () => {
    assert.throws(() => C.queueRestore({ files: {} }, ''));
    assert.throws(() => C.queueRestore({ files: { 'x.js': {} } }, ''));
    assert.throws(() => C.queueRestore(null, ''));
    C.queueRestore({ files: { 'look-config.json': { color: 'red' }, '../evil.json': {}, 'fightcord-core.js': {}, 'other.json': { hacked: 1 } } }, '');
    C.applyRestore();
    assert.equal(get('other.json').no, 1);
    assert.ok(!fs.existsSync(path.join(home, '..', 'evil.json')));
    put('fightcord-restore.json', 'x');
    fs.writeFileSync(path.join(home, 'fightcord-restore.json'), '{"backup": {"fil');
    assert.equal(C.applyRestore(), 0, 'a damaged one is dropped');
    assert.equal(has('fightcord-restore.json'), false);
});

test('making one: the file, the list, a full folder', async () => {
    const dir = path.join(home, 'backups');
    fs.mkdirSync(dir);
    for (let i = 1; i <= 8; i++) fs.writeFileSync(path.join(dir, bk.fileName(at(2026, 11, i))), '{}');
    const stop = [];
    const fc = { t: (s) => s, log: Object.assign(() => {}, { warn() {} }), files: { saveAt: (p, t, cb) => C.writeKept(p, t, cb) },
        config: Object.assign(() => ({ data: { on: true }, save() {} }), { exportAll: C.exportAll, pendingRestore: C.pendingRestore, queueRestore: C.queueRestore }),
        guard: (f) => f, own: (f) => stop.push(f), tick() {}, app: { me: () => 'me', inMatch: () => false } };
    const api = bk.start(fc);
    api._dir(dir);
    const name = await api.make();
    assert.ok(name);
    assert.equal(api.list().length, 7);
    assert.equal(api.list()[0].name, name, 'newest first');
    assert.ok(api.list()[0].size > 20);
    api.restore(name);
    assert.equal(C.pendingRestore(), true);
    C.applyRestore();
    assert.equal(api.list().filter(b => b.undo).length, 1);
    assert.throws(() => api.restore('../look-config.json'));
    api._dir('');
    assert.equal(await api.make(), '', 'no folder: says so instead of throwing');
    assert.ok(api.error);
    stop.forEach(f => f());
});
