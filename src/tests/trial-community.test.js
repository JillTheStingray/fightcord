// node --test tests/      Community combo trials (trial-community.js): the trial's shape, the signed events, the list, the relays.
// Nothing here talks to a real relay: a fake one stands in.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const TC = require('../trial-community.js');
const V = require('../voice.js');

const key = () => { for (;;) { const k = crypto.randomBytes(32); if (k[0] !== 0xff && k[0] !== 0) return k; } };
const NOW = Math.floor(Date.now() / 1000);

const KEN = () => ({ id: 'tr-ken-bnb', title: 'Ken: cr.MK into Shippu', notes: 'Cancel on hit.', by: 'someone',
    p1: { char: 'Ken', sa: 3 }, dummy: { char: 'Chun-Li', stance: 'crouch', pos: 'corner' }, meter: 'full', goal: 3,
    steps: [{ n: 'cr.MK', name: 'cr.MK' }, { n: '236236K', name: 'Shippu Jinraikyaku', join: 'super', anim: '36bc' }] });

// relays that keep the newest event per author + kind + d, answer OK, and read several filters
function fakeRelays(opts) {
    const o = opts || {};
    const stores = {};
    class WS {
        constructor(url) {
            this.url = url; this.readyState = 0;
            this.st = stores[url] = stores[url] || new Map();
            setTimeout(() => {
                if ((o.down || []).includes(url)) { this.readyState = 3; if (this.onclose) this.onclose(); return; }
                this.readyState = 1; if (this.onopen) this.onopen();
            }, 1);
        }
        send(raw) {
            const d = JSON.parse(raw);
            const say = (m) => setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify(m) }), 1);
            if (d[0] === 'EVENT') {
                const ev = d[1], dt = (ev.tags.find(t => t[0] === 'd') || [])[1] || ev.id;
                const k = ev.pubkey + '|' + ev.kind + '|' + dt, old = this.st.get(k);
                if (!old || old.created_at <= ev.created_at) this.st.set(k, ev);
                say(['OK', ev.id, true, '']);
            } else if (d[0] === 'REQ') {
                const fs = d.slice(2);
                const hit = (ev) => fs.some(f => f.kinds.includes(ev.kind) && ev.tags.some(t => t[0] === 't' && t[1] === f['#t'][0]));
                Array.from(this.st.values()).filter(hit).forEach(ev => say(['EVENT', d[1], ev]));
                say(['EOSE', d[1]]);
            }
        }
        close() { this.readyState = 3; }
    }
    return { WS, stores };
}

test('a trial: cleaned to a shape everyone can trust', () => {
    const t = TC.clean(KEN());
    assert.equal(t.v, 1);
    assert.equal(t.game, 'sfiii3');
    assert.deepEqual(t.steps.map(s => s.n), ['2MK', '236236K'], 'one spelling');
    assert.equal(t.steps[0].join, undefined, 'the first step joins nothing');
    assert.equal(t.steps[1].join, 'super');
    assert.equal(t.steps[1].anim, '36bc');
    assert.equal(TC.clean(Object.assign(KEN(), { id: 'BAD ID' })), null);
    assert.equal(TC.clean(Object.assign(KEN(), { p1: { char: 'Goku' } })), null, 'a real 3rd Strike character');
    assert.equal(TC.clean(Object.assign(KEN(), { steps: [{ n: 'nonsense' }] })), null, 'at least one real step');
    const odd = TC.clean(Object.assign(KEN(), { title: '  a\n\tb  '.repeat(40), goal: 99, meter: 'lots', dummy: { char: 'remya', stance: 'fly', pos: 'moon' },
        steps: [{ n: '2MK', join: 'teleport', anim: 'nothex' }, { n: 'x' }, { n: 'HP', join: 'cancel' }] }));
    assert.ok(odd.title.length <= 60 && !/[\n\t]/.test(odd.title));
    assert.equal(odd.goal, 10);
    assert.equal(odd.meter, 'none');
    assert.deepEqual([odd.dummy.char, odd.dummy.stance, odd.dummy.pos], ['Remy', 'stand', 'mid']);
    assert.equal(odd.steps.length, 2, 'bad steps dropped');
    assert.equal(odd.steps[1].join, 'cancel');
    assert.ok(!('anim' in odd.steps[0]));
    assert.equal(TC.clean(Object.assign(KEN(), { steps: Array(200).fill({ n: '2MK' }) })).steps.length, 30, 'at most 30 steps');
    // Show me: the recorded inputs are kept only when they are well-formed
    assert.deepEqual(TC.clean(Object.assign(KEN(), { demo: { d: '5*4,2e*3,6c*2', dist: 69 } })).demo, { d: '5*4,2e*3,6c*2', dist: 69 });
    assert.equal(TC.clean(Object.assign(KEN(), { demo: { d: 'os.exit()', dist: 69 } })).demo, undefined, 'a bad recording is dropped, the trial stays');
    assert.equal(TC.clean(Object.assign(KEN(), { demo: { d: '5*4', dist: 99999 } })).demo.dist, 400);
    assert.match(TC.setupLine(t), /^Ken vs Chun-Li, Super Art III, crouching, in the corner, full meter$/);
    assert.equal(TC.stepsLine(t), 'cr.MK  ›  Shippu Jinraikyaku');
});

test('a trial event: signed, with the work done, on the right topic', async () => {
    const sk = key();
    const ev = await TC.trialEvent(sk, TC.clean(KEN()), NOW);
    assert.ok(TC.bitsOf(ev.id) >= TC.POW);
    const x = TC.fromEvent(ev);
    assert.equal(x.trial.title, 'Ken: cr.MK into Shippu');
    assert.equal(x.pk, V.pubkey(sk).toString('hex'));
    assert.equal(x.ref, TC.KIND + ':' + x.pk + ':tr-ken-bnb');
    // changed after signing, too little work, a different id inside
    assert.equal(TC.fromEvent(Object.assign({}, ev, { content: ev.content.replace('Ken:', 'Ryu:') })), null);
    assert.equal(TC.fromEvent(await TC.trialEvent(sk, TC.clean(KEN()), NOW, 2)), null, 'not enough work');
    const other = TC.clean(Object.assign(KEN(), { id: 'tr-other' }));
    const wrongD = await TC.trialEvent(sk, other, NOW);
    wrongD.content = JSON.stringify(TC.clean(KEN()));
    assert.equal(TC.fromEvent(wrongD), null);
    assert.equal(TC.fromEvent(null), null);
});

test('the list: the newest version wins, deletes by the author count, clears are counted once a person', async () => {
    const a = key(), b = key();
    const v1 = await TC.trialEvent(a, TC.clean(KEN()), NOW - 100);
    const v2 = await TC.trialEvent(a, TC.clean(Object.assign(KEN(), { title: 'Ken: better title' })), NOW - 50);
    const theirs = await TC.trialEvent(b, TC.clean(Object.assign(KEN(), { id: 'tr-theirs', title: 'Theirs' })), NOW - 10);
    const ref = TC._test.refOf(V.pubkey(a).toString('hex'), 'tr-ken-bnb');
    const c1 = await TC.clearEvent(key(), ref, NOW), c2 = await TC.clearEvent(key(), ref, NOW), dup = await TC.clearEvent(key(), ref, NOW, 4);
    let items = TC.collect([v1, v2, theirs, c1, c2, c2, dup]);
    assert.equal(items.length, 2);
    const mine = items.find(x => x.ref === ref);
    assert.equal(mine.trial.title, 'Ken: better title');
    assert.equal(mine.clears, 2, 'a repeat and a mark without the work don\'t count');
    // someone else can't delete it; the author can
    items = TC.collect([v2, theirs, TC.deleteEvent(b, 'tr-ken-bnb')]);
    assert.equal(items.length, 2);
    const del = TC.deleteEvent(a, 'tr-ken-bnb');
    items = TC.collect([v2, theirs, del]);
    assert.deepEqual(items.map(x => x.trial.title), ['Theirs']);
});

test('the relays: a trial published to them comes back, a relay that is down is fine', async () => {
    const R = fakeRelays({ down: ['wss://c'] });
    const relays = ['wss://a', 'wss://b', 'wss://c'];
    const sk = key();
    const ev = await TC.trialEvent(sk, TC.clean(KEN()), NOW);
    assert.equal(await TC.sendAll({ WS: R.WS, relays, wait: 500 }, [ev]), 2, 'two relays took it');
    const later = await TC.trialEvent(sk, TC.clean(Object.assign(KEN(), { title: 'Edited' })), NOW + 5);
    await TC.sendAll({ WS: R.WS, relays, wait: 500 }, [later]);
    const got = await TC.fetchAll({ WS: R.WS, relays, wait: 500 });
    assert.equal(got.relays, 2);
    assert.equal(got.items.length, 1, 'an edit replaces the trial');
    assert.equal(got.items[0].trial.title, 'Edited');
    // the dev list is separate
    TC._test.setCfg({ dev: true });
    try {
        assert.equal((await TC.fetchAll({ WS: R.WS, relays, wait: 500 })).items.length, 0);
    } finally { TC._test.setCfg(null); }
});
