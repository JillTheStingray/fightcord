// node --test tests/      4.0.3 custom backgrounds (discord-theme.js): the picture behind the whole window
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global.window || {};
const theme = require('../discord-theme.js');

const TEXT = '#dce3ee';                          // Arena's text colour
const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const after = (spot, d) => theme.contrast(theme.lum(rgb(TEXT)), theme.lum(spot.map(v => v * (1 - d))));

test('background: a bright picture gets just enough veil for 4.5:1 text', () => {
    const d = theme.readableDim([255, 255, 255], TEXT);
    assert.ok(d > 0.4 && d < 0.75, 'white needs a real veil, got ' + d);
    assert.ok(after([255, 255, 255], d) >= 4.5, 'readable at the floor');
    assert.ok(after([255, 255, 255], d - 0.02) < 4.5, 'and not darker than it needs');
    const y = theme.readableDim([250, 230, 60], TEXT);
    assert.ok(y > 0 && after([250, 230, 60], y) >= 4.5, 'a bright yellow too');
});

test('background: a dark picture needs no veil', () => {
    assert.equal(theme.readableDim([20, 22, 30], TEXT), 0);
    assert.equal(theme.readableDim([0, 0, 0], TEXT), 0);
});

test('background: the floor never goes past 90%, even for dark text', () => {
    assert.ok(theme.readableDim([255, 255, 255], '#202020') <= 0.9);
});

test('background: a bright patch counts, not just the average', () => {
    // 100 pixels: 90 black, 10 white -> the average is dark, but the 95th percentile is white
    const px = [];
    for (let i = 0; i < 100; i++) px.push(...(i < 90 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
    assert.deepEqual(theme.brightSpot(px), [255, 255, 255]);
    // a few bright specks (2%) don't darken the whole picture
    const specks = [];
    for (let i = 0; i < 100; i++) specks.push(...(i < 98 ? [10, 10, 10, 255] : [255, 255, 255, 255]));
    assert.deepEqual(theme.brightSpot(specks), [10, 10, 10]);
});

test('background: pictures up to 10 MB, GIFs up to 20 MB', () => {
    const MB = 1024 * 1024;
    assert.equal(theme.tooBig('png', 10 * MB), false);
    assert.equal(theme.tooBig('jpg', 10 * MB + 1), true);
    assert.equal(theme.tooBig('gif', 20 * MB), false);
    assert.equal(theme.tooBig('gif', 20 * MB + 1), true);
});

test('background: everything waits for html.dc-wall, and floating plates stay solid', () => {
    const rules = theme.WALL_CSS.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(r => r.split('{')).filter(r => r.length === 2 && r[0].trim() && !/^\s*@/.test(r[0]));
    assert.ok(rules.length > 5);
    rules.forEach(([sel]) => {
        if (/^\s*#dcWall(\s*>\s*[ib])?\s*$/.test(sel)) return;        // the element itself (hidden until dc-wall)
        sel.split(',').forEach(s => assert.match(s, /dc-wall/, s.trim()));
    });
    const sels = rules.map(r => r[0]).join(',');
    assert.match(rules.find(r => /^\s*#dcWall\s*$/.test(r[0]))[1], /display:\s*none/);
    // pop-ups, menus, cards and the message box itself are never made see-through; of the full pages only the
    // DMs / private lobbies page, which draws its own copy of the picture
    assert.doesNotMatch(sels.replace(/\.fc-page\.fclbPage/g, ''), /\.fc-page(?![\w-])|\.fc-modal|\.fc-pop|\.fc-toast|#pcCard|#fcordModal|input\.input/);
    const page = rules.filter(r => /\.fc-page\.fclbPage(?![\w-])/.test(r[0]));
    assert.ok(page.some(r => /::before/.test(r[0]) && /var\(--dc-wall-img\)/.test(r[1])), 'the page draws the picture');
    assert.ok(page.some(r => /::after/.test(r[0]) && /var\(--dc-wall-veil\)/.test(r[1])), 'and the same veil');
    assert.ok(page.some(r => /clip-path:\s*inset\(0\)/.test(r[1])), 'clipped to the page');
    // important() would void every declaration inside a keyframe
    assert.doesNotMatch(theme.WALL_CSS, /@keyframes/);
});

test('4.1 per game: a game picture is its own file the uninstallers keep, and replacing the main one leaves it alone', () => {
    assert.equal(theme.romKey('SFIII3NR1'), 'sfiii3nr1');
    assert.equal(theme.romKey('../../x y'), 'xy', 'no path tricks in a file name');
    assert.equal(theme.picName('', 'png'), 'theme-background.png');
    assert.equal(theme.picName('sfiii3nr1', 'gif'), 'theme-background.sfiii3nr1.gif');
    // FightcordSetup.cs + install.sh keep theme-background.* (a glob: anything after the first dot)
    assert.match(theme.picName('kof98', 'webp'), /^theme-background\..+$/);
    // the main picture's clean-up only matches main pictures
    assert.ok(theme.MAIN_PIC.test('theme-background.jpg'));
    assert.ok(!theme.MAIN_PIC.test('theme-background.sfiii3nr1.png'));
});
