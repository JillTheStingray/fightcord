// node --test tests/      4.1 your own sounds (fightcord-core.js fc.sound): clips in the sounds folder
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const core = require('../fightcord-core.js');
const T = core._test;
const { sound } = T;

test('sounds: a clip goes to <kind>.<ext> in the match-screens folder (which uninstall keeps), one per kind', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcsnd-'));
    T.setDir(dir);
    assert.equal(sound.dir(), path.join(dir, 'match-screens'));
    assert.equal(sound.custom('dm'), '');
    assert.equal(sound.setCustom('dm', 'Ping.MP3', Buffer.from('ID3')), '');
    assert.equal(sound.custom('dm'), path.join(dir, 'match-screens', 'dm.mp3'));
    // a new pick replaces the old one, whatever its type
    assert.equal(sound.setCustom('dm', 'other.ogg', Buffer.from('OggS')), '');
    assert.deepEqual(fs.readdirSync(sound.dir()).sort(), ['dm.ogg']);
    sound.clearCustom('dm');
    assert.equal(sound.custom('dm'), '');
});

test('sounds: only WAV / MP3 / OGG, up to the size limit, and kinds are plain names', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcsnd-'));
    T.setDir(dir);
    assert.equal(sound.setCustom('dm', 'song.flac', Buffer.from('x')), 'type');
    assert.equal(sound.setCustom('dm', 'big.mp3', Buffer.alloc(sound.maxMb * 1024 * 1024 + 1)), 'size');
    assert.equal(sound.setCustom('../dm', 'a.mp3', Buffer.from('x')), 'bad kind');
    assert.equal(sound.custom('../../x'), '');
    assert.ok(sound.kinds().includes('challenge') && sound.kinds().includes('dm'));
});

test('sounds: with no clip, notify plays the built-in sound', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcsnd-'));
    T.setDir(dir);
    let played = 0;
    sound.notify('mention', () => { played++; return true; });
    assert.equal(played, 1);
});
