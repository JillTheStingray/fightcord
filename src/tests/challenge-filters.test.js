// node --test tests/      challenge filters (challenge-filters.js) and the country list (countries.js)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const cf = require('../challenge-filters.js');
const L = require('../countries.js');

const users = {
    Me: { country: { iso_code: 'NL' } }, Bel: { country: { iso_code: 'be', full_name: 'Belgium' } },
    Bra: { country: { iso_code: 'BR', full_name: 'Brazil' } }, Nowhere: {}
};
function setup(country) {
    const store = { data: { enabled: true, rules: { country } }, save() {} };
    const off = () => {};
    const fc = {
        t: Object.assign((s) => s, { plural: (n, a, b) => (n === 1 ? a : b), lang: () => 'en' }), config: () => store,
        app: { me: () => 'Me', localUser: () => ({}), user: (n) => [n, users[n]], users: () => users },
        modules: { get: (id) => (id === 'countries' ? L : null) }, fmt: { esc: String }, ui: { style: off }, own: off,
        hooks: { challenge: off }, on: off, tick: off, cmd: off, settings: { block: off }
    };
    const had = global.window;
    global.window = {};
    try { cf.start(fc); } finally { if (had === undefined) delete global.window; else global.window = had; }
    return { rules: store.data.rules.country, hit: (n) => cf._check(n, 'x', 0).filter(r => r.rule === 'country').length > 0 };
}

test('country: settings from before the picker keep doing the same', () => {
    let s = setup({ mode: 'decline', allow: '' });
    assert.equal(s.rules.pick, 'region');
    assert.deepEqual(['Bel', 'Bra', 'Nowhere'].map(s.hit), [false, true, false], 'empty was: your own continent');
    s = setup({ mode: 'warn', allow: 'nl br' });
    assert.equal(s.rules.pick, 'only');
    assert.deepEqual(['Bel', 'Bra'].map(s.hit), [true, false]);
    s = setup({ mode: 'off', allow: '' });
    assert.equal(s.rules.pick, 'block', 'never used: starts with blocking');
    s.rules.mode = 'decline';
    assert.deepEqual(['Bel', 'Bra'].map(s.hit), [false, false], 'turned on with nothing picked: nobody is declined');
});

test('country: block these, only allow these; an empty list filters nobody', () => {
    let s = setup({ mode: 'decline', pick: 'block', block: 'br', allow: 'be' });
    assert.deepEqual(['Bel', 'Bra', 'Nowhere'].map(s.hit), [false, true, false]);
    s.rules.pick = 'only';
    assert.deepEqual(['Bel', 'Bra', 'Nowhere'].map(s.hit), [false, true, false], 'the other list');
    s.rules.allow = '';
    assert.deepEqual(['Bel', 'Bra'].map(s.hit), [false, false]);
    s = setup({ mode: 'off', pick: 'block', block: 'br' });
    assert.equal(s.hit('Bra'), false, 'off is off');
});

test('countries: every code once, a name in each language, found by what people type', () => {
    const all = [].concat(...L.regions.map(r => L.codesOf(r, 'en')));
    assert.equal(new Set(all).size, all.length);
    assert.ok(all.length > 230);
    all.forEach(cc => ['en', 'pt', 'es'].forEach(l => assert.ok(L.nameOf(cc, l).length > 2, cc + ' ' + l)));
    assert.equal(L.nameOf('NL', 'es'), 'Países Bajos');
    const first = (q, l) => L.find(q, l || 'en')[0];
    assert.deepEqual(['neth', 'holland', 'usa', 'uk', 'br', 'korea', 'aland', 'burma'].map(q => first(q)), ['nl', 'nl', 'us', 'gb', 'br', 'kr', 'ax', 'mm']);
    assert.equal(first('alemania'), 'de', 'a name in another language');
    assert.equal(first('mexico', 'es'), 'mx', 'without the accent');
    assert.deepEqual(L.find('  '), []);
    assert.deepEqual(L.find('zzzz'), []);
    assert.equal(L.continentOf('NL'), 'Europe');
    assert.equal(L.continentOf('zz'), null);
});
