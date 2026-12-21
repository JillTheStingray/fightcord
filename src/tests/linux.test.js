// node --test tests/      4.0.2 Linux: Windows-only features stay off and say why; the Linux tarball is well formed
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const zlib = require('zlib');

// load a module fresh as if Fightcord ran on another system (SUPPORTED is decided at load time)
function loadAs(platform, file) {
    const real = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
    try {
        const p = require.resolve(file);
        delete require.cache[p];
        return require(p);
    } finally {
        Object.defineProperty(process, 'platform', real);
        delete require.cache[require.resolve(file)];
    }
}

function fakeFc() {
    const blocks = [];
    const store = { data: {}, save() {} };
    return {
        blocks,
        config: (id, def) => { store.data = Object.assign({}, def); return store; },
        on() {}, own() {}, log() {},
        t: (s) => s,
        settings: { block: (b) => blocks.push(b), refresh() {} },
        modules: { get: () => null },
        emu: { running: () => Promise.resolve(false), match: () => null }
    };
}

test('fight stats and name tags are off on Linux and on Windows they are not', () => {
    assert.equal(loadAs('linux', '../fight-stats.js').supported, false);
    assert.equal(loadAs('linux', '../name-tags.js').supported, false);
    assert.equal(loadAs('win32', '../fight-stats.js').supported, true);
    assert.equal(loadAs('win32', '../name-tags.js').supported, true);
});

test('on Linux the names-in-the-picture settings say why instead of showing a switch', () => {
    const N = loadAs('linux', '../name-tags.js');
    const fc = fakeFc();
    N.start(fc);
    const b = fc.blocks.find(x => x.id === 'name-tags');
    assert.ok(b, 'the block is still there, so people see why');
    assert.ok(!b.fields.some(f => f.type === 'switch'), 'no switch that would do nothing');
    assert.ok(b.fields.some(f => f.type === 'note' && /Windows PowerShell/.test(f.label)));
    // a match starting does not try to start the PowerShell helper
    assert.doesNotThrow(() => N.showPreview());
});

test('the Linux note is translated', () => {
    const note = 'Names in the game picture need Windows PowerShell, so they can’t be shown here.';
    const goals = '3rd Strike goals need Windows PowerShell, so they can’t be counted here.';
    for (const f of ['../i18n-pt.js', '../i18n-es.js']) {
        const s = require(f).strings;
        assert.ok(s[note], f + ' has the name-tags note');
        assert.ok(s[goals], f + ' has the goals note');
    }
});

// the tarball writer lives in installer/linux (repo layout) or ../fightcord/installer/linux (dev layout)
const MAKE_TAR = [path.join(__dirname, '..', '..', 'installer', 'linux', 'make-tar.js'),
    path.join(__dirname, '..', '..', 'fightcord', 'installer', 'linux', 'make-tar.js')].find(p => fs.existsSync(p));

function readTar(buf) {
    const out = [];
    for (let off = 0; off + 512 <= buf.length;) {
        const h = buf.slice(off, off + 512);
        if (h.every(b => b === 0)) break;
        const str = (a, n) => h.slice(a, a + n).toString('utf8').replace(/\0.*$/s, '');
        const size = parseInt(str(124, 12), 8) || 0;
        let sum = 0;
        for (let i = 0; i < 512; i++) sum += (i >= 148 && i < 156) ? 32 : h[i];
        const pre = str(345, 155), name = str(0, 100);
        out.push({ name: pre ? pre + '/' + name : name, mode: parseInt(str(100, 8), 8), type: str(156, 1), size,
            sumOk: sum === parseInt(str(148, 8), 8), magic: str(257, 6), data: buf.slice(off + 512, off + 512 + size) });
        off += 512 + Math.ceil(size / 512) * 512;
    }
    return out;
}

test('the Linux tarball: one folder, install.sh executable with LF endings, the payload and its version', { skip: !MAKE_TAR }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fcord-tar-'));
    try {
        const stage = path.join(tmp, 'stage');
        const deep = path.join(stage, 'fightcord', 'node_modules', 'some-package-with-a-long-name', 'lib', 'deeper', 'and-deeper', 'still-going');
        fs.mkdirSync(deep, { recursive: true });
        fs.writeFileSync(path.join(stage, 'inject.js'), '/* Fightcord loader */\n');
        fs.writeFileSync(path.join(stage, 'fightcord', 'fightcord-core.js'), 'module.exports = {};\n');
        fs.writeFileSync(path.join(deep, 'a-file-name-that-makes-the-whole-path-longer-than-one-hundred-bytes.js'), 'x');
        const sh = path.join(tmp, 'install.sh');
        fs.writeFileSync(sh, '#!/usr/bin/env bash\r\necho hi\r\n');           // a Windows checkout may have CRLF
        const out = path.join(tmp, 'dist', 'fightcord-9.8.7-linux.tar.gz');
        cp.execFileSync(process.execPath, [MAKE_TAR, stage, sh, '9.8.7', out], { stdio: 'pipe' });

        const entries = readTar(zlib.gunzipSync(fs.readFileSync(out)));
        assert.ok(entries.length > 5);
        assert.ok(entries.every(e => e.sumOk), 'every header checksum is right');
        assert.ok(entries.every(e => e.magic === 'ustar'), 'ustar headers');
        assert.ok(entries.every(e => e.name.startsWith('fightcord-9.8.7-linux/')), 'everything in one folder');
        const byName = Object.fromEntries(entries.map(e => [e.name, e]));
        const inst = byName['fightcord-9.8.7-linux/install.sh'];
        assert.equal(inst.mode, 0o755, 'install.sh can be run');
        assert.equal(inst.data.toString(), '#!/usr/bin/env bash\necho hi\n', 'LF only, bash refuses CR');
        assert.equal(byName['fightcord-9.8.7-linux/payload/version'].data.toString(), '9.8.7\n');
        assert.equal(byName['fightcord-9.8.7-linux/payload/inject.js'].mode, 0o644);
        assert.ok(byName['fightcord-9.8.7-linux/payload/fightcord/fightcord-core.js']);
        assert.ok(entries.some(e => e.name.length > 100 && e.name.endsWith('longer-than-one-hundred-bytes.js')), 'long paths survive (ustar prefix)');
        assert.ok(entries.filter(e => e.type === '5').every(e => e.mode === 0o755), 'folders can be entered');
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('the tarball writer refuses a bad version', { skip: !MAKE_TAR }, () => {
    const r = cp.spawnSync(process.execPath, [MAKE_TAR, '.', 'x', '1.0; rm', 'out.tgz'], { encoding: 'utf8' });
    assert.notEqual(r.status, 0);
});
