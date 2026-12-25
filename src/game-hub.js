/**
 * Fightcord game hub
 *
 * The channel's Rankings, Replays, Events and a Profile, inside Fightcade: the channel banner's
 * buttons used to open fightcade.com in the browser. One page with four tabs:
 *   - Rankings  the game's leaderboard (100 at a time), you highlighted, search, "Jump to me"
 *   - Replays   recent matches in the game (All / Mine / Friends / Top 100), Watch = Fightcade's replay
 *   - Events    the game's upcoming events first, with countdowns and the reminder bell
 *   - Profile   you or any player: Fightcade's rank, matches and hours, plus Fightcord's own numbers
 *   - Matchups  (3.15) every character of the game: the matchup guide and your own note, any time (not only
 *               when you face them), your record against each
 * Everything goes through fc.api (one queue, cache and back-off for all of Fightcord). Each tab
 * keeps a link to the full page on fightcade.com.
 */
'use strict';

let fc = null;
const E = (s) => fc.fmt.esc(s);
const T = (s, v) => fc.t(s, v);
const ET = (s, v) => E(fc.t(s, v));
const N_ = (s) => s;
const mod = (id) => fc.modules.get(id);
const lc = (s) => String(s || '').toLowerCase();
const shortName = (full) => String(full || '').replace(/\s*\([^)]*\)\s*$/, '');

const TABS = [['rankings', N_('Rankings'), 'trophy'], ['replays', N_('Replays'), 'play'], ['events', N_('Events'), 'clock'], ['profile', N_('Profile'), 'user'], ['matchups', N_('Matchups'), 'note'], ['trials', N_('Trials'), 'target']];
const FILTERS = [['all', N_('All')], ['mine', N_('Mine')], ['friends', N_('Friends')], ['top', N_('Top 100')], ['saved', N_('Saved')]];
const sv = { q: '', all: false };                       // the Saved filter (4.2, saved-replays.js)

/* --------------------------------------------------------------- pure parts */

// a Fightcade quark row -> what a replay row shows
function replayRow(r, rom) {
    const players = (Array.isArray(r && r.players) ? r.players : []).slice(0, 2).map(p => ({
        name: p.name || p.username || '?', score: typeof p.score === 'number' ? p.score : null,
        cc: lc((p.country && (p.country.iso_code || p.country)) || ''), rank: p.rank || 0
    }));
    const quark = (r && (r.quarkid || r.quarkId || r.id)) || '';
    const emu = (r && r.emulator) || '';
    const live = !!r && (r.live === true || (typeof r.status === 'string' && /live|progress|playing/i.test(r.status)));
    const [a, b] = players;
    const known = !!(a && b && a.score != null && b.score != null);
    const d = r && (r.date != null ? r.date : r.created);
    const at = d == null ? null : typeof d === 'number' ? (d < 1e12 ? d * 1000 : d) : Date.parse(d);
    return {
        quark, emu, live, players, at: isNaN(at) ? null : at,
        winner: known && a.score !== b.score ? (a.score > b.score ? 0 : 1) : -1,
        ft: typeof (r && r.ranked) === 'number' && r.ranked > 0 ? r.ranked : null,
        games: (r && r.num_matches) || null,
        dur: (r && r.duration) || null,
        replay: emu && quark && !live ? 'https://replay.fightcade.com/' + emu + '/' + ((r && r.gameid) || rom) + '/' + quark : ''
    };
}

// All / Mine / Friends / Top 100 -- ctx: { me, friends: Set(lowercase), top: Set(lowercase) }
function filterReplays(rows, filter, ctx) {
    const has = (row, set) => row.players.some(p => set.has(lc(p.name)));
    if (filter === 'mine') return rows.filter(r => r.players.some(p => lc(p.name) === lc(ctx.me)));
    if (filter === 'friends') return rows.filter(r => has(r, ctx.friends || new Set()));
    if (filter === 'top') return rows.filter(r => has(r, ctx.top || new Set()));
    return rows;
}

// the leaderboard rows that match a search
const searchRanks = (rows, q) => { const k = lc(q).trim(); return k ? rows.filter(r => lc(r.name).indexOf(k) >= 0) : rows; };

// a searchrankings row -> a leaderboard row
function rankRow(r, i, rom) {
    const gi = (r && r.gameinfo && r.gameinfo[rom]) || {};
    return {
        pos: i + 1, name: (r && r.name) || '?', cc: lc((r && r.country && (r.country.iso_code || r.country)) || ''),
        rank: gi.rank || 0, matches: gi.num_matches || 0, hours: gi.time_played ? Math.round(gi.time_played / 3600) : 0,
        gravatar: (r && (r.gravatar || (r.user && r.user.gravatar))) || ''
    };
}

/* -------------------------------------------------------------------- state */

// what you click on here waits out a slow-down pause (up to 2 minutes) instead of failing
const ASK = (ttl) => ({ ttl, priority: 'high', wait: 120000 });

// Pictures: Fightcade's rankings and replays name players without their picture. Players in
// your channels have one (their gravatar), so every one seen is remembered (no extra requests).
let seen = null, seenStore = null, seenDirty = false, seenSaved = 0;
const SEEN_MAX = 6000, SEEN_EVERY = 5 * 60000;
// who's online now goes into `seen`; over the limit, the ones longest gone make room -> did anything change?
// (4.2: people who are online are never dropped. They used to be, came back on the next pass, and the
// whole file was written again every 30 seconds.)
function noteAvatars(seenMap, users, max) {
    const here = new Set();
    let changed = false;
    Object.keys(users).forEach(n => {
        const g = users[n] && users[n].gravatar, k = lc(n);
        if (!g) return;
        here.add(k);
        if (seenMap[k] !== g) { seenMap[k] = g; changed = true; }
    });
    let over = Object.keys(seenMap).length - max;
    if (over > 0) {
        Object.keys(seenMap).forEach(k => { if (over > 0 && !here.has(k)) { delete seenMap[k]; over--; changed = true; } });
    }
    return changed;
}
function rememberAvatars(leaving) {
    if (!seen) return;
    if (noteAvatars(seen, fc.app.users(), SEEN_MAX)) seenDirty = true;
    if (!seenDirty || (!leaving && Date.now() - seenSaved < SEEN_EVERY)) return;
    seenDirty = false;
    seenSaved = Date.now();
    if (leaving) seenStore.saveNow(true); else seenStore.save();
}
const gravatarOf = (name, given) => given || ((fc.app.user(name)[1] || {}).gravatar) || (seen && seen[lc(name)]) || '';
const ava = (name, size, given) => `<span class="fc-avatar" style="--sz:${size}px"><img src="${E(fc.data.avatarUrl(name, gravatarOf(name, given), size * 2))}" alt="" loading="lazy"></span>`;
// the fields Fightcade's rows have, logged once (Settings → Diagnostics)
const shapes = {};
function noteShape(kind, row) { if (shapes[kind] || !row) return; shapes[kind] = true; fc.log('api row fields', kind, Object.keys(row).join(', ')); }

const view = { tab: 'rankings', channel: '', rom: '', links: {}, who: '' };
const rk = { rows: [], done: false, busy: false, err: '', q: '', rom: '' };
const rp = { rows: [], done: false, busy: false, err: '', filter: 'all', rom: '' };
const pf = { name: '', user: null, busy: false, err: '' };
const mu = { q: '', as: null };                     // the character search, and who you play (null = your most-played)
let page = null;

function resetFor(rom) {
    if (rk.rom !== rom) Object.assign(rk, { rows: [], done: false, busy: false, err: '', q: '', rom });
    if (rp.rom !== rom) Object.assign(rp, { rows: [], done: false, busy: false, err: '', rom });
}

/* ------------------------------------------------------------------ loading */

async function loadRanks(more) {
    if (rk.busy || (more && rk.done) || !view.rom) return;
    rk.busy = true; rk.err = ''; render();
    try {
        const rows = await fc.api.rankings(view.rom, rk.rows.length, 100, ASK(10 * 60000));
        noteShape('rankings', rows[0]);
        rk.rows = rk.rows.concat(rows.map((r, i) => rankRow(r, rk.rows.length + i, view.rom)));
        rk.done = rows.length < 100;
    } catch (e) { rk.err = e.message || 'error'; }
    rk.busy = false;
    render();
}

async function loadReplays(more) {
    if (rp.busy || (more && rp.done) || !view.rom) return;
    rp.busy = true; rp.err = ''; render();
    try {
        const me = fc.app.me();
        const q = rp.filter === 'mine' && me ? { username: me, gameid: view.rom, limit: 30, offset: more ? rp.rows.length : 0 }
            : { gameid: view.rom, limit: 50, offset: more ? rp.rows.length : 0 };
        const raw = await fc.api.quarks(q, ASK(5 * 60000));
        noteShape('quarks', raw[0]);
        noteShape('quark player', raw[0] && raw[0].players && raw[0].players[0]);
        const rows = raw.map(r => replayRow(r, view.rom));
        // Mine asks for your sets (any game); keep this game's
        const keep = rp.filter === 'mine' ? rows.filter(r => !r.replay || r.replay.indexOf('/' + view.rom + '/') >= 0) : rows;
        rp.rows = more ? rp.rows.concat(keep) : keep;
        rp.done = rows.length < (q.limit || 50);
    } catch (e) { rp.err = e.message || 'error'; }
    rp.busy = false;
    render();
}

async function loadProfile(name) {
    if (!name) return;
    if (pf.name === name && (pf.user || pf.busy)) return;
    Object.assign(pf, { name, user: null, busy: true, err: '' });
    render();
    try {
        const user = await fc.api.user(name, ASK(10 * 60000));
        noteShape('user', user);
        if (pf.name !== name) return;
        pf.user = user || {};
    } catch (e) { if (pf.name === name) pf.err = e.message || 'error'; }
    if (pf.name === name) pf.busy = false;
    render();
}

/* ------------------------------------------------------------------- render */

const flag = (cc) => cc ? fc.ui.flag(cc) : '';
const onlineDot = (name) => { const s = fc.app.status(name); return s === 'on' || s === 'playing' ? `<i class="ghDot ${s}"></i>` : ''; };
const waitNote = () => fc.api.blockedFor() > 0 ? `<div class="ghWait">${fc.ui.ic('clock')}<span>${ET('Fightcade asked to slow down — loading in {s}s', { s: Math.ceil(fc.api.blockedFor() / 1000) })}</span></div>` : '';
const shimmer = (n) => waitNote() + fc.ui.skeleton(n || 6, 40);
const failed = (msg, act) => `<div class="ghErr">${fc.ui.icon('warn')}<span>${ET('Fightcade didn’t answer')} (${E(msg)})</span>${fc.ui.btn('Try again', { kind: 'sec', size: 'sm', act })}</div>`;
const siteLink = (key) => view.links[key] ? `<span class="ghSite" data-site="${E(key)}">${fc.ui.ic('link')}${ET('Open on fightcade.com')}</span>` : '';

function rankingsHtml() {
    const me = lc(fc.app.me());
    const rows = searchRanks(rk.rows, rk.q);
    const head = `<div class="ghBar"><input class="fc-input ghSearch" placeholder="${ET('Find a player…')}" value="${E(rk.q)}">` +
        fc.ui.btn('Jump to me', { kind: 'sec', size: 'sm', icon: 'user', act: 'jumpme' }) + `<span class="fc-grow"></span>${siteLink('rankings')}</div>`;
    if (!rk.rows.length && rk.busy) return head + shimmer(10);
    if (!rk.rows.length && rk.err) return head + failed(rk.err, 'rk-retry');
    const list = rows.map(r => `<div class="ghRow${r.pos <= 3 ? ' pod p' + r.pos : ''}${lc(r.name) === me ? ' me' : ''}" data-name="${E(r.name)}">` +
        `<span class="pos${r.pos <= 3 ? ' top' + r.pos : ''}">${r.pos}</span>` +
        `<span class="who">${ava(r.name, 28, r.gravatar)}${onlineDot(r.name)}${flag(r.cc)}<b data-scout="${E(r.name)}">${E(r.name)}</b></span>` +
        `<span class="rk">${r.rank ? fc.ui.tag(r.rank) : ''}</span>` +
        `<span class="num">${r.matches.toLocaleString(fc.t.locale())}</span><span class="num">${r.hours ? r.hours.toLocaleString(fc.t.locale()) + ' h' : '—'}</span></div>`).join('');
    const none = rk.q && !rows.length ? `<div class="ghEmpty">${ET('No one called “{q}” in the loaded ranks.', { q: rk.q })} ${fc.ui.btn(T('Look up {name}', { name: rk.q }), { kind: 'sec', size: 'sm', act: 'lookup' })}</div>` : '';
    return head + `<div class="ghCols"><span>#</span><span>${ET('Player')}</span><span>${ET('Rank')}</span><span>${ET('Matches')}</span><span>${ET('Played')}</span></div>` +
        `<div class="ghList">${list}</div>${none}` +
        (!rk.done && !rk.q ? `<div class="ghMore">${rk.busy ? shimmer(2) : fc.ui.btn('Load more', { kind: 'sec', size: 'sm', act: 'rk-more' })}</div>` : '');
}

// the star that keeps a replay (4.2)
const starHtml = (q, on) => `<button type="button" class="ghStar${on ? ' on' : ''}" data-keep="${E(q)}" aria-pressed="${on}" title="${ET(on ? 'Remove from saved replays' : 'Save this replay')}">${fc.ui.ic('star', on ? 'fill' : '')}</button>`;
function savedHtml() {
    const s = mod('saved-replays');
    if (!s) return fc.ui.empty({ icon: 'star', title: 'Saved replays are turned off', sub: 'Turn on Saved replays in Settings → Plugins.' });
    const here = s.list('', view.rom).length;
    const bar = `<div class="ghBar"><input class="fc-input ghSearch ghSvSearch" placeholder="${ET('Find a player or note…')}" value="${E(sv.q)}">` +
        `<span class="ghSeg"><span class="${sv.all ? '' : 'on'}" data-sv-all="0">${ET('This game')}</span><span class="${sv.all ? 'on' : ''}" data-sv-all="1">${ET('All games')}</span></span></div>`;
    const list = s.list(sv.q, sv.all ? '' : view.rom);
    if (!list.length) {
        if (sv.q.trim()) return bar + `<div class="ghEmpty">${ET('Nothing saved matches “{q}”.', { q: sv.q.trim() })}</div>`;
        return bar + fc.ui.empty({ icon: 'star', title: s.count && !here ? 'Nothing saved in this game yet' : 'No saved replays yet', sub: 'Press the star on a replay here, on a match result card or in Your stats to keep it.' });
    }
    const pl = (n, win, right) => `<span class="pl${right ? ' r' : ''}${win ? ' win' : ''}"><b data-scout="${E(n)}">${E(n)}</b></span>`;
    return bar + `<div class="ghList saved">${list.map(x => {
        const known = x.sa != null && x.sb != null;
        return `<div class="ghRep">${pl(x.a, known && x.sa > x.sb)}<span class="sc">${known ? `${x.sa} – ${x.sb}` : 'vs'}</span>${pl(x.b, known && x.sb > x.sa, true)}` +
            `<span class="meta">${x.ft ? 'FT' + x.ft : ''}</span><span class="when">${x.at ? E(fc.fmt.ago(x.at)) : ''}</span>` +
            fc.ui.btn('Watch', { size: 'sm', icon: 'play', cls: 'ghWatch', attrs: `data-replay="${E(x.u)}"`, title: 'Watch the replay in Fightcade' }) + starHtml(x.q, true) +
            `<div class="ghSub"><button type="button" class="ghNote${x.note ? '' : ' none'}" data-sv-note="${E(x.q)}" title="${ET('Edit the note')}">${fc.ui.ic('note')}<span>${x.note ? E(x.note) : ET('Add a note')}</span></button>${sv.all ? `<span class="g">${E(shortName(x.game) || x.rom)}</span>` : ''}</div></div>`;
    }).join('')}</div>`;
}
// a row's star: the row knows the rest
function keepRow(q) {
    const s = mod('saved-replays');
    if (!s) return;
    const r = rp.filter === 'saved' ? null : rp.rows.find(x => x.quark === q);
    if (!r) { s.remove(q); return; }
    const [a, b] = r.players;
    s.toggle({ replay: r.replay, a: a.name, b: b.name, sa: a.score, sb: b.score, ft: r.ft, at: r.at, game: view.channel });
}
function replaysHtml() {
    const fr = mod('friends');
    const board = fc.api.cachedBoard(view.rom);
    const top = new Set();
    if (board) board.forEach((v, k) => { if (v.pos <= 100) top.add(k); });
    const ctx = { me: fc.app.me(), friends: new Set(fr && fr.list ? fr.list().map(lc) : []), top };
    const rows = filterReplays(rp.rows, rp.filter, ctx);
    const bar = `<div class="ghBar"><span class="ghSeg">${FILTERS.map(([k, l]) => `<span class="${rp.filter === k ? 'on' : ''}" data-filter="${k}">${ET(l)}</span>`).join('')}</span>` +
        `<span class="fc-grow"></span>${siteLink('replays')}</div>`;
    if (rp.filter === 'saved') return bar + savedHtml();
    if (!rp.rows.length && rp.busy) return bar + shimmer(8);
    if (!rp.rows.length && rp.err) return bar + failed(rp.err, 'rp-retry');
    if (!rows.length) return bar + fc.ui.empty({ icon: 'play', title: rp.filter === 'friends' ? 'No replays with your friends here yet' : rp.filter === 'top' ? 'No top-100 players in these replays' : 'No replays yet' });
    const keep = mod('saved-replays');
    const side = (p, win, right) => `<span class="pl${right ? ' r' : ''}${win ? ' win' : ''}">${right ? '' : flag(p.cc)}<b data-scout="${E(p.name)}">${E(p.name)}</b>${right ? flag(p.cc) : ''}</span>`;
    const list = rows.map(r => {
        const [a, b] = r.players;
        if (!a || !b) return '';
        const sc = a.score != null && b.score != null ? `${a.score} – ${b.score}` : 'vs';
        const when = r.live ? `<span class="live">● ${ET('LIVE')}</span>` : r.at ? E(fc.fmt.ago(r.at)) : '';
        const meta = [r.ft ? 'FT' + r.ft : '', r.dur ? Math.round(r.dur / 60) + ' min' : ''].filter(Boolean).join(' · ');
        return `<div class="ghRep">${side(a, r.winner === 0)}<span class="sc">${sc}</span>${side(b, r.winner === 1, true)}` +
            `<span class="meta">${E(meta)}</span><span class="when">${when}</span>` +
            (r.replay ? fc.ui.btn('Watch', { size: 'sm', icon: 'play', cls: 'ghWatch', attrs: `data-replay="${E(r.replay)}"`, title: 'Watch the replay in Fightcade' }) : '<span class="ghWatch none"></span>') +
            (r.replay && keep ? starHtml(r.quark, keep.has(r.quark)) : '<span></span>') + '</div>';
    }).join('');
    return bar + `<div class="ghList">${list}</div>` + (!rp.done ? `<div class="ghMore">${rp.busy ? shimmer(2) : fc.ui.btn('Load more', { kind: 'sec', size: 'sm', act: 'rp-more' })}</div>` : '');
}

function eventsHtml() {
    const ev = mod('events');
    const list = ev && ev.upcoming ? ev.upcoming() : [];
    const here = list.filter(e => e.gameid === view.rom || e.channel === view.channel);
    const rest = list.filter(e => here.indexOf(e) < 0);
    const now = Date.now();
    const card = (e) => {
        const d = new Date(e.date), live = e.date <= now;
        const left = live ? T('started') : T('in {t}', { t: countdown(e.date - now) });
        return `<div class="ghEv${e.why ? ' on' : ''}${live ? ' live' : ''}" data-ev="${E(e.key)}">` +
            `<div class="dt"><b>${E(d.toLocaleDateString(fc.t.locale(), { weekday: 'short' }))}</b><span>${d.getDate()}</span></div>` +
            (e.image ? `<div class="art" style="background-image:url('${E(e.image)}')"></div>` : '<div class="art none"></div>') +
            `<div class="tx"><b>${E(e.name)}</b><span>${E(d.toLocaleTimeString(fc.t.locale(), { hour: '2-digit', minute: '2-digit' }))}${e.region ? ' · ' + E(e.region) : ''}${e.channel && e.channel !== view.channel ? ' · ' + E(shortName(e.channel)) : ''}</span>` +
            `<em>${E(left)}</em></div>` +
            `<span class="bell${e.why ? ' on' : ''}" data-bell="${E(e.key)}" title="${ET(e.why ? 'Reminder on — click to turn it off' : 'Remind me')}">${fc.ui.ic('bell', e.why ? 'fill' : '')}</span>` +
            (e.channel && e.channel !== view.channel ? fc.ui.btn('Open channel', { kind: 'sec', size: 'sm', attrs: `data-open="${E(e.channel)}"` }) : '') +
            (e.link ? fc.ui.btn('Info', { kind: 'ghost', size: 'sm', attrs: `data-info="${E(e.link)}"` }) : '') + '</div>';
    };
    const bar = `<div class="ghBar"><span class="fc-grow"></span>${siteLink('events')}</div>`;
    if (!list.length) return bar + fc.ui.empty({ icon: 'clock', title: 'No upcoming events', sub: 'Fightcade lists tournaments on its home page and in game channels; they show up here.' });
    return bar + (here.length ? `<div class="ghH">${ET('In this game')}</div>${here.map(card).join('')}` : '') +
        (rest.length ? `<div class="ghH">${ET('Everything else')}</div>${rest.slice(0, 30).map(card).join('')}` : '');
}

function countdown(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return m + 'm';
    const h = Math.floor(m / 60);
    if (h < 24) return h + 'h ' + (m % 60) + 'm';
    return Math.round(h / 24) + 'd';
}

function profileHtml() {
    const name = pf.name || fc.app.me() || '';
    const isMe = lc(name) === lc(fc.app.me());
    if (!pf.user && pf.busy) return shimmer(6);
    if (!pf.user && pf.err) return failed(pf.err, 'pf-retry');
    const u = pf.user || {};
    const gi = (u.gameinfo && u.gameinfo[view.rom]) || {};
    const board = fc.api.cachedBoard(view.rom);
    const spot = (board && board.get(lc(name))) || rk.rows.find(r => lc(r.name) === lc(name)) || null;
    const info = fc.app.userInfo(name);
    const cc = lc((u.country && (u.country.iso_code || u.country)) || (info && info.country) || '');
    const sets = isMe ? fc.history.all().filter(s => s.rom === view.rom || s.channel === view.channel) : fc.history.vs(name);
    const rec = fc.data.recordOf(sets);
    const chars = {};
    sets.forEach(s => { const c = isMe ? s.myChar : s.oppChar; if (c) chars[c] = (chars[c] || 0) + 1; });
    const topChars = Object.keys(chars).sort((a, b) => chars[b] - chars[a]).slice(0, 3);
    const pr = isMe ? mod('progress') : null;
    const sum = pr && pr.summary ? pr.summary(view.rom) : null;
    const elo = sum ? sum.ps.filter(p => p.elo).map(p => [p.at, p.elo]) : [];
    const tiles = [
        [gi.rank ? fc.ui.tag(gi.rank, '', 30) : '—', ET('Fightcade rank')],
        [E((gi.num_matches || 0).toLocaleString(fc.t.locale())), ET('matches')],
        [gi.time_played ? E(Math.round(gi.time_played / 3600).toLocaleString(fc.t.locale())) + ' h' : '—', ET('played')],
        [spot ? '#' + spot.pos : '—', ET('leaderboard')],
        [rec.w || rec.l ? E(fc.fmt.wl(rec)) : '—', isMe ? ET('your sets here') : ET('you vs them')]
    ];
    const nt = mod('notes');
    return `<div class="ghProf">
        <div class="hd">${ava(name, 84, u.gravatar || (u.user && u.user.gravatar))}
            <div class="who"><div class="nm">${flag(cc)}${E(name)}</div>
                <div class="sub">${E(shortName(view.channel))}${topChars.length ? ' · ' + E((isMe ? T('you play') : T('plays vs you')) + ' ' + topChars.join(', ')) : ''}</div>
                ${!isMe && nt && nt.chips ? nt.chips(name) : ''}</div>
            <div class="acts">${!isMe ? fc.ui.btn('Challenge', { kind: 'success', size: 'sm', icon: 'sword', act: 'challenge' }) : ''}
                ${fc.ui.btn(isMe ? 'Your stats' : 'Head-to-head', { kind: 'sec', size: 'sm', icon: 'chart', act: 'h2h' })}
                ${!isMe && nt ? fc.ui.btn('Notes', { kind: 'sec', size: 'sm', icon: 'note', act: 'notes' }) : ''}
                ${isMe ? siteLink('profile') : `<span class="ghSite" data-url="${E('https://www.fightcade.com/id/' + encodeURIComponent(name))}">${fc.ui.ic('link')}${ET('Open on fightcade.com')}</span>`}</div></div>
        <div class="tiles">${tiles.map(([v, k]) => `<div class="fc-tile"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('')}</div>
        ${elo.length > 1 ? `<div class="fc-card ghElo"><h4>${ET('Your ELO in this game')}</h4>${fc.ui.chart.line([{ points: elo, color: 'var(--fc-accent)', area: true }], { h: 170, yLabel: (v) => Math.round(v) })}</div>` : ''}
        <div class="ghFind"><input class="fc-input ghWho" placeholder="${ET('Look up another player…')}">${fc.ui.btn('Show', { kind: 'sec', size: 'sm', act: 'who' })}</div>
    </div>`;
}

// every character of the game (the guide's list, else the ones in your sets and notes)
function matchupChars(rom) {
    const mg = mod('matchup-guide'), nt = mod('notes');
    const list = mg && mg.charsOf ? mg.charsOf(rom).slice() : [];
    if (list.length || !nt) return { list, guide: !!list.length };
    const seen = new Map();
    const add = (c) => { const n = nt.canon ? nt.canon(rom, c) : c; if (n && !seen.has(lc(n))) seen.set(lc(n), n); };
    (nt.pickable ? nt.pickable(rom) : []).forEach(add);
    const cfg = nt._config;
    if (cfg && cfg.matchups) Object.keys(cfg.matchups).forEach(k => { const m = cfg.matchups[k]; if (m && nt.gameKey && nt.gameKey(m.rom) === nt.gameKey(rom)) add(m.char); });
    return { list: [...seen.values()].sort((a, b) => a.localeCompare(b)), guide: false };
}
function myChar() {
    const nt = mod('notes');
    if (mu.as != null) return mu.as;
    const m = nt && nt.myMain ? nt.myMain(view.rom) : '';
    return m && nt.canon ? nt.canon(view.rom, m) : m;
}

function matchupsHtml() {
    const mg = mod('matchup-guide'), nt = mod('notes');
    if (!view.rom || !nt) return fc.ui.empty({ icon: 'note', title: 'Open a game channel first', sub: 'The matchups are per game.' });
    const { list, guide } = matchupChars(view.rom);
    const q = lc(mu.q).trim(), shown = q ? list.filter(c => lc(c).indexOf(q) >= 0) : list;
    const me = myChar();
    const asSel = guide ? `<label class="ghAs"><span>${ET('You play')}</span><select class="fc-input ghAsSel">` +
        `<option value=""${me ? '' : ' selected'}>${ET('Not set')}</option>` +
        list.map(c => `<option value="${E(c)}"${lc(c) === lc(me) ? ' selected' : ''}>${E(c)}</option>`).join('') + '</select></label>' : '';
    const bar = `<div class="ghBar"><input class="fc-input ghSearch ghMuSearch" placeholder="${ET('Find a character…')}" value="${E(mu.q)}">${asSel}` +
        `<span class="fc-grow"></span><span class="ghMuHint">${ET('Click a character for the guide and your note')}</span></div>`;
    const tr = mod('trials'), trialFor = (c) => !!(tr && tr.forMatchup && tr.forMatchup(view.rom, c).length);
    const cards = shown.map(c => {
        const note = nt.matchup(view.rom, c), r = nt.matchupRecord(view.rom, c);
        const tip = !note && mg ? mg.tips(view.rom, me, c, 1)[0] : '';
        const rate = r.w + r.l ? r.w / (r.w + r.l) : null;
        return `<div class="ghMu${note ? ' noted' : ''}" data-mu-char="${E(c)}" title="${ET('Matchup notes vs {char}', { char: c })}">` +
            (mg ? mg.faceHtml(view.rom, c, 44) : '') +
            `<div class="tx"><div class="nm"><b>${E(c)}</b>${trialFor(c) ? `<span class="tr" title="${ET('Has a practice trial')}">${fc.ui.ic('target')}</span>` : ''}${r.w || r.l ? `<span class="r ${rate >= 0.5 ? 'good' : 'bad'}">${E(fc.fmt.wl(r))}</span>` : ''}</div>` +
            `<span class="n${note ? '' : ' empty'}">${note ? fc.ui.ic('note') : ''}${E(note ? note.text : tip || T('Add a note'))}</span></div></div>`;
    }).join('');
    // a game the guide doesn't know: type any character to start a note
    const add = !guide && q && !list.some(c => lc(c) === q) ? `<div class="ghEmpty">${fc.ui.btn(T('Add a note for “{char}”', { char: mu.q.trim() }), { kind: 'sec', size: 'sm', icon: 'note', act: 'mu-add' })}</div>` : '';
    if (!list.length && !add) return bar + fc.ui.empty({ icon: 'note', title: 'No characters here yet',
        sub: 'Fightcord has no guide for this game. Type a character’s name above to write a note, or play a set: the characters you meet show up here.' });
    if (!shown.length && !add) return bar + `<div class="ghEmpty">${ET('No character called “{q}”.', { q: mu.q.trim() })}</div>`;
    return bar + (shown.length ? `<div class="ghMuGrid">${cards}</div>` : '') + add;
}

// 4.1: combo trials live in trial-community.js; the hub only gives them a tab
function trialsHtml() {
    const tc = mod('trial-community');
    return tc && tc.hubHtml ? tc.hubHtml(view.rom) : fc.ui.empty({ icon: 'target', title: 'Combo trials are turned off', sub: 'Turn on Community combo trials in Settings → Plugins.' });
}

let shownKey = '';
function render() {
    if (!page) return;
    page.setTitle(shortName(view.channel) || T('Game'));
    page.el.querySelectorAll('.ghTabs [data-tab]').forEach(t => t.classList.toggle('on', t.dataset.tab === view.tab));
    let inner = '';
    try {
        inner = view.tab === 'replays' ? replaysHtml() : view.tab === 'events' ? eventsHtml() : view.tab === 'profile' ? profileHtml() : view.tab === 'matchups' ? matchupsHtml() : view.tab === 'trials' ? trialsHtml() : rankingsHtml();
    } catch (e) {
        fc.log.error('game hub ' + view.tab, e);
        inner = fc.ui.empty({ icon: 'warn', title: 'This tab couldn’t load', sub: e.message });
    }
    // keep typing in the search box when the list redraws
    const s = page.body.querySelector('.ghSearch');
    const had = s && document.activeElement === s ? s.selectionStart : null;
    page.body.innerHTML = `<div class="ghTab ${view.tab}">${inner}</div>`;
    // (3.3) a different tab, or the profile now loaded: rises in, numbers count up
    const key = view.tab + '|' + (view.tab === 'profile' ? (pf.name || '') + (pf.user ? 1 : 0) : '');
    if (key !== shownKey) { shownKey = key; const t = page.body.firstElementChild; fc.ui.enter(t); if (view.tab === 'profile') fc.ui.countUp(t); }
    if (had != null) { const n = page.body.querySelector('.ghSearch'); if (n) { n.focus(); n.setSelectionRange(had, had); } }
}

function showTab(tab) {
    view.tab = tab;
    if (tab === 'rankings' && !rk.rows.length) loadRanks(false);
    if (tab === 'replays' && !rp.rows.length && rp.filter !== 'saved') loadReplays(false);
    if (tab === 'profile') loadProfile(view.who || pf.name || fc.app.me());
    render();
}

/* ------------------------------------------------------------------ actions */

function openUri(u) { try { window.open(u, '_blank'); } catch (e) { /* ignore */ } }

async function jumpToMe() {
    const me = lc(fc.app.me());
    if (!me) return;
    rk.q = '';
    for (let i = 0; i < 5 && !rk.rows.some(r => lc(r.name) === me) && !rk.done; i++) await loadRanks(true);
    render();
    const el = page && page.body.querySelector('.ghRow.me');
    if (el) el.scrollIntoView({ block: 'center' });
    else fc.ui.toast(T('You’re not in the top {n} of this game yet', { n: rk.rows.length }), { icon: 'trophy' });
}

function onClick(e) {
    const t = e.target;
    const tab = t.closest('.ghTabs [data-tab]');
    if (tab) { showTab(tab.dataset.tab); return; }
    if (view.tab === 'trials') { const tc = mod('trial-community'); if (tc && tc.hubClick && tc.hubClick(e, render)) return; }
    const sc = t.closest('[data-scout]');
    if (sc) { const s = mod('scout'); if (s && s.openCard) s.openCard(sc.dataset.scout, sc.getBoundingClientRect(), 'right'); return; }
    const muc = t.closest('[data-mu-char]');
    if (muc) { const nt = mod('notes'); if (nt && nt.editMatchup) nt.editMatchup(view.rom, muc.dataset.muChar, muc.getBoundingClientRect(), myChar()); return; }
    const row = t.closest('.ghRow[data-name]');
    if (row) { view.who = row.dataset.name; showTab('profile'); return; }
    const f = t.closest('[data-filter]');
    if (f) {
        if (rp.filter === f.dataset.filter) return;
        rp.filter = f.dataset.filter;
        if (rp.filter === 'saved') { render(); return; }           // it's all on this PC
        rp.rows = []; rp.done = false; loadReplays(false);
        return;
    }
    const kp = t.closest('[data-keep]');
    if (kp) { keepRow(kp.dataset.keep); return; }
    const sa = t.closest('[data-sv-all]');
    if (sa) { sv.all = sa.dataset.svAll === '1'; render(); return; }
    const sn = t.closest('[data-sv-note]');
    if (sn) { const s = mod('saved-replays'); if (s) s.editNote(sn.dataset.svNote); return; }
    const rpl = t.closest('[data-replay]');
    if (rpl) { openUri(rpl.dataset.replay); return; }
    const site = t.closest('[data-site]');
    if (site) { openUri(view.links[site.dataset.site]); return; }
    const url = t.closest('[data-url]');
    if (url) { openUri(url.dataset.url); return; }
    const bell = t.closest('[data-bell]');
    if (bell) { const ev = mod('events'); if (ev && ev.toggle) { ev.toggle(bell.dataset.bell); render(); } return; }
    const op = t.closest('[data-open]');
    if (op) { const r = fc.app.root(); if (r && r.selectChannel) { close(); try { r.selectChannel(op.dataset.open); } catch (err) { /* ignore */ } } return; }
    const info = t.closest('[data-info]');
    if (info) { if (/^https?:\/\//i.test(info.dataset.info)) openUri(info.dataset.info); return; }
    const a = t.closest('[data-act]');
    const act = a && a.getAttribute('data-act');
    if (!act) return;
    if (act === 'rk-more') loadRanks(true);
    else if (act === 'rk-retry') { rk.rows = []; loadRanks(false); }
    else if (act === 'rp-more') loadReplays(true);
    else if (act === 'rp-retry') { rp.rows = []; loadReplays(false); }
    else if (act === 'pf-retry') { const n = pf.name; pf.name = ''; loadProfile(n); }
    else if (act === 'jumpme') jumpToMe();
    else if (act === 'mu-add') { const nt = mod('notes'); if (nt && nt.editMatchup) nt.editMatchup(view.rom, mu.q.trim(), a.getBoundingClientRect()); }
    else if (act === 'lookup') { view.who = rk.q.trim(); showTab('profile'); }
    else if (act === 'who') { const v = page.body.querySelector('.ghWho').value.trim(); if (v) { view.who = v; pf.name = ''; showTab('profile'); } }
    else if (act === 'challenge') { const ms = mod('match-screens'); if (ms && ms.challenge) ms.challenge(pf.name); }
    else if (act === 'h2h') { const st = mod('stats'); close(); if (st && st.open) st.open(lc(pf.name) === lc(fc.app.me()) ? { game: shortName(view.channel) } : { opp: pf.name }); }
    else if (act === 'notes') { const nt = mod('notes'); if (nt && nt.edit) nt.edit(pf.name, a.getBoundingClientRect()); }
}

function onInput(e) {
    const tc = view.tab === 'trials' ? mod('trial-community') : null;
    if (tc && tc.hubInput && tc.hubInput(e, render)) return;
    if (e.target.classList.contains('ghSvSearch')) { sv.q = e.target.value; render(); }
    else if (e.target.classList.contains('ghMuSearch')) { mu.q = e.target.value; render(); }
    else if (e.target.classList.contains('ghSearch')) { rk.q = e.target.value; render(); }
}
function onChange(e) {
    if (e.target.classList.contains('ghAsSel')) { mu.as = e.target.value; render(); }
}
function onKey(e) {
    e.stopPropagation();                       // Fightcade's chat shortcuts stay out of the page
    if (e.key === 'Enter' && e.target.classList.contains('ghWho')) { const v = e.target.value.trim(); if (v) { view.who = v; pf.name = ''; showTab('profile'); } }
}

// opts: { tab, channel, rom, links, who }
function open(opts) {
    const o = opts || {};
    view.channel = o.channel || view.channel;
    view.rom = o.rom || view.rom;
    view.links = o.links || view.links || {};
    view.who = o.who || '';
    if (o.who) pf.name = '';
    resetFor(view.rom);
    if (!page) {
        shownKey = '';
        page = fc.ui.page('game-hub', {
            title: shortName(view.channel), icon: 'pad', cls: 'ghPage',
            tools: `<span class="ghTabs">${TABS.map(([id, label, icon]) => `<span class="ghTabBtn" data-tab="${id}">${fc.ui.ic(icon)}${ET(label)}</span>`).join('')}</span>`,
            onClose: () => { page = null; }
        });
        page.el.id = 'ghHub';
        page.el.addEventListener('click', onClick);
        page.el.addEventListener('input', onInput);
        page.el.addEventListener('change', onChange);
        page.el.addEventListener('keydown', onKey);
        page.el.addEventListener('mousedown', (e) => e.stopPropagation());
        if (view.rom) {
            const head = page.el.querySelector('.fc-page-h');
            if (head) head.style.setProperty('--gh-art', 'url("' + fc.data.artUrl(view.rom, 'https://web.fightcade.com/') + '")');
        }
    }
    showTab(o.tab || view.tab || 'rankings');
}

function close() { if (page) page.close(); }

/* -------------------------------------------------------------------- style */

const CSS = `
html.gh-on .channelToolbar .channelInfo .ghNative { display: none !important; }
#ghHub .fc-page-h { position: relative; overflow: hidden; }
#ghHub .fc-page-h::before { content: ''; position: absolute; left: 0; top: 0; right: 0; bottom: 0; background: var(--gh-art) center 30% / cover;
    opacity: .16; filter: saturate(1.2); pointer-events: none; image-rendering: pixelated; }
#ghHub .fc-page-h > * { position: relative; }
#ghHub .ghTabs { display: inline-flex; margin-right: 12px; }
#ghHub .ghTabs [data-tab] { white-space: nowrap; }
#ghHub .fc-page-h .t { min-width: 0; }
#ghHub .fc-page-h .t .tt { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#ghHub .ghTabBtn { display: inline-flex; align-items: center; height: 30px; padding: 0 12px; margin-left: 4px; border-radius: 6px; cursor: pointer;
    font: 600 var(--fc-fs-ui)/30px var(--fc-font); color: var(--fc-text); }
#ghHub .ghTabBtn .fc-ic { width: 15px; height: 15px; margin-right: 6px; }
#ghHub .ghTabBtn:hover { background: var(--fc-hover); }
#ghHub .ghTabBtn.on { background: var(--fc-accent); color: var(--fc-on-accent, #fff); }
#ghHub .ghTab { max-width: 980px; margin: 0 auto; }
/* 4.0: the game's art behind a taller header, the tabs as plates (the open one cut, in the accent),
   the top three as skewed plates, rows square */
html.l4 #ghHub .fc-page-h { height: 84px; }
html.l4 #ghHub .fc-page-h::before { opacity: .34; filter: saturate(1.3) brightness(.8); }
html.l4 #ghHub .fc-page-h::after { content: ''; position: absolute; left: 0; top: 0; right: 0; bottom: 0; pointer-events: none;
    background: linear-gradient(90deg, var(--dc-bg3) 0%, rgba(12,15,21,.55) 55%, var(--dc-bg3) 100%); }
html.l4 #ghHub .fc-page-h > * { z-index: 1; }
html.l4 #ghHub .fc-page-h .tt { font-size: 30px; text-shadow: 0 2px 0 rgba(0,0,0,.5); }
html.l4 #ghHub .ghTabBtn { border-radius: 3px; }
html.l4 #ghHub .ghTabBtn.on { border-radius: 0; clip-path: var(--l4-cut-sm); color: var(--dc-on-accent, #14100a); }
html.l4 #ghHub .ghCols { font: 700 12px/1 var(--fc-font); letter-spacing: .01em; text-transform: none; }
html.l4 #ghHub .ghRow { border-radius: 3px; }
html.l4 #ghHub .ghRow .pos { font: 400 18px/1 var(--l4-display); letter-spacing: .02em; }
html.l4 #ghHub .ghRow .pos.top1, html.l4 #ghHub .ghRow .pos.top2, html.l4 #ghHub .ghRow .pos.top3 { border-radius: 0; transform: skewX(-10deg); width: 30px; font: 400 18px/26px var(--l4-display); }
html.l4 #ghHub .ghSeg { border-radius: 4px; }
html.l4 #ghHub .ghSeg span.on { color: var(--dc-on-accent, #14100a); }
#ghHub .ghBar { display: flex; align-items: center; margin-bottom: 12px; }
#ghHub .ghBar > * + * { margin-left: 8px; }
#ghHub .ghSearch { width: 240px; height: 32px; }
#ghHub .ghSite { display: inline-flex; align-items: center; font-size: var(--fc-fs-ui); color: var(--fc-muted); cursor: pointer; }
#ghHub .ghSite:hover { color: var(--fc-text); text-decoration: underline; }
#ghHub .ghSite .fc-ic { width: 13px; height: 13px; margin-right: 5px; }
#ghHub .ghSeg { display: inline-flex; border-radius: var(--fc-r2); overflow: hidden; background: var(--fc-btn); }
#ghHub .ghSeg span { padding: 0 12px; line-height: 30px; font-size: var(--fc-fs-ui); font-weight: 600; cursor: pointer; color: var(--fc-text); }
#ghHub .ghSeg span.on { background: var(--fc-accent); color: var(--fc-on-accent, #fff); }
#ghHub .ghCols, #ghHub .ghRow { display: grid; grid-template-columns: 56px 1fr 70px 100px 90px; align-items: center; }
#ghHub .ghCols { padding: 0 10px 6px; font-size: var(--fc-fs-xs); font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--fc-muted); }
#ghHub .ghRow { min-height: 44px; padding: 0 10px; border-radius: var(--fc-r2); cursor: pointer; }
#ghHub .ghRow:hover { background: var(--fc-hover); }
#ghHub .ghRow .pos { font-weight: 800; font-variant-numeric: tabular-nums; color: var(--fc-muted); }
/* 3.9: the top three get medals */
#ghHub .ghRow .pos.top1, #ghHub .ghRow .pos.top2, #ghHub .ghRow .pos.top3 { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px;
    border-radius: 50%; font-size: var(--fc-fs-ui); color: #1a1407; box-shadow: inset 0 -2px 0 rgba(0,0,0,.22), inset 0 1px 0 rgba(255,255,255,.45); }
#ghHub .ghRow .pos.top1 { background: linear-gradient(160deg, #ffe082, #f0b232 55%, #c98b12); }
#ghHub .ghRow .pos.top2 { background: linear-gradient(160deg, #f1f4f8, #c3cad3 55%, #8e98a5); }
#ghHub .ghRow .pos.top3 { background: linear-gradient(160deg, #f4c193, #d08a4e 55%, #9a5b28); }
#ghHub .ghRow + .ghRow { box-shadow: inset 0 1px 0 var(--fc-tint-1); }
#ghHub .ghRow:hover, #ghHub .ghRow:hover + .ghRow { box-shadow: none; }
#ghHub .ghCols > span:nth-child(n+4), #ghHub .ghRow .num { text-align: right; }
#ghHub .ghRow.me, #ghHub .ghRow.me:hover { background: var(--fc-accent-soft); box-shadow: inset 3px 0 0 var(--fc-accent); }
#ghHub .ghRow .who { position: relative; display: flex; align-items: center; min-width: 0; }
#ghHub .ghRow .who .fc-avatar { margin-right: 10px; }
#ghHub .ghRow .who .fc-flag { margin-right: 6px; }
#ghHub .ghRow .who b, #ghHub .ghRep b { font-weight: 700; color: var(--fc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#ghHub .ghRow .who b:hover, #ghHub .ghRep b:hover { text-decoration: underline; }
#ghHub .ghDot { position: absolute; left: 20px; top: 22px; width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--fc-s1, #2b2d31); }
#ghHub .ghDot.on { background: var(--fc-success); } #ghHub .ghDot.playing { background: var(--fc-danger); }
#ghHub .ghRow .num { font-variant-numeric: tabular-nums; color: var(--fc-text); }
/* 3.13: the podium -- the top three sit a little higher, tinted in their medal's colour with a lit edge */
#ghHub .ghRow .rk .fc-tag { --sz: 22px; }
#ghHub .ghRow.pod { --m: 240,178,50; min-height: 52px; margin: 0 0 4px; background: linear-gradient(90deg, rgba(var(--m),.16), rgba(var(--m),.04) 45%, transparent 80%);
    box-shadow: inset 3px 0 0 rgb(var(--m)), inset 0 1px 0 rgba(var(--m),.25), var(--fc-elev-0); }
#ghHub .ghRow.pod.p2 { --m: 195,202,211; }
#ghHub .ghRow.pod.p3 { --m: 208,138,78; }
#ghHub .ghRow.pod + .ghRow { box-shadow: none; }
#ghHub .ghRow.pod:hover { background: linear-gradient(90deg, rgba(var(--m),.22), rgba(var(--m),.07) 45%, var(--fc-hover) 80%); box-shadow: inset 3px 0 0 rgb(var(--m)), inset 0 1px 0 rgba(var(--m),.25), var(--fc-elev-0); }
#ghHub .ghRow.pod .who b { font-size: var(--fc-fs-lg); }
#ghHub .ghRow.pod .pos { width: 30px; height: 30px; box-shadow: 0 0 12px rgba(var(--m),.45); }
#ghHub .ghRow.pod .rk .fc-tag { --sz: 26px; }
#ghHub .ghRow.pod.me { background: linear-gradient(90deg, rgba(var(--m),.16), var(--fc-accent-soft) 60%); }
#ghHub .ghMore { display: flex; justify-content: center; padding: 14px 0; }
#ghHub .ghEmpty { padding: 18px 10px; color: var(--fc-muted); }
#ghHub .ghEmpty .fc-btn { margin-left: 8px; }
#ghHub .ghRep { display: grid; grid-template-columns: minmax(0, 1fr) 70px minmax(0, 1fr) 110px 90px 92px 36px; align-items: center; min-height: 44px; padding: 0 10px; border-radius: var(--fc-r2); }
#ghHub .ghRep:hover { background: var(--fc-hover); }
#ghHub .ghStar, #ghHub .ghNote { border: 0; background: none; padding: 0; cursor: pointer; color: var(--fc-muted); font: var(--fc-fs-ui)/1.4 var(--fc-font); }
#ghHub .ghStar { justify-self: end; width: 28px; height: 28px; border-radius: var(--fc-r1); font-size: 16px; }
#ghHub .ghStar:hover { color: var(--fc-head); background: var(--fc-tint-2); }
#ghHub .ghStar.on { color: #f0b232; }
#ghHub .ghList.saved .ghRep { padding-top: 6px; padding-bottom: 6px; }
#ghHub .ghSub { grid-column: 1 / -1; display: flex; align-items: center; min-width: 0; }
#ghHub .ghSub .g { flex: none; max-width: 45%; margin-left: auto; padding-left: 16px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--fc-muted); font-size: var(--fc-fs-ui); }
#ghHub .ghNote { display: flex; align-items: center; min-width: 0; min-height: 24px; text-align: left; color: var(--fc-text); }
#ghHub .ghNote.none { color: var(--fc-muted); }
#ghHub .ghNote:hover span { text-decoration: underline; }
#ghHub .ghNote .fc-ic { flex: none; margin-right: 6px; }
#ghHub .ghNote span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#ghHub .ghRep .pl { display: flex; align-items: center; min-width: 0; color: var(--fc-text); }
#ghHub .ghRep .pl.r { justify-content: flex-end; }
#ghHub .ghRep .pl .fc-flag { margin: 0 6px; }
#ghHub .ghRep .pl b { cursor: pointer; font-weight: 600; color: var(--fc-muted); }
#ghHub .ghRep .pl.win b { font-weight: 800; color: var(--fc-head); }
#ghHub .ghRep .sc { text-align: center; font-weight: 800; font-variant-numeric: tabular-nums; }
#ghHub .ghRep .meta, #ghHub .ghRep .when { font-size: var(--fc-fs-ui); color: var(--fc-muted); text-align: right; }
#ghHub .ghRep .live { color: var(--fc-danger); font-weight: 700; }
#ghHub .ghWatch { justify-self: end; }
#ghHub .ghH { margin: 18px 0 8px; font-size: var(--fc-fs-sm); font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--fc-muted); }
#ghHub .ghEv { display: flex; align-items: center; padding: 10px; margin-bottom: 8px; border-radius: 10px; background: var(--fc-s2, rgba(255,255,255,.04)); }
#ghHub .ghEv.on { box-shadow: inset 0 0 0 1px rgba(240,178,50,.45); }
#ghHub .ghEv .dt { flex: none; width: 52px; text-align: center; }
#ghHub .ghEv .dt b { display: block; font-size: var(--fc-fs-xs); text-transform: uppercase; color: var(--fc-warning); }
#ghHub .ghEv .dt span { font-size: var(--fc-fs-2xl); font-weight: 800; color: var(--fc-head); }
#ghHub .ghEv .art { flex: none; width: 96px; height: 54px; margin: 0 12px 0 6px; border-radius: 6px; background: center / cover; background-color: var(--fc-scrim-2); }
#ghHub .ghEv .tx { flex: 1; min-width: 0; }
#ghHub .ghEv .tx b { display: block; font-size: var(--fc-fs-chat); color: var(--fc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#ghHub .ghEv .tx span { display: block; font-size: var(--fc-fs-ui); color: var(--fc-muted); }
#ghHub .ghEv .tx em { font-style: normal; font-size: var(--fc-fs-ui); font-weight: 700; color: var(--fc-warning); }
#ghHub .ghEv.live .tx em { color: var(--fc-danger); }
#ghHub .ghEv .bell { flex: none; width: 32px; height: 32px; margin: 0 8px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
    cursor: pointer; color: var(--fc-muted); background: var(--fc-tint-2); }
#ghHub .ghEv .bell.on { color: #1a1300; background: var(--fc-warning); }
#ghHub .ghEv .fc-btn { margin-left: 6px; }
#ghHub .ghProf .hd { display: flex; align-items: center; padding: 6px 0 16px; }
#ghHub .ghProf .who { flex: 1; min-width: 0; margin-left: 16px; }
#ghHub .ghProf .nm { display: flex; align-items: center; font-size: var(--fc-fs-2xl); font-weight: 800; color: var(--fc-head); }
#ghHub .ghProf .nm .fc-flag { margin-right: 10px; }
#ghHub .ghProf .sub { margin-top: 2px; color: var(--fc-muted); }
#ghHub .ghProf .acts { display: flex; align-items: center; }
#ghHub .ghProf .acts > * { margin-left: 8px; }
#ghHub .ghProf .tiles { display: grid; grid-template-columns: repeat(5, 1fr); grid-gap: 10px; }
#ghHub .ghElo { margin-top: 14px; }
#ghHub .ghFind { display: flex; margin-top: 16px; }
#ghHub .ghFind .ghWho { width: 260px; height: 32px; margin-right: 8px; }
#ghHub .ghWait { display: flex; align-items: center; padding: 10px 14px; margin-bottom: 10px; border-radius: var(--fc-r2); background: rgba(240,178,50,.1); color: var(--fc-warning); font-size: var(--fc-fs-ui); font-weight: 600; }
#ghHub .ghWait .fc-ic { width: 15px; height: 15px; margin-right: 8px; }
#ghHub .ghErr { display: flex; align-items: center; padding: 16px; border-radius: var(--fc-r2); background: rgba(242,63,67,.08); color: var(--fc-text); }
#ghHub .ghErr .fc-ic { color: var(--fc-danger); margin-right: 8px; }
#ghHub .ghErr .fc-btn { margin-left: auto; }
/* 3.15: Matchups -- every character, the guide and your note one click away */
#ghHub .ghAs { display: inline-flex; align-items: center; font-size: var(--fc-fs-ui); color: var(--fc-muted); }
#ghHub .ghAs span { margin-right: 6px; }
#ghHub .ghAsSel { height: 32px; width: auto; min-width: 130px; padding: 0 8px; }
#ghHub .ghMuHint { font-size: var(--fc-fs-ui); color: var(--fc-muted); }
#ghHub .ghMuGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); grid-gap: 8px; }
#ghHub .ghMu { display: flex; align-items: center; min-width: 0; padding: 10px; border-radius: 10px; cursor: pointer;
    background: var(--fc-s2, rgba(255,255,255,.04)); box-shadow: inset 0 0 0 1px var(--fc-tint-1); }
#ghHub .ghMu:hover { background: var(--fc-hover); }
#ghHub .ghMu.noted { box-shadow: inset 3px 0 0 var(--fc-accent), inset 0 0 0 1px var(--fc-tint-1); }
#ghHub .ghMu > .fc-mu-face { margin-right: 10px; }
#ghHub .ghMu .tx { flex: 1; min-width: 0; }
#ghHub .ghMu .nm { display: flex; align-items: baseline; }
#ghHub .ghMu .nm b { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 700; color: var(--fc-head); }
#ghHub .ghMu .nm .r { flex: none; margin-left: 6px; font-size: var(--fc-fs-xs); font-weight: 700; font-variant-numeric: tabular-nums; }
#ghHub .ghMu .nm .tr { flex: none; margin-left: 6px; color: var(--fc-accent); }
#ghHub .ghMu .nm .tr .fc-ic { width: 13px; height: 13px; vertical-align: -2px; }
#ghHub .ghMu .nm .r.good { color: var(--fc-success); } #ghHub .ghMu .nm .r.bad { color: var(--fc-danger); }
#ghHub .ghMu .n { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 2px;
    font-size: var(--fc-fs-ui); line-height: 1.35; color: var(--fc-text); }
#ghHub .ghMu .n.empty { color: var(--fc-muted); }
#ghHub .ghMu .n .fc-ic { width: 12px; height: 12px; margin-right: 4px; vertical-align: -1px; color: var(--fc-accent); }
`;

/* ------------------------------------------------------------------- module */

function start(f) {
    fc = f;
    fc.ui.style('ghStyle', CSS);
    // the channel header (2.13): the hub's icon, and its other tabs in the ⋯ menu
    const hubAt = (tab) => (ctx) => open({ tab, channel: ctx.channel, rom: ctx.rom, links: ctx.links });
    const inGame = (ctx) => !!ctx.rom;
    fc.own(fc.ui.header.icon({ id: 'hub', icon: 'trophy', title: N_('Game hub: rankings, replays, events and profiles'), fn: hubAt('rankings'), show: inGame }));
    fc.own(fc.ui.header.more({ id: 'hub-replays', label: N_('Replays'), icon: 'play', order: 20, fn: hubAt('replays'), show: inGame }));
    fc.own(fc.ui.header.more({ id: 'hub-events', label: N_('Events'), icon: 'clock', order: 21, fn: hubAt('events'), show: inGame }));
    fc.own(fc.ui.header.more({ id: 'hub-profile', label: N_('Profile'), icon: 'user', order: 22, fn: hubAt('profile'), show: inGame }));
    fc.own(fc.ui.header.more({ id: 'hub-matchups', label: N_('Matchups'), icon: 'note', order: 23, fn: hubAt('matchups'), show: inGame }));
    fc.own(fc.ui.header.more({ id: 'hub-trials', label: N_('Combo trials'), icon: 'target', order: 24, fn: hubAt('trials'), show: (ctx) => /^sfiii3/i.test((ctx && ctx.rom) || '') }));
    // a note changed (the editor sits above the page): its card shows it
    fc.on('notes:changed', () => { if (page && view.tab === 'matchups') render(); });
    fc.on('saved-replays:changed', () => { if (page && view.tab === 'replays') render(); });
    fc.on('trials:changed', () => { if (page && view.tab === 'trials') render(); });
    seenStore = fc.config('game-hub', { avatars: {} });
    seen = seenStore.data.avatars || (seenStore.data.avatars = {});
    seenSaved = Date.now();
    fc.tick(() => rememberAvatars(false), 30000, { delay: 5000 });
    const bye = () => rememberAvatars(true);
    window.addEventListener('beforeunload', bye);
    fc.own(() => { window.removeEventListener('beforeunload', bye); bye(); });
    // while something waits out a pause: count down in place (no redraw, the list keeps its scroll)
    fc.tick(() => {
        if (!page) return;
        page.body.querySelectorAll('.ghWait span').forEach(s => { const t = Math.ceil(fc.api.blockedFor() / 1000); s.textContent = t > 0 ? T('Fightcade asked to slow down — loading in {s}s', { s: t }) : T('Loading…'); });
    }, 1000, { whileHidden: true });
    fc.own(() => { fc.ui.style('ghStyle', null); close(); document.documentElement.classList.remove('gh-on'); });
    // Fightcade's own REPLAYS / RANKINGS / EVENTS / PROFILE links next to the channel name: the header's trophy
    // and ⋯ menu open the same things here (2.13), so they step aside (still read for their addresses)
    document.documentElement.classList.add('gh-on');
    fc.watch(() => document.querySelectorAll('.channelToolbar .channelInfo a.link').forEach(a => { if (a.parentElement && !a.parentElement.classList.contains('ghNative')) a.parentElement.classList.add('ghNative'); }), { selector: '.channelToolbar' });
    return api;
}

const api = {
    open: (o) => open(o),
    close: () => close(),
    _view: () => Object.assign({}, view, { ranks: rk.rows.length, replays: rp.rows.length, profile: pf.name })
};

module.exports = { id: 'game-hub', name: 'Game hub', start, noteAvatars, replayRow, filterReplays, searchRanks, rankRow };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
