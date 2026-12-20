// node --test tests/      4.0.1: the update line in your chat (what it says, when it's due, the notes' headline)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../fightcord.js')._updateLine;

const NOTES = '> Combo trials get a Show me button\n\n- **A new layout: a match panel.** Every game channel…\n- **Ctrl+K finds anything:** one box';

test('the headline is the notes\' first "> " line, else the first bold item, as plain text', () => {
    assert.equal(U.headlineOf(NOTES), 'Combo trials get a Show me button');
    assert.equal(U.headlineOf('- **A new layout: a match panel beside the chat.** Every…'), 'A new layout: a match panel beside the chat');
    assert.equal(U.headlineOf('> **Bold** and `code` and [a link](https://x.y) <b>tags</b>'), 'Bold and code and a link btags/b');
    assert.equal(U.headlineOf(''), '');
    assert.equal(U.headlineOf('just text, no items'), '');
    const long = U.headlineOf('> ' + 'x'.repeat(300));
    assert.equal(long.length, 140);
    assert.ok(long.endsWith('…'));
});

test('the line: ready / now / out, with the headline, and nothing its chat would read as markup', () => {
    const r = U.updateLine('ready', '4.0.1', NOTES);
    assert.equal(r.head, 'Fightcord 4.0.1 is ready');
    assert.equal(r.sub, 'Combo trials get a Show me button');
    assert.equal(r.text, '📣 Fightcord 4.0.1 is ready: Combo trials get a Show me button');
    assert.equal(U.updateLine('now', '4.0.1', NOTES).head, 'You’re on Fightcord 4.0.1');
    assert.equal(U.updateLine('out', '4.0.1', '').text, '📣 Fightcord 4.0.1 is out');
    assert.doesNotMatch(U.updateLine('out', '4.0.1', '> <img src=x onerror=1>').text, /[<>]/);
});

test('once per version, but a later step of the same version still shows (out -> ready -> now)', () => {
    assert.equal(U.lineDue({}, 'out', '4.0.1'), true);
    assert.equal(U.lineDue({ '4.0.1': 'out' }, 'out', '4.0.1'), false);
    assert.equal(U.lineDue({ '4.0.1': 'out' }, 'ready', '4.0.1'), true);
    assert.equal(U.lineDue({ '4.0.1': 'ready' }, 'out', '4.0.1'), false);
    assert.equal(U.lineDue({ '4.0.1': 'ready' }, 'now', '4.0.1'), true);
    assert.equal(U.lineDue({ '4.0.1': 'now' }, 'ready', '4.0.1'), false);
    assert.equal(U.lineDue({ '4.0.0': 'now' }, 'out', '4.0.1'), true);
    assert.equal(U.lineDue(undefined, 'now', '4.0.1'), true);
});

test('Settings -> Updates: the headline leads the notes, it is not a bullet', () => {
    const h = U.notesHtml(NOTES);
    assert.match(h, /^<p class="fcordLead"><b>Combo trials get a Show me button<\/b><\/p><ul><li><b>A new layout/);
    assert.doesNotMatch(h, /&gt; Combo/);
    assert.equal(U.notesHtml('- one\n- two'), '<ul><li>one</li><li>two</li></ul>');
});
