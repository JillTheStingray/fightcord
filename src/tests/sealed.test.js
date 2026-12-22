'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('crypto');
const { leak } = require('./sealed.js');
const ev = (content, tags) => ({ kind: 4551, content, tags: tags || [['t', 'ab12']] });
test('the relay check catches plain text, JSON, base64-only text and words in tags, but not chance letters in base64', () => {
    const sealed = crypto.createHash('sha512').update('x').digest('base64');
    assert.equal(leak([ev(sealed)], ['Friday']), '');
    assert.match(leak([ev('hey Friday crew')], ['Friday']), /not sealed/);
    assert.match(leak([ev('{"x":"hi"}')], ['Friday']), /not sealed/);
    assert.match(leak([ev(Buffer.from('{"x":"Friday crew"}').toString('base64'))], ['Friday']), /Friday/);
    assert.match(leak([ev(sealed, [['t', 'Friday']])], ['Friday']), /Friday/);
    assert.equal(leak([ev('xBobAAAA')], ['Bob']), '');
    assert.match(leak([ev('')], ['Bob']), /not sealed/);
    assert.equal(leak([{ kind: 5, content: '', tags: [['e', 'ab12']] }], ['Bob']), '');
    assert.match(leak([{ kind: 5, content: 'bye', tags: [] }], ['Bob']), /not sealed/);
});
