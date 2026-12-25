/**
 * Fightcord Discover: the game library (4.3)
 *
 * Discover drawn like a console's game library: your games stand in a line as cases, the one you're on in
 * front and the rest shrinking away behind it. Left and right move along the line, up and down change what's
 * in it (your games, popular games, live matches, friends, rivals, events, browse).
 *
 *   - discover.js owns the data, the views and the clicks that do something; it calls render() from its tick
 *     and hands over its helpers as `_lib`. This file only draws and moves.
 *   - mouse (click, wheel), keyboard (arrows, Enter, a letter) and a controller or arcade stick
 *   - favorites, genres, systems and search use the same line, or the old grid (a button next to the sorting)
 *
 * Chromium 80 in here: no flex gap, inset, aspect-ratio or backdrop-filter.
 */
'use strict';

let fc = null, D = null;
const esc = (s) => fc.fmt.esc(s);
const T = (s, v) => fc.t(s, v);
const ET = (s, v) => fc.fmt.esc(fc.t(s, v));
const N_ = (s) => s;

/* -------------------------------------------------------- pure: the line */

const BEHIND = 2, AHEAD = 10;           // cases kept on the page either side of the one you're on
const SPARE = 2;                        // and built, unseen, past the last one you see: ready before you get to them

// where the case `d` places from the front one stands: { x, y, s, o, z, dim }
// w / h: the front case. The first one behind it stands clear, the others overlap like a shelf seen from the side
function place(d, w, h) {
    if (d < 0) return { x: Math.round(-w * 1.25), y: 0, s: 1.06, o: 0, z: 60, dim: 0 };
    if (d === 0) return { x: 0, y: 0, s: 1, o: 1, z: 50, dim: 0 };
    let x = w + Math.max(14, w * .07), s = .8;
    for (let i = 1; i < d; i++) { x += w * s * .7; s *= .885; }
    return { x: Math.round(x), y: Math.round(-(1 - s) * h * .1), s: +s.toFixed(4), o: 1, z: 50 - d, dim: +Math.min(.62, .16 + (d - 1) * .075).toFixed(3) };
}

// how many cases behind the front one still start inside a line `room` px wide
function fits(room, w) {
    let n = 0;
    while (n < AHEAD && place(n + 1, w, w).x < room) n++;
    return n;
}

const clampAt = (i, n) => (n > 0 ? Math.max(0, Math.min(n - 1, i)) : 0);

// typing a letter goes to the next game that starts with it (round again from the start)
function letterAt(names, from, ch) {
    const c = String(ch || '').toLowerCase();
    const n = names.length;
    for (let i = 1; i <= n; i++) {
        const k = (from + i) % n;
        if (String(names[k] || '').toLowerCase().startsWith(c)) return k;
    }
    return -1;
}

/* ----------------------------------------------------- pure: filling a row */

// Fightcade's own rows hold four games. `own`: those; `top`: every game by players; -> own and the next ones,
// most played first; `skip` leaves out the ones you're in (Fightcade does too) and what another row has
function fillRow(own, top, max, skip) {
    const seen = new Set(own.map(c => c.name)), out = own.slice();
    for (const c of top) {
        if (out.length >= max) break;
        if (!c.name || seen.has(c.name) || !(c.clients > 0) || skip(c)) continue;
        seen.add(c.name);
        out.push(c);
    }
    return out.map((c, i) => [c, i]).sort((a, b) => (b[0].clients || 0) - (a[0].clients || 0) || a[1] - b[1]).map(x => x[0]);
}

/* -------------------------------------------------- pure: the controller */

// what's held on a pad, the same names for every kind. Sticks and D-pads report as buttons 12-15, as axes 0/1,
// or (arcade sticks and older pads) as one "hat" axis: 8 steps from -1 (up) round to 1 (up-left), beyond 1 at rest
function readPad(gp) {
    const out = { left: false, right: false, up: false, down: false, a: false, b: false, x: false, y: false, lb: false, rb: false };
    if (!gp) return out;
    const b = (i) => { const x = gp.buttons && gp.buttons[i]; return !!(x && (x.pressed || x.value > .5)); };
    const ax = gp.axes || [];
    const std = gp.mapping === 'standard';
    const v = (i) => (typeof ax[i] === 'number' ? ax[i] : 0);
    out.left = v(0) < -.55; out.right = v(0) > .55; out.up = v(1) < -.55; out.down = v(1) > .55;
    // a push along one way with a little of the other isn't two moves
    if ((out.left || out.right) && (out.up || out.down)) { if (Math.abs(v(0)) >= Math.abs(v(1))) out.up = out.down = false; else out.left = out.right = false; }
    if (std) { out.up = out.up || b(12); out.down = out.down || b(13); out.left = out.left || b(14); out.right = out.right || b(15); }
    else if (ax.length > 9) {
        const h = ax[9];
        if (typeof h === 'number' && h >= -1.05 && h <= 1.05 && h !== 0) {
            const k = Math.round((h + 1) / (2 / 7));             // 0 up, 2 right, 4 down, 6 left
            if (k === 0) out.up = true; else if (k === 2) out.right = true; else if (k === 4) out.down = true; else if (k === 6) out.left = true;
        }
    }
    out.a = b(0); out.b = b(1); out.x = b(2); out.y = b(3); out.lb = b(4); out.rb = b(5);
    return out;
}

const REPEATS = ['left', 'right', 'up', 'down', 'lb', 'rb'];
const HOLD_MS = 380, EVERY_MS = 105;
// held: what readPad says now; st: kept between calls, { name: next time it fires } -> the actions to do now.
// Directions repeat while held. With st.wait set (just came back to the window) nothing counts until all is let go
function padActions(st, held, now) {
    const out = [];
    const any = Object.keys(held).some(k => held[k]);
    if (st.wait) { if (!any) st.wait = false; st.at = {}; return out; }
    st.at = st.at || {};
    Object.keys(held).forEach(k => {
        if (!held[k]) { delete st.at[k]; return; }
        if (st.at[k] == null) { st.at[k] = now + HOLD_MS; out.push(k); return; }
        if (REPEATS.indexOf(k) >= 0 && now >= st.at[k]) { st.at[k] = now + EVERY_MS; out.push(k); }
    });
    return out;
}

/* ----------------------------------------------------------------- state */

const S = {
    on: false, view: '', el: null, shelves: [], shelf: '', sel: {}, moved: {},      // sel: shelf id -> the key you're on
    idx: 0, size: null, dataAt: 0, pool: new Map(), kept: new Map(), room: null, lastSound: 0, wheel: 0, wheelAt: 0,
    gen: 0, movedAt: 0, footT: 0,                    // gen: goes up when the data did, so a move doesn't draw every case again
    load: null, loadT: 0, ready: new Set()           // the loading screen, and what has been through it
};
const cur = () => S.shelves.find(s => s.id === S.shelf) || S.shelves[0] || null;
const item = () => { const s = cur(); return s ? s.items[S.idx] || null : null; };
const cfg = () => D.config();
const still = () => !cfg().animations || document.documentElement.classList.contains('fc-still');

/* ---------------------------------------------------------------- sounds */

// made here from plain tones, quiet, and through the Sound effects volume
const TONES = {
    move: [[[660, 0, .035, 'triangle']], .2], shelf: [[[440, 0, .05, 'triangle'], [587, .045, .07, 'triangle']], .22],
    open: [[[587, 0, .06, 'triangle'], [880, .055, .12, 'triangle']], .26], back: [[[587, 0, .05, 'triangle'], [392, .05, .09, 'triangle']], .22],
    end: [[[220, 0, .05, 'triangle']], .16]
};
function snd(name) {
    if (!cfg().libSounds || !fc.sound) return;
    const now = Date.now();
    if (now - S.lastSound < 55) return;
    S.lastSound = now;
    try { fc.sound.tone(TONES[name][0], { volume: TONES[name][1] }); } catch (e) { /* no sound card */ }
}

/* -------------------------------------------------------------- pictures */

// Every picture is fetched and decoded before the case it's on comes into view. Held here so the browser keeps it
const PICS = new Map();                 // url -> { st: 0 on its way | 1 here | 2 there is none, img, then: [fn] }
const PIC_JOBS = 10, PIC_MAX = 700;
let picQ = [], picBusy = 0;

function pic(url, soon) {
    let p = PICS.get(url);
    if (p) {
        if (soon && p.st === 0 && !p.img) { const i = picQ.indexOf(url); if (i > 0) { picQ.splice(i, 1); picQ.unshift(url); } }
        return p;
    }
    p = { st: 0, img: null, then: [] };
    PICS.set(url, p);
    if (soon) picQ.unshift(url); else picQ.push(url);
    if (PICS.size > PIC_MAX) for (const [k, v] of PICS) { if (v.st) { PICS.delete(k); break; } }
    picNext();
    return p;
}
function picNext() {
    while (picBusy < PIC_JOBS && picQ.length) {
        const p = PICS.get(picQ[0]), url = picQ.shift();
        if (!p || p.img) continue;
        picBusy++;
        const img = p.img = new Image();
        let over = false;
        const done = (st) => {
            if (over) return;
            over = true;
            clearTimeout(t);
            p.st = st; picBusy--;
            p.then.splice(0).forEach(f => { try { f(); } catch (e) { /* its case is gone */ } });
            picNext();
        };
        const t = setTimeout(() => done(2), 12000);
        img.onload = () => { if (img.decode) img.decode().then(() => done(1), () => done(1)); else done(1); };
        img.onerror = () => done(2);
        img.src = url;
    }
}

const artOf = (it) => (it.kind === 'event' && it.ev.image) || (it.rom ? D.artUrl(it.rom) : '');
function picsOf(it) {
    const out = [], art = artOf(it);
    if (art) out.push(art);
    if (it.kind === 'live') it.m.players.slice(0, 2).forEach(n => out.push(D.avatarUrl(n)));
    else if (it.kind === 'friend' || it.kind === 'rival') out.push(D.avatarUrl(it.title));
    const sys = it.kind === 'game' && ((it.ch && it.ch.system) || it.system), logo = sys ? D.logo(sys) : '';
    if (logo) out.push(logo);
    return out;
}
// what's in the lines now: all of every home row; in a list, from a little before you to well past you
function wanted() {
    const out = new Set();
    S.shelves.forEach(s => {
        const part = s.list ? s.items.slice(Math.max(0, S.idx - 12), S.idx + 60) : s.items;
        part.forEach(it => picsOf(it).forEach(u => out.add(u)));
    });
    return out;
}

/* ------------------------------------------------------ the loading screen */

// Up until the rows are there, their pictures are in, and the cards have been drawn and moved once (the graphics
// driver prepares those on first use: a third of a second you'd otherwise feel on your first move). Home shows it
// once per start; a list only if its first games aren't here yet. Never longer than this (a list: from the moment its
// games are here. Until then there's nothing to show; Discover asks again, and says so when they never come):
const LOAD_MAX = { home: 9000, list: 6000 };

const loadId = () => { const s = cur(); return S.view === 'home' ? 'home' : s ? s.id : ''; };

function startLoad(id) {
    S.load = { id, t0: Date.now(), warm: false };
    S.el.classList.add('loading');
    S.el.classList.remove('shown');
    const box = S.el.querySelector('.glLoad');
    box.classList.remove('on');
    void box.offsetWidth;
    box.classList.add('on');
    const home = id === 'home';
    S.el.querySelector('.glLoad .t').textContent = home ? T('Getting your games ready') : T('Loading games…');
    S.el.querySelector('.glLoad i').style.setProperty('transform', 'scaleX(0)', 'important');
    clearTimeout(S.loadT);
    S.loadT = setTimeout(loadStep, 50);
}

function loadStep() {
    const L = S.load;
    clearTimeout(S.loadT);
    if (!L || L.warm) return;
    if (!S.on || !S.el) { S.load = null; return; }
    const age = Date.now() - L.t0, home = S.view === 'home', s = cur();
    const data = home ? D.topReady() && S.shelves.some(x => /^fc/.test(x.id)) : !!s && !s.loading;
    if (data && !L.data) { L.data = true; S.stale = true; D.tick(); }       // the rows as they are with everything in
    const urls = [...wanted()];
    let here = 0;
    urls.forEach(u => { if (pic(u).st) here++; });
    const part = (data ? .25 : Math.min(.2, age / 9000)) + (urls.length ? here / urls.length : data ? 1 : 0) * .75;
    L.part = Math.max(L.part || 0, part);
    S.el.querySelector('.glLoad i').style.setProperty('transform', 'scaleX(' + Math.min(1, L.part).toFixed(3) + ')', 'important');
    if (data && !L.dataAt) L.dataAt = Date.now();
    const late = home ? age > LOAD_MAX.home : !s || (data && Date.now() - L.dataAt > LOAD_MAX.list);
    if (!(data && here === urls.length) && !late) { S.loadT = setTimeout(loadStep, 60); return; }
    L.warm = true;
    warmUp(home && !still()).then(() => { if (S.load === L) endLoad(); });
}

// behind the loading screen, almost see-through: draw the line, and move it there and back
async function warmUp(move) {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const s = cur();
    if (!s || !s.items.length) return;
    S.el.classList.remove('none');
    draw();
    await sleep(60);
    if (!move || s.items.length < 2) return;
    const at = S.idx, to = at < s.items.length - 1 ? 1 : -1;
    for (const d of [to, 0]) {
        if (!S.load || cur() !== s || !s.items[at + d]) break;
        S.idx = at + d;
        drawLine();
        await sleep(330);
    }
    if (cur() === s) { S.idx = clampAt(at, s.items.length); drawLine(); }
    // and the first cases of every other row, a few at a time
    for (const o of S.shelves.slice()) {
        if (!S.load || !S.size) return;
        if (o === cur()) continue;
        o.items.slice(0, S.size.show + SPARE + 1).forEach(it => { const k = o.id + '|' + it.key; if (!S.pool.has(k)) keep(k, caseFor(k, it)); });
        await sleep(16);
    }
}

function endLoad() {
    const l = cur();
    if (S.load.id === 'home' || (l && l.items.length)) S.ready.add(S.load.id);
    if (S.ready.size > 60) S.ready.delete([...S.ready].find(x => x !== 'home'));
    S.load = null;
    if (!S.el) return;
    S.el.classList.remove('loading');
    S.el.classList.add('shown');
    S.stale = true;
    D.tick();
}

/* --------------------------------------------------------------- shelves */

const gameItem = (ch, mine) => ({
    kind: 'game', key: 'g:' + ch.name, name: ch.name, title: D.bareName(ch.name), rom: ch.gameid || (mine && mine.rom) || '',
    system: ch.system || '', ch, mine: mine || null
});

function homeShelves() {
    const c = cfg(), out = [];
    const add = (id, title, items, o) => { if (items.length) out.push(Object.assign({ id, title, items }, o)); };
    const games = (list) => { const t = D.cardNames(list.map(x => x.name)); list.forEach(x => { x.title = t[x.name] || x.title; }); return list; };
    if (c.yourGames) add('yours', T('Your games'), games(D.yourGames().map(it => gameItem(D.channelByName(it.full, it.rom), it))));
    // Fightcade's own rows (N_('Popular games'), N_('Hidden gems')): read off its cards, which stay on the page out of sight
    const top = D.topGames(), used = new Set();
    document.querySelectorAll('.welcomeWrapper .welcomeListWrapper').forEach((row, i) => {
        const cards = [...row.querySelectorAll('.channelPreviewWrapper')];
        if (!cards.length) return;
        const title = ((row.querySelector('.titleWrapper h3') || row.querySelector('h3') || {}).textContent || '').trim();
        if (title === 'Your games') return;
        const seen = new Set();
        let chans = cards.map(D.channelFromCard).filter(ch => ch && ch.name && !seen.has(ch.name) && seen.add(ch.name));
        // four games each: the rest comes from the list of every game by players (the gems: from below the popular ones)
        const max = title === 'Popular games' ? 30 : title === 'Hidden gems' ? 24 : 0;
        if (max) chans = fillRow(chans, top, max, c => used.has(c.name) || D.isJoined(c.name));
        chans.forEach(c => used.add(c.name));
        add('fc' + i, T(title || N_('Popular games')), games(chans.map(ch => gameItem(ch))));
    });
    const live = D.liveMatches();
    if (c.liveRow) add('live', T('Live now'), live.map(m => ({ kind: 'live', key: 'm:' + m.quark, m, rom: (m.chan && m.chan.gameid) || m.gameId || '', name: m.channel, title: m.players.length > 1 ? m.players.join(' vs ') : m.players[0] })));
    const people = D.people();
    if (c.friendsRow) add('friends', T('Friends'), people.friends.map(f => {
        const chan = f.playing ? f.playing.channelId : D.gameOf(f.channels);
        return { kind: 'friend', key: 'f:' + f.name, f, name: chan, rom: chan ? D.channelByName(chan).gameid : '', title: f.name, m: f.playing ? live.find(x => String(x.quark) === String(f.playing.quarkId)) : null };
    }));
    if (c.rivalsRow) add('rivals', T('Rivals online'), people.rivals.map(r => ({ kind: 'rival', key: 'r:' + r.name, r, name: r.channel, rom: r.rom, title: r.name })));
    if (c.eventsRow) add('events', T('Events'), D.events().map(ev => ({ kind: 'event', key: 'e:' + ev.key, ev, name: ev.channel || '', rom: ev.gameid || '', title: ev.name })));
    add('browse', T('Browse'), D.browse().map(b => ({ kind: 'browse', key: 'b:' + b.key, b, name: '', rom: '', title: b.label })));
    return out;
}

function listShelves() {
    const list = D.results();
    if (!list) return [];
    const id = 'list:' + list.sig, key = id + '|' + list.items.length + '|' + list.total + '|' + D.myGamesKey();
    const s = S.shelves[0];
    if (s && s.sigKey === key && Date.now() - s.at < 5000) { s.busy = list.busy; s.loading = list.loading; return S.shelves; }
    const t = D.cardNames(list.items.map(c => c.name));
    return [{ id, sigKey: key, at: Date.now(), loading: list.loading, title: list.title, items: list.items.map(c => Object.assign(gameItem(c), { title: t[c.name] || c.name })), total: list.total, busy: list.busy, list: true }];
}

/* --------------------------------------------------------------- drawing */

const avatar = (n) => '<img class="ava" src="' + esc(D.avatarUrl(n)) + '" alt="">';
const plate = (n, chan) => { const p = D.playerBits(n, chan); return '<span class="pl">' + avatar(n) + '<b>' + esc(D.isMe(n) ? T('You') : n) + '</b>' + D.rankPill(p.rank) + '</span>'; };

function caseHtml(it) {
    const art = '<canvas class="soft" width="36" height="48"></canvas><i class="pic"></i>';
    const shell = (band, color, body, extra) => '<div class="box"><div class="band"' + (color ? ' style="--c:' + color + '"' : '') + '>' + band + '</div>' +
        '<div class="cover">' + body + '</div><i class="shine"></i></div><i class="dim"></i><canvas class="rf" width="36" height="14"></canvas>' + (extra || '');
    if (it.kind === 'game') {
        const c = it.ch, sys = c.system || it.system, logo = sys ? D.logo(sys) : '';
        const n = D.playing(c);
        return shell(logo ? '<img class="logo" src="' + logo + '" alt="' + esc(sys) + '" draggable="false">' : '<span>' + esc(sys || 'Fightcade') + '</span>', sys ? D.tagColor(sys) : '',
            art + '<span class="ini">' + esc(D.initials(it.name)) + '</span><div class="nm">' + esc(it.title) + '</div>' +
            '<div class="ft">' + (n != null ? '<span class="on"><i></i>' + fc.fmt.num(n) + '</span>' : '<span></span>') +
            '<span class="mk">' + (c.ranked ? fc.ui.ic('trophy') : '') + (D.isFav(c.name) ? fc.ui.ic('star', 'fill') : '') + (D.isJoined(c.name) ? fc.ui.ic('check') : '') + '</span></div>');
    }
    if (it.kind === 'live') {
        const [a, b] = it.m.players;
        return shell('<span class="lv"><i></i>' + ET('LIVE') + '</span><span class="tm">' + (it.m.timed ? D.durText(it.m.since) : '') + '</span>', '#c8283f',
            art + '<div class="mid vs">' + plate(a, it.name) + (b ? '<em>VS</em>' + plate(b, it.name) : '<em class="s">' + ET('in a match') + '</em>') + '</div><div class="nm s">' + esc(D.bareName(it.name)) + '</div>');
    }
    if (it.kind === 'friend' || it.kind === 'rival') {
        const live = it.kind === 'friend' && it.f.playing;
        const band = live ? '<span class="lv"><i></i>' + ET('in a match') + '</span>' : '<span>' + ET('Online') + '</span>';
        const p = D.playerBits(it.title, it.name);
        const rec = it.kind === 'rival' && (it.r.w || it.r.l) ? '<span class="rec ' + (it.r.w >= it.r.l ? 'up' : 'down') + '">' + it.r.w + '–' + it.r.l + '</span>' : '';
        return shell(band, live ? '#c8283f' : '#1f8a4c', art + '<div class="mid who">' + avatar(it.title) + '<b>' + esc(it.title) + '</b><span class="u">' + D.rankPill((it.r && it.r.rank) || p.rank) + rec + '</span></div>' +
            '<div class="nm s">' + esc(D.bareName(it.name || '')) + '</div>');
    }
    if (it.kind === 'event') {
        const ev = it.ev;
        return shell('<span>' + esc(D.dayName(ev)) + '</span><span class="tm">' + esc(D.clock(ev.date)) + '</span>', ev.date <= Date.now() ? '#c8283f' : '#9a6a12',
            art + '<div class="mid ev"><b>' + esc(ev.name) + '</b><span class="u">' + esc(D.countdown(ev.date)) + '</span></div><div class="nm s">' + esc(ev.channel ? D.bareName(ev.channel) : ev.region || '') + '</div>');
    }
    return shell('<span>' + esc(it.b.group) + '</span>', it.b.color, '<div class="mid br">' + it.b.icon + '</div><div class="nm">' + esc(it.title) + '</div>');
}

// the picture on a case (and the soft one behind it), once it has loaded; without one the initials stay
function paintArt(el, it) {
    const url = artOf(it);
    if (el.__art === url) return;
    el.__art = url;
    el.classList.remove('art');
    mirror(el, null);
    if (!url) return;
    const p = pic(url, true);
    const paint = () => {
        if (el.__art !== url || p.st !== 1) return;
        const c = el.querySelector('.soft'), i = el.querySelector('.pic');
        if (!c || !i) return;
        i.style.setProperty('background-image', 'url("' + url + '")', 'important');
        soften(c, p.img, 1.7, .62);
        mirror(el, c);
        el.classList.add('art');
    };
    if (p.st) paint(); else p.then.push(paint);
}
// the soft picture behind it: blurred once on a tiny canvas and stretched, instead of a big blur drawn for every case
function soften(c, img, blur, light) {
    const x = c.getContext('2d'), w = c.width, h = c.height, k = Math.max(w / (img.naturalWidth || w), h / (img.naturalHeight || h));
    const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    x.clearRect(0, 0, w, h);
    try { x.filter = 'blur(' + blur + 'px) saturate(1.35) brightness(' + light + ')'; x.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih); } catch (e) { /* no picture: the case's own colour */ }
}

// the case in the shiny floor: its foot upside down, fading out. Drawn once, small: a live mirror (-webkit-box-reflect)
// on every case made the graphics card draw each of them three times over, every frame
function mirror(el, soft) {
    const c = el.querySelector('.rf');
    if (!c) return;
    const x = c.getContext('2d'), w = c.width, h = c.height;
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#1b2029';
    x.fillRect(0, 0, w, h);
    if (soft) {
        const from = Math.round(soft.height * .72);
        x.save();
        x.translate(0, h); x.scale(1, -1);
        x.drawImage(soft, 0, from, soft.width, soft.height - from, 1, 0, w - 2, h - 1);
        x.restore();
    }
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(.55, 'rgba(0,0,0,.13)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalCompositeOperation = 'destination-in';
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
}

// the picked game's picture behind the page, on two layers that fade into each other. Blurred once and small, like the
// ones on the cases: a real blur over the whole page is drawn again for every frame of every move
function backdrop(box) {
    const url = S.back, on = box.querySelector('canvas.on');
    if (!url || (on && on.__url === url)) return;
    const p = pic(url, true);
    if (p.st !== 1) return;                     // Discover's tick asks again
    let two = box.querySelectorAll('canvas');
    if (two.length < 2) { for (let i = two.length; i < 2; i++) { const c = document.createElement('canvas'); c.width = 64; c.height = 36; box.appendChild(c); } two = box.querySelectorAll('canvas'); }
    const next = on === two[0] ? two[1] : two[0];
    soften(next, p.img, 2.2, 1);
    next.__url = url;
    next.classList.add('on');
    if (on) on.classList.remove('on');
}

const KEYS = { a: 'A', b: 'B', x: 'X', y: 'Y' };
// one button under the line; `pad` is the controller button that does the same
const btn = (act, pad, label, icon, o) => '<span class="glB' + ((o && o.main) ? ' main' : '') + ((o && o.on) ? ' on' : '') + ((o && o.off) ? ' dis' : '') + '" data-gl="' + ((o && o.off) ? '' : act) + '" data-pad="' + pad +
    '" role="button" tabindex="0"' + (o && o.off ? ' title="' + esc(o.off) + '"' : '') + '><kbd>' + KEYS[pad] + '</kbd>' + (icon ? fc.ui.ic(icon, o && o.fill ? 'fill' : undefined) : '') + '<span>' + label + '</span></span>';

function footHtml(it) {
    const meta = [], b = [];
    let sub = '';
    if (it.kind === 'game') {
        const c = it.ch, joined = D.isJoined(c.name), fav = D.isFav(c.name), m = it.mine;
        const n = D.playing(c);
        if (n != null) meta.push('<span class="on"><i></i>' + ET('{n} online', { n: fc.fmt.num(n) }) + '</span>');
        if (m && m.played) { const rk = D.tileRank(m); if (rk) meta.push(rk); }
        const live = joined ? D.liveMatches().filter(x => x.channel === c.name || (m && m.chan && x.channel === m.chan.id)).length : 0;
        if (live) meta.push('<span>' + fc.ui.ic('swords') + esc(fc.t.plural(live, '{n} live match', '{n} live matches')) + '</span>');
        if (m && (m.w || m.l)) meta.push('<span title="' + ET('Your sets in this channel') + '">' + fc.ui.ic('trophy') + '<b>' + m.w + '–' + m.l + '</b></span>');
        if (m && m.played) meta.push('<span>' + ET('Played {when}', { when: D.ago(m.lastAt) }) + '</span>');
        else {
            if (c.system) meta.push('<span>' + esc(c.system) + '</span>');
            if (c.ranked) meta.push('<span>' + fc.ui.ic('trophy') + ET('Ranked') + '</span>');
            if (c.genre) meta.push('<span>' + ET(c.genre) + '</span>');
            if (c.year) meta.push('<span>' + esc(String(c.year)) + '</span>');
        }
        const jb = joined ? '' : D.joinBlock(c), fb = D.favBlock(c);
        if (joined) {
            b.push(btn('open', 'a', ET('Open channel'), '', { main: true }));
            if (D.canFind()) b.push(btn('find', 'x', ET('Find a match'), 'target'));
            b.push(btn('details', 'y', ET('Details'), 'info'));
        } else {
            b.push(btn('join', 'a', ET('Join'), '', { main: true, off: jb }));
            b.push(btn('fav', 'x', ET(fav ? 'Favorited' : 'Favorite'), 'star', { on: fav, fill: fav, off: fb }));
            b.push(btn('details', 'y', ET('Details'), 'info'));
        }
        if (joined) b.push('<span class="glB ic' + (fav ? ' on' : '') + (fb ? ' dis' : '') + '" data-gl="' + (fb ? '' : 'fav') + '" role="button" tabindex="0" title="' + (fb ? esc(fb) : ET(fav ? 'Favorited' : 'Favorite')) + '">' + fc.ui.ic('star', fav ? 'fill' : undefined) + '</span>');
    } else if (it.kind === 'live') {
        meta.push('<span>' + esc(D.bareName(it.name)) + '</span>');
        if (it.m.timed) meta.push('<span>' + fc.ui.ic('clock') + D.durText(it.m.since) + '</span>');
        if (D.canWatch(it.m)) b.push(btn('watch', 'a', ET('Watch'), 'eye', { main: true }));
        b.push(btn('details', D.canWatch(it.m) ? 'y' : 'a', ET('Game page'), 'info', { main: !D.canWatch(it.m) }));
    } else if (it.kind === 'friend') {
        const opp = it.m ? it.m.players.find(n => n !== it.title) : '';
        meta.push('<span class="on' + (it.f.playing ? ' busy' : '') + '"><i></i>' + (it.f.playing ? (opp ? ET('vs {name}', { name: opp }) : ET('in a match')) : ET('Online')) + '</span>');
        if (it.name) meta.push('<span>' + esc(D.bareName(it.name)) + '</span>');
        const w = it.m && D.canWatch(it.m);
        if (w) b.push(btn('watch', 'a', ET('Watch'), 'eye', { main: true }));
        if (it.name) b.push(btn('details', w ? 'x' : 'a', ET('Game page'), 'info', { main: !w }));
        b.push(btn('scout', 'y', ET('Player card'), 'users'));
    } else if (it.kind === 'rival') {
        const r = it.r;
        if (r.w || r.l) meta.push('<span title="' + ET('Last 30 days') + '">' + fc.ui.ic('swords') + '<b>' + r.w + '–' + r.l + '</b></span>');
        meta.push('<span>' + ET('last played {when}', { when: D.ago(r.last) }) + '</span>');
        if (it.name) meta.push('<span>' + esc(D.bareName(it.name)) + '</span>');
        const sent = S.sent && S.sent[r.name] > Date.now();
        b.push(btn('challenge', 'a', ET(sent ? 'Sent' : 'Challenge'), sent ? 'check' : 'swords', { main: true, off: sent ? T('Sent') : '' }));
        b.push(btn('scout', 'y', ET('Player card'), 'users'));
    } else if (it.kind === 'event') {
        const ev = it.ev;
        meta.push('<span>' + fc.ui.ic('clock') + esc(D.dayName(ev)) + ', ' + esc(D.clock(ev.date)) + '</span>', '<span><b>' + esc(D.countdown(ev.date)) + '</b></span>');
        if (ev.region) meta.push('<span>' + esc(ev.region) + '</span>');
        if (ev.channel) { meta.push('<span>' + esc(D.bareName(ev.channel)) + '</span>'); b.push(btn('evopen', 'a', ET('Open channel'), '', { main: true })); }
        b.push(btn('bell', 'x', ET(ev.mine ? 'Reminder set' : 'Remind me'), 'bell', { on: ev.mine }));
        if (ev.link) b.push(btn('evinfo', 'y', ET('Info'), 'info'));
    } else {
        sub = it.b.hint || '';
        b.push(btn('browse', 'a', ET('Open'), '', { main: true }));
    }
    return '<h2' + (/^(live|friend|rival)$/.test(it.kind) ? ' class="ppl"' : '') + ' title="' + esc(it.name || it.title) + '">' + esc(it.title) + '</h2><div class="meta">' + (sub ? '<span>' + esc(sub) + '</span>' : meta.join('')) + '</div><div class="glBtns">' + b.join('') + '</div>';
}

// next to it, for a game you're in: the sets going on there, or else your friends and rivals who are on
function nowHtml(it) {
    if (it.kind !== 'game' || !it.mine || !it.mine.chan) return '';
    const h = D.hubOf(it.mine);
    if (!h) return '';
    const max = S.size && S.size.h < 300 ? 2 : 3;
    if (h.live.length) return '<h4>' + ET('Live now') + '<span class="n live">' + h.live.length + '</span></h4>' + h.live.slice(0, max).map(D.hubMatchHtml).join('');
    if (h.friends.length) return '<h4>' + ET('Friends here') + '<span class="n">' + h.friends.length + '</span></h4>' + h.friends.slice(0, max).map(D.hubFriendHtml).join('');
    if (h.rivals.length) return '<h4>' + ET('Rivals free') + '<span class="n">' + h.rivals.length + '</span></h4>' + h.rivals.slice(0, max).map(D.hubRivalHtml).join('');
    return '';
}

function ensureEl(content) {
    let el = S.el;
    if (el && el.parentNode === content) return el;
    if (!el) {
        el = document.createElement('section');
        el.id = 'fcdLib';
        el.className = 'fc-quiet';
        el.setAttribute('aria-label', T('Game library'));
        el.innerHTML = '<div class="glLoad" role="status"><div class="t"></div><div class="b"><i></i></div></div><div class="glShelves"></div><div class="glStage"><div class="glLine"></div><div class="glFloor"></div></div>' +
            '<div class="glPos"><span class="glArr" data-gl="prev" role="button" tabindex="0" title="' + ET('Back') + '">‹</span><div class="glTrack"><i></i></div><span class="glArr" data-gl="next" role="button" tabindex="0" title="' + ET('More') + '">›</span><span class="glN"></span></div>' +
            '<div class="glFoot"><div class="glInfo"></div><div class="glNow"></div></div>';
        el.addEventListener('click', onClick);
        el.addEventListener('wheel', onWheel, { passive: false });
        S.el = el;
    }
    content.appendChild(el);
    S.pool.forEach(x => x.remove());
    S.pool.clear();
    S.size = null;
    return el;
}

// the front case's size, from the room there is. again: same room, another row (asking the page for it right after
// changing the page is what takes long)
function measure(again) {
    const line = S.el.querySelector('.glLine');
    if (!again || !S.room) S.room = { w: line.clientWidth, h: line.clientHeight };
    const { w, h } = S.room;
    if (!w || !h) { S.room = null; return false; }
    const ch = Math.max(150, Math.min(440, Math.floor(h * .8)));
    const wide = cur() && !/^(yours|fc|list|browse)/.test(cur().id);
    const cw = Math.round(ch * (wide ? .92 : .7));
    const key = cw + 'x' + ch + ':' + w;
    if (S.size && S.size.key === key) return false;
    S.size = { key, w: cw, h: ch, room: w, show: fits(w, cw) };
    S.el.style.setProperty('--gl-w', cw + 'px');
    S.el.style.setProperty('--gl-h', ch + 'px');
    S.el.style.setProperty('--gl-u', (ch / 400).toFixed(3));
    return true;
}

// cases that left the page, kept for when they come back (a row you were in, or one the loading screen made ready)
const KEEP_MAX = 160;
function keep(k, el) {
    S.kept.delete(k);
    S.kept.set(k, el);
    if (S.kept.size > KEEP_MAX) S.kept.delete(S.kept.keys().next().value);
}
function caseFor(k, it) {
    let el = S.pool.get(k) || S.kept.get(k);
    if (!el) { el = document.createElement('div'); el.className = 'glCase ' + it.kind; }
    // a move changes where a case stands, not what's on it
    const html = el.__gen === S.gen ? el.__html : caseHtml(it);
    el.__gen = S.gen;
    if (el.__html !== html) { el.__html = html; el.innerHTML = html; el.__art = null; el.setAttribute('title', it.title); }
    paintArt(el, it);
    return el;
}

function drawLine() {
    const s = cur(), line = S.el.querySelector('.glLine');
    const z = S.size;
    if (!s || !z) return;
    const want = new Map();
    for (let i = Math.max(0, S.idx - BEHIND); i <= Math.min(s.items.length - 1, S.idx + z.show + SPARE); i++) want.set(s.id + '|' + s.items[i].key, i);
    S.pool.forEach((el, k) => {
        if (want.has(k)) return;
        S.pool.delete(k);
        el.remove();
        keep(k, el);
    });
    const add = document.createDocumentFragment();
    want.forEach((i, k) => {
        const it = s.items[i], d = i - S.idx;
        const fresh = !S.pool.has(k), el = caseFor(k, it);
        if (fresh) { S.pool.set(k, el); S.kept.delete(k); }
        el.__i = i;
        const set = (p) => {
            el.style.transform = 'translate3d(' + p.x + 'px,' + p.y + 'px,0) scale(' + p.s + ')';
            el.style.opacity = p.o; el.style.zIndex = p.z;
            el.style.setProperty('--dim', p.dim);
        };
        const p = place(d, z.w, z.h);
        if (d > z.show) p.o = .004;              // a spare: drawn, not seen (at 0 it wouldn't be drawn ahead)
        set(p);
        if (fresh) add.appendChild(el);          // (in place already; one step at a time that's a spare, so nothing pops in)
        el.classList.toggle('on', d === 0);
        el.classList.toggle('gone', d < 0 || d > z.show);
    });
    if (add.firstChild) line.appendChild(add);
}

function drawShelves() {
    const at = S.shelves.indexOf(cur());
    const n = S.shelves.length;
    // the names stand above the line: the one you're on big, the next ones (up) smaller over it
    let html = '';
    if (S.view === 'home') for (let k = Math.min(3, n - 1); k >= 1; k--) { const s = S.shelves[(at + k) % n]; html += '<span class="glS s' + k + '" data-shelf="' + esc(s.id) + '" role="button" tabindex="0">' + esc(s.title) + '</span>'; }
    const s = S.shelves[at];
    if (S.view === 'home' && s) html += '<h1 class="glS s0">' + esc(s.title) + '</h1>';
    fc.ui.setHtml(S.el.querySelector('.glShelves'), html);
}

// the name and where you are, at every step; the rest of the foot once you stop for a moment
function drawFootSoon() {
    const it = item(), h = S.el.querySelector('.glInfo h2');
    if (h && it) { h.textContent = it.title; h.title = it.name || it.title; h.classList.toggle('ppl', /^(live|friend|rival)$/.test(it.kind)); }
    drawPos();
    clearTimeout(S.footT);
    S.footT = setTimeout(footNow, 130);
}
function footNow() {
    if (!S.footT) return false;
    clearTimeout(S.footT);
    S.footT = 0;
    if (S.on && S.el && !S.load) drawFoot();
    return true;
}

function drawFoot() {
    clearTimeout(S.footT); S.footT = 0;
    const it = item();
    fc.ui.setHtml(S.el.querySelector('.glInfo'), it ? footHtml(it) : '');
    const now = it ? nowHtml(it) : '';
    const box = S.el.querySelector('.glNow');
    fc.ui.setHtml(box, now);
    box.classList.toggle('has', !!now);
    drawPos();
}

function drawPos() {
    const s = cur();
    const n = s ? s.items.length : 0, total = s && s.total > n ? s.total : n;
    const pos = S.el.querySelector('.glPos');
    pos.classList.toggle('one', n < 2);
    const w = Math.max(4, 100 / Math.max(1, total)), bar = pos.querySelector('.glTrack > i');
    bar.style.width = w + '%';
    bar.style.transform = 'translateX(' + (total > 1 ? (S.idx / (total - 1)) * (100 - w) / w * 100 : 0).toFixed(2) + '%)';
    const txt = n ? T('{n} of {total}', { n: fc.fmt.num(S.idx + 1), total: fc.fmt.num(total) }) : '';
    const el = pos.querySelector('.glN');
    if (el.textContent !== txt) el.textContent = txt;
    pos.querySelector('[data-gl="prev"]').classList.toggle('off', S.idx <= 0);
    pos.querySelector('[data-gl="next"]').classList.toggle('off', S.idx >= n - 1);
}

function draw(again) {
    if (!S.on || !S.el) return;
    if (measure(again)) { S.pool.forEach(x => x.style.setProperty('transition', 'none', 'important')); drawLine(); if (!again) void S.el.offsetWidth; S.pool.forEach(x => x.style.removeProperty('transition')); }
    else drawLine();
    drawFoot();
    const it = item();
    S.back = it && cfg().libArt ? artOf(it) : '';
}

// a list keeps loading while you look, until this many games are waiting past the one you're on
const LIST_AHEAD = 150;

// called from Discover's tick. view: 'home' | 'search'; content: the page's content box
function render(view, content) {
    const el = ensureEl(content);
    const changed = S.view !== view || !S.on;
    S.on = true; S.view = view;
    const now = Date.now();
    const list = view === 'search';
    // moving: only that. The data can wait until you stop (a held direction would redo it at every step)
    if (!changed && !S.load && !S.stale && now - S.movedAt < 240) { startPad(); return; }
    if (changed) { if (!list) D.askTop(); if (S.load) { S.load = null; el.classList.remove('loading'); } }
    if (changed || list || now - S.dataAt > 900 || S.stale) {
        S.dataAt = now; S.stale = false;
        const before = S.shelves;
        const was = cur();
        S.shelves = list ? listShelves() : homeShelves();
        if (!list || S.shelves !== before) S.gen++;
        const back = list ? '' : S.home;
        if (!S.shelves.some(s => s.id === S.shelf)) S.shelf = (S.shelves.find(s => s.id === back) || S.shelves[0] || { id: '' }).id;
        const s = cur();
        if (s) {
            // still on the first one because you never moved: stay on the first, whatever loads or sorts in before it
            const k = S.moved[s.id] ? S.sel[s.id] : '';
            const i = k ? s.items.findIndex(x => x.key === k) : -1;
            S.idx = i >= 0 ? i : clampAt(S.moved[s.id] && was && was.id === s.id ? S.idx : 0, s.items.length);
            S.sel[s.id] = s.items[S.idx] ? s.items[S.idx].key : '';
        }
        if (!was || !s || was.id !== s.id) S.size = null;
        drawShelves();
    }
    const s = cur(), id = loadId();
    // a new list that's still on its way, or whose first pictures are
    if (id && !S.load && !S.ready.has(id) && (view === 'home' || (s && (s.loading || s.items.length)))) {
        if (view !== 'home' && !s.loading && [...wanted()].every(u => pic(u).st)) S.ready.add(id);
        else startLoad(id);
    }
    if (S.load && S.load.id !== id) { S.load = null; el.classList.remove('loading'); }
    if (S.load) { el.classList.remove('none'); startPad(); return; }
    el.classList.toggle('none', !s || !s.items.length);
    wanted().forEach(u => pic(u));
    if (s && s.items.length) draw(); else { S.pool.forEach(x => x.remove()); S.pool.clear(); S.back = ''; }
    if (s && s.list && S.idx > s.items.length - LIST_AHEAD) D.more();
    startPad();
}

function hide() {
    if (!S.on) return;
    S.on = false;
    S.load = null; clearTimeout(S.loadT); clearTimeout(S.footT); S.footT = 0;
    if (S.el) S.el.classList.remove('loading');
    S.pool.forEach(x => x.remove());
    S.pool.clear();
    if (S.el) S.el.remove();
}

/* ---------------------------------------------------------------- moving */

function goTo(i, quiet) {
    const s = cur();
    if (!s || S.load) return;
    const to = clampAt(i, s.items.length);
    if (to === S.idx) { if (!quiet) snd('end'); return; }
    S.idx = to;
    S.sel[s.id] = s.items[to].key;
    S.moved[s.id] = true;
    snd('move');
    const now = Date.now(), quick = now - S.movedAt < 200;
    S.movedAt = now;
    if (quick && S.size) { drawLine(); drawFootSoon(); } else draw();
    if (s.list) { for (let k = to; k < Math.min(s.items.length, to + 14); k++) picsOf(s.items[k]).forEach(u => pic(u, true)); if (to > s.items.length - LIST_AHEAD) D.more(); }
}
const step = (d) => goTo(S.idx + d);

function toShelf(id, dir) {
    if (S.view !== 'home' || S.load) return;
    const s = S.shelves.find(x => x.id === id);
    if (!s || s === cur()) return;
    S.shelf = s.id; S.home = s.id;
    const k = S.sel[s.id];
    S.idx = Math.max(0, k ? s.items.findIndex(x => x.key === k) : 0);
    S.sel[s.id] = s.items[S.idx].key;
    S.size = null;
    snd('shelf');
    drawShelves();
    draw(true);
    const line = S.el.querySelector('.glLine');
    if (!still() && line.animate) line.animate([{ opacity: 0, transform: 'translateY(' + (dir < 0 ? 26 : -26) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
function shelfStep(d) {
    if (S.view !== 'home') { if (d > 0) { snd('back'); D.nav('home'); } return; }
    const n = S.shelves.length, at = S.shelves.indexOf(cur());
    if (n > 1) toShelf(S.shelves[(at + d + n) % n].id, d);
}

/* ------------------------------------------------------ doing something */

function act(name) {
    const it = item();
    if (!it || !name || S.load) return;
    if (name === 'prev') { step(-1); return; }
    if (name === 'next') { step(1); return; }
    if (name !== 'fav' && name !== 'bell') snd('open');
    if (name === 'open' || name === 'join' || name === 'fav') D.run(name, it.ch);
    else if (name === 'details') D.openGame(it.kind === 'game' ? it.ch : D.channelByName(it.name, it.rom));
    else if (name === 'find') D.find(it.mine || { full: it.name, chan: D.joined(it.name) });
    else if (name === 'watch') D.watch(it.m);
    else if (name === 'scout') { const at = S.el.querySelector('[data-gl="scout"]') || S.el.querySelector('.glCase.on'); D.scout(it.title, at.getBoundingClientRect()); }
    else if (name === 'challenge') { if (D.challenge(it.title)) { S.sent = Object.assign({}, S.sent, { [it.title]: Date.now() + 30000 }); } }
    else if (name === 'bell') D.eventAct('bell', it.ev);
    else if (name === 'evopen') D.eventAct('open', it.ev);
    else if (name === 'evinfo') D.eventAct('info', it.ev);
    else if (name === 'browse') { D.nav(it.b.key); return; }
    S.stale = true;
    setTimeout(() => D.tick(), 60);
}

// the button under the line that a controller button stands for
function padAct(k) {
    footNow();                  // moved a moment ago: the buttons of the game you're on now
    const b = S.el.querySelector('.glInfo [data-pad="' + k + '"]');
    if (b && b.dataset.gl) act(b.dataset.gl);
}

function onClick(e) {
    const a = e.target.closest('[data-gl]');
    if (a) { const arrow = /^(prev|next)$/.test(a.dataset.gl); if (!arrow && footNow()) return; if (a.dataset.gl) act(a.dataset.gl); return; }
    const sh = e.target.closest('[data-shelf]');
    if (sh) { toShelf(sh.dataset.shelf, 1); return; }
    if (e.target.closest('.glNow')) { const it = item(); const h = it && it.mine && D.hubOf(it.mine); if (h) D.hubAct(e, h); return; }
    const tr = e.target.closest('.glTrack');
    if (tr) { const r = tr.getBoundingClientRect(), s = cur(); goTo(Math.round((e.clientX - r.left) / r.width * (Math.max(s.items.length, s.total || 0) - 1))); return; }
    const c = e.target.closest('.glCase');
    if (!c) return;
    if (c.__i !== S.idx) { goTo(c.__i); return; }
    const main = S.el.querySelector('.glInfo .glB.main');
    // the front case opens what it shows: a game its page, anything else its main button
    if (item().kind === 'game') act('details'); else if (main && main.dataset.gl) act(main.dataset.gl);
}

function onWheel(e) {
    if (e.ctrlKey || (S.el.scrollHeight > S.el.clientHeight + 2 && !e.target.closest('.glStage'))) return;
    e.preventDefault();
    const now = Date.now(), v = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (now - S.wheelAt > 260 || (S.wheel > 0) !== (v > 0)) S.wheel = 0;
    S.wheelAt = now;
    S.wheel += e.deltaMode === 1 ? v * 33 : v;
    if (Math.abs(S.wheel) < 45) return;
    const d = S.wheel > 0 ? 1 : -1;
    S.wheel = 0;
    goTo(S.idx + d, true);
}

// something else has the keys: a window, a Fightcord page, a list under the search box, a text box
const shown = (m) => m.offsetWidth > 0 && !m.classList.contains('fc-out') && (() => { const s = getComputedStyle(m); return s.visibility !== 'hidden' && +s.opacity > 0; })();
const covered = () => [...document.querySelectorAll('.fc-mask, #fcordModal, .fc-page, #fcdQuick.open')].some(shown);
const typing = () => { const a = document.activeElement; return !!(a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)); };

function onKey(e) {
    if (!S.on || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || typing() || covered() || D.gameOpen()) return;
    const k = e.key;
    const a = document.activeElement;
    const onButton = a && a !== document.body && a.getAttribute && (a.getAttribute('data-fc-key') === '1' || a.getAttribute('role') === 'button');
    let did = true;
    if (k === 'ArrowLeft') step(-1);
    else if (k === 'ArrowRight') step(1);
    else if (k === 'ArrowUp') shelfStep(1);
    else if (k === 'ArrowDown') shelfStep(-1);
    else if (k === 'PageDown') goTo(S.idx + 10);
    else if (k === 'PageUp') goTo(S.idx - 10);
    else if (k === 'Home') goTo(0);
    else if (k === 'End') goTo(1e9);
    else if (k === 'Enter' && !onButton && !e.repeat) padAct('a');
    else if (k.length === 1 && /[a-z0-9]/i.test(k)) { const i = letterAt((cur() || { items: [] }).items.map(x => x.title), S.idx, k); if (i >= 0) goTo(i, true); }
    else did = false;
    if (did) { e.preventDefault(); e.stopPropagation(); padSeen(false); }
}

/* ------------------------------------------------------------ controller */

const pad = { raf: 0, st: { wait: true, at: {} } };
const pads = () => { try { return [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(g => g && g.connected !== false); } catch (e) { return []; } };
// only while this page is in front of you: never behind another window, and never during a match
const padOk = () => S.on && cfg().pad && !document.hidden && document.hasFocus() && !D.inMatch();
const padSeen = (on) => { const h = document.documentElement; if (h.classList.contains('fcd-pad') !== on) h.classList.toggle('fcd-pad', on); };

function startPad() {
    if (pad.raf || !padOk() || !pads().length) return;
    pad.st = { wait: true, at: {} };
    pad.raf = requestAnimationFrame(padLoop);
}
function padLoop() {
    pad.raf = 0;
    if (!padOk()) return;                       // Discover's tick starts it again
    const list = pads();
    if (!list.length) return;
    const held = {};
    list.forEach(g => { const h = readPad(g); Object.keys(h).forEach(k => { held[k] = held[k] || h[k]; }); });
    padActions(pad.st, held, performance.now()).forEach(onPad);
    pad.raf = requestAnimationFrame(padLoop);
}

function onPad(k) {
    padSeen(true);
    if (covered()) return;
    if (D.gameOpen()) {
        const p = document.getElementById('fcdGame');
        if (k === 'b') { snd('back'); D.closeGame(); }
        else if (k === 'a') { const g = p.querySelector('.fcdBtn.go'); if (g) { snd('open'); g.click(); } }
        else if (k === 'up' || k === 'down') p.querySelector('.fcdGScroll').scrollBy({ top: k === 'up' ? -120 : 120, behavior: 'smooth' });
        return;
    }
    if (typing()) document.activeElement.blur();
    if (k === 'left') step(-1); else if (k === 'right') step(1);
    else if (k === 'up') shelfStep(1); else if (k === 'down') shelfStep(-1);
    else if (k === 'lb') goTo(S.idx - 10); else if (k === 'rb') goTo(S.idx + 10);
    else if (k === 'b') {
        if (S.view !== 'home') { snd('back'); D.nav('home'); }
        else if (cur() !== S.shelves[0]) toShelf(S.shelves[0].id, -1);
    } else padAct(k);
}

/* ---------------------------------------------------------------- styles */

const CSS = `
html.fcd-lib .welcomeWrapper > .contentWrapper, html.fcd-lib-list .searchWrapper > .contentWrapper {
    display: flex !important; flex-direction: column; height: 100%; padding-bottom: 0 !important; box-sizing: border-box; overflow-x: hidden; overflow-y: auto; }
html.fcd-lib .welcomeWrapper > .contentWrapper > *:not(header):not(#fcdLib), html.fcd-lib .welcomeWrapper .fcdSpot { display: none !important; }
html.fcd-lib-list .searchWrapper > .contentWrapper > * { flex: none; }
html.fcd-lib-list #fcdResults { padding: 0; }
html.fcd-lib-list.fcd-lib-art .searchWrapper > .contentWrapper > header { background: none; box-shadow: none; }
html.fcd-lib-list #fcdResults .fcdResGrid, html.fcd-lib-list #fcdResSentinel { display: none; }
html.fcd-lib-list #fcdResults.empty .fcdResGrid { display: grid; }
#fcdLib { flex: 1 1 0 !important; min-height: 430px; position: relative; display: flex; flex-direction: column; padding: 14px 0 20px; box-sizing: border-box; overflow: hidden;
    user-select: none; font-family: var(--dc-font, sans-serif); color: var(--dc-text, #dbdee1); }
#fcdLib.none { display: none; }

/* while it loads: everything is there, drawn, and can't be seen */
#fcdLib.loading > .glShelves, #fcdLib.loading > .glPos, #fcdLib.loading > .glFoot { opacity: 0; pointer-events: none; }
#fcdLib.loading > .glStage { opacity: .01; pointer-events: none; }        /* at 0 nothing would be drawn ahead */
#fcdLib.shown > .glShelves, #fcdLib.shown > .glStage, #fcdLib.shown > .glPos, #fcdLib.shown > .glFoot { transition: opacity .28s ease; }
.glLoad { display: none; position: absolute; left: 0; right: 0; top: 40%; z-index: 3; flex-direction: column; align-items: center; pointer-events: none; }
#fcdLib.loading > .glLoad { display: flex; }
.glLoad .t { font-size: 17px; line-height: 24px; font-weight: 600; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.65); }
.glLoad .b { width: 260px; height: 4px; margin-top: 14px; border-radius: 2px; overflow: hidden; background: rgba(255,255,255,.18); }
.glLoad .b > i { display: block; height: 100%; background: #fff; transform-origin: 0 50%; transition: transform .2s ease; }

/* the names over the line */
.glShelves { flex: none; padding: 0 32px; }
.glS { display: block; width: -webkit-fit-content; width: fit-content; max-width: 100%; margin: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; border-radius: 3px;
    color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.65); cursor: pointer; transition: opacity .15s ease; }
.glS.s3 { margin-bottom: 7px; font-size: 12px; line-height: 17px; font-weight: 600; opacity: .5; }
.glS.s2 { margin-bottom: 9px; font-size: 14px; line-height: 20px; font-weight: 600; opacity: .64; }
.glS.s1 { margin-bottom: 16px; font-size: 17px; line-height: 24px; font-weight: 600; opacity: .8; }
.glS.s1:hover, .glS.s2:hover, .glS.s3:hover { opacity: 1; }
.glS.s0 { font-size: 30px; line-height: 38px; font-weight: 700; cursor: default; }
html.l4 .glS.s0 { font: 400 34px/42px var(--l4-display); letter-spacing: .02em; }

/* the line of cases */
.glStage { flex: 1 1 0; min-height: 0; position: relative; margin-top: 22px; }
.glLine { position: absolute; top: 0; bottom: 0; left: 32px; right: 0; }
.glFloor { position: absolute; left: 0; right: 0; bottom: 0; height: 20%; pointer-events: none; z-index: 0;
    background: linear-gradient(180deg, rgba(255,255,255,.07), rgba(255,255,255,0) 70%); }
.glCase { position: absolute; left: 0; bottom: 20%; width: var(--gl-w); height: var(--gl-h); transform-origin: 0 100%; cursor: pointer; will-change: transform, opacity;
    transition: transform .3s cubic-bezier(.2,.75,.25,1), opacity .22s ease; }
.glCase .rf { position: absolute; left: 0; top: 100%; width: 100%; height: 27%; margin-top: 3px; pointer-events: none; }
.glCase.gone { pointer-events: none; }
.glCase .box { position: absolute; top: 0; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; overflow: hidden; border-radius: 5px 8px 8px 5px;
    padding: 0 5px 5px 9px; background: linear-gradient(90deg, #0d0f13 0, #3a3f49 5px, #1d2027 9px, #262a32 100%); box-shadow: 0 0 0 1px rgba(255,255,255,.12), 0 14px 30px rgba(0,0,0,.5); }
.glCase.on .box { box-shadow: 0 0 0 2px #fff, 0 18px 44px rgba(0,0,0,.6); }
.glCase .band { flex: none; display: flex; align-items: center; justify-content: center; height: calc(38px * var(--gl-u)); min-height: 20px; margin: 0 -5px 5px -9px; padding: 0 12px 0 14px;
    background: var(--c, #3b414d); color: #fff; font-size: calc(15px * var(--gl-u)); font-weight: 700; white-space: nowrap; overflow: hidden; box-shadow: inset 0 1px 0 rgba(255,255,255,.28), inset 0 -8px 12px rgba(0,0,0,.18); }
.glCase .band .logo { display: block; width: calc(52px * var(--gl-u) + 12px); max-width: 74%; height: calc(26px * var(--gl-u)); padding: 1px 6px; box-sizing: border-box; border-radius: 3px; object-fit: contain; background: #f2f3f5; }
.glCase .band .tm { margin-left: auto; font-variant-numeric: tabular-nums; }
.glCase .band .lv { display: inline-flex; align-items: center; }
.glCase .band .lv i { width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: #fff; }
.glCase .cover { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; border-radius: 2px 4px 4px 2px; background: linear-gradient(160deg, #2c3340, #12151b); }
.glCase .soft, .glCase .pic { position: absolute; display: none; background-repeat: no-repeat; }
.glCase.art .soft, .glCase.art .pic { display: block; }
.glCase .soft { top: -6%; left: -6%; width: 112%; height: 112%; }
.glCase .pic { left: 0; right: 0; top: 13%; height: calc(var(--gl-w) * .56); background-size: cover; background-position: center; box-shadow: 0 0 0 1px rgba(0,0,0,.5), 0 8px 20px rgba(0,0,0,.45); }
.glCase .ini { position: absolute; left: 0; right: 0; top: 13%; height: calc(var(--gl-w) * .56); display: flex; align-items: center; justify-content: center;
    font-size: calc(58px * var(--gl-u)); font-weight: 800; color: rgba(255,255,255,.3); }
.glCase.art .ini { display: none; }
.glCase .nm { position: relative; margin: auto 12px 0 14px; max-height: calc(75px * var(--gl-u)); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical;
    font-size: calc(20px * var(--gl-u)); line-height: 1.22; font-weight: 700; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.7); }
.glCase .nm.s { margin-bottom: calc(14px * var(--gl-u)); font-size: calc(15px * var(--gl-u)); font-weight: 600; -webkit-line-clamp: 2; color: rgba(255,255,255,.86); text-align: center; }
.glCase .ft { position: relative; flex: none; display: flex; align-items: center; justify-content: space-between; height: calc(38px * var(--gl-u)); padding: 0 12px 0 14px; font-size: calc(15px * var(--gl-u)); font-weight: 600; color: rgba(255,255,255,.9); }
.glCase .ft .on { display: inline-flex; align-items: center; }
.glCase .ft .on i { width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: var(--dc-green, #23a55a); }
.glCase .ft .mk { display: inline-flex; }
.glCase .ft .mk .fc-ic { width: calc(17px * var(--gl-u)); height: calc(17px * var(--gl-u)); margin: 0 0 0 6px; }
.glCase .shine { position: absolute; top: 0; left: 0; right: 0; bottom: 0; pointer-events: none; background: linear-gradient(115deg, rgba(255,255,255,.17) 0, rgba(255,255,255,.05) 27%, rgba(255,255,255,0) 27.4%); }
/* (outside the box, on a layer of its own: a fade in there had the whole case drawn again at every step) */
.glCase .dim { position: absolute; top: 0; left: 0; right: 0; bottom: 0; border-radius: 5px 8px 8px 5px; pointer-events: none; background: #05070a; opacity: var(--dim, 0); will-change: opacity; transition: opacity .3s ease; }
.glCase:not(.on):hover .dim { opacity: calc(var(--dim, 0) * .35); }
.glCase .mid { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6px 14px; text-align: center; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.75); }
.glCase:not(.game):not(.browse) .pic { top: 0; bottom: 0; height: auto; opacity: .26; box-shadow: none; }
.glCase .pl { display: flex; align-items: center; max-width: 100%; }
.glCase .pl .ava { flex: none; width: calc(48px * var(--gl-u)); height: calc(48px * var(--gl-u)); margin-right: 10px; border-radius: 5px; }
.glCase .pl b { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: calc(20px * var(--gl-u)); }
.glCase .pl .fcdRank { flex: none; margin-left: 6px; }
.glCase .vs em { margin: calc(8px * var(--gl-u)) 0; font: 800 calc(22px * var(--gl-u))/1 var(--dc-font, sans-serif); color: rgba(255,255,255,.7); }
.glCase .vs em.s { font-size: calc(15px * var(--gl-u)); font-weight: 600; }
.glCase .who .ava { width: calc(124px * var(--gl-u)); height: calc(124px * var(--gl-u)); border-radius: 6px; box-shadow: 0 0 0 3px rgba(255,255,255,.85), 0 10px 22px rgba(0,0,0,.5); }
.glCase .who b { max-width: 100%; margin-top: calc(14px * var(--gl-u)); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: calc(24px * var(--gl-u)); line-height: 1.25; }
.glCase .u { display: flex; align-items: center; justify-content: center; margin-top: 6px; font-size: calc(17px * var(--gl-u)); font-weight: 600; color: rgba(255,255,255,.88); }
.glCase .u .rec { margin-left: 8px; font-weight: 700; } .glCase .u .rec.up { color: #5fdc8f; } .glCase .u .rec.down { color: #ff8d8f; }
.glCase .ev b { max-height: calc(120px * var(--gl-u)); overflow: hidden; font-size: calc(27px * var(--gl-u)); line-height: 1.2; }
.glCase .br .fcdSvg { width: calc(92px * var(--gl-u)); height: calc(92px * var(--gl-u)); stroke-width: 1.3; }
.glCase .br img { max-width: 78%; max-height: calc(92px * var(--gl-u)); padding: 8px 10px; border-radius: 6px; background: #f2f3f5; object-fit: contain; }
.glCase .br strong { font-size: calc(64px * var(--gl-u)); line-height: 1; }
.glCase.browse .nm { margin-bottom: calc(20px * var(--gl-u)); text-align: center; }

/* where you are in the line */
.glPos { flex: none; display: flex; align-items: center; height: 28px; margin: 0 32px; }
.glPos.one { visibility: hidden; }
.glArr { flex: none; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border-radius: 4px; font-size: 20px; line-height: 1; cursor: pointer; color: #fff; background: rgba(255,255,255,.1); }
.glArr:hover { background: rgba(255,255,255,.22); }
.glArr.off { opacity: .35; pointer-events: none; }
.glTrack { position: relative; flex: 0 1 300px; height: 28px; margin: 0 10px; cursor: pointer; }
.glTrack::before { content: ''; position: absolute; left: 0; right: 0; top: 12px; height: 4px; border-radius: 2px; background: rgba(255,255,255,.16); }
.glTrack > i { position: absolute; left: 0; top: 12px; height: 4px; border-radius: 2px; background: #fff; transition: transform .25s ease; }
.glN { margin-left: 4px; font-size: 13px; font-weight: 600; color: rgba(255,255,255,.82); font-variant-numeric: tabular-nums; white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,.6); }

/* what the front one is, and what you can do with it */
.glFoot { flex: none; display: flex; align-items: flex-start; min-height: 194px; margin: 10px 32px 0; }
.glInfo { flex: 1 1 0; min-width: 0; }
.glInfo h2 { margin: 0; max-width: 720px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: 28px; line-height: 34px; font-weight: 700; color: #fff; text-shadow: 0 2px 8px rgba(0,0,0,.6); }
html.l4 .glInfo h2 { font: 400 34px/40px var(--l4-display); letter-spacing: .02em; }
.glInfo .meta { display: flex; flex-wrap: wrap; align-items: center; min-height: 24px; margin-top: 8px; font-size: 14px; line-height: 20px; color: rgba(255,255,255,.88); text-shadow: 0 1px 2px rgba(0,0,0,.6); }
.glInfo .meta > span { display: inline-flex; align-items: center; margin: 0 20px 4px 0; }
.glInfo .meta > span > .fc-ic { width: 16px; height: 16px; margin: 0 6px 0 0; opacity: .8; }
.glInfo .meta .on > i { width: 8px; height: 8px; margin-right: 7px; border-radius: 50%; background: var(--dc-green, #23a55a); }
.glInfo .meta .on.busy > i { background: var(--dc-red, #f23f43); }
.glInfo .meta > .fcdTileRank { display: inline-flex; flex-direction: row; align-items: center; width: auto; margin: 0 20px 4px 0; }
.glInfo .meta > .fcdTileRank .elo { margin: 0 0 0 6px; font-size: 14px; color: #fff; }
.glInfo .meta > .fcdTileRank .bar { width: 48px; margin: 0 0 0 8px; }
.glBtns { display: flex; flex-wrap: wrap; align-items: center; margin-top: 12px; }
.glB { display: inline-flex; align-items: center; height: 40px; padding: 0 16px; margin: 0 8px 8px 0; box-sizing: border-box; border-radius: 4px; cursor: pointer; white-space: nowrap; outline: none;
    font-size: 15px; font-weight: 600; color: #fff; background: rgba(255,255,255,.13); transition: background-color .15s ease, filter .15s ease; }
.glB:hover { background: rgba(255,255,255,.24); }
.glB.main { background: var(--fc-accent, #5865f2); color: var(--dc-on-accent, #fff); font-weight: 700; }
.glB.main:hover { background: var(--fc-accent, #5865f2); filter: brightness(1.1); }
.glB.dis { opacity: .5; cursor: default; }
.glB.on:not(.main) { color: var(--dc-yellow, #f0b232); }
.glB .fc-ic { width: 17px; height: 17px; margin: 0 7px 0 0; }
.glB.ic { width: 40px; padding: 0; justify-content: center; }
.glB.ic .fc-ic { margin: 0; }
.glB kbd { display: none; width: 21px; height: 21px; margin: 0 9px 0 -5px; border-radius: 50%; font: 700 12px/21px var(--dc-font, sans-serif); text-align: center; color: #fff; background: rgba(0,0,0,.55); box-shadow: inset 0 0 0 1px rgba(255,255,255,.4); }
html.fcd-pad .glB kbd { display: inline-block; }
html.fc-keys #fcdLib [role="button"]:focus { box-shadow: 0 0 0 2px #fff; }
.glNow { display: none; flex: 0 1 460px; min-width: 0; margin-left: 24px; padding: 10px 16px 6px; box-sizing: border-box; border-radius: 6px; background: rgba(8,9,10,.55); box-shadow: 0 0 0 1px rgba(255,255,255,.07); }
.glNow.has { display: block; }
.glNow h4 { display: flex; align-items: center; margin: 0 0 4px; font-size: 14px; line-height: 20px; font-weight: 700; color: #fff; }
.glNow h4 .n { margin-left: 8px; padding: 0 6px; border-radius: 3px; font-size: 12px; line-height: 16px; background: rgba(255,255,255,.14); }
.glNow h4 .n.live { background: var(--dc-red, #f23f43); }
.glNow .fcdHubM, .glNow .fcdHubR { height: 40px; }

/* the front game's picture behind the page (Discover's glow, turned into a backdrop) */
html.fcd-lib-art .fcdAmbient { display: block !important; height: 100%; -webkit-mask-image: none; }
html.fcd-lib-art .fcdAmbient > i { display: none; }
html:not(.fcd-lib-art) .fcdAmbient > canvas { display: none; }
.fcdAmbient > canvas { position: absolute; top: -3%; left: -3%; width: 106%; height: 106%; opacity: 0; will-change: opacity; transition: opacity .7s ease; }
.fcdAmbient > canvas.on { opacity: .5; }
html.fcd-lib-art .fcdAmbient::after { content: ''; position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, rgba(8,10,14,.62), rgba(8,10,14,.3) 38%, rgba(8,10,14,.8)); }

html:not(.fcd-anim) .glCase, html:not(.fcd-anim) .glCase .dim, html:not(.fcd-anim) .glTrack > i, html.fc-still .glCase, html.fc-still .glCase .dim, html.fc-still .glTrack > i { transition: none !important; }

@media (max-width: 1240px) { .glNow { flex-basis: 380px; } .glNow .fcdHubP .fcdFlag { display: none; } }
html.fcd-libs .fc-toasts { bottom: 232px; }        /* clear of the buttons */
@media (max-width: 1100px) { .glNow.has { display: none; } .glShelves { padding: 0 24px; } .glLine { left: 24px; } .glFoot, .glPos { margin-left: 24px; margin-right: 24px; } }
@media (max-height: 760px) {
    #fcdLib { padding: 8px 0 12px; }
    .glS.s3 { display: none; } .glS.s2 { margin-bottom: 5px; } .glS.s1 { margin-bottom: 9px; font-size: 15px; line-height: 21px; }
    .glS.s0, html.l4 .glS.s0 { font-size: 26px; line-height: 32px; }
    .glInfo h2, html.l4 .glInfo h2 { font-size: 26px; line-height: 31px; -webkit-line-clamp: 1; }
    .glStage { margin-top: 12px; }
    .glFoot { min-height: 124px; margin-top: 6px; }
    .glNow h4 { margin: 0; }
}
`;

/* ---------------------------------------------------------------- module */

function start(f) {
    fc = f;
    const disc = fc.modules.get('discover');
    D = disc && disc._lib;
    if (!D) { fc.log('discover isn’t running: no game library'); return api; }
    fc.ui.style('fcdLibStyle', D.important(CSS));
    const listen = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); fc.own(() => t.removeEventListener(ev, fn, o)); };
    listen(window, 'keydown', onKey, true);
    listen(window, 'gamepadconnected', () => { if (S.on) startPad(); });
    // coming back to the window with a button held doesn't press it here
    listen(window, 'blur', () => { pad.st = { wait: true, at: {} }; });
    listen(document, 'mousemove', () => { if (document.documentElement.classList.contains('fcd-pad')) padSeen(false); }, { passive: true });
    listen(window, 'resize', () => { if (S.on) draw(); });
    fc.own(() => { hide(); S.el = null; S.shelves = []; S.ready.clear(); S.kept.clear(); PICS.clear(); picQ = []; if (pad.raf) cancelAnimationFrame(pad.raf); pad.raf = 0; padSeen(false); fc.ui.style('fcdLibStyle', null); if (D.tick) D.tick(); });
    D.tick();
    return api;
}

const api = {
    ready: () => !!D,
    render, hide, backdrop,
    // Discover's "Your games": that line, at its first game
    show(id) { S.home = id; if (S.on && S.view === 'home') toShelf(id, 1); },
    stale() { S.stale = true; },
    _state: () => S, _act: act, _pad: onPad, _goTo: goTo, _toShelf: toShelf, _pics: PICS
};

module.exports = { id: 'discover-library', name: 'Discover: game library', needs: ['discover'], start, place, fits, fillRow, clampAt, letterAt, readPad, padActions };
Object.keys(api).forEach(k => { if (!(k in module.exports)) Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)); });
