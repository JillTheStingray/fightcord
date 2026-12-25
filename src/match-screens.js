/**
 * Fightcord match screens
 *
 *   Challenge accepted  ->  full-window cinematic  [You]  VS  [Opponent]
 *   Set finished        ->  YOU WON!  /  YOU LOST!  (or DRAW) with the score, streaks and Rematch
 *
 * Shown inside the Fightcade window. Local only.
 *
 * The result is only shown when it's actually known: Fightcade's own end-of-match
 * message (when it says won/lost), or the set score from Fightcade's API. If neither
 * answers, no result screen -- never a guess. Every set goes into fc.history
 * (match-history.json), with "🏆 7–3" for tonight in the channel header.
 *
 * Sounds are your own files, in the "match-screens" folder next to this plugin:
 *   vs.wav  win.wav  lose.wav  draw.wav   (.mp3 / .ogg work too)
 *
 *   /vs            help + where the sound folder is
 *   /vs test       preview the VS screen      /vs win · /vs lose · /vs draw
 *
 * Events: match:accepted {opp, channel} (the VS screen), match:start {quark, opp}, match:end {quark, opp, result},
 * match:character, set:recorded (fc.history).
 */
'use strict';

const fs = require('fs');
const path = require('path');

let fc = null;
let store = null, cfg = null;            // match-screens-config.json
const SOUND_DIR = path.join(__dirname, 'match-screens');

const DEFAULTS = {
    enabled: true,
    vs: true,
    result: true,
    session: true,         // "🏆 7–3" pill in the channel header
    rematch: true,         // Rematch on the result screen
    vsTips: true,          // 3.5: the matchup guide's tips vs their character on the VS screen
    volume: 0.8,
    sessionClearedAt: 0
};

const E = (s) => fc.fmt.esc(s);
const N_ = (s) => s;          // translated where shown
const T = (s, v) => fc.t(s, v);
T.plural = (n, one, many, v) => fc.t.plural(n, one, many, v);

/* ------------------------------------------------------------ player cards */

// The visible channel's header carries the full name. On the game browser / settings no
// channel is visible: fall back to the last one seen, so a match started from there still
// gets its game name and ranks.
let lastChannelName = '';
function activeChannelName() {
    const w = fc.app.channelElement();
    const title = w && w.querySelector('.channelInfo .name.title');
    const name = title ? (title.getAttribute('title') || title.textContent.replace(/^#/, '')).trim() : '';
    if (name) lastChannelName = name;
    return name || lastChannelName;
}

// Where a set is played: its OWN channel, not the one you're looking at (you can browse other games while
// you play). Only without one (previews, a match nobody told us the channel of) the one on screen.
function placeOf(channel, rom) {
    const id = channel || activeChannelName(), c = fc.app.channel(id);
    return { channel: (c && c.id) || id, name: String((c && c.name) || id).replace(/\s*\([^)]*\)\s*$/, ''), rom: rom || (c && c.gameid) || '' };
}

// Characters for the VS screen: the emulator's own files once it shows them, else what the
// opponent played against you last time (character select usually comes after the VS screen)
function vsCharacters(me, opp) {
    const pl = fc.app.playing(me);
    const e = pl && fc.emu ? fc.emu.match(pl.quarkId) : null;
    const s = e ? fc.emu.sides(e, me) : null;
    if (s && (s.mine.char || s.theirs.char)) return { me: s.mine.char, opp: s.theirs.char, live: true };
    const last = H().vs(opp).filter(x => x.oppChar).pop();
    return { me: '', opp: last ? last.oppChar : '', live: false };
}

function card(name, channel) {
    const u = fc.app.users()[name] || {}, rank = (u.channelRank || {})[channel] || 0;
    return {
        name,
        avatar: fc.data.avatarUrl(name, u.gravatar, 256),
        cc: ((u.country && u.country.iso_code) || '').toLowerCase(),
        country: (u.country && u.country.full_name) || '',
        rank: fc.data.rankLetter(rank),
        color: fc.data.rankLetter(rank) ? fc.data.rankColor(rank) : fc.data.hashColor(name)
    };
}

/* ------------------------------------------------------------------ sounds */

// The page is web.fightcade.com, so file:// audio is blocked: read the file and play it
// from a Blob URL. Re-read when the file changes, so a new clip needs no restart.
const soundCache = {};   // kind -> {file, mtime, url}
const MIME = { wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg' };

function ensureSoundDir() {
    try {
        if (!fs.existsSync(SOUND_DIR)) fs.mkdirSync(SOUND_DIR, { recursive: true });
        const readme = path.join(SOUND_DIR, 'README.txt');
        if (!fs.existsSync(readme)) {
            fs.writeFileSync(readme, [
                'Sounds for the match screens (match-screens.js).',
                '',
                'Put your own clips here, named:',
                '  vs.wav    - plays with the VS screen when a challenge is accepted',
                '  win.wav   - YOU WON!',
                '  lose.wav  - YOU LOST!',
                '  draw.wav  - DRAW',
                '  goal.wav  - when you reach one of your goals',
                '.mp3 and .ogg work too. Missing file = no sound. Changes apply on the next screen.',
                '',
                'Preview in Fightcade chat with /vs test, /vs win, /vs lose, /vs draw (never sent).'
            ].join('\r\n'));
        }
    } catch (e) { fc.log.warn('sound folder:', e.message); }
}

function soundUrl(kind) {
    // your own files first, then your 3rd Strike jingles (own-art.js)
    const oa = fc && fc.modules ? fc.modules.get('own-art') : null;
    const files = ['wav', 'mp3', 'ogg'].map(ext => path.join(SOUND_DIR, kind + '.' + ext)).concat(oa && oa.sound ? [oa.sound(kind)] : []);
    for (const file of files) {
        if (!file) continue;
        const ext = path.extname(file).slice(1);
        let st;
        try { st = fs.statSync(file); } catch (e) { continue; }
        const c = soundCache[kind];
        if (c && c.file === file && c.mtime === st.mtimeMs) return c.url;
        if (c) URL.revokeObjectURL(c.url);
        const url = URL.createObjectURL(new Blob([fs.readFileSync(file)], { type: MIME[ext] }));
        soundCache[kind] = { file, mtime: st.mtimeMs, url };
        return url;
    }
    return null;
}

// -> false when there's no file for it (goal: the caller plays its own sound then)
function play(kind) {
    try {
        const url = soundUrl(kind);
        if (!url) return false;
        const a = new Audio(url);
        a.volume = Math.max(0, Math.min(1, +cfg.volume || 0));
        a.play().catch(e => fc.log('sound', kind, e.message));
        return true;
    } catch (e) { fc.log('sound', kind, e.message); return false; }
}

/* ------------------------------------------------------------------ overlay */

let overlayTimer = null, fightTimer = null;
let unlayer = null;

function closeOverlay() {
    const o = document.getElementById('fcmsOverlay');
    if (!o || o.classList.contains('out')) return;
    o.classList.add('out');
    clearTimeout(overlayTimer); clearTimeout(fightTimer);
    if (unlayer) { unlayer(); unlayer = null; }
    setTimeout(() => { o.remove(); fc.sound.duck(false); }, 450);
}

function openOverlay(cls, html, ms) {
    const old = document.getElementById('fcmsOverlay');
    if (old) old.remove();
    clearTimeout(overlayTimer); clearTimeout(fightTimer);
    const o = document.createElement('div');
    o.id = 'fcmsOverlay';
    o.className = cls;
    o.innerHTML = '<div class="shake">' + html + '</div><div class="flash"></div><div class="hint">' + E(T('click or Esc to skip')) + '</div>';
    // our own element: a click here only closes it
    o.addEventListener('mousedown', (e) => { e.stopPropagation(); });
    o.addEventListener('click', (e) => { e.stopPropagation(); closeOverlay(); });
    o.querySelectorAll('img').forEach(i => { if (!i.closest('.fc-mu-face')) i.onerror = () => { i.style.visibility = 'hidden'; }; });
    document.body.appendChild(o);
    fc.sound.duck(true);                        // background music dips under it
    if (!unlayer) unlayer = pushEsc(closeOverlay);
    overlayTimer = setTimeout(closeOverlay, ms);
}

// Esc closes it (keyup: Fightcade swallows Escape on keydown)
function pushEsc(fn) {
    const h = (e) => { if (e.key === 'Escape') fn(); };
    window.addEventListener('keyup', h, true);
    return () => window.removeEventListener('keyup', h, true);
}

/* --------------------------------------------------------- VS screen data */

// the characters picked most in these sets: [[char, sets], ...] (top 3)
function picksOf(sets, key) {
    const n = new Map();
    (sets || []).forEach(s => { const c = s && s[key]; if (c) n.set(c, (n.get(c) || 0) + 1); });
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3);
}

// the "tale of the tape" under the players: { rows: [[label, mine, theirs, better: 1 | -1 | 0]], odds } (pure: data = fc.data)
//   o: { myRank, oppRank (1-6), myElo, oppElo ({ elo, est } | null), vs: { w, l }, ft }
function tapeOf(o, data) {
    const d = data || fc.data;
    const rows = [];
    const L = (r) => d.rankLetter(r) || '—';
    if (o.myRank || o.oppRank) rows.push([N_('Rank'), L(o.myRank), L(o.oppRank), Math.sign((o.myRank || 0) - (o.oppRank || 0))]);
    if (o.myElo || o.oppElo) {
        rows.push([N_('ELO'), o.myElo ? d.fmtElo(o.myElo) : '—', o.oppElo ? d.fmtElo(o.oppElo) : '—',
            o.myElo && o.oppElo ? Math.sign(o.myElo.elo - o.oppElo.elo) : 0]);
    }
    const vs = o.vs || {};
    if (vs.w || vs.l) rows.push([N_('Head to head'), String(vs.w || 0), String(vs.l || 0), Math.sign((vs.w || 0) - (vs.l || 0))]);
    const ft = o.ft || 3;
    const odds = o.myElo && o.oppElo ? Object.assign(d.winOdds(o.myElo.elo, o.oppElo.elo, ft), { est: !!(o.myElo.est || o.oppElo.est) }) : null;
    return { rows, odds, ft };
}

// what the tape is made of, from what's on hand (the ranks shown on the badges)
function faceoff(meName, oppName, place) {
    const rom = place.rom, me = card(meName, place.channel), opp = card(oppName, place.channel);
    const board = rom ? fc.api.cachedBoard(rom) : null;
    const myRank = fc.data.rankNum(me.rank), oppRank = fc.data.rankNum(opp.rank);
    return {
        myRank, oppRank,
        myElo: fc.data.eloFor(meName, myRank, board, fc.elo.value(meName, rom)),
        oppElo: fc.data.eloFor(oppName, oppRank, board, fc.elo.value(oppName, rom)),
        vs: recordVs(oppName), ft: knownFt(oppName)
    };
}

function tapeHtml(t, me, opp) {
    if (!t.rows.length && !t.odds) return '';
    const rows = t.rows.map(([k, a, b, better]) => `<div class="row"><span class="a${better > 0 ? ' up' : ''}">${E(a)}</span>` +
        `<span class="k">${E(T(k))}</span><span class="b${better < 0 ? ' up' : ''}">${E(b)}</span></div>`).join('');
    let odds = '';
    if (t.odds) {
        // never a flat 0% / 100%: these are odds (and often from estimates)
        const p = Math.min(99, Math.max(1, Math.round(t.odds.set * 100)));
        odds = `<div class="odds" style="--p:${(p / 100).toFixed(2)};--ca:${me.color};--cb:${opp.color}"><span class="pa">${p}%</span>` +
            `<div class="bar"><i class="ma"></i><i class="mb"></i></div><span class="pb">${100 - p}%</span>` +
            `<small>${E(T(t.odds.est ? 'Chance to win the set (FT{n}, estimated)' : 'Chance to win the set (FT{n})', { n: t.ft }))}</small></div>`;
    }
    return rows + odds;
}

/* ---------------------------------------------------------------- screens */

function playerHtml(p, side, o) {
    const picks = (o.picks || []).length ? `<div class="picks"><small><b>${E(o.picksLabel)}</b></small>${o.picks.map(([c, n]) => `<span>${E(c)}<i>${n}</i></span>`).join('')}</div>` : '';
    return `<div class="player ${side}" style="--c:${p.color}">
        <div class="av"><img class="avatar" src="${E(p.avatar)}"></div>
        <div class="plate"><span class="pname">${E(p.name)}</span></div>
        <div class="pmeta">${p.cc ? `<img src="static/flags/${E(p.cc)}.png">` : ''}${p.country ? `<span class="cty">${E(p.country)}</span>` : ''}` +
            `${o.ping ? `<span class="ping">${E(o.ping + ' ms')}</span>` : ''}${p.rank ? `<span class="rank">${fc.ui.tag(p.rank)}</span>` : ''}</div>
        ${o.rq ? rqBadge(o.rq) : ''}
        ${o.char ? `<div class="cplate">${o.charNote ? `<small>${E(o.charNote)}</small>` : ''}${o.face || ''}<b>${E(o.char)}</b></div>` : ''}
        ${picks}
    </div>`;
}

// 3.8.1: the heads-up that they often leave ranked sets (the Ragequitter tag in your notes)
function rqFor(name) {
    const nt = fc.modules.get('notes');
    if (!nt || !nt.isRagequitter || !nt.isRagequitter(name)) return '';
    return (nt.rqWhy && nt.rqWhy(nt.get(name).rq)) || T('Tagged in your notes');
}
const chatOffBadge = () => `<div class="mcb">${fc.ui.ic('chatoff')}<b>${E(T('In-game chat off'))}</b><small>${E(T('GGs in the lobby after'))}</small></div>`;
const rqBadge = (why) => `<div class="rqb" title="${E(why)}">${fc.ui.ic('warn')}<b>${E(T('Ragequitter'))}</b><small>${E(why)}</small></div>`;

// the matchup guide's tips against their character (your own matchup note first)
function tipsHtml(rom, myChar, oppChar, n) {
    const mg = fc.modules.get('matchup-guide');
    const e = cfg.vsTips && mg && oppChar ? mg.find(rom, oppChar) : null;
    if (!e) return '';
    const nt = fc.modules.get('notes');
    const note = nt && nt.matchup ? nt.matchup(rom, oppChar) : null;
    const lines = mg.tips(rom, myChar, oppChar, n).slice(0, note ? n - 1 : n);
    return `<div class="mutips"><small>${E(T('How to beat {char}', { char: e.name }))}</small>` +
        (note ? `<p class="own">${fc.ui.ic('note')}${E(note.text)}</p>` : '') + lines.map(x => `<p>${E(x)}</p>`).join('') + '</div>';
}
// your own 3rd Strike art (own-art.js), big on one side of the VS / result screen ('' without it)
// 3.11: on the VS screen, character select's portrait with the name in the game's lettering (the
// full-body art when there's no portrait)
function vsArt(rom, ch, side) {
    const oa = fc.modules.get('own-art'), u = oa && oa.portrait && ch ? oa.portrait(rom, ch) : '';
    if (!u) return bigArt(rom, ch, side);
    const nm = oa.nameArt ? oa.nameArt(rom, ch) : '';
    return `<div class="oeArt oePort ${side}"><img src="${E(u)}" alt="">${nm ? `<img class="oeName" src="${E(nm)}" alt="">` : ''}</div>`;
}
function bigArt(rom, ch, side) {
    const oa = fc.modules.get('own-art'), u = oa && oa.full && ch ? oa.full(rom, ch) : '';
    return u ? `<div class="oeArt ${side}"><img src="${E(u)}" alt=""></div>` : '';
}
const faceOf = (rom, ch) => { const mg = fc.modules.get('matchup-guide'); return mg && ch ? mg.faceHtml(rom, ch, 40) : ''; };

let vsShown = 0;                          // for tests: how many VS screens were opened
// 3.13: the banner at the top: RANKED · FT3 / CASUAL, with MATCHMAKING in front ('' when unknown)
function bannerHtml(m) {
    const parts = [];
    if (m.mm) parts.push(['mm', T('MATCHMAKING')]);
    if (m.mode === 'ranked') parts.push(['ranked', T('RANKED · FT{n}', { n: m.ft })]);
    else if (m.mode === 'casual') parts.push(['casual', T('CASUAL')]);
    return parts.length ? `<div class="banner">${parts.map(([k, s]) => `<span class="bn ${k}"><i>${E(s)}</i></span>`).join('')}</div>` : '';
}
// their character's name, huge and faint behind each side (not when your own art stands there)
const ghostHtml = (ch, side, art) => (ch && !art ? `<div class="ghost ${side}"><span>${E(ch)}</span></div>` : '');

function showVs(meName, oppName, channel) {
    if (!cfg.enabled || !cfg.vs) return;
    vsShown++;
    const place = placeOf(channel), rom = place.rom;
    const me = card(meName, place.channel), opp = card(oppName, place.channel);
    const ch = vsCharacters(meName, oppName);
    const t = recordOf(sessionSets());
    // most-used characters: yours in this game, theirs against you
    const inGame = (s) => !rom || !s.rom || s.rom === rom;
    const myPicks = picksOf(H().all().filter(inGame), 'myChar');
    const oppPicks = picksOf(H().vs(oppName).filter(inGame), 'oppChar');
    const myChar = ch.me || (myPicks[0] ? myPicks[0][0] : '');
    const oppChar = ch.opp || (oppPicks[0] ? oppPicks[0][0] : '');
    const u = fc.app.users()[oppName] || {};
    const face = faceoff(meName, oppName, place);
    const tips = tipsHtml(rom, myChar, oppChar, 3);
    const oaMod = fc.modules.get('own-art'), vsBg = oaMod && oaMod.vsBackground ? oaMod.vsBackground(rom) : '';
    const h = hintFor(oppName);
    const mode = modeOf(h && h.ft != null ? h.ft : knownFt(oppName), h && h.via);
    const artL = vsArt(rom, myChar, 'l'), artR = vsArt(rom, oppChar, 'r');
    const cc = `--ca:${me.color};--cb:${opp.color}`;
    const sparks = Array.from({ length: 12 }, (x, i) => `<span class="spark" style="--a:${i * 30 + 8}deg;--d:${(26 + (i % 3) * 9)}vmin"></span>`).join('');
    const ms = (tips ? 6600 : 4600) + 900;
    openOverlay('vs' + (tips ? ' tips' : ''), `
        ${rom ? `<div class="art${vsBg ? ' own' : ''}" style="background-image:url('${E(vsBg || fc.data.artUrl(rom, 'https://web.fightcade.com/'))}')"></div>` : ''}
        <div class="half l" style="--c:${me.color}"></div>
        <div class="half r" style="--c:${opp.color}"></div>
        <div class="seam" style="${cc}"></div><div class="sweep"></div>
        ${ghostHtml(myChar, 'l', artL)}${ghostHtml(oppChar, 'r', artR)}
        ${artL}${artR}
        ${playerHtml(me, 'l', { char: myChar, face: faceOf(rom, myChar), charNote: ch.me ? '' : myChar ? T('usually') : '', picks: myPicks, picksLabel: T('Your picks') })}
        ${playerHtml(opp, 'r', { char: oppChar, face: faceOf(rom, oppChar), charNote: ch.opp && ch.live ? '' : oppChar ? (ch.opp ? T('last time') : T('usually')) : '', picks: oppPicks,
            picksLabel: T('Their picks vs you'), ping: typeof u.ping === 'number' && u.ping > 0 ? Math.round(u.ping) : 0, rq: rqFor(oppName) })}
        ${bannerHtml(mode)}
        <div class="sparks">${sparks}</div><div class="vsword">VS</div><div class="ring"></div>
        <div class="tape" style="${cc}">${tapeHtml(tapeOf(Object.assign({}, face, mode.mode ? { ft: mode.ft || face.ft } : {})), me, opp)}</div>
        ${tips}
        <div class="game"><div class="gw">${E(place.name)}${t.w || t.l || t.d ? `<small>${E(T('Tonight {record}', { record: fc.fmt.wl(t) }))}</small>` : ''}</div></div>
        <div class="fightw"><span class="rdy">${E(T('READY'))}</span><span class="fgt">${E(T('FIGHT!'))}</span><i class="fflash"></i></div>`, ms);
    const o = document.getElementById('fcmsOverlay');
    if (o) o.dataset.opp = oppName;
    // READY... FIGHT! as it closes (a click or Esc skips it with the rest)
    fightTimer = setTimeout(() => { const ov = document.getElementById('fcmsOverlay'); if (ov === o && !ov.classList.contains('out')) ov.classList.add('fight'); }, ms - 1250);
    play('vs');
    // the scout can come back with exact ELO (Fightcade sends it for its supporters) while it's up:
    // those replace the estimates (an estimate of its own could disagree with the badges shown)
    const scout = fc.modules.get('scout');
    if (scout && scout.scoutData) {
        scout.scoutData(oppName, place.channel).then(d => {
            const ov = document.getElementById('fcmsOverlay');
            if (!d || d.error || !ov || ov.dataset.opp !== oppName || ov.classList.contains('out')) return;
            // the scout just tagged them (their recent sets): the badge, late
            const rq = rqFor(oppName), plate = ov.querySelector('.player.r .pmeta');
            if (rq && plate && !ov.querySelector('.player.r .rqb')) plate.insertAdjacentHTML('afterend', rqBadge(rq));
            const exact = (e) => (e && !e.est ? e : null);
            if (!exact(d.elo) && !exact(d.myElo)) return;
            const fresh = Object.assign({}, face, { myElo: exact(d.myElo) || face.myElo, oppElo: exact(d.elo) || face.oppElo }, mode.mode ? { ft: mode.ft || face.ft } : {});
            fc.ui.setHtml(ov.querySelector('.tape'), tapeHtml(tapeOf(fresh), me, opp));
        }).catch(() => {});
    }
}

// Their in-game chat is muted (they have Fightcord and share that): on the VS screen, or a toast without one
function noteChatOff(oppName) {
    const pr = fc.modules.get('presence');
    if (!pr || !pr.check) return;
    pr.check(oppName, 3000).then(i => {
        if (!i || !i.chatOff) return;
        const ov = document.getElementById('fcmsOverlay');
        const plate = ov && ov.dataset.opp === oppName && !ov.classList.contains('out') ? ov.querySelector('.player.r .pmeta') : null;
        if (plate) { if (!ov.querySelector('.mcb')) plate.insertAdjacentHTML('afterend', chatOffBadge()); }
        else fc.ui.toast(T('{name} has in-game chat off: GGs in the lobby after', { name: oppName }), { icon: 'chatoff' });
    }).catch(() => {});
}

// Rematch on the result screen (same opponent, same channel, same FT when known)
function rematchHtml(rm) {
    if (!rm || !rm.opp || !cfg.rematch) return '';
    const st = challengeState(rm.opp, rm.channel);
    const label = T('Rematch') + (typeof rm.ft === 'number' ? (rm.ft ? ' FT' + rm.ft : ' ' + T('(casual)')) : '');
    return `<span class="rematch${st.ok ? '' : ' off'}" title="${E(st.ok ? T('Challenge {name} again', { name: rm.opp }) : st.why)}">${fc.ui.ic('swords')}${E(label)}</span>`;
}

function wireRematch(rm) {
    const b = document.querySelector('#fcmsOverlay .rematch');
    if (!b || !rm) return;
    b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (b.classList.contains('off')) return;
        const st = challenge(rm.opp, typeof rm.ft === 'number' ? rm.ft : undefined, rm.channel);
        if (st.ok) { b.innerHTML = fc.ui.ic('check') + E(T('Challenge sent')); b.classList.add('sent'); setTimeout(closeOverlay, 900); }
        else { b.textContent = st.why; b.classList.add('off'); }
    });
}

// the set game by game: W / L plates, with the characters when they change
function gamesHtml(games) {
    if (!games || !games.length) return '';
    let last = '';
    return `<div class="games">${games.map((g, i) => {
        const pair = g.m || g.t ? (g.m || '?') + ' vs ' + (g.t || '?') : '';
        const show = pair && pair !== last;
        last = pair || last;
        return `<span class="g ${g.w ? 'w' : 'l'}" style="--i:${i}" title="${E(T('Game {n}', { n: i + 1 }) + (pair ? ' · ' + pair : ''))}"><b>${g.w ? 'W' : 'L'}</b>` +
            `${show ? `<small>${E(pair)}</small>` : ''}</span>`;
    }).join('')}</div>`;
}

// your ELO (counting from before to after when Fightcade sent both) and how far you are to the next rank
//   -> { html, from, to } (from / to: the numbers to count between, or null)
function eloPanel(ex) {
    const e = ex.elo;
    const rank = fc.data.rankNum(ex.rank);
    if (e) {
        const r0 = fc.data.rankOfElo(e.start), r1 = fc.data.rankOfElo(e.end);
        const p0 = fc.data.rankProgress(r0, e.start), p1 = fc.data.rankProgress(r1, e.end);
        const d = e.end - e.start, up = r1 > r0, down = r1 < r0;
        const a = up ? 0 : p0 ? p0.frac : 0, b = p1 ? p1.frac : 0;
        const next = p1 && p1.next ? T('{pct}% to {rank}', { pct: Math.round(b * 100), rank: fc.data.rankLetter(p1.next) }) : T('Top rank');
        return { up, from: e.start, to: e.end, html: `<div class="elo${up ? ' rankup' : ''}${down ? ' rankdown' : ''}" style="--a:${a.toFixed(3)};--b:${b.toFixed(3)};--c:${fc.data.rankColor(r1)}">` +
            `${fc.ui.tag(r1)}<div class="nums"><b class="n">${fc.fmt.num(e.start)}</b>` +
            `${d ? `<span class="d ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</span>` : ''}<small>ELO</small></div>` +
            `<div class="bar"><i></i></div><span class="nx">${E(next)}</span></div>` };
    }
    // no exact ELO (most players): your rank, and where you sit in it from the leaderboard
    if (!rank) return { html: '', from: null, to: null };
    const est = fc.data.eloFor(fc.app.me(), rank, ex.rom ? fc.api.cachedBoard(ex.rom) : null);
    const p = est ? fc.data.rankProgress(rank, est.elo) : null;
    const b = p ? p.frac : 0;
    const next = p && p.next ? T('about {pct}% to {rank}', { pct: Math.round(b * 100), rank: fc.data.rankLetter(p.next) }) : T('Top rank');
    return { from: null, to: null, html: `<div class="elo est" style="--a:${b.toFixed(3)};--b:${b.toFixed(3)};--c:${fc.data.rankColor(rank)}">${fc.ui.tag(rank)}` +
        (est ? `<div class="nums"><b class="n">${E(fc.data.fmtElo(est))}</b><small>${E(T('ELO, estimated'))}</small></div>` : '') +
        `<div class="bar"><i></i></div><span class="nx">${E(next)}</span></div>` };
}

// the number climbing (or dropping) from before to after. Its text node changes, not the page's
// elements, so nothing else in Fightcord wakes up for it
function countUp(el, from, to, ms) {
    if (!el || from == null || to == null || from === to) return;
    if (document.documentElement.classList.contains('fc-still')) { el.firstChild.nodeValue = fc.fmt.num(to); return; }
    const t0 = performance.now() + 900;            // after the title lands
    el.firstChild.nodeValue = fc.fmt.num(from);
    const step = (t) => {
        if (!el.isConnected) return;
        const k = Math.max(0, Math.min(1, (t - t0) / ms));
        const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
        el.firstChild.nodeValue = fc.fmt.num(v);
        if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

// 3.13: the score counts up game by game with the plates (1–0, 1–1, 2–1...), then the final lands
// with a hit. Only the numbers' text nodes change, so nothing else in Fightcord wakes up for it.
const GAME_STEP = 280, GAMES_AT = 900;
function revealScore(o, games, mine, theirs) {
    const ns = o ? o.querySelectorAll('.score .n') : [];
    if (ns.length !== 2) return;
    const land = () => {
        if (!ns[0].isConnected) return;
        ns[0].firstChild.nodeValue = mine; ns[1].firstChild.nodeValue = theirs;
        ns[0].classList.toggle('w', mine > theirs); ns[1].classList.toggle('w', theirs > mine);
        ns[0].classList.add('land'); ns[1].classList.add('land');
        const sh = o.querySelector('.shake');
        if (sh) sh.classList.add('hit');
    };
    if (document.documentElement.classList.contains('fc-still')) return land();
    let a = 0, b = 0;
    games.forEach((g, i) => setTimeout(() => {
        if (!ns[0].isConnected) return;
        if (g.w) a++; else b++;
        ns[0].firstChild.nodeValue = a; ns[1].firstChild.nodeValue = b;
    }, GAMES_AT + i * GAME_STEP + 140));
    setTimeout(land, GAMES_AT + games.length * GAME_STEP + 160);
}

// extras: { streak, hot, lines: ["You're 4–2 vs X", "Tonight 7–3"], rematch, myChar, oppChar, games, elo: { start, end }, rank, oppRank, ft, rom, channel }
function showResult(kind, mine, theirs, oppName, game, extras) {
    if (!cfg.enabled || !cfg.result) return;
    const title = E(T({ won: 'YOU WON!', lost: 'YOU LOST!', draw: 'DRAW' }[kind]));
    const ex = extras || {};
    let bits = '';
    if (kind === 'won') {
        const colors = ['#ffd166', '#fff3c4', '#f0b232', '#ffffff', '#ff9f1c'];
        for (let i = 0; i < 36; i++) {
            const a = (i / 36) * Math.PI * 2, d = 30 + Math.random() * 30;
            bits += `<span class="bit" style="background:${colors[i % colors.length]};--x:${(Math.cos(a) * d).toFixed(1)}vmax;` +
                `--y:${(Math.sin(a) * d).toFixed(1)}vmax;--r:${Math.round(Math.random() * 720)}deg;animation-delay:${(0.15 + Math.random() * 0.2).toFixed(2)}s"></span>`;
        }
    }
    const place = placeOf(ex.channel, ex.rom), rom = place.rom;
    const me = card(fc.app.me() || T('You'), place.channel), opp = oppName ? card(oppName, place.channel) : null;
    const known = mine != null && theirs != null;
    // the games one by one only when there's one for every point of the score
    const games = known && Array.isArray(ex.games) && ex.games.length && ex.games.length === mine + theirs ? ex.games : [];
    const side = (p, ch, cls) => p ? `<div class="side ${cls}" style="--c:${p.color}"><img class="avatar" src="${E(p.avatar)}"><b>${E(p.name)}</b>${ch ? `<small>${E(ch)}</small>` : ''}</div>` : '';
    const ep = eloPanel(Object.assign({ rom }, ex, { rank: ex.rank || fc.data.rankNum(me.rank) }));
    const ft = typeof ex.ft === 'number' ? ex.ft : ex.rematch && typeof ex.rematch.ft === 'number' ? ex.rematch.ft : null;
    const calls = calloutsOf({ kind, mine, theirs, games, ft, myRank: ex.rank || fc.data.rankNum(me.rank), oppRank: ex.oppRank, rankUp: ep.up });
    // when the score lands (seconds), so the stamps come after it
    const landAt = games.length ? (GAMES_AT + games.length * GAME_STEP + 160) / 1000 : 0.75;
    const callsHtml = calls.length ? `<div class="calls">${calls.map((k, i) => `<span class="call ${k}" style="animation-delay:${(landAt + 0.25 + i * 0.3).toFixed(2)}s">${E(T(CALLOUT[k]))}</span>`).join('')}</div>` : '';
    const num = (n, w) => `<span class="n${!games.length && w ? ' w land0' : ''}">${games.length ? 0 : n}</span>`;
    const score = known ? `${num(mine, mine > theirs)}<i>–</i>${num(theirs, theirs > mine)}` : '<i>vs</i>';
    const ms = (ex.rematch && ex.rematch.opp ? 8500 : 5600) + Math.max(0, games.length - 3) * GAME_STEP + (calls.length ? 600 : 0);
    openOverlay('res ' + kind, `
        ${rom ? `<div class="art" style="background-image:url('${E(fc.data.artUrl(rom, 'https://web.fightcade.com/'))}')"></div>` : ''}
        ${kind === 'draw' ? `<div class="dsplit l" style="--c:${me.color}"></div><div class="dsplit r" style="--c:${opp ? opp.color : me.color}"></div>` : ''}
        ${bigArt(rom, ex.myChar, 'l')}${bigArt(rom, ex.oppChar, 'r')}
        <div class="rays"></div>${bits}
        <div class="big"><span data-t="${title}">${title}</span>${kind === 'lost' ? '<svg class="crack" viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M0 11 L14 9 L22 13 L31 7 L43 12 L52 8 L61 13 L70 9 L82 12 L90 8 L100 10"/></svg>' : ''}${callsHtml}</div>
        <div class="stack"><div class="board">${side(me, ex.myChar, 'l')}<div class="score">${score}</div>${side(opp, ex.oppChar, 'r')}</div>
        ${gamesHtml(games)}
        ${ep.html}
        <div class="sub"><div class="row">
            ${ex.streak ? `<span class="streak ${kind === 'won' ? 'hot' : 'cold'}">${ex.hot ? fc.ui.ic('flame', 'fill') : ''}${E(ex.streak)}</span>` : ''}
            ${(ex.lines || []).length ? `<span class="extra">${ex.lines.map(E).join('  ·  ')}</span>` : ''}</div>
            ${rematchHtml(ex.rematch)}
        </div></div>`, ms);
    wireRematch(ex.rematch);
    if (games.length) revealScore(document.getElementById('fcmsOverlay'), games, mine, theirs);
    countUp(document.querySelector('#fcmsOverlay .elo .n'), ep.from, ep.to, 1100);
    play(kind === 'won' ? 'win' : kind === 'lost' ? 'lose' : 'draw');
}

/* ----------------------------------------------------------------- history */

// Every set you play goes into fc.history. Unknown results are kept (result: null): they
// count as played, not toward W/L or streaks.
const H = () => fc.history;
const sessionSets = (at) => H().session(at || Date.now(), cfg.sessionClearedAt);
const recordOf = (sets) => fc.data.recordOf(sets);
const streakOf = (sets) => fc.data.streakOf(sets);
const recordVs = (opp) => H().recordVs(opp);
const sessionStart = (at) => fc.data.sessionStart(at || Date.now(), cfg.sessionClearedAt);

// Characters per set, from the emulator's files: when the games-won total goes up, the
// characters on screen played the game that just ended. c = { total, mine: {char: games}, theirs, lastMine, lastTheirs,
// games: [{ w: 1 | 0, m: my char, t: theirs }] in order, sm / st: the scores last seen }
function charStep(c, s) {
    if (!s) return c;
    const sm = s.mine.score || 0, st = s.theirs.score || 0, total = sm + st;
    if (!c) c = { total, mine: {}, theirs: {}, lastMine: '', lastTheirs: '', games: [], sm, st };
    if (total > c.total) {
        const n = total - c.total;
        if (s.mine.char) c.mine[s.mine.char] = (c.mine[s.mine.char] || 0) + n;
        if (s.theirs.char) c.theirs[s.theirs.char] = (c.theirs[s.theirs.char] || 0) + n;
        // game by game (two at once, between polls: yours first, the order isn't known)
        const add = (w, k) => { for (let i = 0; i < k && c.games.length < 99; i++) c.games.push({ w, m: s.mine.char || '', t: s.theirs.char || '' }); };
        add(1, Math.max(0, sm - c.sm));
        add(0, Math.max(0, st - c.st));
    }
    c.sm = Math.max(c.sm, sm);
    c.st = Math.max(c.st, st);
    c.total = Math.max(c.total, total);
    if (s.mine.char) c.lastMine = s.mine.char;
    if (s.theirs.char) c.lastTheirs = s.theirs.char;
    return c;
}

function trackEmu(m) {
    const e = fc.emu && fc.emu.match(m.quark);
    const s = e && fc.emu.sides(e, fc.app.me());
    if (!s) return;
    m.chars = charStep(m.chars, s);
    if (s.theirs.char && s.theirs.char !== m.oppCharSeen) {
        m.oppCharSeen = s.theirs.char;
        fc.emit('match:character', { quark: m.quark, opp: m.opp, rom: m.rom || e.rom || '', char: s.theirs.char, mine: s.mine.char || '' });
    }
    m.emuScore = { mine: s.mine.score, theirs: s.theirs.score };
}

function recordSet(set) {
    H().add(set);
    refreshSessionPill();
}

// the lines under the score, built AFTER the set was recorded
function extrasFor(kind, opp, before, elo) {
    const ex = { lines: [] };
    if (elo && elo.start > 0 && elo.end > 0) ex.elo = { start: elo.start, end: elo.end };
    const st = streakOf(H().all());
    if (kind === 'won' && st.kind === 'won' && st.n >= 2) { ex.streak = T('{n} WIN STREAK', { n: st.n }); ex.hot = true; }
    else if (kind === 'lost' && before.kind === 'won' && before.n >= 2) ex.streak = T('Streak of {n} ended', { n: before.n });
    const vs = recordVs(opp);
    if (opp && (vs.w || vs.l || vs.d)) ex.lines.push(T("You're {record} vs {name}", { record: fc.fmt.wl(vs), name: opp }));
    const t = recordOf(sessionSets());
    if (t.w || t.l || t.d) ex.lines.push(T('Tonight {record}', { record: fc.fmt.wl(t) }));
    return ex;
}

/* --------------------------------------------------------------- challenges */

// Challenge someone with Fightcade's own channel.challengeUser(user, ft):
// a number challenges straight away (0 = casual), no number lets Fightcade ask for the FT.
const lastFt = new Map();        // lowercased name -> FT of the last challenge we sent them

// -> { ok, why, user, comp, channel }
function challengeState(name, channel) {
    const r = fc.app.root();
    const me = fc.app.me();
    if (!name) return { ok: false, why: T('No opponent') };
    const [real, u] = fc.app.user(name);
    if (me && real.toLowerCase() === me.toLowerCase()) return { ok: false, why: T("That's you") };
    if (!u) return { ok: false, why: T('{name} isn’t in your channels right now', { name }) };
    if (u.playing && u.playing.quarkId) return { ok: false, why: T('{name} is in a match', { name: real }) };
    if (u.away) return { ok: false, why: T('{name} is away', { name: real }) };
    if (fc.app.inMatch(me)) return { ok: false, why: T("You're in a match") };
    const chans = Array.isArray(u.channels) ? u.channels : [];
    let ch = channel && chans.includes(channel) ? channel : '';
    if (!ch && r && chans.includes(r.activeChannelId)) ch = r.activeChannelId;
    if (!ch) ch = chans.find(c => fc.app.isGameChannel(c)) || '';
    const comp = ch && r && typeof r.getChannelComponentById === 'function' ? r.getChannelComponentById(ch) : null;
    if (!comp || typeof comp.challengeUser !== 'function') return { ok: false, why: T('Join {name}’s game channel first', { name: real }) };
    return { ok: true, user: u, name: real, comp, channel: ch };
}

function challenge(name, ft, channel) {
    const st = challengeState(name, channel);
    if (!st.ok) return st;
    try {
        if (typeof ft === 'number') { st.comp.challengeUser(st.user, ft); lastFt.set(st.name.toLowerCase(), ft); }
        else st.comp.challengeUser(st.user);
    } catch (e) { return { ok: false, why: e.message }; }
    return st;
}

// the FT a set was played at, when we know it
function knownFt(opp) {
    const k = String(opp || '').toLowerCase();
    if (lastFt.has(k)) return lastFt.get(k);
    const scout = fc.modules.get('scout');
    const f = scout && scout.knownFt ? scout.knownFt(k) : null;
    return typeof f === 'number' ? f : null;
}

// 3.13: how a set was set up, for the VS banner. Matchmaking tells us (hint) before it challenges or
// accepts; otherwise the FT we know from the challenge. -> { mm, mode: 'ranked' | 'casual' | '', ft }
const hints = new Map();         // lowercased name -> { via, ft, at }
function hint(opp, o) {
    if (!opp || !o) return;
    hints.set(String(opp).toLowerCase(), { via: o.via || '', ft: typeof o.ft === 'number' ? o.ft : null, at: Date.now() });
}
function hintFor(opp) {
    const h = hints.get(String(opp || '').toLowerCase());
    return h && Date.now() - h.at < 3 * 60000 ? h : null;
}
function modeOf(ft, via) {
    const n = typeof ft === 'number' && ft >= 0 ? ft : null;
    return { mm: via === 'matchmaking', mode: n === null ? '' : n ? 'ranked' : 'casual', ft: n || 0 };
}

// 3.13: the stamps on the result screen, most telling first, at most two (pure).
//   o: { kind, mine, theirs, games: [{ w }], ft, myRank, oppRank, rankUp }
// -> ['rankup' | 'perfect' | 'comeback' | 'clutch' | 'upset' | 'close', ...]
function calloutsOf(o) {
    const x = o || {}, out = [];
    const won = x.kind === 'won', lost = x.kind === 'lost';
    const known = typeof x.mine === 'number' && typeof x.theirs === 'number';
    const ft = typeof x.ft === 'number' ? x.ft : null;
    // the last game decided it: both were one game away (a casual set has no last game)
    const decider = (w, l) => known && ft !== 0 && w >= 2 && l === w - 1 && (ft === null || w === ft);
    if (x.rankUp) out.push('rankup');
    if (won && known && x.mine > 0 && x.theirs === 0) out.push('perfect');
    if (won && Array.isArray(x.games) && x.games.length) {
        let a = 0, b = 0, behind = false;
        x.games.forEach(g => { if (g && g.w) a++; else b++; if (b > a) behind = true; });
        if (behind) out.push('comeback');
    }
    if (won && decider(x.mine, x.theirs)) out.push('clutch');
    if (won && x.myRank > 0 && x.oppRank > x.myRank) out.push('upset');
    if (lost && decider(x.theirs, x.mine)) out.push('close');
    return out.slice(0, 2);
}
const CALLOUT = { rankup: N_('RANK UP!'), perfect: N_('PERFECT SET'), comeback: N_('COMEBACK'), clutch: N_('CLUTCH'), upset: N_('UPSET'), close: N_('SO CLOSE') };

/* ------------------------------------------------------- session tracker */

function fmtClock(ms) {
    const d = new Date(ms), h = d.getHours();
    return ((h % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM');
}

function refreshSessionPill() {
    const sets = sessionSets();
    const r = recordOf(sets);
    document.querySelectorAll('.channelToolbar .channelActions').forEach(actions => {
        let pill = actions.querySelector('.fcmsPill');
        if (!cfg.enabled || !cfg.session || !sets.length) { if (pill) pill.remove(); return; }
        if (!pill) {
            pill = document.createElement('div');
            pill.className = 'fcmsPill';
            pill.title = T("Tonight's sets");
            pill.addEventListener('mousedown', (e) => e.stopPropagation());
            pill.addEventListener('click', (e) => { e.stopPropagation(); toggleSessionCard(pill); });
            fc.ui.header.place(actions, pill, 'session');
        }
        const st = streakOf(sets);
        const hot = st.kind === 'won' && st.n >= 2;
        const txt = fc.fmt.wl(r) + (hot ? String(st.n) : '');
        if (pill.textContent !== txt) pill.innerHTML = fc.ui.ic('trophy') + E(fc.fmt.wl(r)) + (hot ? `<span class="fcmsHot" title="${E(T('{n} WIN STREAK', { n: st.n }))}">${fc.ui.ic('flame', 'fill')}${st.n}</span>` : '');
        pill.classList.toggle('fcms-joined', !!actions.querySelector('.fcglPill'));
    });
}

let sessionPop = null;
function closeSessionCard() { if (sessionPop) sessionPop.close(); }

function toggleSessionCard(anchor) {
    if (sessionPop) { closeSessionCard(); return; }
    if (anchor && anchor.getBoundingClientRect && !anchor.offsetWidth) { const l4 = fc.modules.get('layout4'); anchor = (l4 && l4.anchor && l4.anchor('session')) || anchor; }
    const sets = sessionSets().slice().reverse();
    const r = recordOf(sets);
    const st = streakOf(sessionSets());
    const box = document.createElement('div');
    box.id = 'fcmsSession';
    const rows = sets.map(s => {
        const mark = s.result === 'won' ? '<b class="w">W</b>' : s.result === 'lost' ? '<b class="l">L</b>'
            : s.result === 'draw' ? '<b>D</b>' : '<b class="u">?</b>';
        const score = (s.mine != null && s.theirs != null) ? s.mine + '–' + s.theirs : '—';
        // their rank at the time (older sets: what Fightcade shows for them in that game now)
        const u = s.opp && !s.oppRank ? fc.app.users()[s.opp] : null;
        const rank = s.oppRank || +((u && u.channelRank && u.channelRank[s.channel]) || 0);
        const tip = rank ? [T('Rank {rank}', { rank: fc.data.rankLetter(rank) }), s.oppElo ? fc.fmt.num(s.oppElo) + ' ELO' : ''].filter(Boolean).join(' · ') : '';
        return `<tr><td>${mark}</td><td class="o">${rank ? fc.ui.tag(rank, tip, 16) : ''}${E(s.opp || '?')}</td><td class="s">${score}</td><td class="t">${fmtClock(s.at)}</td></tr>`;
    }).join('');
    const streak = st.n >= 2 ? `<span class="st ${st.kind === 'won' ? 'hot' : 'cold'}">${st.kind === 'won' ? fc.ui.ic('flame', 'fill') + E(T('{n} win streak', { n: st.n })) : E(T('{n} losses in a row', { n: st.n }))}</span>` : '';
    const nightly = nightHtml(sessionSets());
    box.innerHTML = fc.ui.popHead({ icon: 'trophy', title: T('Tonight'), extra: streak,
        sub: E(r.w + 'W · ' + r.l + 'L' + (r.d ? ' · ' + r.d + 'D' : '') + (r.unknown ? ' · ' + T('{n} unknown', { n: r.unknown }) : '')) }) +
        `<div class="fc-pb">${nightly}<table>${rows}</table></div>` +
        fc.ui.popFoot('',
            fc.ui.btn('Clear', { kind: 'ghost', size: 'sm', act: 'clear', title: 'Start a fresh session (the history is kept)' }) +
            (sets.length ? fc.ui.btn('Share', { kind: 'ghost', size: 'sm', icon: 'share', act: 'share' }) : '') +
            fc.ui.btn('All stats', { kind: 'sec', size: 'sm', icon: 'chart', act: 'all', title: T('History kept · {n} sets', { n: fc.fmt.num(H().all().length) }) }));
    box.addEventListener('click', (e) => {
        const a = e.target.closest('[data-act]');
        if (!a) return;
        e.stopPropagation();
        const act = a.getAttribute('data-act');
        if (act === 'pop-close') return;
        closeSessionCard();
        const stats = fc.modules.get('stats');
        if (act === 'share' && stats && stats.share) stats.share();
        else if (act === 'all' && stats && stats.open) stats.open();
        else if (act === 'clear') { cfg.sessionClearedAt = Date.now(); store.save(); refreshSessionPill(); }
    });
    const me = sessionPop = fc.ui.popover(anchor, box, { cls: 'fcmsPop fc-pop-card', width: 340, side: anchor && anchor.closest && anchor.closest('#l4Match') ? 'left' : 'bottom', onClose: () => { if (sessionPop === me) sessionPop = null; } });
}

// the night at a glance (2.15): a line of your wins minus losses, the best win and the toughest opponent
function nightStats(sets) {
    const known = sets.filter(s => s.result === 'won' || s.result === 'lost');
    let run = 0;
    const points = [[0, 0]].concat(known.map((s, i) => [i + 1, run += s.result === 'won' ? 1 : -1]));
    const strength = (s) => (s.oppElo || 0) * 10 + (s.oppRank || 0);
    const wins = known.filter(s => s.result === 'won' && s.opp);
    const best = wins.length ? wins.reduce((a, b) => (strength(b) > strength(a) ? b : a)) : null;
    const per = new Map();
    known.forEach(s => {
        if (!s.opp) return;
        const k = s.opp.toLowerCase();
        const o = per.get(k) || { opp: s.opp, w: 0, l: 0 };
        if (s.result === 'won') o.w++; else o.l++;
        per.set(k, o);
    });
    const losers = [...per.values()].filter(o => o.l > 0).sort((a, b) => (b.l - b.w) - (a.l - a.w) || b.l - a.l);
    return { points, best, toughest: losers.length && losers[0].l > losers[0].w ? losers[0] : null, n: known.length };
}
function nightHtml(sets) {
    const ns = nightStats(sets);
    if (ns.n < 3) return '';
    const last = ns.points[ns.points.length - 1][1];
    const span = Math.max(1, ...ns.points.map(p => Math.abs(p[1])));        // 0 in the middle
    const chart = fc.ui.chart.line([{ points: ns.points, area: true, color: last >= 0 ? 'var(--fc-success)' : 'var(--fc-danger)' }], { h: 64, grid: 2, yMin: -span, yMax: span, dots: ns.n <= 20 });
    const items = [];
    if (ns.best) {
        const sub = [ns.best.oppRank ? T('Rank {rank}', { rank: fc.data.rankLetter(ns.best.oppRank) }) : '', ns.best.oppElo ? fc.fmt.num(ns.best.oppElo) + ' ELO' : ''].filter(Boolean).join(' · ');
        items.push({ label: T('Best win'), value: E(ns.best.opp), sub: E(sub), tone: 'up' });
    }
    if (ns.toughest) items.push({ label: T('Toughest'), value: E(ns.toughest.opp), sub: E(ns.toughest.w + '–' + ns.toughest.l), tone: 'down' });
    return `<div class="fcmsNight">${chart}</div>${items.length ? fc.ui.stats(items) : ''}`;
}

/* ----------------------------------------------------------------- results */

function scoreFromRow(row, me, opp) {
    const players = Array.isArray(row && row.players) ? row.players : [];
    const lme = me.toLowerCase(), lopp = (opp || '').toLowerCase();
    let mine = null, theirs = null;
    for (const p of players) {
        if (!p || typeof p.score !== 'number') continue;
        const n = (p.name || '').toLowerCase();
        if (n === lme) mine = p.score;
        else if (!lopp || n === lopp || theirs == null) theirs = p.score;
    }
    return { mine, theirs, games: row && (row.num_matches || 0) };
}

// no cache: a finished set may take a moment to show up. -> {mine, theirs, games} or null
async function quarkResult(quarkId, me, opp) {
    const q = (body) => fc.api.quarks(body, { ttl: 0, priority: 'high' }).catch(() => null);
    let rows = await q({ quarkid: quarkId });
    let row = rows && rows[0];
    if (!row || !row.players) {
        // not listed by id (yet): look for it among my own recent sets
        rows = await q({ username: me });
        row = (rows || []).find(r => String(r.quarkid || r.quarkId || r.id || '') === String(quarkId));
    }
    return row ? scoreFromRow(row, me, opp) : null;
}

// 0-0 is nothing played, not a draw
const played = (s) => !!s && typeof s.mine === 'number' && typeof s.theirs === 'number' && s.mine + s.theirs > 0;
function verdict(mine, theirs) {
    if (!played({ mine, theirs })) return null;
    return mine > theirs ? 'won' : mine < theirs ? 'lost' : 'draw';
}

// 3.8.2: the site's score for the set (s) and the emulator's own count of its games (e) -> the score
// to record, 'none' (no games were played) or null (ask the site again). For casual sets the site often
// says 0-0 -- and that's all there is when Fightcade's end-of-set message wasn't in the chat you had open
function siteOrEmu(s, e) {
    if (played(s)) return { mine: s.mine, theirs: s.theirs };
    if (s && played(e)) return { mine: e.mine, theirs: e.theirs };
    if (s && s.games === 0) return 'none';
    return null;
}

// Fightcade's own end-of-match row, when it states the result (.wrapUpWrapper.won/.lost/.same).
// Only messages that weren't there when the match started count -- tracked by the message itself, not by its
// row: past 400 messages Fightcade shifts them all into other rows, and an old result would look new.
const endgameRows = () => [...document.querySelectorAll('.chatContent .messageWrapper.endgame')];
function endgameOf(row) {
    const box = row.querySelector('.endgameMessageWrapper'), vm = box && box.__vue__;
    return (vm && vm.data && vm.data.endgame) || null;
}
const endgameKeys = () => new Set(endgameRows().map(r => endgameOf(r) || r));

// is this result message about match m? channel: the one whose chat it's in. (Every channel you're in is on the page,
// with the results of your earlier sets there.)
function isOurs(e, channel, m) {
    if (m.channel && channel && channel !== m.channel) return false;
    if (!e) return true;
    const them = String((e.opponent && e.opponent.name) || '').toLowerCase();
    if (them && m.opp && them !== String(m.opp).toLowerCase()) return false;
    const q = String(e.replayUrl || '').match(/\/(\d+-\d+)(?:[/?#].*)?$/);
    return !(q && m.quark && q[1] !== String(m.quark));
}
const freshRows = (m) => endgameRows().filter(r => {
    const e = endgameOf(r), c = fc.app.channelOf(r);
    return !m.endgameBefore.has(e || r) && isOurs(e, c ? c.id : '', m);
});

// 3.7: the set's score from that row's own data (Fightcade sends it whether or not it shows ELO,
// and even if you closed the emulator the moment the set ended): { mine, theirs } or null
function scoreOf(e, opp) {
    if (!e || typeof e !== 'object' || !Array.isArray(e.scores)) return null;
    const them = String((e.opponent && e.opponent.name) || '');
    if (opp && them && them.toLowerCase() !== String(opp).toLowerCase()) return null;     // another set's row
    const side = e.playerId === 1 ? 1 : 0;
    const mine = e.scores[side], theirs = e.scores[1 - side];
    if (typeof mine !== 'number' || typeof theirs !== 'number' || !(mine + theirs > 0)) return null;
    return { mine, theirs };
}
function endgameScore(m) {
    const fresh = freshRows(m);
    for (let i = fresh.length - 1; i >= 0; i--) {
        const s = scoreOf(endgameOf(fresh[i]), m.opp);
        if (s) return s;
    }
    return null;
}

// (the won/lost line is about ELO points; a fallback when the row has no score)
function endgameVerdict(m) {
    const fresh = freshRows(m);
    for (let i = fresh.length - 1; i >= 0; i--) {
        const w = fresh[i].querySelector('.wrapUpWrapper.won, .wrapUpWrapper.lost, .wrapUpWrapper.same');
        if (w) return w.classList.contains('won') ? 'won' : w.classList.contains('lost') ? 'lost' : 'draw';
        if (fresh[i].querySelector('.endgameMessageWrapper')) return 'seen';    // arrived, no verdict in it
    }
    return null;
}

// Result screens wait until Fightcade is in front again, so they aren't missed behind the emulator.
function whenFocused(fn, maxMs) {
    const t0 = Date.now();
    const step = () => {
        if (document.hasFocus() && !document.hidden) return fn();
        if (Date.now() - t0 > maxMs) return;
        setTimeout(step, 500);
    };
    step();
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function resolveResult(m) {
    const me = fc.app.me();
    // record first (streaks / tonight's record include this set), then show
    const finish = (v, mine, theirs) => {
        trackEmu(m);
        const es = m.emuScore;
        if (mine == null && played(es) && (!v || verdict(es.mine, es.theirs) === v)) {
            mine = es.mine; theirs = es.theirs; v = v || verdict(mine, theirs);
        }
        const myChar = m.chars ? fc.data.mainChar(m.chars.mine, m.chars.lastMine) : '';
        const oppChar = m.chars ? fc.data.mainChar(m.chars.theirs, m.chars.lastTheirs) : '';
        // the games one by one, when the emulator showed every one of them
        const games = m.chars && m.chars.games && mine != null && m.chars.games.length === mine + theirs ? m.chars.games.slice() : [];
        const before = streakOf(H().all());
        const ft = knownFt(m.opp);
        // your exact ELO before / after, when Fightcade sent it for this match (supporters)
        const real = m.rom ? fc.elo.mine(m.rom) : null;
        const elo = real && real.start && real.end && Date.now() - real.at < 3 * 60000 ? real : null;
        recordSet({ at: Date.now(), opp: m.opp || '', game: m.game || '', channel: m.channel || '', rom: m.rom || '', result: v || null,
            mine: mine == null ? null : mine, theirs: theirs == null ? null : theirs, quark: m.quark, ft: ft == null ? undefined : ft,
            startedAt: m.at, durSec: Math.round((Date.now() - m.at) / 1000),
            oppRank: m.oppRank || undefined, myRank: m.myRank || undefined, ping: m.ping == null ? undefined : m.ping, oppElo: m.oppElo || undefined,
            eloStart: elo ? elo.start : undefined, eloEnd: elo ? elo.end : undefined, myChar: myChar || undefined, oppChar: oppChar || undefined,
            games: games.length ? games : undefined });
        fc.emit('match:end', { quark: m.quark, opp: m.opp, result: v || null, mine, theirs });
        if (v) whenFocused(() => showResult(v, mine, theirs, m.opp, m.game,
            Object.assign(extrasFor(v, m.opp, before, elo) || {}, { rematch: { opp: m.opp, channel: m.channel, ft }, myChar, oppChar, games, rank: m.myRank, oppRank: m.oppRank, ft, rom: m.rom, channel: m.channel })), 60000);
    };
    // 1. Fightcade's own end-of-match message (up to ~8 s): its score, else its won/lost line
    for (let i = 0; i < 16; i++) {
        const s = endgameScore(m);
        if (s) return finish(verdict(s.mine, s.theirs), s.mine, s.theirs);
        const v = endgameVerdict(m);
        if (v && v !== 'seen') return finish(v, null, null);
        if (v === 'seen') break;
        await sleep(500);
    }
    // 2. the set score from the API, retried while it shows up (0-0 there: the emulator's count)
    for (const wait of [2000, 6000, 12000]) {
        await sleep(wait);
        const s = await quarkResult(m.quark, me, m.opp);
        trackEmu(m);
        const r = siteOrEmu(s, m.emuScore);
        if (r === 'none') { fc.log('no games played'); return; }
        if (r) return finish(verdict(r.mine, r.theirs), r.mine, r.theirs);
    }
    fc.log('result unknown for', m.quark, '- no screen');
    finish(null, null, null);                   // still counts as a set played tonight
    lateResult(m);
}

// 3.7 (issue #2): still unknown -- Fightcade's row can come late, the API can take minutes. Keep
// looking for 5 minutes and fill the result in (streaks, goals and stats follow set:updated)
async function lateResult(m) {
    const me = fc.app.me();
    const fill = (mine, theirs) => {
        const v = verdict(mine, theirs);
        if (!v || !H().update(m.quark, { result: v, mine, theirs })) return false;
        fc.log('late result for', m.quark, v, mine + '-' + theirs);
        refreshSessionPill();
        return true;
    };
    for (const wait of [10000, 20000, 30000, 60000, 90000, 90000]) {
        await sleep(wait);
        if (!cfg) return;
        const s = endgameScore(m);
        if (s && fill(s.mine, s.theirs)) return;
        const q = await quarkResult(m.quark, me, m.opp);
        if (q && q.mine != null && q.theirs != null && (q.mine || q.theirs) && fill(q.mine, q.theirs)) return;
    }
    fc.log('no result for', m.quark, 'after 5 minutes');
}

/* --------------------------------------------------------------- detection */

let current = null;              // { quark, opp, game, endgameBefore, at, oppRank, myRank, ping, oppElo }

// what's known about the set when it starts, for the analytics: both ranks in that
// channel, the opponent's ping, and their ELO (real or estimated from the leaderboard)
function setFacts(opp, channel, rom) {
    if (!opp) return {};
    const u = fc.app.users()[opp] || {}, me = fc.app.users()[fc.app.me()] || {};
    const oppRank = +((u.channelRank || {})[channel] || 0);
    const est = fc.data.eloFor(opp, oppRank, fc.api.cachedBoard(rom));
    return { oppRank, myRank: +((me.channelRank || {})[channel] || 0), ping: typeof u.ping === 'number' && u.ping > 0 ? u.ping : null,
        oppElo: est ? est.elo : null };
}
let lastVs = { opp: '', at: 0 };

function findOpponent(all, me, quark) {
    for (const n of Object.keys(all)) {
        const u = all[n];
        if (n !== me && u && u.playing && u.playing.quarkId === quark) return n;
    }
    return '';
}

// One VS per match. Up to four signals fire for the same match (your Accept click, the
// "accepts the challenge" row, the quark appearing, a late-found opponent) and the emulator
// can take well over 30 s to start -- so the same opponent stays blocked until that match
// has ENDED (then a rematch gets its own VS), or for 3 minutes if it never starts.
const VS_HOLD_MS = 3 * 60000;
function vsOnce(opp, channel) {
    const key = opp.toLowerCase();
    const t = Date.now();
    if (current && current.opp && current.opp.toLowerCase() !== key) return;     // mid-match: not now
    if (lastVs.opp === key && !lastVs.released &&
        (t - lastVs.at < VS_HOLD_MS || (current && current.opp.toLowerCase() === key))) return;
    lastVs = { opp: key, at: t, released: false };
    fc.emit('match:accepted', { opp, channel: placeOf(channel).channel });
    showVs(fc.app.me(), opp, channel);
    noteChatOff(opp);
}

// (3.13.1: always runs. The "Match screens" switch only hides the screens: sets are still saved, and
// match:start / match:end still go out -- fight-stats counts parries on them, goals and ELO need them)
function poll() {
    const me = fc.app.me();
    if (!me) return;
    const all = fc.app.users();
    const quark = (all[me] && all[me].playing && all[me].playing.quarkId) || null;

    // A reconnect blip can drop "playing" for a moment mid-set: only call the set over once
    // the quark has been gone for 5 s, and pick up again if it returns.
    if (current && !quark) {
        if (!current.goneAt) current.goneAt = Date.now();
        if (Date.now() - current.goneAt < 5000) return;
    } else if (current && quark === current.quark) {
        current.goneAt = 0;
    }

    if (quark && (!current || current.quark !== quark)) {
        const opp = findOpponent(all, me, quark);
        const pl = all[me].playing;
        const place = placeOf(pl.channelId, pl.gameId);
        current = { quark, opp, game: place.name, channel: pl.channelId || '', rom: place.rom,
            endgameBefore: endgameKeys(), at: Date.now() };
        Object.assign(current, setFacts(opp, current.channel, current.rom));
        if (opp) vsOnce(opp, current.channel);
        fc.emit('match:start', { quark, opp, rom: current.rom, channel: current.channel });
        fc.log('match started', quark, 'vs', opp || '?');
    } else if (quark && current && !current.opp && Date.now() - current.at < 15000) {
        // the opponent's own "playing" can land a poll or two after ours
        const opp = findOpponent(all, me, quark);
        if (opp) { current.opp = opp; Object.assign(current, setFacts(opp, current.channel, current.rom)); vsOnce(opp, current.channel); fc.log('opponent', opp); }
    } else if (!quark && current) {
        const m = current;
        current = null;
        lastVs.released = true;               // a rematch may have its own VS
        fc.log('match ended', m.quark);
        resolveResult(m);
    }
    if (current && quark === current.quark) trackEmu(current);
}

// Earlier than the quark: "X accepts the challenge" in chat, or you clicking Accept.
// Keyed by what the row SAYS, not by element: Fightcade re-draws chat rows, and a re-drawn
// "X accepts the challenge" is a new element with old news. Only rows at the bottom count.
const seenAccepted = new WeakSet();
const acceptedText = new Map();          // "x accepts the challenge" -> when first seen
let acceptedReady = false;
function scanAccepted() {
    if (!cfg.enabled) return;
    const t = Date.now();
    for (const [k, at] of acceptedText) if (t - at > 10 * 60000) acceptedText.delete(k);
    document.querySelectorAll('.chatContent .wrapUpWrapper.accepted').forEach(el => {
        if (seenAccepted.has(el)) return;
        seenAccepted.add(el);
        const text = el.textContent.trim().toLowerCase();
        const fresh = !acceptedText.has(text);
        acceptedText.set(text, acceptedText.get(text) || t);
        if (!acceptedReady || !fresh) return;                   // startup history / seen before
        const wrap = el.closest('.messageWrapper');
        const rows = wrap && wrap.parentNode ? [...wrap.parentNode.querySelectorAll(':scope > .messageWrapper')] : [];
        if (rows.indexOf(wrap) < rows.length - 3) return;       // not at the bottom: old row re-drawn
        const m = el.textContent.trim().match(/^(.+?)\s+accepts the challenge/i);
        if (m && !fc.app.isMe(m[1])) vsOnce(m[1], (fc.app.channelOf(el) || {}).id);
    });
    acceptedReady = true;
}

function onAcceptClick(e) {
    const btn = e.target && e.target.closest && e.target.closest('.accept-challenge');
    if (!btn || !cfg.enabled) return;
    // passive: never cancels the click, Fightcade still accepts as normal
    const wrap = btn.closest('.messageWrapper');
    const name = wrap && ((wrap.querySelector('.userInfo .name') || {}).textContent ||
        ((wrap.querySelector('.title strong') || {}).textContent) ||
        (((wrap.querySelector('.title') || {}).textContent || '').match(/with\s+(.+?)!?\s*$/i) || [])[1]);
    const channel = (fc.app.channelOf(btn) || {}).id;
    if (name && name.trim()) setTimeout(() => vsOnce(name.trim(), channel), 50);
}

/* --------------------------------------------------------------------- style */

const CSS = `
#fcmsOverlay { position: fixed; left: 0; top: 0; right: 0; bottom: 0; z-index: var(--fc-z-top); overflow: hidden;
    cursor: pointer; user-select: none; font-family: 'Noto Sans', 'Segoe UI', system-ui, sans-serif;
    --fcms-display: 'FC Display', 'Noto Sans', 'Segoe UI', system-ui, sans-serif;
    animation: fcms-in .25s ease-out both; }
/* the Online Edition Look with your own files keeps the game's lettering */
html.dc-oe-own #fcmsOverlay { --fcms-display: 'FC OE District', 'FC Display', 'Noto Sans', 'Segoe UI', sans-serif; }
#fcmsOverlay.out { animation: fcms-out .45s ease-in both; }
@keyframes fcms-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes fcms-out { from { opacity: 1; } to { opacity: 0; } }
#fcmsOverlay .shake { position: absolute; left: 0; top: 0; right: 0; bottom: 0; }
/* the big lettering: one weight, never a made-up bold or italic */
#fcmsOverlay .pname, #fcmsOverlay .cplate b, #fcmsOverlay .vsword, #fcmsOverlay .banner, #fcmsOverlay .ghost, #fcmsOverlay .tape .row span:not(.k),
#fcmsOverlay .fightw span, #fcmsOverlay.res .big > span, #fcmsOverlay.res .side b, #fcmsOverlay.res .score .n,
#fcmsOverlay.res .games .g b, #fcmsOverlay.res .call, #fcmsOverlay.res .streak, #fcmsOverlay.res .elo .nums .n, #fcmsOverlay.res .rematch {
    font-family: var(--fcms-display); font-weight: 400; font-style: normal; font-synthesis: none; }

/* ---------- VS (3.13: broadcast) ---------- */
#fcmsOverlay.vs { background: #07070b; }
/* the game's art behind everything, the slanted panels in the players' rank colours over it */
#fcmsOverlay .art { position: absolute; left: -4%; top: -4%; right: -4%; bottom: -4%; background-size: cover; background-position: center;
    image-rendering: pixelated; filter: saturate(1.2) brightness(.5); animation: fcms-art 4.6s ease-out both; }
@keyframes fcms-art { from { transform: scale(1.12); } to { transform: scale(1); } }
#fcmsOverlay.vs .half { position: absolute; top: -10%; bottom: -10%; overflow: hidden; background: var(--c); opacity: .92; }
#fcmsOverlay.vs .half.l { left: -14%; width: 64%; transform: skewX(-14deg); animation: fcms-left .5s cubic-bezier(.2,.9,.2,1) both; }
#fcmsOverlay.vs .half.r { left: 50%; right: -14%; transform: skewX(-14deg); animation: fcms-right .5s cubic-bezier(.2,.9,.2,1) both; }
/* fine slanted stripes (vertical in the skewed panel), light from the top, dark towards the floor and the edges */
#fcmsOverlay.vs .half::before { content: ''; position: absolute; left: 0; top: 0; right: 0; bottom: 0;
    background: repeating-linear-gradient(90deg, rgba(255,255,255,.07) 0 .3vmin, transparent .3vmin 1.8vmin); }
#fcmsOverlay.vs .half::after { content: ''; position: absolute; left: 0; top: 0; right: 0; bottom: 0; }
#fcmsOverlay.vs .half.l::after { background: linear-gradient(180deg, rgba(255,255,255,.16) 0%, rgba(0,0,0,0) 28%, rgba(0,0,0,.78) 100%),
    linear-gradient(90deg, rgba(0,0,0,.65) 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,0) 82%, rgba(0,0,0,.4) 100%); }
#fcmsOverlay.vs .half.r::after { background: linear-gradient(180deg, rgba(255,255,255,.16) 0%, rgba(0,0,0,0) 28%, rgba(0,0,0,.78) 100%),
    linear-gradient(270deg, rgba(0,0,0,.65) 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,0) 82%, rgba(0,0,0,.4) 100%); }
@keyframes fcms-left { from { transform: translateX(calc(-100% * var(--fc-move, 1))) skewX(-14deg); } to { transform: translateX(0) skewX(-14deg); } }
@keyframes fcms-right { from { transform: translateX(calc(100% * var(--fc-move, 1))) skewX(-14deg); } to { transform: translateX(0) skewX(-14deg); } }
/* the light seam where the two meet, and one sweep of light across */
#fcmsOverlay.vs .seam { position: absolute; left: 50%; top: -10%; bottom: -10%; width: .6vmin; margin-left: -.3vmin; background: #fff;
    box-shadow: -.4vmin 0 2.6vmin .2vmin var(--ca), .4vmin 0 2.6vmin .2vmin var(--cb), 0 0 1.2vmin rgba(255,255,255,.9);
    transform: skewX(-14deg); animation: fcms-seam .45s .3s cubic-bezier(.2,.9,.2,1) both; }
@keyframes fcms-seam { from { opacity: 0; transform: skewX(-14deg) scaleY(0); } to { opacity: 1; transform: skewX(-14deg) scaleY(1); } }
#fcmsOverlay.vs .sweep { position: absolute; top: -10%; bottom: -10%; left: -26%; width: 20%; pointer-events: none;
    background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.18) 50%, rgba(255,255,255,0));
    opacity: 0; transform: skewX(-14deg); animation: fcms-sweep 1.2s .75s cubic-bezier(.4,0,.2,1) both; }
@keyframes fcms-sweep { 0% { opacity: 1; transform: skewX(-14deg) translateX(0); } 85% { opacity: 1; }
    100% { opacity: 0; transform: skewX(-14deg) translateX(calc(760% * var(--fc-move, 1))); } }
/* each character's name, huge and faint behind its side */
#fcmsOverlay.vs .ghost { position: absolute; top: 31vh; width: 50vw; overflow: hidden; white-space: nowrap; pointer-events: none;
    font-size: 30vmin; line-height: 1; text-transform: uppercase; letter-spacing: .01em;
    color: rgba(255,255,255,.1); -webkit-text-stroke: .22vmin rgba(255,255,255,.28); }
#fcmsOverlay.vs .ghost.l { left: 0; text-align: left; animation: fcms-ghl 5s .2s cubic-bezier(.1,.6,.3,1) both; }
#fcmsOverlay.vs .ghost.r { right: 0; text-align: right; animation: fcms-ghr 5s .2s cubic-bezier(.1,.6,.3,1) both; }
#fcmsOverlay.vs .ghost span { display: inline-block; padding: 0 2vw; }
@keyframes fcms-ghl { from { opacity: 0; transform: translateX(calc(-8vw * var(--fc-move, 1))); } 25% { opacity: 1; } to { opacity: 1; transform: translateX(calc(1.5vw * var(--fc-move, 1))); } }
@keyframes fcms-ghr { from { opacity: 0; transform: translateX(calc(8vw * var(--fc-move, 1))); } 25% { opacity: 1; } to { opacity: 1; transform: translateX(calc(-1.5vw * var(--fc-move, 1))); } }

#fcmsOverlay.vs .player { position: absolute; top: 6.5vh; width: 40%; display: flex; flex-direction: column; align-items: center; text-align: center; }
#fcmsOverlay.vs .player.l { left: 2%; animation: fcms-inl .55s .3s cubic-bezier(.2,1.3,.4,1) both; }
#fcmsOverlay.vs .player.r { right: 2%; animation: fcms-inr .55s .3s cubic-bezier(.2,1.3,.4,1) both; }
@keyframes fcms-inl { from { opacity: 0; transform: translateX(calc(-30vw * var(--fc-move, 1))); } to { opacity: 1; transform: none; } }
@keyframes fcms-inr { from { opacity: 0; transform: translateX(calc(30vw * var(--fc-move, 1))); } to { opacity: 1; transform: none; } }
#fcmsOverlay .av { overflow: hidden; padding: .7vmin; background: #fff; transform: skewX(-8deg);
    box-shadow: 0 0 0 .6vmin var(--c, #fff), 0 1.4vmin 5vmin rgba(0,0,0,.6), 1.6vmin 1.6vmin 0 rgba(0,0,0,.4); }
#fcmsOverlay .av .avatar { display: block; width: 17vmin; height: 17vmin; object-fit: cover; background: #222; transform: skewX(8deg) scale(1.1); }
#fcmsOverlay .plate { position: relative; margin-top: 2.8vmin; max-width: 100%; padding: .2vmin 4vmin .4vmin; background: #0b0b10; transform: skewX(-14deg);
    box-shadow: inset 0 -.9vmin 0 var(--c, #fff), 1.2vmin 1.2vmin 0 rgba(0,0,0,.45); }
#fcmsOverlay .player.l .plate { border-left: 1.4vmin solid #fff; }
#fcmsOverlay .player.r .plate { border-right: 1.4vmin solid #fff; }
#fcmsOverlay .pname { display: block; padding-bottom: .9vmin; transform: skewX(14deg); color: #fff; font-size: 7vmin; line-height: 1.12;
    letter-spacing: .02em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 34vw; }
#fcmsOverlay .pmeta { display: flex; align-items: center; justify-content: center; margin-top: 1.8vmin; padding: .5vmin 1.4vmin; background: rgba(6,6,10,.62);
    clip-path: polygon(1vmin 0, 100% 0, calc(100% - 1vmin) 100%, 0 100%); color: #fff; font-size: 2.4vmin; font-weight: 700; }
#fcmsOverlay .pmeta:empty { display: none; }
#fcmsOverlay .pmeta .cty { padding: 0 .4vmin; }
#fcmsOverlay .pmeta > img { width: 3.4vmin; height: 2.4vmin; object-fit: cover; border-radius: .3vmin; margin-right: 1vmin; }
#fcmsOverlay .rqb { position: relative; display: flex; flex-direction: column; align-items: center; margin: 1.4vmin auto 0; padding: .8vmin 1.8vmin; max-width: 36vmin;
    border-radius: 1vmin; background: rgba(255,106,43,.92); color: #fff; box-shadow: 0 .6vmin 2vmin rgba(0,0,0,.4); animation: fcms-rq .5s .9s cubic-bezier(.2,1.4,.4,1) both; }
#fcmsOverlay .mcb { position: relative; display: flex; flex-direction: column; align-items: center; margin: 1.2vmin auto 0; padding: .8vmin 1.8vmin .8vmin 4.4vmin; max-width: 36vmin;
    border-radius: 1vmin; background: var(--fc-scrim-2); color: #fff; }
#fcmsOverlay .mcb .fc-ic { position: absolute; left: 1.2vmin; top: 1vmin; width: 2.4vmin; height: 2.4vmin; }
#fcmsOverlay .mcb b { font-size: 2.2vmin; font-weight: 800; }
#fcmsOverlay .mcb small { margin-top: .2vmin; font-size: 1.7vmin; font-weight: 600; opacity: .85; text-align: center; }
#fcmsOverlay .rqb .fc-ic { position: absolute; left: 1.2vmin; top: 1vmin; width: 2.4vmin; height: 2.4vmin; }
#fcmsOverlay .rqb b { font-size: 2.4vmin; font-weight: 900; letter-spacing: .12em; text-transform: uppercase; }
#fcmsOverlay .rqb small { margin-top: .3vmin; font-size: 1.5vmin; font-weight: 600; opacity: .9; text-align: center; }
@keyframes fcms-rq { from { opacity: 0; transform: scale(1.6) rotate(-4deg); } }
#fcmsOverlay .pmeta .ping { margin-left: 1.4vmin; padding: .2vmin 1vmin; border-radius: .6vmin; background: rgba(0,0,0,.5); font-size: 2vmin; }
#fcmsOverlay .rank { display: inline-flex; align-items: center; margin-left: 1.2vmin; }
#fcmsOverlay .rank .fc-tag { --sz: 4.4vmin; }
/* the character, on a big slanted plate */
#fcmsOverlay .cplate { position: relative; margin-top: 2.4vmin; padding: .2vmin 5vmin .4vmin; background: linear-gradient(180deg, #ffe08a 0%, var(--fc-arc-gold) 45%, #f0923a 100%);
    transform: skewX(-14deg); box-shadow: inset 0 .4vmin 0 rgba(255,255,255,.55), 1.2vmin 1.2vmin 0 rgba(0,0,0,.45); animation: fcms-plate .45s .7s cubic-bezier(.2,1.6,.4,1) both; }
#fcmsOverlay .cplate b { display: block; transform: skewX(14deg); color: #1a0d00; font-size: 5vmin; line-height: 1.12;
    letter-spacing: .05em; text-transform: uppercase; white-space: nowrap; }
#fcmsOverlay .cplate small { position: absolute; left: 50%; top: -1.6vmin; transform: translateX(-50%) skewX(14deg); padding: .1vmin 1.2vmin; border-radius: .5vmin;
    background: #0b0b10; color: var(--fc-arc-gold); font-size: 1.6vmin; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; white-space: nowrap; }
@keyframes fcms-plate { from { opacity: 0; transform: skewX(-14deg) scale(calc(1 + .6 * var(--fc-move, 1))); } to { opacity: 1; transform: skewX(-14deg) scale(1); } }
#fcmsOverlay .cplate .fc-mu-face { position: absolute; left: -6vmin; top: 50%; width: 9vmin; height: 9vmin; margin-top: -4.5vmin; border-radius: .8vmin;
    transform: skewX(14deg); box-shadow: 0 0 0 .4vmin #0b0b10, .6vmin .6vmin 0 rgba(0,0,0,.45); font-size: 3vmin; }
#fcmsOverlay .cplate .fc-mu-face b { font-size: 3.2vmin; }
/* beside the tape, under their side */
#fcmsOverlay .mutips { position: absolute; left: calc(50% + 36vmin); right: 3%; bottom: 11vh; max-width: 58vmin; margin-left: auto; padding: 1.6vmin 2.2vmin 1.5vmin; background: rgba(8,8,12,.9); text-align: left;
    box-shadow: inset 0 .5vmin 0 var(--fc-arc-gold), 0 2vmin 6vmin rgba(0,0,0,.5); animation: fcms-in .4s 1.1s both; }
#fcmsOverlay .mutips small { display: block; margin-bottom: .6vmin; color: var(--fc-arc-gold); font-size: 1.6vmin; font-weight: 800; letter-spacing: .18em; text-transform: uppercase; }
#fcmsOverlay .mutips p { position: relative; margin: .5vmin 0 0; padding-left: 2vmin; color: #fff; font-size: 2.1vmin; font-weight: 600; line-height: 1.3; }
#fcmsOverlay .mutips p::before { content: ''; position: absolute; left: .2vmin; top: .8vmin; width: .8vmin; height: .8vmin; background: var(--fc-arc-gold); transform: skewX(-14deg); }
#fcmsOverlay .mutips p.own { padding-left: 2.8vmin; color: var(--fc-arc-gold); }
#fcmsOverlay .mutips p.own::before { display: none; }
#fcmsOverlay .mutips p.own svg { position: absolute; left: 0; top: .3vmin; width: 2vmin; height: 2vmin; }
#fcmsOverlay .picks { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; margin-top: 2vmin; animation: fcms-in .4s .95s both; }
/* with the matchup tips under their side, the tips say more than their picks */
#fcmsOverlay.vs.tips .player.r .picks { display: none; }
#fcmsOverlay .picks small { width: 100%; margin-bottom: .8vmin; }
#fcmsOverlay .picks small b { display: inline-block; padding: .3vmin 1.2vmin .3vmin 1.4vmin; background: rgba(6,6,10,.62); color: #fff; font-size: 1.7vmin; font-weight: 800; letter-spacing: .2em; text-transform: uppercase; }
#fcmsOverlay .picks span { display: inline-flex; align-items: center; margin: 0 .5vmin .6vmin; padding: .35vmin 1.2vmin; background: rgba(0,0,0,.55);
    color: #fff; font-size: 2.1vmin; font-weight: 800; transform: skewX(-10deg); box-shadow: inset 0 -.3vmin 0 var(--c, rgba(255,255,255,.3)); }
#fcmsOverlay .picks span i { margin-left: .9vmin; font-style: normal; color: var(--fc-arc-gold); }

/* the banner on top: RANKED · FT3 / CASUAL, MATCHMAKING in front */
#fcmsOverlay.vs .banner { position: absolute; left: 50%; top: 2.4vh; display: flex; transform: translateX(-50%); white-space: nowrap;
    animation: fcms-ban .45s .5s cubic-bezier(.2,1.2,.4,1) both; }
@keyframes fcms-ban { from { opacity: 0; transform: translateX(-50%) translateY(calc(-6vh * var(--fc-move, 1))); } to { opacity: 1; transform: translateX(-50%); } }
#fcmsOverlay.vs .bn { display: block; margin: 0 .4vmin; padding: .3vmin 2.6vmin .5vmin; background: #0b0b10; transform: skewX(-14deg);
    box-shadow: inset 0 -.5vmin 0 var(--fc-arc-gold), .8vmin .8vmin 0 rgba(0,0,0,.45); }
#fcmsOverlay.vs .bn i { display: block; transform: skewX(14deg); color: #fff; font-style: normal; font-size: 3.2vmin; line-height: 1.2; letter-spacing: .14em; }
#fcmsOverlay.vs .bn.casual { box-shadow: inset 0 -.5vmin 0 var(--fc-cyan, #00d1ff), .8vmin .8vmin 0 rgba(0,0,0,.45); }
#fcmsOverlay.vs .bn.mm { background: #5865f2; box-shadow: inset 0 -.5vmin 0 rgba(255,255,255,.45), .8vmin .8vmin 0 rgba(0,0,0,.45); }

/* VS in chrome: it slams in, and the light sweep passes over it */
#fcmsOverlay .vsword { position: absolute; left: 50%; top: 33vh; font-size: 26vmin; line-height: 1.05; padding: 0 2vmin; color: transparent;
    background: linear-gradient(180deg, #ffffff 0%, #eef2f8 36%, #8d98ad 50%, #f7f9fc 63%, #b9c3d6 100%); -webkit-background-clip: text; background-clip: text;
    -webkit-text-stroke: .35vmin #11131a; transform: translate(-50%,-50%) skewX(-8deg);
    filter: drop-shadow(.9vmin 1.1vmin 0 #b3261e) drop-shadow(-.5vmin -.5vmin 0 var(--fc-cyan, #00d1ff)) drop-shadow(0 0 3.5vmin rgba(255,255,255,.4));
    animation: fcms-slam .42s .7s cubic-bezier(.3,1.6,.5,1) both; }
/* one shine over the result's title (VS gets the light sweep instead: a shine there repaints the big letters every frame) */
#fcmsOverlay.res .big > span::after { content: attr(data-t); position: absolute; left: 0; top: 0; right: 0; bottom: 0; padding: inherit;
    color: transparent; -webkit-text-stroke: 0; background: linear-gradient(105deg, rgba(255,255,255,0) 38%, rgba(255,255,255,.95) 50%, rgba(255,255,255,0) 62%);
    background-size: 300% 100%; background-position: 100% 0; -webkit-background-clip: text; background-clip: text; animation: fcms-shine .9s 1.2s ease-in-out both; }
@keyframes fcms-shine { from { background-position: 100% 0; } to { background-position: 0 0; } }
@keyframes fcms-slam { from { opacity: 0; transform: translate(-50%,-50%) skewX(-8deg) scale(calc(1 + 2.2 * var(--fc-move, 1))) rotate(-10deg); }
                       to { opacity: 1; transform: translate(-50%,-50%) skewX(-8deg) scale(1) rotate(0); } }
#fcmsOverlay.vs .ring { position: absolute; left: 50%; top: 33vh; width: 30vmin; height: 30vmin; margin: -15vmin 0 0 -15vmin; border-radius: 50%;
    border: 1vmin solid #fff; opacity: 0; pointer-events: none; animation: fcms-ring .7s .9s ease-out both; }
@keyframes fcms-ring { 0% { opacity: .9; transform: scale(.3); } 100% { opacity: 0; transform: scale(3.2); } }
#fcmsOverlay .sparks { position: absolute; left: 50%; top: 33vh; width: 0; height: 0; pointer-events: none; }
#fcmsOverlay .spark { position: absolute; left: 0; top: 0; width: 16vmin; height: .6vmin; margin-top: -.3vmin; border-radius: .3vmin; transform-origin: 0 50%;
    background: linear-gradient(90deg, #fff, var(--fc-arc-gold) 40%, transparent); opacity: 0; animation: fcms-spark .55s .9s ease-out both; }
@keyframes fcms-spark { 0% { opacity: 1; transform: rotate(var(--a)) translateX(6vmin) scaleX(.2); }
                        100% { opacity: 0; transform: rotate(var(--a)) translateX(var(--d)) scaleX(1); } }
#fcmsOverlay .flash { position: absolute; left: 0; top: 0; right: 0; bottom: 0; background: #fff; opacity: 0; pointer-events: none;
    animation: fcms-flash .5s .9s ease-out both; }
@keyframes fcms-flash { 0% { opacity: .85; } 100% { opacity: 0; } }
#fcmsOverlay.vs .shake { animation: fcms-shake .4s .9s linear both; }
@keyframes fcms-shake { 0%,100% { transform: translate(0,0); } 20% { transform: translate(calc(-1.2vmin * var(--fc-move, 1)), calc(.8vmin * var(--fc-move, 1))); }
    40% { transform: translate(calc(1vmin * var(--fc-move, 1)), calc(-.8vmin * var(--fc-move, 1))); } 60% { transform: translate(calc(-.8vmin * var(--fc-move, 1)), calc(-.4vmin * var(--fc-move, 1))); }
    80% { transform: translate(calc(.6vmin * var(--fc-move, 1)), calc(.6vmin * var(--fc-move, 1))); } }

/* the tale of the tape: a lower third in both players' colours */
#fcmsOverlay .tape { position: absolute; left: 50%; bottom: 13vh; width: 62vmin; transform: translateX(-50%); padding: 2vmin 4.4vmin 1.4vmin;
    background: rgba(8,8,12,.9); box-shadow: 0 2vmin 6vmin rgba(0,0,0,.5);
    clip-path: polygon(3vmin 0, 100% 0, calc(100% - 3vmin) 100%, 0 100%); animation: fcms-tape .45s 1.05s cubic-bezier(.2,1.2,.4,1) both; }
#fcmsOverlay .tape::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: .6vmin; background: linear-gradient(90deg, var(--ca, #fff), var(--cb, #fff)); }
#fcmsOverlay .tape:empty { display: none; }
@keyframes fcms-tape { from { opacity: 0; transform: translateX(-50%) translateY(calc(4vmin * var(--fc-move, 1))); } to { opacity: 1; transform: translateX(-50%); } }
#fcmsOverlay .tape .row { display: flex; align-items: center; height: 4.6vmin; border-bottom: .15vmin solid rgba(255,255,255,.08); }
#fcmsOverlay .tape .row span { flex: 1; font-size: 3.4vmin; color: rgba(255,255,255,.9); letter-spacing: .02em; }
#fcmsOverlay .tape .row .a { text-align: left; }
#fcmsOverlay .tape .row .b { text-align: right; }
#fcmsOverlay .tape .row .k { flex: none; width: 22vmin; text-align: center; color: rgba(255,255,255,.55); font-size: 1.7vmin; font-style: normal; font-weight: 800;
    letter-spacing: .24em; text-transform: uppercase; }
#fcmsOverlay .tape .row .up { color: var(--fc-arc-gold); }
#fcmsOverlay .odds { display: flex; flex-wrap: wrap; align-items: center; margin-top: 1.4vmin; }
#fcmsOverlay .odds .pa, #fcmsOverlay .odds .pb { width: 8vmin; font-size: 3vmin; font-weight: 900; font-style: italic; color: #fff; }
#fcmsOverlay .odds .pb { text-align: right; }
#fcmsOverlay .odds .bar { position: relative; flex: 1; height: 2.2vmin; overflow: hidden; background: rgba(255,255,255,.1); transform: skewX(-14deg); }
#fcmsOverlay .odds .bar i { position: absolute; top: 0; bottom: 0; width: 100%; }
#fcmsOverlay .odds .ma { left: 0; background: var(--ca); transform-origin: 0 50%; transform: scaleX(var(--p)); animation: fcms-oddsa .9s 1.3s cubic-bezier(.2,.9,.2,1) both; }
#fcmsOverlay .odds .mb { right: 0; background: var(--cb); transform-origin: 100% 50%; transform: scaleX(calc(1 - var(--p))); animation: fcms-oddsb .9s 1.3s cubic-bezier(.2,.9,.2,1) both; }
@keyframes fcms-oddsa { from { transform: scaleX(.5); } to { transform: scaleX(var(--p)); } }
@keyframes fcms-oddsb { from { transform: scaleX(.5); } to { transform: scaleX(calc(1 - var(--p))); } }
#fcmsOverlay .odds small { width: 100%; margin-top: .8vmin; text-align: center; color: rgba(255,255,255,.55); font-size: 1.6vmin; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
#fcmsOverlay .game { position: absolute; left: 0; right: 0; bottom: 3.5vh; text-align: center; animation: fcms-in .5s 1.1s both; }
#fcmsOverlay .game .gw { display: inline-block; max-width: 80vw; padding: 1vmin 4vmin 1.1vmin; background: rgba(6,6,10,.85); color: rgba(255,255,255,.88);
    clip-path: polygon(2vmin 0, 100% 0, calc(100% - 2vmin) 100%, 0 100%); font-size: 2.2vmin; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; }
#fcmsOverlay .game small { display: block; margin-top: .6vmin; font-size: 2vmin; letter-spacing: .08em; text-transform: none; color: #fff; }

/* READY... FIGHT! as the VS screen closes */
#fcmsOverlay .fightw { position: absolute; left: 0; top: 0; right: 0; bottom: 0; pointer-events: none; opacity: 0; }
#fcmsOverlay.fight .fightw { opacity: 1; background: rgba(5,5,8,.62); animation: fcms-in .2s both; }
#fcmsOverlay .fightw span { position: absolute; left: 50%; top: 46vh; line-height: 1.05; white-space: nowrap; opacity: 0; transform: translate(-50%,-50%) skewX(-8deg); }
#fcmsOverlay .fightw .rdy { color: #fff; font-size: 9vmin; letter-spacing: .4em; padding-left: .4em; }
#fcmsOverlay .fightw .fgt { font-size: 24vmin; padding: 0 2vmin; color: transparent;
    background: linear-gradient(180deg, #fffbe6 0%, var(--fc-arc-gold) 40%, #f0923a 55%, #ffe9a8 70%, #f0b232 100%); -webkit-background-clip: text; background-clip: text;
    -webkit-text-stroke: .35vmin #3a1d00; filter: drop-shadow(0 1.2vmin 0 #3a1d00) drop-shadow(0 0 4vmin rgba(240,178,50,.55)); }
#fcmsOverlay.fight .fightw .rdy { animation: fcms-rdy .5s both; }
#fcmsOverlay.fight .fightw .fgt { animation: fcms-fgt .4s .45s cubic-bezier(.3,1.6,.5,1) both; }
@keyframes fcms-rdy { 0% { opacity: 0; transform: translate(-50%,-50%) skewX(-8deg) scale(calc(1 + .2 * var(--fc-move, 1))); } 25%, 75% { opacity: 1; transform: translate(-50%,-50%) skewX(-8deg) scale(1); }
    100% { opacity: 0; transform: translate(-50%,-50%) skewX(-8deg) scale(1); } }
@keyframes fcms-fgt { from { opacity: 0; transform: translate(-50%,-50%) skewX(-8deg) scale(calc(1 + 2 * var(--fc-move, 1))); } to { opacity: 1; transform: translate(-50%,-50%) skewX(-8deg) scale(1); } }
#fcmsOverlay .fflash { position: absolute; left: 0; top: 0; right: 0; bottom: 0; background: #fff; opacity: 0; }
#fcmsOverlay.fight .fflash { animation: fcms-flash .4s .45s ease-out both; }

/* the big moving layers get their own layer, so nothing under them is painted again while they move */
#fcmsOverlay.vs .half, #fcmsOverlay.vs .ghost, #fcmsOverlay.vs .sweep, #fcmsOverlay.vs .seam, #fcmsOverlay .vsword, #fcmsOverlay.vs .player { will-change: transform; }
html.fc-still #fcmsOverlay .art, html.fc-still #fcmsOverlay .ring, html.fc-still #fcmsOverlay .spark, html.fc-still #fcmsOverlay .oeArt,
html.fc-still #fcmsOverlay .sweep, html.fc-still #fcmsOverlay .flash, html.fc-still #fcmsOverlay .fflash { animation: none !important; }
html.fc-still #fcmsOverlay .sweep { opacity: 0; }
/* your own 3rd Strike art: facing each other from the edges, under the names */
#fcmsOverlay .oeArt { position: absolute; bottom: 0; height: 86vh; width: 40vw; pointer-events: none; display: flex; align-items: flex-end; }
#fcmsOverlay .oeArt img { max-width: 100%; max-height: 100%; object-fit: contain; filter: drop-shadow(0 0 3vmin rgba(0,0,0,.55)); }
#fcmsOverlay .oeArt.l { left: -2vw; justify-content: flex-start; animation: fcms-oe-l .7s .15s cubic-bezier(.2,1,.3,1) both; }
#fcmsOverlay .oeArt.r { right: -2vw; justify-content: flex-end; animation: fcms-oe-r .7s .15s cubic-bezier(.2,1,.3,1) both; }
#fcmsOverlay .oeArt.r img { transform: scaleX(-1); }
#fcmsOverlay.res .oeArt { height: 78vh; opacity: .5; }
/* 3.11: the portraits are wide busts; the name sits on their bottom edge, never mirrored */
#fcmsOverlay .oePort { height: 66vh; width: 50vw; }
#fcmsOverlay .oePort > img:first-child { max-height: 100%; }
#fcmsOverlay .oePort .oeName { position: absolute; bottom: 13vh; height: 7.5vh; max-width: 90%; object-fit: contain; filter: drop-shadow(0 .4vmin 1vmin rgba(0,0,0,.6)); }
#fcmsOverlay .oePort.l .oeName { left: 4vw; }
#fcmsOverlay .oePort.r .oeName { right: 4vw; transform: none; }
#fcmsOverlay .art.own { image-rendering: auto; filter: none; }
@keyframes fcms-oe-l { from { opacity: 0; transform: translateX(-8vw); } }
@keyframes fcms-oe-r { from { opacity: 0; transform: translateX(8vw); } }

/* ---------- results (3.13: broadcast) ---------- */
#fcmsOverlay.res .art { filter: saturate(1.1) brightness(.26) blur(.4vmin); }
/* the rays turn once and settle (nothing spins forever) */
#fcmsOverlay.res .rays { position: absolute; left: 50%; top: 19vh; width: 220vmax; height: 220vmax; margin: -110vmax 0 0 -110vmax;
    opacity: .35; animation: fcms-spin 5s cubic-bezier(.15,.7,.3,1) both; }
@keyframes fcms-spin { from { transform: rotate(-40deg) scale(.9); } to { transform: rotate(0) scale(1); } }
#fcmsOverlay.res .big { position: absolute; left: 0; right: 0; top: 19vh; text-align: center; transform: translateY(-50%); }
#fcmsOverlay.res .stack { position: absolute; left: 0; right: 0; top: 34vh; display: flex; flex-direction: column; align-items: center; }
#fcmsOverlay.res .big > span { position: relative; display: inline-block; font-size: 18vmin; line-height: 1.08; letter-spacing: .01em; white-space: nowrap;
    padding: 0 3vmin; transform: skewX(-6deg); -webkit-background-clip: text; background-clip: text; color: transparent; }
#fcmsOverlay.res .big > span::after { animation-delay: .8s; }
/* the stamps: PERFECT SET, COMEBACK, CLUTCH, UPSET, RANK UP!, SO CLOSE */
#fcmsOverlay.res .calls { position: absolute; left: 0; right: 0; top: calc(50% + 6.4vmin); display: flex; justify-content: center; pointer-events: none; }
#fcmsOverlay.res .call { margin: 0 1.2vmin; padding: .1vmin 2.4vmin .3vmin; font-size: 4.4vmin; line-height: 1.15; letter-spacing: .1em; color: #2a1a00;
    background: linear-gradient(180deg, #fff3c4 0%, var(--fc-arc-gold) 55%, #f0923a 100%); transform: rotate(-5deg) skewX(-10deg);
    box-shadow: 0 0 0 .4vmin #2a1a00, .9vmin .9vmin 0 rgba(0,0,0,.45), 0 0 3vmin rgba(255,209,102,.55); animation: fcms-stamp .42s cubic-bezier(.3,1.6,.5,1) both; }
#fcmsOverlay.res .call.upset, #fcmsOverlay.res .call.comeback { background: linear-gradient(180deg, #ffd0ea 0%, #ff4fa3 55%, #c2186b 100%); color: #fff; box-shadow: 0 0 0 .4vmin #3a0020, .9vmin .9vmin 0 rgba(0,0,0,.45), 0 0 3vmin rgba(255,79,163,.5); }
#fcmsOverlay.res .call.rankup { background: linear-gradient(180deg, #d9fff0 0%, #3be59a 55%, #13a86b 100%); color: #032a18; box-shadow: 0 0 0 .4vmin #032a18, .9vmin .9vmin 0 rgba(0,0,0,.45), 0 0 3vmin rgba(59,229,154,.5); }
#fcmsOverlay.res .call.close { background: rgba(255,255,255,.92); color: #3a0003; box-shadow: 0 0 0 .4vmin #3a0003, .9vmin .9vmin 0 rgba(0,0,0,.45); }
@keyframes fcms-stamp { from { opacity: 0; transform: rotate(-5deg) skewX(-10deg) scale(calc(1 + 1.6 * var(--fc-move, 1))); } to { opacity: 1; transform: rotate(-5deg) skewX(-10deg) scale(1); } }
#fcmsOverlay.res .board { display: flex; align-items: center; animation: fcms-in .4s .55s both; }
#fcmsOverlay.res .side { display: flex; flex-direction: column; align-items: center; width: 26vmin; color: #fff; }
#fcmsOverlay.res .side .avatar { width: 11vmin; height: 11vmin; object-fit: cover; background: #222; border: .6vmin solid #fff; transform: skewX(-8deg);
    box-shadow: 0 0 0 .5vmin var(--c, #fff), 1vmin 1vmin 0 rgba(0,0,0,.4); }
#fcmsOverlay.res .side b { margin-top: 1.6vmin; max-width: 26vmin; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 4vmin; line-height: 1.15; letter-spacing: .03em; text-transform: uppercase; }
#fcmsOverlay.res .side small { margin-top: .2vmin; color: var(--fc-arc-gold); font-size: 2vmin; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
#fcmsOverlay.res .score { display: flex; align-items: center; margin: 0 2vmin; }
#fcmsOverlay.res .score .n { display: inline-block; min-width: 12vmin; padding: .4vmin 2.2vmin .8vmin; text-align: center; background: rgba(0,0,0,.62); color: rgba(255,255,255,.7);
    font-size: 12vmin; line-height: 1.05; transform: skewX(-12deg); box-shadow: inset 0 0 0 .3vmin rgba(255,255,255,.15), 1vmin 1vmin 0 rgba(0,0,0,.4); }
#fcmsOverlay.res .score .n.w { color: #fff; box-shadow: inset 0 0 0 .4vmin rgba(255,255,255,.6), 1vmin 1vmin 0 rgba(0,0,0,.4), 0 0 4vmin var(--glow, rgba(255,209,102,.5)); }
#fcmsOverlay.res .score .n.land { animation: fcms-land .38s cubic-bezier(.3,1.7,.5,1) both; }
#fcmsOverlay.res .score .n.land0 { animation: fcms-land .38s .65s cubic-bezier(.3,1.7,.5,1) both; }
@keyframes fcms-land { from { transform: skewX(-12deg) scale(calc(1 + .45 * var(--fc-move, 1))); } to { transform: skewX(-12deg) scale(1); } }
#fcmsOverlay.res .score i { margin: 0 2vmin; color: rgba(255,255,255,.6); font-size: 6vmin; font-weight: 900; font-style: italic; }
#fcmsOverlay.res .shake.hit { animation: fcms-hit .3s linear both; }
@keyframes fcms-hit { 0%,100% { transform: translate(0,0); } 25% { transform: translate(calc(-.8vmin * var(--fc-move, 1)), calc(.6vmin * var(--fc-move, 1))); }
    50% { transform: translate(calc(.7vmin * var(--fc-move, 1)), calc(-.5vmin * var(--fc-move, 1))); } 75% { transform: translate(calc(-.4vmin * var(--fc-move, 1)), 0); } }
/* game by game, one plate after the other with the score */
#fcmsOverlay.res .games { display: flex; flex-wrap: wrap; justify-content: center; max-width: 88vw; margin-top: 3vmin; }
#fcmsOverlay.res .games .g { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; min-width: 5.8vmin; margin: 0 .5vmin .8vmin; padding: .2vmin 1.2vmin .4vmin;
    transform: skewX(-12deg); animation: fcms-game .34s calc(.9s + var(--i) * .28s) cubic-bezier(.2,1.6,.4,1) both; }
#fcmsOverlay.res .games .g b { transform: skewX(12deg); font-size: 3.6vmin; line-height: 1.15; }
#fcmsOverlay.res .games .g small { transform: skewX(12deg); font-size: 1.4vmin; font-weight: 800; font-style: normal; white-space: nowrap; opacity: .85; }
#fcmsOverlay.res .games .g.w { background: var(--fc-arc-gold); color: #2a1a00; box-shadow: 0 0 2vmin rgba(255,209,102,.45); }
#fcmsOverlay.res .games .g.l { background: rgba(242,63,67,.88); color: #fff; }
@keyframes fcms-game { from { opacity: 0; transform: skewX(-12deg) rotateX(90deg) scale(.7); } to { opacity: 1; transform: skewX(-12deg); } }
/* ELO + rank progress */
#fcmsOverlay.res .elo { display: flex; flex-wrap: wrap; align-items: center; width: 56vmin; margin-top: 3vmin; color: #fff; animation: fcms-in .4s .8s both; }
#fcmsOverlay.res .elo > .fc-tag { --sz: 6vmin; margin-right: 2vmin; }
#fcmsOverlay.res .elo .nums { display: flex; align-items: baseline; flex: 1; }
#fcmsOverlay.res .elo .nums .n { font-size: 5.4vmin; letter-spacing: .02em; }
#fcmsOverlay.res .elo .nums small { margin-left: 1.2vmin; color: rgba(255,255,255,.6); font-size: 1.8vmin; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
#fcmsOverlay.res .elo .d { margin-left: 1.4vmin; padding: .2vmin 1vmin; border-radius: .6vmin; font-size: 2.6vmin; font-weight: 900; animation: fcms-in .3s 2s both; }
#fcmsOverlay.res .elo .d.up { background: #248046; }
#fcmsOverlay.res .elo .d.dn { background: #b3261e; }
#fcmsOverlay.res .elo .bar { position: relative; width: 100%; height: 1.6vmin; margin-top: 1vmin; overflow: hidden; background: rgba(255,255,255,.12); transform: skewX(-14deg); }
#fcmsOverlay.res .elo .bar i { position: absolute; left: 0; top: 0; bottom: 0; width: 100%; background: var(--c); transform-origin: 0 50%; transform: scaleX(var(--b));
    animation: fcms-rank 1.1s .9s cubic-bezier(.2,.9,.2,1) both; }
@keyframes fcms-rank { from { transform: scaleX(var(--a)); } to { transform: scaleX(var(--b)); } }
#fcmsOverlay.res .elo .nx { width: 100%; margin-top: .8vmin; text-align: right; color: rgba(255,255,255,.65); font-size: 1.8vmin; font-weight: 700; }
#fcmsOverlay.res .sub { margin-top: 2.6vmin; text-align: center; color: rgba(255,255,255,.92);
    font-size: 3vmin; font-weight: 800; animation: fcms-in .5s 1s both; }
#fcmsOverlay.res .sub .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; }
#fcmsOverlay.res .sub .row:empty { display: none; }

#fcmsOverlay.won { background: radial-gradient(ellipse at 50% 30%, #6b4a00 0%, #2a1c00 45%, #0c0800 100%); }
#fcmsOverlay.won .rays { background: repeating-conic-gradient(from 0deg, rgba(255,209,102,.45) 0deg 6deg, transparent 6deg 18deg); }
#fcmsOverlay.won .big > span { background-image: linear-gradient(180deg, #fffbe6 0%, var(--fc-arc-gold) 38%, #f0923a 52%, #ffe9a8 66%, #f0b232 100%);
    -webkit-text-stroke: .35vmin #5a3a00; filter: drop-shadow(0 1.2vmin 0 #5a3a00) drop-shadow(0 0 3vmin rgba(240,178,50,.6));
    animation: fcms-punch .55s .1s cubic-bezier(.2,1.7,.4,1) both; }
@keyframes fcms-punch { from { opacity: 0; transform: skewX(-6deg) scale(calc(1 - .8 * var(--fc-move, 1))); } to { opacity: 1; transform: skewX(-6deg) scale(1); } }
#fcmsOverlay.won .shake { animation: fcms-shake .35s .55s linear both; }
#fcmsOverlay.won .bit { position: absolute; left: 50%; top: 19vh; width: 1.6vmin; height: 1.6vmin; border-radius: .3vmin;
    animation: fcms-burst 1.6s .2s cubic-bezier(.1,.8,.3,1) both; }
@keyframes fcms-burst { from { transform: translate(0,0) rotate(0); opacity: 1; }
                        to { transform: translate(var(--x), var(--y)) rotate(var(--r)); opacity: 0; } }
#fcmsOverlay.won .flash { animation: fcms-flash .45s .5s ease-out both; }

#fcmsOverlay.lost { background: radial-gradient(ellipse at 50% 30%, #4a0c10 0%, #1f070a 50%, #080203 100%); }
#fcmsOverlay.lost .rays { background: repeating-conic-gradient(from 0deg, rgba(242,63,67,.25) 0deg 4deg, transparent 4deg 20deg); opacity: .2; }
#fcmsOverlay.lost .big > span { background-image: linear-gradient(180deg, #ffe0e0 0%, #c9ccd6 38%, #f23f43 52%, #8b0000 70%, #f23f43 100%);
    -webkit-text-stroke: .3vmin #2a0003; filter: drop-shadow(0 1.2vmin 0 #3a0003) drop-shadow(0 0 4vmin rgba(139,0,0,.8));
    animation: fcms-drop .5s .1s cubic-bezier(.5,0,.8,.4) both; }
@keyframes fcms-drop { from { opacity: 0; transform: skewX(-6deg) translateY(calc(-40vh * var(--fc-move, 1))) scale(1.3); } to { opacity: 1; transform: skewX(-6deg); } }
#fcmsOverlay.lost .crack { position: absolute; left: 50%; top: 50%; width: 70vmin; height: 6vmin; margin: -3vmin 0 0 -35vmin; overflow: visible; pointer-events: none; }
#fcmsOverlay.lost .crack path { fill: none; stroke: rgba(255,255,255,.85); stroke-width: .6; vector-effect: non-scaling-stroke; stroke-dasharray: 140; stroke-dashoffset: 140;
    animation: fcms-crack .35s .6s ease-out both; }
@keyframes fcms-crack { to { stroke-dashoffset: 0; } }
#fcmsOverlay.lost .shake { animation: fcms-shake .45s .6s linear both; }
#fcmsOverlay.lost .score .n.w { --glow: rgba(242,63,67,.5); }
/* after a loss the rematch is the way out */
#fcmsOverlay.lost .rematch:not(.off) { font-size: 3vmin; padding: 1.3vmin 4.4vmin; }

#fcmsOverlay.draw { background: #080a12; }
#fcmsOverlay.draw .dsplit { position: absolute; top: -10%; bottom: -10%; background: var(--c); opacity: .28; }
#fcmsOverlay.draw .dsplit.l { left: -14%; width: 64%; transform: skewX(-14deg); animation: fcms-left .6s cubic-bezier(.2,.9,.2,1) both; }
#fcmsOverlay.draw .dsplit.r { left: 50%; right: -14%; transform: skewX(-14deg); animation: fcms-right .6s cubic-bezier(.2,.9,.2,1) both; }
#fcmsOverlay.draw .dsplit::after { content: ''; position: absolute; left: 0; top: 0; right: 0; bottom: 0; background: linear-gradient(180deg, rgba(88,101,242,.3), rgba(0,0,0,.7)); }
#fcmsOverlay.draw .rays { background: repeating-conic-gradient(from 0deg, rgba(160,180,220,.25) 0deg 5deg, transparent 5deg 20deg); opacity: .22; }
#fcmsOverlay.draw .big > span { background-image: linear-gradient(180deg, #ffffff 0%, #cfd8ea 45%, #7f8db0 60%, #dfe6f5 100%);
    -webkit-text-stroke: .3vmin #20263a; filter: drop-shadow(0 1.2vmin 0 #20263a) drop-shadow(0 0 4vmin rgba(88,101,242,.6));
    animation: fcms-punch .55s .1s cubic-bezier(.2,1.5,.4,1) both; }
#fcmsOverlay.draw .score .n { --glow: rgba(160,180,220,.4); }
#fcmsOverlay.res .streak { display: inline-block; margin: 0 1.6vmin; padding: .2vmin 2.4vmin .4vmin; font-size: 3vmin; letter-spacing: .08em;
    transform: skewX(-12deg); animation: fcms-pop2 .5s 1.2s cubic-bezier(.2,1.6,.4,1) both; }
#fcmsOverlay.res .streak .fc-ic { width: 2.6vmin; height: 2.6vmin; margin-right: .6vmin; vertical-align: -.3vmin; }
#fcmsOverlay.res .streak.hot { background: var(--fc-arc-gold); color: var(--fc-arc-gold-ink); box-shadow: 0 0 3vmin rgba(255,209,102,.6); }
#fcmsOverlay.res .streak.cold { background: rgba(255,255,255,.12); color: rgba(255,255,255,.85); }
@keyframes fcms-pop2 { from { opacity: 0; transform: skewX(-12deg) scale(.4); } to { opacity: 1; transform: skewX(-12deg) scale(1); } }
#fcmsOverlay.res .rematch { display: inline-block; margin: 2.4vmin 0 0; padding: 1vmin 3.6vmin 1.2vmin; cursor: pointer; transform: skewX(-12deg);
    font-size: 2.6vmin; letter-spacing: .08em; color: #fff; background: rgba(88,101,242,.95);
    box-shadow: 0 0 0 .2vmin rgba(255,255,255,.3), .8vmin .8vmin 0 rgba(0,0,0,.4), 0 0 2.4vmin rgba(88,101,242,.6); pointer-events: auto; transition: transform var(--fc-fast) ease, filter var(--fc-fast) ease; }
#fcmsOverlay.res .rematch .fc-ic { width: 2.4vmin; height: 2.4vmin; margin-right: .8vmin; vertical-align: -.3vmin; }
#fcmsOverlay.res .rematch:hover { transform: skewX(-12deg) translateY(-2px) scale(1.04); filter: brightness(1.12); }
#fcmsOverlay.res .rematch.off { background: rgba(255,255,255,.12); box-shadow: none; cursor: default; font-family: inherit; font-weight: 700; font-size: 1.9vmin; letter-spacing: 0; transform: skewX(-12deg); }
#fcmsOverlay.res .rematch.sent { background: #248046; box-shadow: 0 0 2.4vmin rgba(36,128,70,.6); }
#fcmsOverlay.res .extra { display: block; margin: 0 1.2vmin; font-size: 2.2vmin; font-weight: 700; color: rgba(255,255,255,.75); animation: fcms-in .5s 1.3s both; }
#fcmsOverlay .hint { position: absolute; right: 2.4vmin; bottom: 2vmin; font-size: 1.6vmin; color: rgba(255,255,255,.35); }
.fcmsPill { display: inline-flex; align-items: center; height: 32px; padding: 0 12px; margin-right: 8px; border-radius: var(--fc-r1);
    background: var(--fc-btn); color: #fff; font: 600 var(--fc-fs-md)/32px var(--fc-font); cursor: pointer; user-select: none; white-space: nowrap; }
.fcmsPill:hover { background: var(--fc-btn-h); }
.fcmsPill.fcms-joined { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.fcmsPill .fcmsHot { display: inline-flex; align-items: center; margin-left: 8px; color: #ff8a3d; font-weight: 800; }
.fcmsPill .fcmsHot .fc-ic { width: 14px; height: 14px; margin-right: 2px; }
.fc-pop.fcmsPop { max-height: 70vh; }
#fcmsSession .st { display: inline-flex; align-items: center; margin-right: 4px; padding: 2px 8px; border-radius: 10px; font-size: var(--fc-fs-sm); font-weight: 700; white-space: nowrap; }
#fcmsSession .st .fc-ic { margin-right: 3px; }
#fcmsSession .fcmsNight { margin: 2px 0 0; padding: 6px 4px 2px; border-radius: var(--fc-r2); background: var(--fc-s1); line-height: 0; }
#fcmsSession .fcmsNight .fc-chart { width: 100%; }
#fcmsSession .fc-stats { margin-top: 8px; }
#fcmsSession .st.hot { background: var(--fc-arc-gold); color: var(--fc-arc-gold-ink); }
#fcmsSession .st.cold { background: rgba(242,63,67,.15); color: var(--fc-danger); }
#fcmsSession table { width: 100%; margin-top: 4px; border-collapse: collapse; table-layout: fixed; }
#fcmsSession td { padding: 4px 0; font-size: var(--fc-fs-ui); }
#fcmsSession td:first-child { width: 20px; }
#fcmsSession td.o { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 8px; }
#fcmsSession td.o .fc-tag { margin-right: 6px; vertical-align: -3px; }
#fcmsSession td.s { width: 44px; text-align: right; color: var(--fc-head); }
#fcmsSession td.t { width: 70px; text-align: right; color: var(--fc-muted); font-size: var(--fc-fs-sm); }
#fcmsSession b.w { color: var(--fc-success); } #fcmsSession b.l { color: var(--fc-danger); } #fcmsSession b.u { color: #80848e; }

`;

/* -------------------------------------------------------------------- module */

function standIn() {
    const me = fc.app.me();
    return Object.keys(fc.app.users()).find(x => x !== me) || T('Opponent');
}

function start(f) {
    fc = f;
    store = fc.config('match-screens', DEFAULTS);
    cfg = store.data;
    window.__fcMatchScreensLoaded = true;
    ensureSoundDir();
    fc.ui.style('fcmsStyle', CSS);
    fc.own(() => { fc.ui.style('fcmsStyle', null); closeOverlay(); closeSessionCard(); document.querySelectorAll('.fcmsPill').forEach(p => p.remove()); window.__fcMatchScreensLoaded = false; });

    document.addEventListener('click', onAcceptClick, true);
    fc.own(() => document.removeEventListener('click', onAcceptClick, true));
    // The VS the moment a set is agreed (2.16), not when the emulator's match shows up:
    //   you accept: Fightcade's root.acceptChallenge (its own button AND Fightcord's challenge card)
    //   they accept yours: Fightcade's onChallengeAccept callback, before the chat row is drawn
    const nameOf = (u) => String((u && (u.name || u.id)) || u || '').trim();
    const accepted = (who, channel) => { const n = nameOf(who); if (n && !fc.app.isMe(n) && !fc.app.inMatch(fc.app.me())) vsOnce(n, channel); };
    fc.hooks.method(() => fc.app.root(), 'acceptChallenge', { before(channel, user) { accepted(user, channel); } });
    ['connectionCallbacks', 'genericCallbacks'].forEach(k => fc.hooks.method(() => { const r = fc.app.root(); return r && r[k]; }, 'onChallengeAccept', { before(user, channel) { accepted(user, channel); } }));
    fc.watch(() => { scanAccepted(); refreshSessionPill(); });
    fc.tick(poll, 500, { whileHidden: true });
    // 3.14.3: the emulator's match files (who's P1, characters, scores) are an FBNeo setting that's off
    // by default -- without them 3rd Strike goals can't tell which player you are. Turn it on once, while
    // the emulator is closed (an open one writes its old settings back when it closes: try after the set)
    const overlayFiles = () => {
        if (cfg.overlayFiles || !fc.emu.overlayFilesOn) return;
        fc.emu.overlayFilesOn().then((r) => {
            if (r === 'busy') return;
            cfg.overlayFiles = r;
            store.save();
            if (r === 'done') fc.log('turned on the emulator’s match files (bVidSaveOverlayFiles 1)');
        }).catch(() => { /* next time */ });
    };
    setTimeout(overlayFiles, 3000);
    fc.on('match:end', () => setTimeout(overlayFiles, 10000));
    fc.on('set:recorded', refreshSessionPill);
    fc.on('history:merged', refreshSessionPill);

    fc.cmd('vs', 'Match screens: previews and help', (arg) => {
        const a = String(arg || '').toLowerCase();
        const opp = standIn(), here = placeOf(), game = here.name;
        // made-up games for the previews (W / L in order), and your rank in this channel
        const games = (wl) => wl.split('').map(c => ({ w: c === 'W' ? 1 : 0, m: '', t: '' }));
        const rank = fc.data.rankNum(card(fc.app.me() || '', here.channel).rank) || 4;
        if (a === 'test') showVs(fc.app.me() || T('You'), opp);
        else if (a === 'win') showResult('won', 3, 1, opp, game, { streak: T('{n} WIN STREAK', { n: 3 }), hot: true, games: games('WLWW'), elo: { start: 1582, end: 1601 }, rank,
            lines: [T("You're {record} vs {name}", { record: '4–2', name: opp }), T('Tonight {record}', { record: '7–3' })] });
        else if (a === 'lose') showResult('lost', 1, 3, opp, game, { streak: T('Streak of {n} ended', { n: 3 }), games: games('LWLL'), rank,
            lines: [T("You're {record} vs {name}", { record: '4–3', name: opp }), T('Tonight {record}', { record: '7–4' })] });
        else if (a === 'draw') showResult('draw', 2, 2, opp, game);
        else fc.ui.toast(T(cfg.enabled ? 'Match screens: on' : 'Match screens: off'), { icon: 'sword', ms: 9000,
            sub: T('/vs test · /vs win · /vs lose · /vs draw (previews). Sounds: vs / win / lose / draw .wav in {dir}', { dir: SOUND_DIR }) });
    }, { args: 'test|win|lose|draw' });

    fc.settings.block({
        id: 'match-screens', section: 'match', title: 'Match screens', hint: '— only you see these · /vs test to preview',
        store, order: 10,
        fields: [
            { key: 'enabled', type: 'switch', label: 'Match screens', hint: 'Off hides them; your sets, ELO and goals still count', onChange: refreshSessionPill },
            { key: 'vs', type: 'switch', label: 'VS screen', hint: 'When a challenge is accepted', show: (d) => d.enabled },
            { key: 'result', type: 'switch', label: 'Result screen', hint: 'YOU WON! / YOU LOST! after the set', show: (d) => d.enabled },
            { key: 'vsTips', type: 'switch', label: 'Matchup tips on the VS screen', hint: 'How to beat the character they play, from the matchup guide', show: (d) => d.enabled && d.vs },
            { key: 'rematch', type: 'switch', label: 'Rematch button', hint: 'On the result screen, same FT when known', show: (d) => d.enabled && d.result },
            { key: 'session', type: 'switch', label: 'Session tracker', hint: 'Tonight’s record in the channel header', show: (d) => d.enabled, onChange: refreshSessionPill },
            { key: 'volume', type: 'slider', label: 'Volume', scale: 100, unit: '%', onChange: () => play('vs') },
            { type: 'note', label: T('Sounds: vs / win / lose / draw (.wav .mp3 .ogg) in {dir}', { dir: SOUND_DIR }) }
        ]
    });
    refreshSessionPill();
    scanAccepted();
    fc.log('ready - sounds in', SOUND_DIR);
    return api;
}

const api = {
    charStep,
    // the running match from the emulator: { quark, mine: {name, rank, score, char}, theirs } or null
    live() { if (!current) return null; const e = fc.emu.match(current.quark); const s = e && fc.emu.sides(e, fc.app.me()); return s ? Object.assign({ quark: current.quark }, s) : null; },
    challenge: (name, ft, channel) => challenge(name, ft, channel),
    challengeState: (name, channel) => challengeState(name, channel),
    knownFt,
    // the match history lives in fc.history now; these stay for plugins not on the core yet
    historySets: () => H().all(),
    mergeSets: (list) => H().merge(list),
    updateSet: (quark, patch) => H().update(quark, patch),
    _history: { recordSet: (s) => recordSet(s), sessionStart: (t) => sessionStart(t), sessionSets: (t) => sessionSets(t), recordOf, streakOf,
        recordVs: (o) => recordVs(o), extrasFor: (k, o, b, e) => extrasFor(k, o, b, e), load: () => ({ sets: H().all() }) },
    _showVs: (a, b, c) => showVs(a, b, c),
    _showResult: (...a) => showResult(...a),
    picksOf, tapeOf, modeOf, calloutsOf,
    // matchmaking (and others) say how a set came about, for the VS banner
    hint: (opp, o) => hint(opp, o),
    // 3.17: a sound from the match-screens folder or your 3rd Strike files (goal); false when there's none
    playSound: (kind) => play(kind),
    // 4.0: tonight's sets for the match panel, and the Tonight card from anywhere
    session: () => sessionSets(),
    openSession: (anchor) => toggleSessionCard(anchor),
    _quarkResult: (...a) => quarkResult(...a),
    _poll: () => poll(),
    _vsOnce: (n, c) => vsOnce(n, c),
    _vsShown: () => vsShown,
    get _config() { return cfg; }
};

module.exports = { id: 'match-screens', name: 'Match screens & session tracker', start, nightStats, scoreOf, isOurs, siteOrEmu, verdict };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
