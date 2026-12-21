#!/usr/bin/env node
// Writes the Linux release (fightcord-<version>-linux.tar.gz) from the build's staged payload,
// so a Windows build (build.ps1) ships it too. build.sh does the same job with tar on Linux.
//
//   node installer/linux/make-tar.js <stage dir> <install.sh> <version> <out .tar.gz>
//
// The archive holds one folder, fightcord-<version>-linux/, with install.sh (mode 755) and
// payload/ (inject.js, fightcord/, version). Windows has no execute bit, so the modes are set
// here; plain ustar (paths up to 255 characters), gzip from Node, no dependencies.
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const [stage, installSh, version, out] = process.argv.slice(2);
if (!stage || !installSh || !version || !out) {
    console.error('usage: make-tar.js <stage dir> <install.sh> <version> <out .tar.gz>');
    process.exit(2);
}
if (!/^\d+(\.\d+)*$/.test(version)) { console.error('bad version: ' + version); process.exit(2); }

const top = 'fightcord-' + version + '-linux';
const MTIME = Math.floor(Date.now() / 1000);
const blocks = [];

function octal(n, width) {
    return n.toString(8).padStart(width - 1, '0') + '\0';
}

// ustar: a name over 100 bytes is split at a '/' into prefix (<= 155) + name (<= 100)
function splitName(name) {
    if (Buffer.byteLength(name) <= 100) return ['', name];
    for (let i = name.length - 1; i > 0; i--) {
        if (name[i] !== '/') continue;
        const pre = name.slice(0, i), rest = name.slice(i + 1);
        if (Buffer.byteLength(pre) <= 155 && Buffer.byteLength(rest) <= 100 && rest) return [pre, rest];
    }
    throw new Error('path too long for the tarball: ' + name);
}

function header(name, size, mode, type) {
    const h = Buffer.alloc(512);
    const [pre, base] = splitName(name);
    h.write(base, 0, 100, 'utf8');
    h.write(octal(mode, 8), 100, 8, 'ascii');
    h.write(octal(0, 8), 108, 8, 'ascii');            // uid
    h.write(octal(0, 8), 116, 8, 'ascii');            // gid
    h.write(octal(size, 12), 124, 12, 'ascii');
    h.write(octal(MTIME, 12), 136, 12, 'ascii');
    h.fill(' ', 148, 156);                             // checksum is summed as spaces
    h.write(type, 156, 1, 'ascii');
    h.write('ustar\0', 257, 6, 'ascii');
    h.write('00', 263, 2, 'ascii');
    h.write(pre, 345, 155, 'utf8');
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += h[i];
    h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
    return h;
}

function addDir(name) {
    blocks.push(header(name.replace(/\/?$/, '/'), 0, 0o755, '5'));
}

function addFile(name, data, mode) {
    blocks.push(header(name, data.length, mode, '0'));
    blocks.push(data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) blocks.push(Buffer.alloc(pad));
}

function addTree(dir, name) {
    addDir(name);
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
        const p = path.join(dir, e.name), n = name + '/' + e.name;
        if (e.isDirectory()) addTree(p, n);
        else if (e.isFile()) addFile(n, fs.readFileSync(p), 0o644);
    }
}

addDir(top);
// install.sh must stay LF (bash refuses "\r"); a Windows checkout may have converted it
const sh = fs.readFileSync(installSh, 'utf8').replace(/\r\n/g, '\n');
addFile(top + '/install.sh', Buffer.from(sh, 'utf8'), 0o755);
addTree(stage, top + '/payload');
addFile(top + '/payload/version', Buffer.from(version + '\n'), 0o644);
blocks.push(Buffer.alloc(1024));                       // two empty blocks end the archive

fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, zlib.gzipSync(Buffer.concat(blocks), { level: 9 }));
console.log('Built ' + out + ' (' + Math.round(fs.statSync(out).size / 1024) + ' KB)');
