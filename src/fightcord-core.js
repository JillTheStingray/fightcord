/**
 * Fightcord core
 *
 * The shared plumbing every Fightcord module runs on. The loader (inject/inject.js)
 * loads this file first, then the modules, and starts them in dependency order:
 *
 *   module.exports = { id: 'stats', name: 'Stats', needs: ['history'],
 *                      start(fc) { ... return api; }, stop() { ... } };
 *
 * Plugins in the old shape (module.exports = function (FCADE) {...}) still load,
 * through a compatibility shim, so modules can move over one at a time.
 *
 * What a module gets as `fc` (each module its own copy, so everything it registers
 * is cleaned up if it's switched off or keeps crashing):
 *   fc.app       Fightcade's Vue app: root, me, users, channels, active channel, match state
 *   fc.modules   the module registry (get another module's API, on/off state)
 *   fc.events    one event bus  (on / once / emit)
 *   fc.tick      one shared timer (paused while the window is hidden, unless asked)
 *   fc.watch     one shared MutationObserver (debounced)
 *   fc.config    settings files: load, debounced async save, versions + migration
 *   fc.settings  settings sections and blocks (rendered once, patched on change)
 *   fc.cmd       /chat commands
 *   fc.api       the one Fightcade API client (queue, cache, backoff, timeouts)
 *   fc.hooks     the challenge pipeline and other hooks on Fightcade's methods
 *   fc.history   the match history store (match-history.json)
 *   fc.emu       the running match from the emulator's overlay files (score, characters)
 *   fc.ui        the design system: icons, buttons, toasts, popovers, modals, pages, charts
 *   fc.sound     one AudioContext: chimes, sound effects, ducking under music
 *   fc.fmt / fc.data   formatting and Fightcade data helpers (pure)
 *   fc.log       a ring buffer of what happened, plus an optional debug file
 *
 * Chromium 80 / Electron 8: no flex gap, inset, :has, color-mix, aspect-ratio,
 * accent-color, replaceAll or ||= in here.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const CORE_API = 1;
let DIR = __dirname;
const hasDom = () => typeof document !== 'undefined' && !!document.documentElement;
const now = () => Date.now();

/* ========================================================================== i18n */

// fc.t('Win {n} sets', { n }) -> the text in the chosen language (English when there's none).
// Keyed by the English text itself; {name} placeholders are filled from vars. The dictionaries
// are i18n-pt.js / i18n-es.js next to the modules ({ strings: { 'English': '...' } }), and
// tools/i18n-check.js keeps them complete. Text defined before a module starts is marked with
// N_('...') (it stays English there) and translated with fc.t() where it's shown.
const LANGS = { en: { name: 'English', locale: 'en-US' }, pt: { name: 'Português (Brasil)', locale: 'pt-BR' }, es: { name: 'Español', locale: 'es' } };
const i18n = { lang: 'en', dicts: {} };
function tr(text, vars) {
    const src = String(text == null ? '' : text);
    const d = i18n.dicts[i18n.lang];
    let s = (d && d[src]) || src;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
    return s;
}
tr.lang = () => i18n.lang;
tr.locale = () => LANGS[i18n.lang].locale;
tr.langs = LANGS;
tr.add = (lang, strings) => { if (LANGS[lang] && strings) i18n.dicts[lang] = Object.assign(i18n.dicts[lang] || {}, strings); };
// fc.t.plural(n, '{n} set', '{n} sets')
tr.plural = (n, one, many, vars) => tr(n === 1 ? one : many, Object.assign({ n }, vars));
const N_ = (s) => s;
// 'auto' follows the Windows / browser language
function pickLang(setting) {
    if (setting && setting !== 'auto' && LANGS[setting]) return setting;
    const nav = (typeof navigator !== 'undefined' && navigator.language) || '';
    return /^pt/i.test(nav) ? 'pt' : /^es/i.test(nav) ? 'es' : 'en';
}
function setLang(lang) {
    i18n.lang = LANGS[lang] ? lang : 'en';
    if (i18n.lang === 'en' || i18n.dicts[i18n.lang]) return;
    try { const m = require(path.join(DIR, 'i18n-' + i18n.lang + '.js')); tr.add(i18n.lang, m.strings || m); }
    catch (e) { /* no dictionary here (the harness adds it with fc.t.add) */ }
}

/* =========================================================================== fmt */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const fmt = {
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]),

    // "LongPlayerName1234" -> "LongPlayerNa…"
    short(s, max) {
        const t = String(s == null ? '' : s);
        const n = max || 14;
        return t.length > n ? t.slice(0, n - 1) + '…' : t;
    },

    // 'just now', '5m ago', '3h ago', 'yesterday', '4d ago', '2026-03-01'
    ago(ts, at) {
        const t = typeof ts === 'number' ? ts : ts instanceof Date ? ts.getTime() : Date.parse(ts);
        if (!t || isNaN(t)) return '';
        const s = Math.max(0, Math.round(((at || now()) - t) / 1000));
        if (s < 45) return tr('just now');
        if (s < 3600) return tr('{n}m ago', { n: Math.max(1, Math.round(s / 60)) });
        if (s < 86400) return tr('{n}h ago', { n: Math.round(s / 3600) });
        const d = Math.floor(s / 86400);
        if (d === 1) return tr('yesterday');
        if (d < 30) return tr('{n}d ago', { n: d });
        return new Date(t).toISOString().slice(0, 10);
    },

    // 3_900_000 -> '1h 05m', 720_000 -> '12m', 9_000 -> '9s'
    duration(ms) {
        const s = Math.max(0, Math.round((ms || 0) / 1000));
        if (s < 60) return s + 's';
        const m = Math.floor(s / 60);
        if (m < 60) return m + 'm';
        return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
    },

    // 75_000 -> '1:15', 3_725_000 -> '1:02:05'
    clock(ms) {
        const s = Math.max(0, Math.floor((ms || 0) / 1000));
        const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
        return h ? h + ':' + String(m).padStart(2, '0') + ':' + ss : m + ':' + ss;
    },

    // 'today', 'yesterday', '12d ago', '2026-03-01'
    day(d) {
        const t = d instanceof Date ? d.getTime() : typeof d === 'number' ? d : Date.parse(d);
        if (!t || isNaN(t)) return '';
        const days = Math.floor((now() - t) / 86400000);
        if (days <= 0) return tr('today');
        if (days === 1) return tr('yesterday');
        if (days < 30) return tr('{n}d ago', { n: days });
        return new Date(t).toISOString().slice(0, 10);
    },
    // "42 ms · Wi-Fi" from fc.app.userInfo() (Fightcade's own numbers)
    conn(info) {
        if (!info) return '';
        const bits = [];
        if (typeof info.ping === 'number' && info.ping > 0) bits.push(info.ping + ' ms');
        if (info.proxy) bits.push('VPN'); else if (info.wlan) bits.push('Wi-Fi');
        return bits.join(' · ');
    },
    // the same as HTML, Wi-Fi / VPN in red (3.10: muted grey on some themes didn't read, and it's a warning)
    connHtml(info) {
        return fmt.esc(fmt.conn(info)).replace(/\b(Wi-Fi|VPN)$/, '<b class="fc-badnet">$1</b>');
    },
    pct: (x, digits) => (isFinite(x) ? (x * 100).toFixed(digits || 0) : '0') + '%',
    num: (n) => (+n || 0).toLocaleString(tr.locale()),
    plural: (n, one, many) => n + ' ' + tr(n === 1 ? one : (many || one + 's')),
    wl: (r) => r.w + '–' + r.l + (r.d ? '–' + r.d : '')
};

/* ========================================================================== data */

const RANKS = ['', 'E', 'D', 'C', 'B', 'A', 'S'];            // Fightcade's rank numbers 1-6
// Fightcade's rank colours (from its badges, static/ranks/rank1-6.png), a little lighter for text on dark
const RANK_COLOR = { S: '#ef5a86', A: '#b968cc', B: '#22b8e6', C: '#f3c84a', D: '#c4c3c1', E: '#d08a4e' };
const PALETTE = ['#5865f2', '#3ba55c', '#faa61a', '#ed4245', '#eb459e', '#1abc9c', '#9b59b6', '#e67e22'];
// Rank letters stand for 300-point ELO bands (S is open-ended; 2300 caps the estimate).
const ELO_BANDS = { 1: [400, 700], 2: [700, 1000], 3: [1000, 1300], 4: [1300, 1600], 5: [1600, 1900], 6: [1900, 2300] };
const FC_ORIGIN = 'https://web.fightcade.com/';
let avatarHook = null, lookHook = null;                 // 3.7: profile-looks.js

const data = {
    RANKS, RANK_COLOR, PALETTE, ELO_BANDS, FC_ORIGIN,

    // the emulator writes quarks as "1791217087358-7474.0"; Fightcade's are "1791217087358-7474"
    quarkKey: (q) => String(q || '').trim().replace(/\.\d+$/, ''),
    // the emulator's match files ({ name: text | null }) -> { quark, rom, p1, p2 } or null
    parseEmu(raw) {
        const v = (k) => String((raw && raw[k]) || '').replace(/^\uFEFF/, '').trim();
        const quark = data.quarkKey(v('gamequark'));
        if (!quark) return null;
        const p = (n) => {
            const sc = v(n + 'score');
            return { name: v(n + 'name'), rank: data.rankLetter(v(n + 'rank')), score: /^\d+$/.test(sc) ? +sc : null,
                char: v(n + 'character'), cc: v(n + 'country').toLowerCase() };
        };
        return { quark, rom: v('game'), p1: p('p1'), p2: p('p2') };
    },
    emuSides(m, me) {
        const k = String(me || '').toLowerCase();
        if (!m || !k) return null;
        if (m.p1.name.toLowerCase() === k) return { mine: m.p1, theirs: m.p2 };
        if (m.p2.name.toLowerCase() === k) return { mine: m.p2, theirs: m.p1 };
        return null;
    },
    // the character someone played most in a set ({ Akuma: 3 }), else the last one seen
    mainChar(counts, last) {
        let best = '', n = 0;
        Object.keys(counts || {}).forEach(c => { if (counts[c] > n) { best = c; n = counts[c]; } });
        return best || last || '';
    },

    // 5 -> 'A', 'a' -> 'A', 0 / junk -> ''
    rankLetter(r) {
        if (typeof r === 'number') return RANKS[r] || '';
        const s = String(r || '').toUpperCase();
        return RANKS.indexOf(s) > 0 ? s : '';
    },
    rankNum(r) { return typeof r === 'number' ? (RANKS[r] ? r : 0) : Math.max(0, RANKS.indexOf(String(r || '').toUpperCase())); },
    // how far an ELO is through its rank's band: { frac 0..1, next: the rank after (null at S) } or null
    rankProgress(rank, elo) {
        const r = data.rankNum(rank), b = ELO_BANDS[r];
        if (!b || typeof elo !== 'number' || !(elo > 0)) return null;
        return { frac: Math.max(0, Math.min(1, (elo - b[0]) / (b[1] - b[0]))), next: r < 6 ? r + 1 : null };
    },
    // the rank an ELO falls in (1-6), by the bands
    rankOfElo(elo) {
        if (typeof elo !== 'number' || !(elo > 0)) return 0;
        for (let r = 6; r >= 1; r--) if (elo >= ELO_BANDS[r][0]) return r;
        return 1;
    },
    rankColor(r) { return RANK_COLOR[data.rankLetter(r)] || '#9aa4b2'; },
    // Fightcade's own pictures (rank badges, flags): same-origin inside Fightcade, its website elsewhere
    // (window.__fcStatic points the harness at local copies)
    staticUrl(p) {
        const base = (typeof window !== 'undefined' && window.__fcStatic) ||
            (typeof location !== 'undefined' && /fightcade\.com$/.test(location.hostname) ? location.origin + '/static/' : FC_ORIGIN + 'static/');
        return base + p;
    },
    // Fightcade's rank badge: rank0.png = unknown, rank1-6 = E-S
    rankImg(r) { return data.staticUrl('ranks/rank' + data.rankNum(r) + '.png'); },

    // 3.7: fn(name) -> a picture URL or '' (profile-looks.js); null takes it away
    setAvatarHook(fn) { avatarHook = typeof fn === 'function' ? fn : null; },
    // 3.7: fn(name, what) -> what a card shows of their looks ('pn': pronouns)
    setLookHook(fn) { lookHook = typeof fn === 'function' ? fn : null; },

    // the same name always gets the same colour
    hashColor(name, palette) {
        const p = palette || PALETTE;
        let h = 0;
        for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
        return p[h % p.length];
    },

    avatarUrl(name, gravatar, size, plain) {
        // 3.7: the avatar a Fightcord player picked (profile-looks.js), for everyone with Fightcord (plain: Fightcade's)
        const own = avatarHook && name && !plain ? avatarHook(name) : '';
        if (own) return own;
        const s = size || 64;
        return gravatar
            ? 'https://www.gravatar.com/avatar/' + encodeURIComponent(gravatar) + '?s=' + s + '&d=retro&r=g'
            : 'https://www.gravatar.com/avatar/' + encodeURIComponent(name || '?') + '?s=' + s + '&d=retro&f=y';
    },

    // game art; FC1 roms ('fc1_sfiii3') share the FC2 picture
    artUrl(rom, origin) {
        const o = origin || (typeof location !== 'undefined' && /fightcade\.com$/.test(location.hostname) ? location.origin + '/' : FC_ORIGIN);
        return o.replace(/\/?$/, '/') + 'static/previews/' + encodeURIComponent(String(rom || '').replace(/^fc1_/, '')) + '.png';
    },

    // Blossom picture servers (3.4), the quickest first. A file there is named by its SHA-256, so any
    // server that has it can serve it: uploads go to the first that takes them (and a copy to the next)
    BLOSSOM: ['blossom.primal.net', 'nostr.download', 'cdn.nostrcheck.me', 'blossom.yakihonne.com', 'blossom.band'],
    // a Blossom link -> { hash, ext, host }, or null
    blossomOf(url) {
        let u;
        try { u = new URL(String(url || '')); } catch (e) { return null; }
        const m = /^\/([0-9a-f]{64})(\.[a-z0-9]{2,5})?$/.exec(u.pathname);
        if (u.protocol !== 'https:' || !m || !data.BLOSSOM.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) return null;
        return { hash: m[1], ext: m[2] || '', host: u.hostname };
    },
    // the same file on the other servers (where a copy may be), in order
    blossomAlts(url) {
        const b = data.blossomOf(url);
        return b ? data.BLOSSOM.filter(h => b.host !== h && !b.host.endsWith('.' + h)).map(h => 'https://' + h + '/' + b.hash + b.ext) : [];
    },

    // spectate a running match in Fightcade
    watchUrl(m) {
        return m && m.emu && m.rom && m.quark && m.port != null
            ? 'fcade://stream/' + m.emu + '/' + m.rom + '/' + m.quark + '.2,' + m.port : '';
    },
    replayUrl(emu, rom, quark) {
        return emu && rom && quark ? 'https://replay.fightcade.com/' + emu + '/' + rom + '/' + quark : '';
    },

    // the API wraps payloads differently per request, so dig
    pickUser: (j) => (j && (j.user || (j.results && (j.results.user || (j.results.results && j.results.results[0]))))) || null,
    pickRows(j) {
        const r = j && ((j.results && j.results.results) || j.results || j.quarks);
        return Array.isArray(r) ? r : [];
    },
    quarkDate(row) {
        const d = row && (row.date != null ? row.date : row.created != null ? row.created : row.time != null ? row.time : row.timestamp);
        if (d == null) return null;
        const ms = typeof d === 'number' ? (d < 1e12 ? d * 1000 : d) : Date.parse(d);
        return isNaN(ms) ? null : new Date(ms);
    },

    // A real ELO when Fightcade gives one, else an estimate: the rank band, placed by where
    // the player sits among same-letter players on the leaderboard (ELO order).
    // board: Map(lowercased name -> {name, pos, rank}) -> { elo, est } or null
    eloFor(name, rank, board, realElo) {
        if (typeof realElo === 'number' && realElo > 0) return { elo: Math.round(realElo), est: false };
        const key = String(name || '').toLowerCase();
        const row = board && board.get(key);
        const r = +(rank || (row && row.rank) || 0);
        const band = ELO_BANDS[r];
        if (!band) return null;
        if (!row || !board) return { elo: Math.round((band[0] + band[1]) / 2), est: true };
        const same = [...board.values()].filter(x => +x.rank === r).sort((a, b) => a.pos - b.pos);
        const i = same.findIndex(x => x.name.toLowerCase() === key);
        const f = same.length > 1 && i >= 0 ? i / (same.length - 1) : 0.5;      // 0 = top of the band
        return { elo: Math.round(band[1] - f * (band[1] - band[0])), est: true };
    },
    fmtElo: (e) => e ? (e.est ? '~' : '') + fmt.num(e.elo) : '',

    // chance to win one game (ELO expected score) and a first-to-n set built from it
    winOdds(myElo, oppElo, ft) {
        const p = 1 / (1 + Math.pow(10, (oppElo - myElo) / 400));
        const n = Math.max(1, +ft || 3);
        let set = 0, c = 1;                                  // c = C(n-1+k, k)
        for (let k = 0; k < n; k++) {
            if (k > 0) c = c * (n - 1 + k) / k;
            set += c * Math.pow(p, n) * Math.pow(1 - p, k);
        }
        return { game: p, set, ft: n };
    },

    // A session runs from 5 AM to 5 AM (a late night stays one session); clearedAt starts a fresh one.
    sessionStart(at, clearedAt) {
        const d = new Date(at || now());
        const five = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 5, 0, 0, 0).getTime();
        return Math.max(d.getHours() < 5 ? five - 86400000 : five, +clearedAt || 0);
    },
    recordOf(sets) {
        const r = { w: 0, l: 0, d: 0, unknown: 0, played: (sets || []).length };
        (sets || []).forEach(s => { if (s.result === 'won') r.w++; else if (s.result === 'lost') r.l++; else if (s.result === 'draw') r.d++; else r.unknown++; });
        return r;
    },
    // current run of wins or losses over KNOWN results (unknowns skipped, a draw ends it)
    streakOf(sets) {
        let kind = null, n = 0;
        for (let i = (sets || []).length - 1; i >= 0; i--) {
            const r = sets[i].result;
            if (!r) continue;
            if (r === 'draw') break;
            if (!kind) kind = r;
            if (r !== kind) break;
            n++;
        }
        return { kind, n };
    },
    winRate: (r) => (r.w + r.l) ? r.w / (r.w + r.l) : 0
};

/* =========================================================================== log */

const RING = [];
const RING_MAX = 600;
let debugFile = false;
const logQueue = [];
let logBusy = false;

function flushLogFile() {
    if (logBusy || !logQueue.length) return;
    logBusy = true;
    const file = path.join(DIR, 'fightcord-debug.log');
    const text = logQueue.splice(0).join('');
    fs.stat(file, (err, st) => {
        const write = () => fs.appendFile(file, text, () => { logBusy = false; flushLogFile(); });
        if (!err && st.size > 400000) fs.writeFile(file, '', write);
        else write();
    });
}

function toText(x) {
    if (x instanceof Error) return x.stack || x.message;
    if (typeof x === 'string') return x;
    try { return JSON.stringify(x); } catch (e) { return String(x); }
}

function logPush(level, scope, args) {
    const text = args.map(toText).join(' ');
    RING.push({ at: now(), level, scope, text: text.length > 2000 ? text.slice(0, 2000) + '…' : text });
    if (RING.length > RING_MAX) RING.splice(0, RING.length - RING_MAX);
    const c = typeof console !== 'undefined' ? console : null;
    if (c) (level === 'error' ? c.error : level === 'warn' ? c.warn : c.log).call(c, '[' + scope + ']', ...args);
    if (debugFile) {
        logQueue.push(new Date().toISOString() + ' ' + level.toUpperCase() + ' [' + scope + '] ' + text + '\n');
        flushLogFile();
    }
}

function makeLog(scope) {
    const f = (...a) => logPush('info', scope, a);
    f.warn = (...a) => logPush('warn', scope, a);
    f.error = (...a) => logPush('error', scope, a);
    f.entries = (filter) => RING.filter(e => !filter || e.scope === filter || e.level === filter).slice();
    return f;
}
const LOG = makeLog('Fightcord');

/* ===================================================== owners + error boundaries */

// Everything a module registers is tagged with its owner record, so it can be undone.
// The core's own things belong to CORE (never switched off).
function makeOwner(id, name) {
    return { id, name: name || id, dead: false, errors: [], disposers: [], core: id === 'core' };
}
const CORE = makeOwner('core', 'Fightcord core');

function own(owner, dispose) {
    (owner || CORE).disposers.push(dispose);
    return dispose;
}

function disposeAll(owner) {
    const list = owner.disposers.splice(0);
    list.reverse().forEach(d => { try { d(); } catch (e) { /* already gone */ } });
}

// 10 errors inside a minute switches a module off (for this session)
function fault(owner, e, where) {
    const o = owner || CORE;
    logPush('error', o.name, [(where ? where + ': ' : '') + toText(e)]);
    if (o.core || o.dead) return;
    const t = now();
    o.errors.push(t);
    while (o.errors.length && t - o.errors[0] > 60000) o.errors.shift();
    if (o.errors.length >= 10 && moduleCrash) moduleCrash(o, e);
}
let moduleCrash = null;       // set by the module registry below

function guard(owner, fn, where) {
    return function () {
        if (owner && owner.dead) return undefined;
        try { return fn.apply(this, arguments); } catch (e) { fault(owner, e, where); return undefined; }
    };
}

/* ======================================================================== events */

const listeners = new Map();        // name -> [{ fn, owner }]

function eventsFor(owner) {
    const on = (name, fn) => {
        const rec = { fn: guard(owner, fn, 'event ' + name), owner };
        if (!listeners.has(name)) listeners.set(name, []);
        listeners.get(name).push(rec);
        return own(owner, () => {
            const l = listeners.get(name);
            const i = l ? l.indexOf(rec) : -1;
            if (i >= 0) l.splice(i, 1);
        });
    };
    return {
        on,
        once(name, fn) { const off = on(name, (p) => { off(); fn(p); }); return off; },
        emit
    };
}

function emit(name, payload) {
    const l = listeners.get(name);
    if (!l || !l.length) return 0;
    l.slice().forEach(r => r.fn(payload));
    return l.length;
}

/* ========================================================================== tick */

// One base timer for every periodic job. A job runs at most every `ms`, never while the
// window is hidden (unless whileHidden), never while you're in a match (if pauseInMatch).
const tasks = new Set();
let tickBase = 0;
let tickRuns = 0;

function runTasks() {
    if (!tasks.size) { clearInterval(tickBase); tickBase = 0; return; }
    const t = now();
    const hidden = hasDom() && document.hidden;
    let match = null;
    tasks.forEach(job => {
        if (t < job.due || job.owner.dead) return;
        if (hidden && !job.whileHidden) return;
        if (job.pauseInMatch) {
            if (match === null) match = app.inMatch();
            if (match) return;
        }
        job.due = t + job.ms;
        tickRuns++;
        job.fn();
    });
}

function tickFor(owner) {
    return function tick(fn, ms, opts) {
        const o = opts || {};
        const job = {
            fn: guard(owner, fn, 'timer'), ms: Math.max(100, +ms || 1000), owner,
            due: now() + (o.delay != null ? o.delay : (+ms || 1000)),
            whileHidden: !!o.whileHidden, pauseInMatch: !!o.pauseInMatch
        };
        tasks.add(job);
        if (!tickBase) tickBase = setInterval(runTasks, 100);
        return own(owner, () => tasks.delete(job));
    };
}

/* ========================================================================= watch */

// One MutationObserver on <body>, debounced: watchers run ~120 ms after the page changed
// (and once when added). opts.selector: only while that element exists. opts.sync: run
// right away, before the browser paints (for restyling something the moment it appears --
// keep those cheap). Watchers must be idempotent: "add X if it's missing".
const watchers = new Set();
let mo = null, moTimer = 0, moRuns = 0;

function flushWatchers(sync) {
    if (!sync) { moTimer = 0; moRuns++; }
    watchers.forEach(w => {
        if (w.owner.dead || !!w.sync !== !!sync) return;
        if (w.selector && !document.querySelector(w.selector)) return;
        w.fn();
    });
}
let syncWatchers = 0;

// 4.3: a part of ours that redraws itself many times a second while you move through it (.fc-quiet: the game
// library) isn't news for anyone: watchers hear about it once, after it has been still for a moment
const QUIET_MS = 400;
let quietTimer = 0;
const quietChange = (r) => !!(r.target && r.target.closest && r.target.closest('.fc-quiet'));

function ensureObserver() {
    if (mo || !hasDom() || !document.body) return;
    mo = new MutationObserver((recs) => {
        if (recs && recs.length && recs.every(quietChange)) {
            clearTimeout(quietTimer);
            quietTimer = setTimeout(() => { if (!moTimer) flushWatchers(); }, QUIET_MS);
            return;
        }
        if (syncWatchers) flushWatchers(true);
        if (!moTimer) moTimer = setTimeout(flushWatchers, 120);
    });
    mo.observe(document.body, { childList: true, subtree: true });
}

function watchFor(owner) {
    return function watch(fn, opts) {
        const w = { fn: guard(owner, fn, 'watcher'), selector: (opts && opts.selector) || '', sync: !!(opts && opts.sync), owner };
        watchers.add(w);
        if (w.sync) syncWatchers++;
        ensureObserver();
        if (!mo && hasDom()) {            // no <body> yet
            const retry = setInterval(() => { ensureObserver(); if (mo) clearInterval(retry); }, 200);
        }
        setTimeout(() => { if (watchers.has(w) && (!w.selector || (hasDom() && document.querySelector(w.selector)))) w.fn(); }, 0);
        return own(owner, () => { if (watchers.delete(w) && w.sync) syncWatchers--; });
    };
}

/* ======================================================================== config */

// fc.config(id, defaults, { file, version, migrate(data, fromVersion) })
//   -> { data, save(), saveNow(), set(k, v), patch(obj), reset(), on(fn), file }
// Files live next to the plugins as <id>-config.json (the names the old plugins used).
// Saving is debounced and async (temp file + rename); pending saves are flushed on unload.
const stores = new Map();           // id -> store

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

// 4.2: the files that hold your things (settings, match / rank / feed history).
// Reading: a missing file is a fresh start, but one that is there and broken (Fightcade died in the
// middle of a save) is set aside as <name>.bad.json, never saved over; one that can't be opened at all
// (a virus scanner, OneDrive) is left alone for this session.
const unread = new Set();           // files we couldn't open: not written until the next start
const badName = (file) => file.replace(/\.json$/, '') + '.bad.json';
function readKept(file, fallback) {
    let text = null;
    for (let i = 0; i < 3 && text === null; i++) {
        try { text = fs.readFileSync(file, 'utf8'); }
        catch (e) {
            if (e.code === 'ENOENT') { unread.delete(file); return fallback; }
            if (i === 2) { unread.add(file); LOG.warn('could not open', file, e.message); return fallback; }
        }
    }
    unread.delete(file);
    try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch (e) {
        LOG.warn('damaged file set aside', file, e.message);
        try { fs.renameSync(file, badName(file)); }
        catch (e2) { try { fs.copyFileSync(file, badName(file)); } catch (e3) { unread.add(file); } }
        return fallback;
    }
}

// Writing: into a temp file, flushed to the disk, then renamed over the old one, so a crash leaves
// either the old file or the new one. One write per file at a time; the newest text waits its turn.
const writing = new Map();          // file -> { next: { text, cbs } | null, dead }
function writeKept(file, text, cb) {
    if (unread.has(file)) { if (cb) cb(new Error('not opened')); return; }
    const w = writing.get(file);
    if (w) {
        if (!w.next) w.next = { text, cbs: [] };
        w.next.text = text;
        if (cb) w.next.cbs.push(cb);
        return;
    }
    const me = { next: null, dead: false };
    writing.set(file, me);
    const tmp = file + '.tmp';
    const done = (err) => {
        if (writing.get(file) === me) writing.delete(file);
        if (cb) cb(err || null);
        if (me.next) { const n = me.next; me.next = null; writeKept(file, n.text, (e) => n.cbs.forEach(f => f(e))); }
    };
    const direct = () => (me.dead ? done() : fs.writeFile(file, text, (e) => { fs.unlink(tmp, () => {}); done(e); }));
    fs.open(tmp, 'w', (err, fd) => {
        if (err) { direct(); return; }
        fs.writeFile(fd, text, (e1) => fs.fsync(fd, () => fs.close(fd, () => {
            if (me.dead) { fs.unlink(tmp, () => done()); return; }          // saved by writeKeptSync meanwhile
            if (e1) { fs.unlink(tmp, () => done(e1)); return; }              // (a full disk: the old file stays)
            // a virus scanner holding the file open: write it directly instead
            fs.rename(tmp, file, (e2) => (e2 ? direct() : done()));
        })));
    });
}
function writeKeptSync(file, text) {
    if (unread.has(file)) return false;
    const w = writing.get(file);
    if (w) { w.dead = true; w.next = null; }
    const tmp = file + '.now.tmp';
    try {
        const fd = fs.openSync(tmp, 'w');
        try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    } catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* none */ } LOG.warn('save failed', file, e.message); return false; }
    try { fs.renameSync(tmp, file); return true; }
    catch (e) {
        try { fs.writeFileSync(file, text); fs.unlinkSync(tmp); return true; } catch (e2) { LOG.warn('save failed', file, e2.message); return false; }
    }
}
const writeJsonAsync = (file, value, cb) => writeKept(file, JSON.stringify(value, null, 2), cb);

const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);

function mergeDefaults(defaults, saved) {
    const out = Object.assign({}, defaults);
    if (!isPlain(saved)) return out;
    Object.keys(saved).forEach(k => {
        out[k] = isPlain(defaults[k]) && isPlain(saved[k]) ? Object.assign({}, defaults[k], saved[k]) : saved[k];
    });
    return out;
}

function configFor(owner) {
    return function config(id, defaults, opts) {
        if (stores.has(id)) return stores.get(id);
        const o = opts || {};
        const file = path.join(o.dir || DIR, o.file || (id + '-config.json'));
        const defs = defaults || {};
        let saved = readKept(file, null);
        const version = o.version || 0;
        if (saved && version && (+saved._v || 0) < version && typeof o.migrate === 'function') {
            try { saved = o.migrate(saved, +saved._v || 0) || saved; } catch (e) { fault(owner, e, 'config migrate ' + id); }
        }
        const store = {
            id, file,
            data: mergeDefaults(defs, saved),
            _timer: 0, _subs: [],
            save() {
                clearTimeout(store._timer);
                store._timer = setTimeout(() => { store._timer = 0; store.saveNow(); }, 400);
                notify();
            },
            saveNow(sync) {
                clearTimeout(store._timer);
                store._timer = 0;
                if (version) store.data._v = version;
                if (sync) writeKeptSync(file, JSON.stringify(store.data, null, 2));
                else writeJsonAsync(file, store.data);
            },
            set(k, v) { store.data[k] = v; store.save(); },
            defaults() { return JSON.parse(JSON.stringify(defs)); },
            patch(obj) { Object.assign(store.data, obj || {}); store.save(); },
            reset() {
                Object.keys(store.data).forEach(k => { delete store.data[k]; });
                Object.assign(store.data, JSON.parse(JSON.stringify(defs)));
                store.save();
            },
            reload() {
                const fresh = readKept(file, null);
                Object.keys(store.data).forEach(k => { delete store.data[k]; });
                Object.assign(store.data, mergeDefaults(defs, fresh));
                notify();
            },
            on(fn) {
                const g = guard(owner, fn, 'config ' + id);
                store._subs.push(g);
                return own(owner, () => { const i = store._subs.indexOf(g); if (i >= 0) store._subs.splice(i, 1); });
            }
        };
        function notify() { store._subs.slice().forEach(f => f(store.data)); }
        stores.set(id, store);
        return store;
    };
}

function flushStores() {
    stores.forEach(s => { if (s._timer) s.saveNow(true); });
    if (historyTimer) saveHistoryNow(true);
}

// every settings file Fightcord has (registered or not), for backup / restore
// 4.2: with history = also your match, rank and feed history (the backups; never a shared setup code)
const HISTORY_FILES = ['match-history.json', 'rank-history.json', 'feed-history.json'];
function exportAll(history) {
    flushStores();
    const out = { fightcord: CORE_API, at: new Date().toISOString(), files: {} };
    let names = [];
    try { names = fs.readdirSync(DIR).filter(f => /-config\.json$/.test(f) || (history && HISTORY_FILES.includes(f))); } catch (e) { /* none */ }
    names.forEach(f => { const v = readJson(path.join(DIR, f), null); if (v) out.files[f] = v; });
    return out;
}

function importAll(backup) {
    if (!backup || !isPlain(backup.files)) throw new Error('not a Fightcord settings backup');
    let n = 0;
    Object.keys(backup.files).forEach(f => {
        const hist = HISTORY_FILES.includes(f);
        if (!hist && !/^[a-z0-9_.-]+-config\.json$/i.test(f)) return;          // only our own files
        if (!backup.files[f] || typeof backup.files[f] !== 'object') return;
        unread.delete(path.join(DIR, f));
        if (writeKeptSync(path.join(DIR, f), hist ? JSON.stringify(backup.files[f]) : JSON.stringify(backup.files[f], null, 2))) n++;
        if (f === 'match-history.json') { clearTimeout(historyTimer); historyTimer = 0; historyCache = null; historyMtime = 0; }
        stores.forEach(s => { if (path.basename(s.file) === f) s.reload(); });
    });
    emit('config:restored', { files: n });
    return n;
}

// 4.2: a restore waits for the next start. Done while Fightcade runs, everything still in memory would be
// saved right over it. undo: where to keep how things were (the full path of a new file).
const RESTORE_FILE = 'fightcord-restore.json';
function queueRestore(backup, undo) {
    if (!backup || !isPlain(backup.files) || !Object.keys(backup.files).some(f => /-config\.json$/.test(f) || HISTORY_FILES.includes(f))) throw new Error('not a Fightcord settings backup');
    if (!writeKeptSync(path.join(DIR, RESTORE_FILE), JSON.stringify({ undo: undo || '', at: Date.now(), backup }))) throw new Error('could not save it');
}
function pendingRestore() {
    try { fs.accessSync(path.join(DIR, RESTORE_FILE)); return true; } catch (e) { return false; }
}
function cancelRestore() { try { fs.unlinkSync(path.join(DIR, RESTORE_FILE)); } catch (e) { /* none */ } }
// at the very start, before anything reads its settings. Cut short halfway, it runs again next time.
function applyRestore() {
    if (!pendingRestore()) return 0;
    const file = path.join(DIR, RESTORE_FILE);
    const p = readKept(file, null);
    if (!p || !p.backup) { cancelRestore(); return 0; }
    let n = 0;
    try {
        if (p.undo) { fs.mkdirSync(path.dirname(p.undo), { recursive: true }); try { fs.accessSync(p.undo); } catch (e) { writeKeptSync(p.undo, JSON.stringify(exportAll(true))); } }
        n = importAll(p.backup);
        LOG('restored a backup:', n, 'files');
    } catch (e) { LOG.warn('restore failed', e.message); }
    cancelRestore();
    return n;
}

// plain files next to the plugins (big things stay out of the JSON configs)
const files = {
    path: (name) => path.join(DIR, name),
    exists(name) { try { fs.accessSync(path.join(DIR, name)); return true; } catch (e) { return false; } },
    read(name, enc) { return new Promise((res, rej) => fs.readFile(path.join(DIR, name), enc || null, (e, d) => e ? rej(e) : res(d))); },
    write(name, value) {
        return new Promise((res, rej) => {
            const p = path.join(DIR, name);
            fs.mkdir(path.dirname(p), { recursive: true }, () => fs.writeFile(p, value, (e) => e ? rej(e) : res(p)));
        });
    },
    remove(name) { return new Promise(res => fs.unlink(path.join(DIR, name), () => res())); },
    // your own data as JSON: a damaged file is set aside, saves can't be cut in half (4.2)
    readKept: (name, fallback) => readKept(path.join(DIR, name), fallback),
    saveKept: (name, value, cb) => writeKept(path.join(DIR, name), JSON.stringify(value), cb),
    saveKeptSync: (name, value) => writeKeptSync(path.join(DIR, name), JSON.stringify(value)),
    saveAt: (full, text, cb) => writeKept(full, text, cb),
    list(sub, re) {
        try { return fs.readdirSync(path.join(DIR, sub || '')).filter(f => !re || re.test(f)).sort((a, b) => a.localeCompare(b)); }
        catch (e) { return []; }
    }
};

/* =========================================================================== app */

// Fightcade's Vue root. The loader hands it over; plugins that start before #app
// existed still get it once it's there.
let FCADE = null;
const chCache = { el: null, at: 0 };          // app.channelElement()

const app = {
    root() {
        if (FCADE && (FCADE._data || FCADE.globalUsers)) return FCADE;
        if (!hasDom()) return FCADE;
        const el = document.getElementById('app');
        if (el && el.__vue__) FCADE = el.__vue__;
        return FCADE;
    },
    global() {
        const r = app.root();
        return (r && ((r._data && r._data.global) || (r.$data && r.$data.global) || r.global)) || {};
    },
    localUser: () => app.global().localUser || {},
    me: () => app.localUser().name || '',
    isMe(name) { const m = app.me(); return !!m && String(name || '').toLowerCase() === m.toLowerCase(); },
    users() { const r = app.root(); return (r && r.globalUsers) || {}; },

    // case-insensitive -> [real name, user] (user null when not in your channels)
    user(name) {
        const all = app.users();
        if (all[name]) return [name, all[name]];
        const low = String(name || '').toLowerCase();
        const k = Object.keys(all).find(n => n.toLowerCase() === low);
        return k ? [k, all[k]] : [name, null];
    },
    playing(name) {
        const u = app.user(name || app.me())[1];
        return u && u.playing && u.playing.quarkId ? u.playing : null;
    },
    // what Fightcade knows about someone in your channels (null when they aren't in any)
    // rank = their rank in the channel on screen (1-6, 0 = none)
    userInfo(name) {
        const [real, u] = app.user(name);
        if (!u) return null;
        const ch = app.activeChannel();
        const rk = u.channelRank || {};
        return {
            name: real, country: (u.country && u.country.iso_code) || '', countryName: (u.country && u.country.full_name) || '',
            away: !!u.away, ping: u.ping, rank: (ch && (rk[ch.name] || rk[ch.id])) || 0, ranks: rk,
            playing: u.playing && u.playing.quarkId ? u.playing : null, gravatar: u.gravatar || '',
            wlan: !!u.wlan, proxy: !!u.proxy, channels: Array.isArray(u.channels) ? u.channels : []
        };
    },
    // 'on' | 'away' | 'playing' | 'off'
    status(name) {
        const u = app.user(name)[1];
        return !u ? 'off' : (u.playing && u.playing.quarkId) ? 'playing' : u.away ? 'away' : 'on';
    },

    // the chat box of the channel on screen
    chatInput() {
        if (!hasDom()) return null;
        const all = [...document.querySelectorAll('.chatInput input.input, .chatInput input')];
        return all.find(i => i.offsetParent !== null) || all[0] || null;
    },
    setChatText(text, focus) {
        const input = app.chatInput();
        if (!input) return false;
        try { nativeValue().call(input, text); } catch (e) { input.value = text; }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (focus !== false) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
        return true;
    },
    // "@name " in front of whatever is in the chat box
    mention(name) {
        const input = app.chatInput();
        if (!input) return false;
        const tag = '@' + name + ' ';
        return app.setChatText(tag + (input.value.startsWith(tag) ? input.value.slice(tag.length) : input.value));
    },
    inMatch(name) { return !!app.playing(name); },

    channels() { const r = app.root(); return (r && r.channels) || []; },
    isGameChannel: (id) => !!id && !/-channel$/.test(id),
    channel(idOrName) {
        if (!idOrName) return null;
        return app.channels().find(c => c && (c.id === idOrName || c.name === idOrName)) || null;
    },
    joinedChannels() { return app.channels().filter(c => c && app.isGameChannel(c.id)); },
    activeChannelId() { const r = app.root(); return (r && r.activeChannelId) || ''; },
    activeChannel() { return app.channel(app.activeChannelId()); },

    // the rom of the channel on screen (also in casual rooms)
    activeGameId() {
        const c = app.activeChannel();
        if (c && c.gameid) return c.gameid;
        if (hasDom()) {
            const scope = app.channelElement() || document;
            const rom = scope.querySelector('.channelInfo .name[title="Rom name"]');
            if (rom && rom.textContent.trim()) return rom.textContent.trim();
        }
        return '';
    },

    // the visible game channel's wrapper (search results reuse .channelWrapper: skip those).
    // Kept for a quarter second: finding it measures the page (offsetParent), and the background
    // asks on every frame
    channelElement() {
        if (!hasDom()) return null;
        const now = Date.now(), c = chCache;
        if (now - c.at < 250 && (!c.el || (c.el.isConnected && c.el.style.display !== 'none'))) return c.el;
        const all = [...document.querySelectorAll('#app > .channelWrapper, .channelWrapper')].filter(cw => !cw.closest('.searchResultsGrid'));
        c.el = all.find(cw => cw.style.display !== 'none' && cw.offsetParent !== null) || null;
        c.at = now;
        return c.el;
    },
    // the channel an element sits in (by its header title)
    channelOf(el) {
        const w = el && el.closest && el.closest('.channelWrapper');
        const t = w && w.querySelector('.channelInfo .name.title');
        const name = t ? (t.getAttribute('title') || t.textContent.replace(/^#/, '')).trim() : '';
        return name ? (app.channel(name) || { id: name, name }) : null;
    },

    select(id, params) {
        const r = app.root();
        if (r && typeof r.selectChannel === 'function') { r.selectChannel(id, params); return true; }
        return false;
    },

    // Fightcade's version string, when it shows one
    version() { const g = app.global(); return g.version || g.appVersion || ''; }
};

// root.$watch with cleanup (falls back to polling in the harness)
function appWatchFor(owner) {
    return function watchRoot(expr, fn, opts) {
        const r = app.root();
        const g = guard(owner, fn, 'app.watch');
        if (r && typeof r.$watch === 'function') {
            const un = r.$watch(expr, g, opts || {});
            return own(owner, un);
        }
        const read = typeof expr === 'function' ? () => expr.call(r) : () => { const v = app.root(); return v && v[expr]; };
        let last = read();
        if (opts && opts.immediate) g(last);
        return tickFor(owner)(() => { const v = read(); if (v !== last) { const old = last; last = v; g(v, old); } }, 250, { whileHidden: true });
    };
}

/* ======================================================================= modules */

const mods = new Map();      // id -> rec
const order = [];            // registration order
let safeMode = false;

// one line for people: "SyntaxError: Unexpected token ';'" (the stack goes to the log)
const errText = (e) => e && e.name && e.message ? e.name + ': ' + e.message : toText(e).split(/\r?\n/)[0];
const idOf = (file) => String(file || '').replace(/\.js$/i, '');

function register(file, exp) {
    const id = (exp && typeof exp === 'object' && exp.id) || idOf(file);
    const legacy = typeof exp === 'function';
    const rec = mods.get(id) || Object.assign(makeOwner(id, (exp && exp.name) || id), { file, order: order.length });
    Object.assign(rec, {
        file, exports: exp, legacy, state: 'loaded', error: '',
        needs: (!legacy && exp && Array.isArray(exp.needs)) ? exp.needs.map(idOf) : [],
        essential: !!(exp && exp.essential)
    });
    if (!mods.has(id)) { mods.set(id, rec); order.push(id); }
    return rec;
}

function failed(file, e) {
    const rec = register(file, null);
    rec.state = 'failed';
    rec.error = errText(e);
    LOG.error(file + ' failed to load', e);
}

// dependency order; ties keep registration (file name) order
function startOrder() {
    const out = [], seen = new Set(), busy = new Set();
    const visit = (id) => {
        if (seen.has(id) || busy.has(id) || !mods.has(id)) return;
        busy.add(id);
        mods.get(id).needs.forEach(visit);
        busy.delete(id);
        seen.add(id);
        out.push(id);
    };
    order.forEach(visit);
    return out;
}

function startModule(rec) {
    if (rec.state === 'running' || rec.state === 'failed') return;
    const missing = rec.needs.filter(n => !mods.has(n) || mods.get(n).state !== 'running');
    if (missing.length) { rec.state = 'off'; rec.error = 'needs ' + missing.join(', '); LOG.warn(rec.id, rec.error); return; }
    rec.dead = false;
    rec.errors = [];
    try {
        if (rec.legacy) rec.exports(app.root());
        else if (rec.exports && typeof rec.exports.start === 'function') {
            const api = rec.exports.start(api_for(rec));
            if (api && typeof api === 'object') rec.api = api;
        }
        rec.state = 'running';
        rec.startedAt = now();
    } catch (e) {
        rec.state = 'failed';
        rec.error = errText(e);
        rec.dead = true;
        disposeAll(rec);
        LOG.error(rec.file + ' failed to start', e);
    }
}

function stopModule(rec, why) {
    if (!rec || rec.state !== 'running') return;
    rec.dead = true;
    try { if (!rec.legacy && rec.exports && typeof rec.exports.stop === 'function') rec.exports.stop(); }
    catch (e) { LOG.warn(rec.id, 'stop failed', e); }
    disposeAll(rec);
    rec.state = why ? 'failed' : 'off';
    if (why) rec.error = why;
    emit('module:stopped', { id: rec.id, why: why || '' });
}

moduleCrash = (rec, e) => {
    if (rec.legacy) return;                 // old plugins can't be cleaned up: just log
    stopModule(rec, 'kept failing: ' + errText(e));
    if (hasDom()) ui.toast(tr('Fightcord had a problem with {name}', { name: rec.name }), {
        sub: tr('It’s switched off until Fightcade restarts.'), kind: 'danger', ms: 9000,
        actions: [{ label: tr('Copy details'), fn: () => copyText(diagText()) }]
    });
};

const modules = {
    register, failed,
    startAll(opts) {
        const o = opts || {};
        const off = new Set((o.off || []).map(idOf));
        startOrder().forEach(id => {
            const rec = mods.get(id);
            if (off.has(id)) { rec.state = 'off'; return; }
            if (safeMode && !rec.essential && id !== 'fightcord') { rec.state = 'off'; rec.error = 'safe mode'; return; }
            startModule(rec);
        });
        emit('modules:started', modules.list());
        return modules.list();
    },
    // another module's API: new modules -> what start() returned (or the module object);
    // old plugins -> their exports (what plugin('x.js') gave before)
    get(id) {
        const rec = mods.get(idOf(id));
        if (!rec || rec.state !== 'running') return null;
        return rec.legacy ? rec.exports : (rec.api || rec.exports);
    },
    has: (id) => !!(mods.get(idOf(id)) && mods.get(idOf(id)).state === 'running'),
    list: () => order.map(id => {
        const r = mods.get(id);
        return { id, name: r.name, file: r.file, state: r.state, legacy: r.legacy, error: r.error, needs: r.needs.slice() };
    }),
    stop: (id) => stopModule(mods.get(idOf(id))),
    start: (id) => { const r = mods.get(idOf(id)); if (r && r.state !== 'running') { if (r.state === 'failed' && r.exports) r.state = 'off'; startModule(r); } }
};

/* ====================================================================== settings */

// Sections are the pages of the Fightcord settings screen; blocks are what modules put on
// them. A block is rendered once per open settings pane and patched (never rebuilt)
// when its values change.
//   fc.settings.block({ id, section, title, hint, store, fields: [...] })
//   fc.settings.block({ id, section, title, render(el), refresh(el) })     // custom
// fields: { key, type: 'switch'|'select'|'slider'|'text'|'number'|'color'|'button'|'note'|'html',
//           label, hint, options: [[value, label]], min, max, step, unit, act, show(data), onChange(v, data) }
const sections = new Map();
const blocks = new Map();

function settingsFor(owner) {
    return {
        section(id, label, icon, ord) {
            sections.set(id, { id, label, icon: icon || 'gear', order: ord == null ? sections.size * 10 : ord });
            emit('settings:sections');
            return own(owner, () => sections.delete(id));
        },
        block(def) {
            const b = Object.assign({ order: blocks.size * 10 }, def, { owner, els: [] });
            blocks.set(def.id, b);
            ensureSettingsWatcher();
            injectBlocks();
            return own(owner, () => { b.els.forEach(el => el.remove()); blocks.delete(def.id); });
        },
        refresh: refreshBlocks,
        // 2.17: what differs from the defaults, putting one setting back, "New" since you last looked
        changed: () => changedFields(),
        resetField: (block, key) => resetField(block, key),
        valueText: (f, v) => valueText(f, v),
        newIn: (section) => newIn(section),
        markSeen: (section) => markSeen(section),
        initSeen: () => initSeen(),
        sections: () => [...sections.values()].sort((a, b) => a.order - b.order),
        blocks: (section) => [...blocks.values()].filter(b => !section || b.section === section).sort((a, b) => a.order - b.order),
        // the settings screen (fightcord.js) mounts blocks here
        mount: mountSection
    };
}

let settingsWatching = false;
function ensureSettingsWatcher() {
    if (settingsWatching) return;
    settingsWatching = true;
    watchFor(CORE)(injectBlocks, { selector: '.fcordPane' });
}

// the settings screen's panes are .fcordPane[data-sec]; each block goes in its own section only
function injectBlocks() {
    if (!hasDom()) return;
    document.querySelectorAll('.fcordPane[data-sec]').forEach(pane => mountSection(pane, pane.getAttribute('data-sec')));
}

function mountSection(host, sectionId) {
    [...blocks.values()].filter(b => b.section === sectionId).sort((a, b) => a.order - b.order).forEach(b => {
        if (b.owner.dead || host.querySelector(':scope > [data-fc-block="' + b.id + '"]')) return;
        const el = document.createElement('div');
        el.className = 'option fcBlock fc-set';
        el.setAttribute('data-fc-block', b.id);
        el.addEventListener('click', (e) => e.stopPropagation());
        try {
            if (b.render) b.render(el, b);
            else { el.innerHTML = fieldsHtml(b); wireFields(el, b); }
        } catch (e) { fault(b.owner, e, 'settings ' + b.id); el.innerHTML = '<div class="fc-muted">' + fmt.esc(tr('This block couldn’t load.')) + '</div>'; }
        host.appendChild(el);
        b.els.push(el);
    });
}

function refreshBlocks(id) {
    blocks.forEach(b => {
        if (id && b.id !== id) return;
        b.els = b.els.filter(el => el.isConnected);
        b.els.forEach(el => {
            try { if (b.refresh) b.refresh(el, b); else if (!b.render) patchFields(el, b); }
            catch (e) { fault(b.owner, e, 'settings refresh ' + b.id); }
        });
    });
}

/* ------------------------------------------------- changed + new settings (2.17) */

const VALUE_TYPES = ['switch', 'select', 'slider', 'text', 'number', 'color'];
const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const hasDefaults = (b) => !!(b && b.store && typeof b.store.defaults === 'function');

// fields of a block that differ from its defaults
function changedIn(b, defs) {
    if (!hasDefaults(b) || b.owner.dead) return [];
    const d = defs || b.store.defaults();
    return (b.fields || []).filter(f => f.key && VALUE_TYPES.indexOf(f.type) >= 0 && (f.key in d) && !sameValue(b.store.data[f.key], d[f.key]));
}
// every changed setting: [{ block, section, title, key, label, text }] in the settings' own order
function changedFields() {
    const order = (id) => { const sec = sections.get(id); return sec ? sec.order : 999; };
    const out = [];
    [...blocks.values()].sort((a, b) => order(a.section) - order(b.section) || a.order - b.order).forEach(b => {
        changedIn(b).forEach(f => out.push({ block: b.id, section: b.section, title: b.title || b.id, key: f.key, label: f.label || f.key, text: valueText(f, b.store.data[f.key]) }));
    });
    return out;
}
// a value as the settings screen would show it
function valueText(f, v) {
    if (f.type === 'switch') return tr(v ? 'On' : 'Off');
    if (f.type === 'select') { const o = (f.options || []).find(x => String(x[0]) === String(v)); return o ? tr(o[1]) : String(v); }
    if (f.type === 'slider') return Math.round((+v || 0) * (f.scale || 1)) + (f.unit || '');
    return v == null || v === '' ? '—' : String(v);
}
function resetField(blockId, key) {
    const b = blocks.get(blockId);
    const f = b && (b.fields || []).find(x => x.key === key);
    if (!f || !hasDefaults(b)) return false;
    const d = b.store.defaults();
    if (!(key in d)) return false;
    b.store.data[key] = d[key];
    b.store.save();
    if (f.onChange) guard(b.owner, f.onChange, 'setting ' + key)(b.store.data[key], b.store.data);
    refreshBlocks(b.id);
    emit('settings:changed', { block: blockId, key });
    return true;
}

// "New": every setting you've had is remembered (fightcord-core-config.json seenSettings); one that
// shows up in an update is new until you've left its section. The very first time, nothing is new.
const seenKeysOf = (b) => ['b:' + b.id].concat((b.fields || []).filter(f => f.key).map(f => 'f:' + b.id + '.' + f.key));
function seenMap() { return coreStore && coreStore.data.seenSettings; }
function initSeen() {
    if (!coreStore || coreStore.data.seenSettings) return;
    const m = {};
    blocks.forEach(b => { if (!b.owner.dead) seenKeysOf(b).forEach(k => { m[k] = 1; }); });
    coreStore.data.seenSettings = m;
    coreStore.save();
}
const isNewKey = (k) => { const m = seenMap(); return !!(m && !m[k]); };
function newIn(section) {
    let n = 0;
    blocks.forEach(b => {
        if (b.owner.dead || b.section !== section) return;
        if (isNewKey('b:' + b.id)) { n++; return; }
        (b.fields || []).forEach(f => { if (f.key && isNewKey('f:' + b.id + '.' + f.key)) n++; });
    });
    return n;
}
function markSeen(section) {
    const m = seenMap();
    if (!m) return;
    let any = false;
    blocks.forEach(b => { if (!b.owner.dead && b.section === section) seenKeysOf(b).forEach(k => { if (!m[k]) { m[k] = 1; any = true; } }); });
    if (!any) return;
    coreStore.save();
    blocks.forEach(b => { if (b.section === section) refreshBlocks(b.id); });
}

function fieldHtml(f, d, isNew) {
    const E = fmt.esc;
    const v = f.key ? d[f.key] : undefined;
    const text = `<span class="fc-field-text"><b>${E(tr(f.label || ''))}${isNew ? ` <span class="fc-new">${E(tr('New'))}</span>` : ''}</b>${f.hint ? `<small>${E(tr(f.hint))}</small>` : ''}</span>`;
    const k = f.key ? ` data-key="${E(f.key)}"` : '';
    switch (f.type) {
        case 'switch':
            return `<label class="fc-field"${k}>${text}<input type="checkbox" class="fc-switch-in"${v ? ' checked' : ''}><i class="fc-switch"></i></label>`;
        case 'select':
            return `<div class="fc-field"${k}>${text}<select class="fc-select">${(f.options || []).map(([ov, ol]) =>
                `<option value="${E(ov)}"${String(ov) === String(v) ? ' selected' : ''}>${E(tr(ol))}</option>`).join('')}</select></div>`;
        case 'slider': {
            const scale = f.scale || 1;
            return `<div class="fc-field"${k}>${text}<input type="range" class="fc-slider" min="${f.min || 0}" max="${f.max == null ? 100 : f.max}" step="${f.step || 1}" value="${Math.round((+v || 0) * scale)}">` +
                `<span class="fc-slider-v">${Math.round((+v || 0) * scale)}${E(f.unit || '')}</span></div>`;
        }
        case 'text': case 'number': case 'color':
            return `<div class="fc-field"${k}>${text}<input type="${f.type}" class="fc-input${f.type === 'color' ? ' fc-color' : ''}" value="${E(v == null ? '' : v)}"${f.placeholder ? ` placeholder="${E(f.placeholder)}"` : ''}></div>`;
        case 'button':
            return `<div class="fc-field">${text}${ui.btn(f.button || f.label, { kind: f.kind || 'sec', size: 'sm', act: f.act })}</div>`;
        case 'note':
            return `<div class="fc-note">${E(tr(f.label || ''))}</div>`;
        case 'html':
            return `<div class="fc-field-html" data-html="${E(f.id || '')}">${typeof f.html === 'function' ? f.html(d) : (f.html || '')}</div>`;
        default:
            return '';
    }
}

// 3.14: hints are written "— who's free near your rank"; they show as a sentence under the title
const hintText = (s) => String(s || '').replace(/^\s*[—–-]\s*/, '');
function fieldsHtml(b) {
    const d = (b.store && b.store.data) || {};
    const newBlock = isNewKey('b:' + b.id);
    const changed = changedIn(b);
    return `<div class="fc-set-title">${b.store && b.reset !== false ? ui.btn('Reset', { kind: 'ghost', size: 'sm', act: 'fc-reset', cls: 'fc-set-reset', title: 'Put this block back to its defaults' }) : ''}` +
        `${fmt.esc(tr(b.title || ''))}${newBlock ? ` <span class="fc-new">${fmt.esc(tr('New'))}</span>` : ''}${b.hint ? ` <small>${fmt.esc(hintText(tr(b.hint)))}</small>` : ''}</div>` +
        (b.fields || []).map((f, i) => `<div class="fc-set-row${changed.indexOf(f) >= 0 ? ' fc-changed' : ''}" data-i="${i}"${f.show && !f.show(d) ? ' hidden' : ''}>` +
            `${fieldHtml(f, d, !newBlock && f.key && isNewKey('f:' + b.id + '.' + f.key))}</div>`).join('');
}

function fieldFor(b, el) {
    const row = el.closest('.fc-set-row');
    return row ? (b.fields || [])[+row.getAttribute('data-i')] : null;
}

function wireFields(root, b) {
    const set = (f, v) => {
        if (!b.store) return;
        b.store.data[f.key] = v;
        b.store.save();
        if (f.onChange) guard(b.owner, f.onChange, 'setting ' + f.key)(v, b.store.data);
        refreshBlocks(b.id);
    };
    root.addEventListener('change', (e) => {
        const f = fieldFor(b, e.target);
        if (!f || !f.key) return;
        if (f.type === 'switch') set(f, e.target.checked);
        else if (f.type === 'select') { const o = (f.options || []).find(x => String(x[0]) === e.target.value); set(f, o ? o[0] : e.target.value); }
        else if (f.type === 'number') set(f, +e.target.value);
        else if (f.type === 'slider') set(f, +e.target.value / (f.scale || 1));
        else if (f.type === 'text' || f.type === 'color') set(f, e.target.value);
    });
    root.addEventListener('input', (e) => {
        const f = fieldFor(b, e.target);
        if (!f || f.type !== 'slider') return;
        const out = e.target.parentNode.querySelector('.fc-slider-v');
        if (out) out.textContent = e.target.value + (f.unit || '');
        if (f.live && b.store) { b.store.data[f.key] = +e.target.value / (f.scale || 1); guard(b.owner, f.live, 'setting ' + f.key)(b.store.data[f.key], b.store.data); }
    });
    root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (btn && btn.getAttribute('data-act') === 'fc-reset' && b.store) {
            ui.confirm(tr('Reset “{name}”?', { name: tr(b.title || b.id) }), tr('Its settings go back to the defaults.'), { ok: tr('Reset'), danger: true }).then(ok => {
                if (!ok) return;
                b.store.reset();
                if (b.onReset) guard(b.owner, b.onReset, 'settings reset')(b.store.data);
                refreshBlocks(b.id);
                emit('settings:reset', b.id);
            });
            return;
        }
        const f = btn && fieldFor(b, btn);
        if (f && typeof f.onClick === 'function') guard(b.owner, f.onClick, 'setting button')(e, b.store && b.store.data);
    });
}

// the "New" pill on a block's title or a field's label, added / taken away in place
function newPill(host, want, before) {
    if (!host) return;
    const p = host.querySelector(':scope > .fc-new');
    if (want && !p) {
        const sp = document.createElement('span');
        sp.className = 'fc-new';
        sp.textContent = tr('New');
        host.insertBefore(sp, before || null);
    } else if (!want && p) p.remove();
}

function patchFields(root, b) {
    const d = (b.store && b.store.data) || {};
    const changed = changedIn(b);
    const newBlock = isNewKey('b:' + b.id);
    const title = root.querySelector(':scope > .fc-set-title');
    newPill(title, newBlock, title && title.querySelector(':scope > small'));
    (b.fields || []).forEach((f, i) => {
        const row = root.querySelector(':scope > .fc-set-row[data-i="' + i + '"]');
        if (!row) return;
        const hide = !!(f.show && !f.show(d));
        if (row.hidden !== hide) row.hidden = hide;
        const ch = changed.indexOf(f) >= 0;
        if (row.classList.contains('fc-changed') !== ch) row.classList.toggle('fc-changed', ch);
        if (f.key) newPill(row.querySelector('.fc-field-text > b'), !newBlock && isNewKey('f:' + b.id + '.' + f.key));
        if (f.type === 'html') { const h = row.querySelector('.fc-field-html'); const html = typeof f.html === 'function' ? f.html(d) : (f.html || ''); if (h) ui.setHtml(h, html); return; }
        if (!f.key) return;
        const input = row.querySelector('input, select');
        if (!input || input === document.activeElement) return;
        const v = d[f.key];
        if (f.type === 'switch') input.checked = !!v;
        else if (f.type === 'slider') {
            const sv = String(Math.round((+v || 0) * (f.scale || 1)));
            if (input.value !== sv) input.value = sv;
            const out = row.querySelector('.fc-slider-v');
            if (out) out.textContent = sv + (f.unit || '');
        } else if (input.value !== String(v == null ? '' : v)) input.value = v == null ? '' : v;
    });
}

/* =========================================================================== cmd */

// /name args  in the chat box -> handler(args, { input })
const cmds = new Map();
let cmdHooked = false;
const nativeValue = () => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;

function clearInput(el) {
    try { nativeValue().call(el, ''); } catch (e) { el.value = ''; }
    el.dispatchEvent(new Event('input', { bubbles: true }));
}

function onCmdKey(e) {
    const el = e.target;
    if (e.key !== 'Enter' || e.shiftKey || !el || el.tagName !== 'INPUT' || !el.closest || !el.closest('.chatInput')) return;
    const m = /^\/([a-z0-9_-]+)(?:\s+([\s\S]*))?$/i.exec(el.value.trim());
    const c = m && cmds.get(m[1].toLowerCase());
    if (!c || c.owner.dead) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    clearInput(el);
    c.fn((m[2] || '').trim(), { input: el, name: c.name });
}

function cmdFor(owner) {
    const cmd = (name, desc, fn, opts) => {
        const key = String(name).replace(/^\//, '').toLowerCase();
        const rec = { name: key, desc: desc || '', args: (opts && opts.args) || '', fn: guard(owner, fn, '/' + key), owner };
        cmds.set(key, rec);
        if (!cmdHooked && hasDom()) { cmdHooked = true; window.addEventListener('keydown', onCmdKey, true); }
        return own(owner, () => { if (cmds.get(key) === rec) cmds.delete(key); });
    };
    cmd.list = () => [...cmds.values()].filter(c => !c.owner.dead).map(c => ({ name: c.name, desc: tr(c.desc), args: c.args, module: c.owner.id }))
        .sort((a, b) => a.name.localeCompare(b.name));
    cmd.run = (line) => {
        const m = /^\/?([a-z0-9_-]+)(?:\s+([\s\S]*))?$/i.exec(String(line || '').trim());
        const c = m && cmds.get(m[1].toLowerCase());
        if (!c) return false;
        c.fn((m[2] || '').trim(), { input: null, name: c.name });
        return true;
    };
    return cmd;
}

/* =========================================================================== api */

// The one Fightcade API client: every request goes through a small queue (two at a time,
// spaced out), answers are cached, identical requests share one fetch, and Cloudflare /
// 429 answers back everybody off together. 'high' priority (a card you just opened) goes
// ahead of background work (imports, leaderboards).
const API_URL = 'https://web.fightcade.com/api/';
const PRI = { high: 0, normal: 1, low: 2 };
const apiState = {
    cache: new Map(), inflight: new Map(), queue: [], running: 0, lastStart: 0,
    blockedUntil: 0, fails: 0, stats: { requests: 0, cached: 0, errors: 0, blocked: 0 }
};
// one request at a time, ~3 a second at most: Fightcade answers "too many requests" well before that
const API_GAP = 300, API_PARALLEL = 1, API_CACHE_MAX = 400;

function apiPump() {
    if (apiState.running >= API_PARALLEL || !apiState.queue.length) return;
    // Fightcade asked us to slow down: what can't wait gives up now, the rest (things you
    // clicked on, opts.wait) runs when the pause is over
    if (now() < apiState.blockedUntil) {
        apiState.queue = apiState.queue.filter(j => {
            if (j.waitUntil && j.waitUntil >= apiState.blockedUntil) return true;
            apiState.stats.blocked++;
            j.reject(new Error('rate limited'));
            return false;
        });
        if (apiState.queue.length && !apiState.wake) apiState.wake = setTimeout(() => { apiState.wake = 0; apiPump(); }, apiState.blockedUntil - now() + 50);
        return;
    }
    const wait = apiState.lastStart + API_GAP - now();
    if (wait > 0) { setTimeout(apiPump, wait); return; }
    apiState.queue.sort((a, b) => a.pri - b.pri || a.seq - b.seq);
    const job = apiState.queue.shift();
    apiState.running++;
    apiState.lastStart = now();
    apiFetch(job).then(job.resolve, job.reject).then(() => { apiState.running--; apiPump(); });
    apiPump();
}

async function apiFetch(job) {
    if (now() < apiState.blockedUntil) { apiState.stats.blocked++; throw new Error('rate limited'); }
    apiState.stats.requests++;
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctl && ctl.abort(), job.timeout);
    let res;
    try {
        res = await globalThis.fetch(API_URL, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: job.key, signal: ctl ? ctl.signal : undefined
        });
    } catch (e) {
        apiState.stats.errors++;
        throw new Error(e && e.name === 'AbortError' ? 'Fightcade API timed out' : (e && e.message) || 'network error');
    } finally {
        clearTimeout(timer);
    }
    // Cloudflare serves an HTML challenge instead of JSON when it gets grumpy
    const text = await res.text();
    if (res.status === 429 || text.trim().charAt(0) === '<') {
        apiState.fails++;
        apiState.stats.errors++;
        const after = res.headers && typeof res.headers.get === 'function' ? parseFloat(res.headers.get('retry-after')) : NaN;
        apiState.blockedUntil = now() + Math.min(5 * 60000, after > 0 ? Math.max(3000, after * 1000) : 10000 * Math.pow(2, apiState.fails));
        throw new Error(res.status === 429 ? 'rate limited' : 'blocked by Cloudflare');
    }
    apiState.fails = 0;
    const json = JSON.parse(text);
    apiState.cache.set(job.key, { at: now(), data: json });
    if (apiState.cache.size > API_CACHE_MAX) apiState.cache.delete(apiState.cache.keys().next().value);
    return json;
}

let apiSeq = 0;
let chartSeq = 0;
// fc.api.request(body, { ttl (ms, default 5 min), timeout (ms), priority: 'high'|'normal'|'low', fresh,
//   wait (ms: wait out a slow-down pause up to this long instead of failing -- for things you clicked) })
function apiRequest(body, opts) {
    const o = opts || {};
    const key = JSON.stringify(body);
    const ttl = o.ttl == null ? 5 * 60000 : o.ttl;
    const hit = apiState.cache.get(key);
    if (hit && !o.fresh && now() - hit.at < ttl) { apiState.stats.cached++; return Promise.resolve(hit.data); }
    // backing off: an old answer beats an error
    if (now() < apiState.blockedUntil) {
        if (hit) { apiState.stats.cached++; return Promise.resolve(hit.data); }
        if (!(o.wait && now() + o.wait >= apiState.blockedUntil)) {
            apiState.stats.blocked++;
            return Promise.reject(new Error('rate limited'));
        }
    }
    if (apiState.inflight.has(key)) return apiState.inflight.get(key);
    const p = new Promise((resolve, reject) => {
        apiState.queue.push({ key, pri: PRI[o.priority] == null ? 1 : PRI[o.priority], seq: apiSeq++, timeout: o.timeout || 10000, resolve, reject,
            waitUntil: o.wait ? now() + o.wait : 0 });
        apiPump();
    });
    apiState.inflight.set(key, p);
    const done = () => { if (apiState.inflight.get(key) === p) apiState.inflight.delete(key); };
    p.then(done, done);
    return p;
}

// The game's leaderboard (already in ELO order): the top 300, 3 pages one after another,
// kept 10 minutes per game. A page that fails keeps what came before it.
// -> Map(lowercased name -> {name, pos, rank, matches, hours, cc})
const boards = new Map();
const LB_PAGES = 3, LB_TTL = 10 * 60000;

const api = {
    request: apiRequest,
    blocked: () => now() < apiState.blockedUntil,
    blockedFor: () => Math.max(0, apiState.blockedUntil - now()),
    stats: () => Object.assign({ queued: apiState.queue.length, running: apiState.running, cache: apiState.cache.size,
        blockedFor: Math.max(0, apiState.blockedUntil - now()) }, apiState.stats),
    clearCache: () => { apiState.cache.clear(); boards.clear(); },

    async user(name, opts) { return data.pickUser(await apiRequest({ req: 'getuser', username: name }, opts)); },
    async quarks(params, opts) { return data.pickRows(await apiRequest(Object.assign({ req: 'searchquarks' }, params), opts)); },
    async rankings(gameid, offset, limit, opts) {
        return data.pickRows(await apiRequest({ req: 'searchrankings', gameid, limit: limit || 100, offset: offset || 0, byElo: true, recent: true }, opts));
    },
    cachedBoard(gameid) {
        const hit = gameid && boards.get(gameid);
        return hit && hit.map && now() - hit.at < LB_TTL ? hit.map : null;
    },
    leaderboard(gameid) {
        if (!gameid) return Promise.resolve(new Map());
        const hit = boards.get(gameid);
        if (hit && hit.map && now() - hit.at < LB_TTL) return Promise.resolve(hit.map);
        if (hit && hit.pending) return hit.pending;
        if (api.blocked()) return Promise.resolve((hit && hit.map) || new Map());
        const pending = (async () => {
            const map = new Map();
            for (let page = 0; page < LB_PAGES; page++) {
                let rows;
                try { rows = await api.rankings(gameid, page * 100, 100, { priority: 'low', ttl: LB_TTL }); } catch (e) { break; }
                rows.forEach((r, i) => {
                    if (!r || !r.name) return;
                    const gi = (r.gameinfo && r.gameinfo[gameid]) || {};
                    const key = r.name.toLowerCase();
                    if (!map.has(key)) map.set(key, {
                        name: r.name, pos: page * 100 + i + 1, rank: gi.rank || 0, matches: gi.num_matches || 0,
                        hours: gi.time_played ? Math.round(gi.time_played / 3600) : 0,
                        cc: (r.country && (r.country.iso_code || r.country)) || ''
                    });
                });
                if (rows.length < 100) break;
            }
            boards.set(gameid, { at: now(), map });
            return map;
        })();
        boards.set(gameid, { pending, map: hit && hit.map, at: hit && hit.at });
        return pending;
    }
};

/* ========================================================================= hooks */

// The challenge pipeline: ONE wrapper on Fightcade's connectionCallbacks.onChallengeRequest.
//   phase 'filter' handlers run first and may ctx.decline('reason') (then Fightcade never
//   sees it); then Fightcade's own handler; then the 'after' handlers (scout, card, ...).
// ctx = { user, name, channel, id, ranked, ft, warn: [], decline(reason), declined, trusted }
//   trusted: set by a filter that knows you want this one (discord-link.js: a challenge you accepted
//   in Discord); decline() does nothing then
// The wrapper only re-installs itself when Fightcade replaced the callback (it's no longer
// anywhere in the chain). Other wrappers may sit on top of it: it never fights them for the
// outermost spot (two wrappers doing that wrap each other forever). Fightcade's own handler
// is always inside ours, so a declined challenge never reaches it.
const chHandlers = [];
let chActive = null;
let chMaintained = false;

function inChain(fn, target) {
    for (let i = 0; fn && i < 60; i++, fn = fn.__fcPrev) if (fn === target) return true;
    return false;
}

function installChallengeHook() {
    const r = app.root();
    const cbs = r && r.connectionCallbacks;
    if (!cbs || typeof cbs.onChallengeRequest !== 'function') return false;
    const top = cbs.onChallengeRequest;
    if (chActive && inChain(top, chActive)) return true;
    const prev = top;
    const wrapped = function (user, channel, id, ranked) {
        if (wrapped !== chActive) return prev.apply(this, arguments);
        const name = String((user && (user.name || user.id)) || user || '');
        const ctx = {
            user, name, channel, id, ranked, ft: +ranked || 0, warn: [], declined: '',
            trusted: '',
            decline(reason) { if (!ctx.declined && !ctx.trusted) ctx.declined = reason || 'filtered'; }
        };
        const mine = !name || app.isMe(name);
        const run = (phase) => chHandlers.filter(h => h.phase === phase && !h.owner.dead)
            .sort((a, b) => a.order - b.order).forEach(h => h.fn(ctx));
        if (!mine) run('filter');
        if (ctx.declined) {
            try {
                r.declineChallenge(channel, user && user.id ? user : { id: name, name }, id);
                emit('challenge:declined', ctx);
                return undefined;
            } catch (e) {
                LOG.warn('decline failed - letting the challenge through', e);      // never lose a challenge
                ctx.declined = '';
            }
        }
        const res = prev.apply(this, arguments);
        if (!mine) { run('after'); emit('challenge:incoming', ctx); }
        return res;
    };
    wrapped.__fcPrev = prev;
    wrapped.__fcCore = true;
    try { cbs.onChallengeRequest = wrapped; chActive = wrapped; } catch (e) { LOG.warn('could not hook challenges', e.message); return false; }
    return true;
}

// wrap a Fightcade method (kept wrapped when Fightcade swaps it): before/after get the arguments
const methodHooks = [];
function applyMethodHook(h) {
    const obj = h.target();
    if (!obj || typeof obj[h.name] !== 'function') return;
    if (inChain(obj[h.name], h.active)) return;
    const prev = obj[h.name];
    const wrapped = function () {
        if (wrapped !== h.active || h.owner.dead) return prev.apply(this, arguments);
        if (h.before) { const stop = h.before.apply(this, arguments); if (stop === false) return undefined; }
        const res = prev.apply(this, arguments);
        if (h.after) h.after.apply(this, [res].concat([].slice.call(arguments)));
        return res;
    };
    wrapped.__fcPrev = prev;
    try { obj[h.name] = wrapped; h.active = wrapped; } catch (e) { /* read-only */ }
}

function maintainHooks() {
    if (chMaintained) return;
    chMaintained = true;
    const keep = () => {
        if (chHandlers.some(h => !h.owner.dead)) installChallengeHook();
        methodHooks.forEach(h => { if (!h.owner.dead) applyMethodHook(h); });
    };
    keep();
    tickFor(CORE)(keep, 2000, { whileHidden: true });
}

function hooksFor(owner) {
    return {
        challenge(fn, opts) {
            const h = { fn: guard(owner, fn, 'challenge'), phase: (opts && opts.phase) || 'after', order: (opts && opts.order) || 0, owner };
            chHandlers.push(h);
            maintainHooks();
            installChallengeHook();
            return own(owner, () => { const i = chHandlers.indexOf(h); if (i >= 0) chHandlers.splice(i, 1); });
        },
        // fc.hooks.method(() => fc.app.root(), 'removeChallengeNotifications', { after(res, ...args) {} })
        method(target, name, fns) {
            const h = { target, name, owner, active: null,
                before: fns.before ? guard(owner, fns.before, name) : null, after: fns.after ? guard(owner, fns.after, name) : null };
            methodHooks.push(h);
            maintainHooks();
            applyMethodHook(h);
            return own(owner, () => { const i = methodHooks.indexOf(h); if (i >= 0) methodHooks.splice(i, 1); });
        },
        installed: () => !!chActive
    };
}

/* ======================================================================= history */

// match-history.json: { v: 2, sets: [{ at, opp, result: 'won'|'lost'|'draw'|null, mine, theirs,
//   game, channel, quark, emu, ft, ... }] } in time order, newest HISTORY_MAX kept.
// Also read by discord-rpc.js for "· 7–3 tonight".
const HISTORY_MAX = 5000;
let historyCache = null, historyMtime = 0, historyChecked = 0, historyTimer = 0;
const historyFile = () => path.join(DIR, 'match-history.json');

function loadHistory() {
    const t = now(), had = historyCache;
    // another writer (an old plugin) may have changed it: re-read when the file is newer
    if (historyCache && !historyTimer && !writing.has(historyFile()) && t - historyChecked > 2000) {
        historyChecked = t;
        try { if (fs.statSync(historyFile()).mtimeMs > historyMtime + 1) historyCache = null; } catch (e) { /* no file */ }
    }
    if (historyCache) return historyCache;
    let h = readKept(historyFile(), null);
    if (!h || !Array.isArray(h.sets)) h = had || { v: 2, sets: [] };          // (unreadable now: what we had is still right)
    historyCache = h;
    try { historyMtime = fs.statSync(historyFile()).mtimeMs; } catch (e) { historyMtime = 0; }
    historyChecked = t;
    return h;
}

function saveHistoryNow(sync) {
    clearTimeout(historyTimer);
    historyTimer = 0;
    if (!historyCache) return;
    historyCache.v = 2;
    const done = () => { try { historyMtime = fs.statSync(historyFile()).mtimeMs; } catch (e) { /* ignore */ } };
    const text = JSON.stringify(historyCache);
    if (sync) { if (writeKeptSync(historyFile(), text)) done(); }
    else writeKept(historyFile(), text, (e) => { if (e) LOG.warn('history save failed', e.message); else done(); });
}

function saveHistory() {
    clearTimeout(historyTimer);
    historyTimer = setTimeout(() => saveHistoryNow(false), 500);
}

function capHistory(h) { if (h.sets.length > HISTORY_MAX) h.sets.splice(0, h.sets.length - HISTORY_MAX); }

const history = {
    all: () => loadHistory().sets,
    add(set) {
        const h = loadHistory();
        if (set.emu == null) { const c = app.channel(set.channel); if (c && c.emulator) set.emu = c.emulator; }
        h.sets.push(set);
        capHistory(h);
        saveHistory();
        emit('set:recorded', set);
        return set;
    },
    // sets from elsewhere (an import): merged by quark id, kept in time order -> how many were new
    merge(list) {
        const h = loadHistory();
        const seen = new Set(h.sets.map(x => x.quark).filter(Boolean));
        let added = 0;
        (list || []).forEach(x => {
            if (!x || !x.quark || seen.has(x.quark)) return;
            seen.add(x.quark);
            h.sets.push(x);
            added++;
        });
        if (!added) return 0;
        h.sets.sort((a, b) => (a.at || 0) - (b.at || 0));
        capHistory(h);
        saveHistory();
        emit('history:merged', { added });
        return added;
    },
    update(quark, patch) {
        const s = quark && loadHistory().sets.find(x => x.quark === quark);
        if (!s) return false;
        Object.assign(s, patch);
        saveHistory();
        emit('set:updated', s);
        return true;
    },
    session(at, clearedAt) { const t0 = data.sessionStart(at || now(), clearedAt); return loadHistory().sets.filter(s => s.at >= t0); },
    vs(opp) { const k = String(opp || '').toLowerCase(); return loadHistory().sets.filter(s => String(s.opp || '').toLowerCase() === k); },
    recordVs(opp) { return data.recordOf(history.vs(opp)); },
    record: data.recordOf,
    streak: data.streakOf,
    flush: () => saveHistoryNow(true),
    MAX: HISTORY_MAX
};

/* ====================================================================== emulator */

// Fightcade's FBNeo writes the running match to <Fightcade>/emulator/fbneo/fightcade/*.txt for
// stream overlays: the game, the quark, both players' names, ranks, scores (games won in the
// set), characters and countries. The files stay after the match until the next one starts,
// so callers pass the quark they expect. Read on demand, at most once a second.
const EMU_FILES = ['game', 'gamequark', 'p1name', 'p1rank', 'p1score', 'p1character', 'p1country',
    'p2name', 'p2rank', 'p2score', 'p2character', 'p2country'];
let emuCache = null, emuAt = 0;
const emuDir = () => path.resolve(DIR, '..', '..', '..', '..', '..', 'emulator', 'fbneo', 'fightcade');
// Fightcade's emulators, by process name (a running one = a match / training / replay)
const EMU_PROCS = /fcadefbneo|flycast|ggpofba|fcadesnes|fcv39|duckstation/;
let emuRunAt = 0, emuRunVal = null;
// A process list to search, or null when we can't get one. Windows asks tasklist; Linux and
// macOS read /proc (the Linux client runs the emulator through Wine, so its .exe path shows in
// the command line) and fall back to ps. No shell, so a path with spaces is no problem.
function procList(cb) {
    let cp = null;
    try { cp = require('child_process'); } catch (e) { cb(null); return; }
    if (typeof process !== 'undefined' && process.platform === 'win32') {
        cp.exec('tasklist /fo csv /nh', { timeout: 8000, windowsHide: true }, (e, out) => cb(e ? null : String(out)));
        return;
    }
    try {
        if (fs.existsSync('/proc')) {
            const lines = [];
            fs.readdirSync('/proc').forEach((pid) => {
                if (!/^\d+$/.test(pid)) return;
                try { lines.push(fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').replace(/\0/g, ' ')); } catch (e) { /* gone */ }
            });
            cb(lines.join('\n'));
            return;
        }
    } catch (e) { /* no /proc: try ps */ }
    cp.exec('ps -eo args=', { timeout: 8000 }, (e, out) => cb(e ? null : String(out)));
}
// "bVidMuteChat 1" in fcadefbneo.ini = the emulator's Mute chat is on
const iniMutesChat = (text) => /^\s*bVidMuteChat\s+1\s*$/m.test(String(text || ''));
// 3.14.3: "bVidSaveOverlayFiles 0" -> 1. That's the emulator's "Save Fightcade overlay data to files" (for
// streaming): the match files (names, characters, scores) Fightcord reads. FBNeo ships with it off.
// -> the new text, or null when there's nothing to change
const iniWithOverlayFiles = (text) => {
    const t = String(text || '');
    const re = /^([ \t]*bVidSaveOverlayFiles[ \t]+)0([ \t\r]*)$/m;
    return re.test(t) ? t.replace(re, (m, a, b) => a + '1' + b) : null;
};
const emuIni = () => path.resolve(DIR, '..', '..', '..', '..', '..', 'emulator', 'fbneo', 'config', 'fcadefbneo.ini');
const emu = {
    dir: emuDir,
    iniMutesChat,
    iniWithOverlayFiles,
    // turn the match files on -> Promise<'on' (already) | 'done' | 'busy' (emulator open: it would write
    // its old settings back on exit) | 'none' (no ini / no such line)>. Only that one line changes.
    overlayFilesOn() {
        return emu.running().then((busy) => new Promise((resolve) => {
            fs.readFile(emuIni(), 'latin1', (e, text) => {
                if (e) { resolve('none'); return; }
                if (/^[ \t]*bVidSaveOverlayFiles[ \t]+1[ \t\r]*$/m.test(text)) { resolve('on'); return; }
                const next = iniWithOverlayFiles(text);
                if (next == null) { resolve('none'); return; }
                if (busy !== false) { resolve('busy'); return; }
                fs.writeFile(emuIni(), next, 'latin1', (e2) => resolve(e2 ? 'none' : 'done'));
            });
        }));
    },
    // is FBNeo's in-game chat muted? -> Promise<boolean>; only reads its settings, false when there are none
    chatMuted: () => new Promise((resolve) => {
        const ini = emuIni();
        fs.readFile(ini, 'utf8', (e, text) => resolve(!e && iniMutesChat(text)));
    }),
    // the folder FBNeo draws its in-game bar from (background.png, spectators.png, rank badges, flags)
    uiDir: () => path.resolve(DIR, '..', '..', '..', '..', '..', 'emulator', 'fbneo', 'ui'),
    PROCS: EMU_PROCS,
    // is an emulator open? -> Promise<true | false | null (can't tell)>; asked at most every 3 s
    // (pass true to ask now, e.g. before restarting Fightcade)
    running(fresh) {
        if (!fresh && now() - emuRunAt < 3000) return Promise.resolve(emuRunVal);
        return new Promise((resolve) => {
            procList((out) => {
                emuRunAt = now();
                emuRunVal = out == null ? null : EMU_PROCS.test(String(out).toLowerCase());
                resolve(emuRunVal);
            });
        });
    },
    // the match in the files, or null; with a quark, only when it's that match
    match(quark) {
        const t = now();
        if (t - emuAt > 1000) {
            emuAt = t;
            const raw = {};
            EMU_FILES.forEach(k => { try { raw[k] = fs.readFileSync(path.join(emuDir(), k + '.txt'), 'utf8'); } catch (e) { raw[k] = null; } });
            emuCache = data.parseEmu(raw);
        }
        if (!emuCache || (quark && emuCache.quark !== data.quarkKey(quark))) return null;
        return emuCache;
    },
    // { mine, theirs } players of a match, by your name; null when you aren't in it
    sides: (m, me) => data.emuSides(m, me)
};

/* ============================================================================ ui */

const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    pad: '<rect x="2" y="6" width="20" height="12" rx="6"/><path d="M6.5 12h4M8.5 10v4"/><circle cx="15.5" cy="11" r=".6"/><circle cx="18" cy="13.5" r=".6"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    chart: '<path d="M3 21h18M6 17v-5M11 17V6M16 17v-8M20.5 17v-3"/>',
    poll: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h4M7 12h10M7 15h7"/>',
    bracket: '<path d="M4 5h6v14H4M10 12h10"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    sword: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6 6 0 0 1 3.5 5.8"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    userPlus: '<circle cx="10" cy="8" r="4"/><path d="M2.5 21a7.5 7.5 0 0 1 12.6-5.5M19 14v6M16 17h6"/>',
    phone: '<path d="M5 3.5h3.2l1.6 4.2-2.1 1.4a11 11 0 0 0 5.2 5.2l1.4-2.1 4.2 1.6V17a2 2 0 0 1-2.1 2A15.5 15.5 0 0 1 3 5.6 2 2 0 0 1 5 3.5z"/>',
    phoneOff: '<path d="M10.7 13.3A11 11 0 0 1 7.7 9.1l2.1-1.4-1.6-4.2H5A2 2 0 0 0 3 5.6a15.5 15.5 0 0 0 4.6 10.8M13.7 15.4a11 11 0 0 0 .2.1l1.4-2.1 4.2 1.6V17a2 2 0 0 1-2.1 2 15.5 15.5 0 0 1-6.3-1.9M3 21 21 3"/>',
    send: '<path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"/>',
    gear: '<path d="M18.94 10.08L21.38 10.47L21.38 13.53L18.94 13.92L18.26 15.55L19.71 17.55L17.55 19.71L15.55 18.26L13.92 18.94L13.53 21.38L10.47 21.38L10.08 18.94L8.45 18.26L6.45 19.71L4.29 17.55L5.74 15.55L5.06 13.92L2.62 13.53L2.62 10.47L5.06 10.08L5.74 8.45L4.29 6.45L6.45 4.29L8.45 5.74L10.08 5.06L10.47 2.62L13.53 2.62L13.92 5.06L15.55 5.74L17.55 4.29L19.71 6.45L18.26 8.45z"/><circle cx="12" cy="12" r="3"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    chatoff: '<path d="M4 5h16v11H9l-5 4zM3 3l18 18"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M9.9 9.9a3 3 0 1 0 4.2 4.2"/><path d="M10.7 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a13 13 0 0 1-1.7 2.7"/><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M2 2l20 20"/>',
    play: '<path d="M7 4v16l13-8z"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4M12 13v4M8 21h8M9 17h6v4H9z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    warn: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5S14 15 15 15h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    note: '<path d="M5 4h14v16H5z"/><path d="M9 9h6M9 13h6M9 17h3"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    heart: '<path d="M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/>',
    rocket: '<path d="M12 15l-3-3c1.8-4.8 5.4-8.4 12-9-.6 6.6-4.2 10.2-9 12z"/><path d="M9 12H5l2.5-3.5H11M12 15v4l3.5-2.5V13M6 16c-1.5.5-2.5 3.5-2.5 4.5 1 0 4-1 4.5-2.5"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z"/>',
    bug: '<rect x="7" y="8" width="10" height="12" rx="5"/><path d="M12 8v12M7 13H3M21 13h-4M8 9 5 6M16 9l3-3M7 18l-3 2M17 18l3 2M9 5a3 3 0 0 1 6 0"/>',
    // from Lucide (ISC license): swords, wifi, ban, log-out, handshake, pin, crown, reply, calendar, image
    swords: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2"/>',
    wifi: '<path d="M12 20h.01M2 8.82a15 15 0 0 1 20 0M5 12.86a10 10 0 0 1 14 0M8.5 16.43a5 5 0 0 1 7 0"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>',
    headset: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="7" rx="2"/><rect x="16.5" y="14" width="4.5" height="7" rx="2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.7.3-1.2.9-1.2 1.7v.4M12 17.4h.01"/>',
    handshake: '<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8"/>',
    live: '<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="9"/>',
    at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
    hash: '<path d="M5 9h14M5 15h14M10.5 4 8.5 20M15.5 4l-2 16"/>',
    speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    crown: '<path d="M11.56 3.27a.5.5 0 0 1 .88 0l2.95 5.6a1 1 0 0 0 1.52.3l4.27-3.67a.5.5 0 0 1 .8.52l-2.83 10.25a1 1 0 0 1-.96.73H5.81a1 1 0 0 1-.96-.73L2.02 6.02a.5.5 0 0 1 .8-.52l4.27 3.67a1 1 0 0 0 1.52-.3z"/><path d="M5 21h14"/>',
    reply: '<path d="M20 18v-2a4 4 0 0 0-4-4H4"/><path d="m9 17-5-5 5-5"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    // 3.8: calls with video, forwarding, stickers
    video: '<path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 11"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
    videoOff: '<path d="M10.7 6H14a2 2 0 0 1 2 2v3.3l1 1L22 7v10M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2M2 2l20 20"/>',
    screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    forward: '<path d="m15 17 5-5-5-5"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>',
    sticker: '<path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9.5L21 14.5V5a2 2 0 0 0-2-2z"/><path d="M14 21v-4a3 3 0 0 1 3-3h4M8 13h.01M16 9h.01M10 16s.8 1 2 1"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    bellOff: '<path d="M8.7 3.9A6 6 0 0 1 18 9v5M18 18H4l2-2v-5a6 6 0 0 1 .3-1.8M10 20a2 2 0 0 0 4 0M2 2l20 20"/>',
    unread: '<path d="M22 12a10 10 0 1 1-6-9.2"/><circle cx="19" cy="5" r="3"/>',
    sparkle: '<path d="M9.94 14.06 4 12l5.94-2.06L12 4l2.06 5.94L20 12l-5.94 2.06L12 20z"/><path d="M19 3v4M17 5h4M5 17v3M3.5 18.5h3"/>',
    wrapped: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 13h18M12 8c-2-4-6-4-6-1.5S10 8 12 8zM12 8c2-4 6-4 6-1.5S14 8 12 8z"/>'
};

// an icon as a CSS url(): a mask (black) or a picture in one colour, for ::before / ::after and backgrounds
function iconUrl(name, fill, color) {
    const c = color || 'black';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${fill ? c : 'none'}" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.info}</svg>`;
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
// ready-made masks: -webkit-mask: var(--fc-i-check) center / contain no-repeat; background: currentColor
const MASKS = ['check', 'close', 'swords', 'star', 'user', 'ban', 'copy', 'edit', 'handshake', 'search', 'at', 'bell'];

const STYLE = `
:root {
  ${MASKS.map(n => '--fc-i-' + n + ': ' + iconUrl(n) + ';').join('\n  ')}
  --fc-i-star-fill: ${iconUrl('star', true)};
  --fc-navy: #0d0f1f; --fc-blurple: #4f63f0; --fc-violet: #8b5cf6; --fc-cyan: #22e3f2;
  --fc-brand: linear-gradient(135deg, #4f63f0, #8b5cf6);
  --fc-accent: var(--dc-blurple, #5865f2); --fc-accent-h: var(--dc-blurple-h, #4752c4); --fc-accent-soft: var(--dc-accent-soft, rgba(88,101,242,.22));
  /* 3.11: text on the accent colour -- white, or dark on a light accent (the theme sets --dc-on-accent) */
  --fc-on-accent: var(--dc-on-accent, #fff);
  --fc-success: var(--dc-green, #23a55a); --fc-danger: var(--dc-red, #f23f43); --fc-warning: var(--dc-yellow, #f0b232); --fc-link: var(--dc-link, #00a8fc);
  --fc-s0: var(--dc-float, #111214); --fc-s1: var(--dc-bg3, #1e1f22); --fc-s2: var(--dc-bg2, #2b2d31); --fc-s3: var(--dc-bg, #313338); --fc-s4: var(--dc-select, #35373c);
  --fc-hover: var(--dc-hover, rgba(255,255,255,.04)); --fc-divider: var(--dc-divider, #3f4147); --fc-input: var(--dc-input, #1e1f22);
  --fc-btn: var(--dc-btn, #4e5058); --fc-btn-h: var(--dc-btn-h, #6d6f78);
  --fc-text: var(--dc-text, #dbdee1); --fc-head: var(--dc-head, #f2f3f5); --fc-muted: var(--dc-muted, #949ba4); --fc-faint: var(--dc-faint, #6d6f78);
  --fc-r1: 4px; --fc-r2: 8px; --fc-r3: 12px; --fc-r4: 16px; --fc-pill: 999px;
  --fc-sh1: 0 1px 3px rgba(0,0,0,.3); --fc-sh2: 0 2px 6px rgba(0,0,0,.22), 0 12px 32px -6px rgba(0,0,0,.5); --fc-sh3: 0 8px 24px rgba(0,0,0,.35), 0 32px 80px -12px rgba(0,0,0,.7);
  --fc-glow: 0 0 24px rgba(79,99,240,.45);
  /* 3.13 elevation: how high a surface sits. Lit from above: a faint highlight along the top edge, a hairline,
     and a shadow that grows softer and longer the higher it floats.
     0 = the line under a bar, 1 = cards and groups on a page, 2 = pop-overs, menus, toasts, 3 = modals and Settings */
  --fc-elev-0: 0 1px 0 rgba(0,0,0,.16), 0 2px 6px -2px rgba(0,0,0,.28);
  --fc-elev-1: inset 0 1px 0 var(--fc-tint-1), inset 0 0 0 1px var(--fc-divider), 0 1px 2px rgba(0,0,0,.18);
  --fc-elev-2: inset 0 1px 0 var(--fc-tint-2), 0 0 0 1px var(--fc-divider), var(--fc-sh2);
  --fc-elev-3: inset 0 1px 0 var(--fc-tint-3), 0 0 0 1px var(--fc-divider), var(--fc-sh3);
  /* 3.9: outlines and selection rings (box-shadows that draw a border) */
  --fc-edge: inset 0 0 0 1px var(--fc-divider); --fc-edge-out: 0 0 0 1px var(--fc-divider);
  --fc-ring: 0 0 0 2px var(--fc-accent); --fc-ring-in: inset 0 0 0 2px var(--fc-accent);
  /* see-through black (shades, shadows on pictures) and white (lifts on dark panels) */
  --fc-scrim-1: rgba(0,0,0,.25); --fc-scrim-2: rgba(0,0,0,.35); --fc-scrim-3: rgba(0,0,0,.5); --fc-scrim-4: rgba(0,0,0,.6);
  --fc-tint-1: rgba(255,255,255,.04); --fc-tint-2: rgba(255,255,255,.06); --fc-tint-3: rgba(255,255,255,.08); --fc-tint-4: rgba(255,255,255,.12);
  /* the type scale: 15 is chat text, 13 most of the interface, 18+ headings */
  --fc-fs-2xs: 10px; --fc-fs-xs: 11px; --fc-fs-sm: 12px; --fc-fs-ui: 13px; --fc-fs-md: 14px; --fc-fs-chat: 15px; --fc-fs-lg: 16px;
  --fc-fs-h3: 18px; --fc-fs-xl: 20px; --fc-fs-2xl: 24px;
  /* the arcade screens (VS / results, Wrapped, celebrations, log-in): always dark, never themed */
  --fc-arc-bg: #0b0a0d; --fc-arc-gold: #ffd166; --fc-arc-gold-ink: #3a2400; --fc-arc-muted: #8a90b8; --fc-arc-text: #dde1f5; --fc-arc-win: #57f287; --fc-arc-lose: #ff6b6b;
  --fc-z-page: 20; --fc-z-modal: 1000; --fc-z-float: 100000; --fc-z-pop: 100001; --fc-z-stack: 100002; --fc-z-toast: 100004; --fc-z-top: 2147483000;
  --fc-fast: .12s; --fc-med: .2s; --fc-slow: .35s; --fc-ease: cubic-bezier(.2,.8,.2,1);
  --fc-spring: cubic-bezier(.3,1.45,.5,1); --fc-out: 150ms; --fc-move: 1;
  --fc-font: var(--dc-font, 'gg sans', 'Noto Sans', 'Segoe UI', sans-serif);
}
html.fc-still *, html.fc-still *::before, html.fc-still *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition-duration: 0s !important; }
/* Animations: Subtle = shorter, and fades without the movement */
html.fc-subtle { --fc-fast: .08s; --fc-med: .12s; --fc-slow: .18s; --fc-move: 0; }
@keyframes fcIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes fcPop { from { opacity: 0; transform: scale(calc(1 - .04 * var(--fc-move, 1))) translateY(calc(4px * var(--fc-move, 1))); } to { opacity: 1; transform: none; } }
@keyframes fcRise { from { opacity: 0; transform: translateY(calc(8px * var(--fc-move, 1))); } to { opacity: 1; transform: none; } }
@keyframes fcSlide { from { opacity: 0; transform: translateX(calc(24px * var(--fc-move, 1))); } to { opacity: 1; transform: none; } }
@keyframes fcOut { from { opacity: 1; } to { opacity: 0; transform: scale(calc(1 - .03 * var(--fc-move, 1))); } }
@keyframes fcFadeOut { from { opacity: 1; } to { opacity: 0; } }
/* closing: pop-ups and modals shrink away, pages and the modal's shade fade */
.fc-pop.fc-out, .fc-mask.fc-out > .fc-modal { animation: fcOut var(--fc-out) ease both !important; pointer-events: none; }
.fc-mask.fc-out, .fc-page.fc-out { animation: fcFadeOut var(--fc-out) ease both !important; pointer-events: none; }
/* player cards (3.2): spring in, fade out */
@keyframes fcCardIn { from { opacity: 0; transform: translateY(calc(6px * var(--fc-move, 1))) scale(calc(1 - .05 * var(--fc-move, 1))); } to { opacity: 1; transform: none; } }
.fc-cardpop { animation: fcCardIn var(--fc-slow) var(--fc-spring) both; }
.fc-cardpop.fc-out { animation: fcOut var(--fc-out) ease both !important; pointer-events: none; }
/* buttons give a little when pressed */
.fc-btn { transition: background-color var(--fc-fast) ease, box-shadow var(--fc-fast) ease, transform var(--fc-fast) var(--fc-ease), filter var(--fc-fast) ease; }
.fc-btn:active:not([disabled]) { transform: scale(calc(1 - .03 * var(--fc-move, 1))); }
@keyframes fcSpin { to { transform: rotate(360deg); } }
/* ui.celebrate: a full-screen moment with a burst of confetti (rank-ups, the thank-you for a new install) */
#fcCeleb { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: var(--fc-z-top); display: flex; flex-direction: column; align-items: center;
    justify-content: center; overflow: hidden; cursor: pointer; background: radial-gradient(ellipse at 50% 45%, #2a1d4a 0%, var(--fc-navy) 70%);
    font-family: var(--fc-font); text-align: center; animation: fcIn .3s ease both; }
#fcCeleb.out { opacity: 0; transition: opacity var(--fc-slow) ease; }
#fcCeleb .glow { position: absolute; width: 70vmin; height: 70vmin; border-radius: 50%; background: radial-gradient(circle, var(--c), transparent 65%); opacity: .35;
    animation: fcCelebPulse 1.6s ease-in-out infinite alternate; }
@keyframes fcCelebPulse { to { transform: scale(1.15); opacity: .55; } }
#fcCeleb .big { position: relative; max-width: 90vw; font-size: var(--big, 14vmin); line-height: 1.05; font-weight: 900; font-style: italic; color: #fff; letter-spacing: -.02em;
    text-shadow: 0 0 4vmin rgba(79,99,240,.8), 0 1vmin 0 #2b2f8a; animation: fcCelebPunch .6s .1s cubic-bezier(.2,1.7,.4,1) both; }
@keyframes fcCelebPunch { from { opacity: 0; transform: scale(.2); } to { opacity: 1; transform: none; } }
#fcCeleb .mid { position: relative; margin-top: 3vmin; animation: fcRise .5s .5s both; }
#fcCeleb .sub { position: relative; max-width: 80vw; margin-top: 3vmin; font-size: 2.6vmin; font-weight: 700; letter-spacing: .3em; text-transform: uppercase; color: rgba(255,255,255,.75);
    animation: fcRise .5s .7s both; }
#fcCeleb .note { position: relative; max-width: 70vw; margin-top: 2vmin; font-size: 1.9vmin; color: rgba(255,255,255,.55); animation: fcRise .5s .9s both; }
#fcCeleb .hint { position: absolute; right: 2.4vmin; bottom: 2vmin; font-size: 1.6vmin; color: rgba(255,255,255,.35); }
#fcCeleb .bit { position: absolute; left: 50%; top: 45%; width: 1.6vmin; height: 1.6vmin; border-radius: .3vmin; animation: fcCelebBurst 1.8s cubic-bezier(.1,.8,.3,1) both; }
@keyframes fcCelebBurst { from { transform: translate(0,0) rotate(0); opacity: 1; } to { transform: translate(var(--x), var(--y)) rotate(var(--r)); opacity: 0; } }
/* 3.9: the small one, top-right under the header (clear of the message box) */
#fcCelebS { position: fixed; right: 24px; top: 72px; z-index: var(--fc-z-top); pointer-events: none; font-family: var(--fc-font); transition: opacity var(--fc-slow), transform var(--fc-slow); }
#fcCelebS.out { opacity: 0; transform: translateY(-12px); }
#fcCelebS .card { position: relative; display: flex; align-items: center; min-width: 240px; max-width: 360px; padding: 14px 18px 14px 14px; border-radius: 14px; pointer-events: auto; cursor: pointer;
    background: linear-gradient(135deg, #2a1d4a, #121428); color: #fff; box-shadow: 0 12px 40px var(--fc-scrim-3), 0 0 0 1px var(--fc-tint-3), 0 0 28px -4px var(--c);
    animation: fcCelebSIn .55s cubic-bezier(.2,1.5,.4,1) both; }
@keyframes fcCelebSIn { from { opacity: 0; transform: translateY(-24px) scale(calc(1 - .3 * var(--fc-move))); } }
#fcCelebS .ic { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-right: 12px; border-radius: 50%;
    background: var(--c); box-shadow: 0 0 16px var(--c); animation: fcCelebPunch .5s .15s cubic-bezier(.2,1.7,.4,1) both; }
#fcCelebS .ic .fc-ic { width: 24px; height: 24px; color: #fff; }
#fcCelebS .tx { display: flex; flex-direction: column; min-width: 0; }
#fcCelebS .tx b { font-size: var(--fc-fs-lg); font-weight: 900; font-style: italic; letter-spacing: .02em; text-transform: uppercase; line-height: 1.15; }
#fcCelebS .tx .mid { margin-top: 3px; font-size: var(--fc-fs-md); font-weight: 600; }
#fcCelebS .tx small { margin-top: 3px; font-size: var(--fc-fs-ui); color: rgba(255,255,255,.7); }
#fcCelebS .bit { position: absolute; left: 34px; top: 30px; width: 8px; height: 8px; border-radius: 2px; animation: fcCelebBurst 1.4s cubic-bezier(.1,.8,.3,1) both; pointer-events: none; }

.fc-ic { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; vertical-align: middle; }
.fc-muted { color: var(--fc-muted); }
.fc-row { display: flex; align-items: center; }
.fc-row > * + * { margin-left: 8px; }
.fc-grow { flex: 1; min-width: 0; }
.fc-kbd { display: inline-block; padding: 0 5px; border-radius: 3px; font: 600 var(--fc-fs-xs)/16px var(--fc-font); background: var(--fc-s1); border: 1px solid var(--fc-divider); color: var(--fc-text); }
.fc-spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--fc-s4); border-top-color: var(--fc-accent); animation: fcSpin .8s linear infinite; display: inline-block; }

/* 3.3: Discord 2025 sizes -- 36 / 28 / 44 px, rounder corners */
.fc-btn { display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 16px; border: 0; border-radius: var(--fc-r2);
  font: 500 var(--fc-fs-md)/1 var(--fc-font); color: var(--fc-on-accent); background: var(--fc-accent); cursor: pointer; white-space: nowrap; user-select: none;
  transition: background var(--fc-fast), color var(--fc-fast), opacity var(--fc-fast), box-shadow var(--fc-fast); text-decoration: none; }
.fc-btn:hover { background: var(--fc-accent-h); }
.fc-btn:active { transform: translateY(1px); }
.fc-btn > .fc-ic { width: 16px; height: 16px; margin-right: 6px; }
.fc-btn.sec, .fc-btn.danger, .fc-btn.success, .fc-btn.brand { color: #fff; }
.fc-btn.sec { background: var(--fc-btn); }
.fc-btn.sec:hover { background: var(--fc-btn-h); }
.fc-btn.ghost { background: transparent; color: var(--fc-text); }
.fc-btn.ghost:hover { background: var(--fc-hover); color: var(--fc-head); }
.fc-btn.danger { background: var(--fc-danger); }
.fc-btn.danger:hover { background: var(--fc-danger); }
.fc-btn.success { background: var(--fc-success); }
.fc-btn.success:hover { background: #1a8d4b; }
.fc-btn.brand { background: var(--fc-brand); box-shadow: var(--fc-glow); }
.fc-btn.sm { height: 28px; padding: 0 10px; border-radius: 6px; font-size: var(--fc-fs-ui); }
.fc-btn.sm > .fc-ic { width: 14px; height: 14px; margin-right: 4px; }
.fc-btn.lg { height: 44px; padding: 0 22px; border-radius: 10px; font-size: var(--fc-fs-chat); }
.fc-btn.icon { width: 36px; padding: 0; }
.fc-btn.icon > .fc-ic { margin: 0; }
.fc-btn.sm.icon { width: 28px; }
.fc-btn[disabled], .fc-btn.is-off { opacity: .5; cursor: default; transform: none !important; }
.fc-btn[disabled]:hover { filter: none; }
/* 3.9: keyboard focus (Tab) shows where you are; a mouse click doesn't */
.fc-btn:focus { outline: none; }
/* (4.2: html.fc-keys instead of :focus-visible, which Chromium 80 doesn't know -- it drops the whole rule) */
[data-fc-key]:focus { outline: none; }
html.fc-keys .fc-btn:focus, html.fc-keys .fc-select:focus, html.fc-keys [data-fc-key]:focus, html.fc-keys [role="button"]:focus, html.fc-keys .fc-switch input:focus + * {
  outline: 2px solid var(--fc-accent) !important; outline-offset: 2px; }
/* an input with something wrong in it (class fc-bad, or aria-invalid) */
.fc-input.fc-bad, .fc-input[aria-invalid="true"], .fc-select.fc-bad { box-shadow: inset 0 0 0 1px var(--fc-danger) !important; }
.fc-input.fc-bad:focus, .fc-input[aria-invalid="true"]:focus { box-shadow: inset 0 0 0 2px var(--fc-danger) !important; }
.fc-err { margin-top: 4px; font-size: var(--fc-fs-sm); color: var(--fc-danger); }

.fc-chip { display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border-radius: var(--fc-pill); background: var(--fc-btn);
  color: var(--fc-text); font: 600 var(--fc-fs-sm)/1 var(--fc-font); white-space: nowrap; cursor: default; }
.fc-chip[data-act] { cursor: pointer; }
.fc-chip[data-act]:hover { background: var(--fc-btn-h); }
.fc-chip.on { background: var(--fc-accent-soft); color: var(--fc-head); box-shadow: inset 0 0 0 1px var(--fc-accent); }
.fc-chip > .fc-ic { width: 12px; height: 12px; margin-right: 4px; }
.fc-tag { display: inline-block; flex: none; width: var(--sz, 18px); height: var(--sz, 18px); vertical-align: middle; line-height: 0; }
.fc-tag > img { display: block; width: 100%; height: 100%; }
.fc-tag.nf { width: auto; min-width: var(--sz, 18px); padding: 0 4px; border-radius: var(--fc-r1); text-align: center;
  font: 800 var(--fc-fs-xs)/var(--sz, 18px) var(--fc-font); color: #111; background: var(--c, #9aa4b2); }
.fc-tag.nf::before { content: attr(data-r); }
.fc-ic.inl { width: 1.1em; height: 1.1em; vertical-align: -.2em; margin-right: .3em; }
.fc-ic.fill { fill: currentColor; }
.fc-badnet { color: var(--fc-danger) !important; font-weight: 700; }
.fc-flag { width: 20px !important; height: 14px !important; object-fit: cover; border-radius: 2px; vertical-align: -2px; }
.fc-badge { display: inline-block; min-width: 16px; height: 16px; padding: 0 4px; border-radius: var(--fc-pill); text-align: center;
  font: 700 var(--fc-fs-xs)/16px var(--fc-font); color: #fff; background: var(--fc-danger); }

.fc-card { background: var(--fc-s2); border-radius: var(--fc-r3); padding: 16px; color: var(--fc-text); font-family: var(--fc-font); box-shadow: var(--fc-elev-1); }
.fc-card.raised { box-shadow: var(--fc-elev-2); }
/* 3.14: small labels in sentence case (Discord 2025), not tracked-out caps */
.fc-card-h { display: flex; align-items: center; margin: 0 0 12px; font: 600 var(--fc-fs-ui)/1.2 var(--fc-font); color: var(--fc-muted); }
.fc-card-h > .fc-ic { width: 14px; height: 14px; margin-right: 6px; }
.fc-tile { display: inline-block; vertical-align: top; min-width: 96px; padding: 12px 14px; border-radius: var(--fc-r3); background: var(--fc-s1); box-shadow: var(--fc-edge); }
.fc-tile .v { font: 700 var(--fc-fs-2xl)/1.1 var(--fc-font); color: var(--fc-head); }
.fc-tile .k { margin-top: 4px; font: 600 var(--fc-fs-sm)/1.25 var(--fc-font); color: var(--fc-muted); }
.fc-tile .k::first-letter { text-transform: uppercase; }
.fc-tile .s { margin-top: 2px; font: var(--fc-fs-sm)/1.3 var(--fc-font); color: var(--fc-muted); }
.fc-tile.up .v { color: var(--fc-success); }
.fc-tile.down .v { color: var(--fc-danger); }

.fc-tabs { display: flex; align-items: center; border-bottom: 1px solid var(--fc-divider); }
.fc-tab { position: relative; padding: 8px 2px; margin-right: 18px; font: 500 var(--fc-fs-md)/1 var(--fc-font); color: var(--fc-muted); cursor: pointer; }
.fc-tab:hover { color: var(--fc-text); }
.fc-tab.on { color: var(--fc-head); }
.fc-tab.on::after { content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; border-radius: 2px; background: var(--fc-accent);
    animation: fcTabIn var(--fc-med) var(--fc-ease) both; }
@keyframes fcTabIn { from { transform: scaleX(.3); opacity: 0; } to { transform: none; opacity: 1; } }
.fc-tab .n { margin-left: 6px; font-size: var(--fc-fs-sm); color: var(--fc-faint); }

.fc-switch-in { position: absolute; opacity: 0; width: 1px; height: 1px; pointer-events: none; }
.fc-switch { position: relative; flex: none; width: 40px; height: 24px; border-radius: var(--fc-r3); background: #80848e; transition: background var(--fc-med); cursor: pointer; }
.fc-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff;
  transition: transform var(--fc-med) var(--fc-spring), width var(--fc-fast) ease; box-shadow: 0 1px 2px var(--fc-scrim-2); }
/* the knob stretches a little while you press it, then springs across */
.fc-switch:active::after { width: 22px; }
.fc-switch-in:checked + .fc-switch:active::after { transform: translateX(12px); }
.fc-switch-in:checked + .fc-switch { background: var(--fc-success); }
.fc-switch-in:checked + .fc-switch::after { transform: translateX(16px); }
.fc-switch-in:focus + .fc-switch { box-shadow: 0 0 0 2px var(--fc-link); }
.fc-input, .fc-select { height: 38px; padding: 0 12px; border: 0; border-radius: var(--fc-r2); background: var(--fc-input); color: var(--fc-text);
  font: var(--fc-fs-md) var(--fc-font); outline: none; box-sizing: border-box; }
.fc-input:focus, .fc-select:focus { box-shadow: var(--fc-ring); }
.fc-input.fc-color { width: 48px; padding: 2px; cursor: pointer; }
.fc-select { padding-right: 6px; cursor: pointer; }
.fc-slider { -webkit-appearance: none; width: 160px; height: 6px; border-radius: 3px; background: var(--fc-s4); outline: none; cursor: pointer; }
.fc-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 22px; border-radius: 3px; background: #fff; box-shadow: var(--fc-sh1); cursor: grab; }
.fc-slider-v { flex: none; width: 44px; margin-left: 8px; text-align: right; font: var(--fc-fs-sm) var(--fc-font); color: var(--fc-muted); }

.fc-set { color: var(--fc-text); font-family: var(--fc-font); }
.fc-set-title { margin: 0 0 4px; font: 600 var(--fc-fs-lg)/1.3 var(--fc-font); color: var(--fc-head); }
.fc-set-reset { float: right; margin: -2px 0 0 8px; color: var(--fc-muted); }
.fc-set-title small { display: block; margin: 2px 0 4px; font: 400 var(--fc-fs-sm)/1.4 var(--fc-font); color: var(--fc-muted); }
.fc-set-title small::first-letter { text-transform: uppercase; }
.fc-set-row[hidden], .fc-set [hidden] { display: none !important; }
.fc-field { position: relative; display: flex; align-items: center; min-height: 40px; padding: 8px 0; border-bottom: 1px solid var(--fc-divider); cursor: default; }
label.fc-field { cursor: pointer; }
.fc-set-row:last-child .fc-field { border-bottom: 0; }
.fc-field-text { flex: 1; min-width: 0; margin-right: 12px; }
.fc-field-text b { display: block; font: 500 var(--fc-fs-md)/1.3 var(--fc-font); color: var(--fc-text); }
.fc-field-text small { display: block; margin-top: 2px; font: var(--fc-fs-sm)/1.35 var(--fc-font); color: var(--fc-muted); }
.fc-new { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: var(--fc-r2); vertical-align: 1px;
  font: 800 var(--fc-fs-2xs)/16px var(--fc-font); letter-spacing: .04em; text-transform: uppercase; color: #fff; background: var(--fc-danger); }
.fc-set-row.fc-changed .fc-field-text > b::after { content: ''; display: inline-block; width: 6px; height: 6px; margin-left: 7px; border-radius: 50%;
  vertical-align: 2px; background: var(--fc-accent); }
/* the message box keeps its own layer (3.11): without it, the GIF / Aa buttons in it (z-index 50) poked
   through Fightcord's pages (DMs, lobbies) whenever the chat background was off */
.channelContent .chatWrapper > .chatInput { position: relative; z-index: 2; }
.fc-note { margin: 8px 0; padding: 8px 12px; border-radius: var(--fc-r2); background: var(--fc-s1); font: var(--fc-fs-sm)/1.45 var(--fc-font); color: var(--fc-muted); }

.fc-avatar { position: relative; display: inline-block; flex: none; width: var(--sz, 32px); height: var(--sz, 32px); vertical-align: middle; }
.fc-avatar > img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; background: var(--fc-s4); display: block; }
.fc-avatar > .st { position: absolute; right: -2px; bottom: -2px; width: 30%; height: 30%; min-width: 8px; min-height: 8px; border-radius: 50%;
  border: 3px solid var(--ring, var(--fc-s2)); background: #80848e; box-sizing: content-box; }
.fc-avatar > .st.on { background: var(--fc-success); }
.fc-avatar > .st.away { background: var(--fc-warning); }
.fc-avatar > .st.playing { background: var(--fc-danger); }

.fc-progress { position: relative; height: 6px; border-radius: var(--fc-pill); background: var(--fc-s4); overflow: hidden; }
.fc-progress > i { position: absolute; top: 0; left: 0; bottom: 0; border-radius: inherit; background: var(--c, var(--fc-accent)); transition: width var(--fc-slow) var(--fc-ease); }
.fc-ring { display: inline-block; vertical-align: middle; }
.fc-ring .bg { stroke: var(--fc-s4); }
.fc-ring .fg { stroke: var(--c, var(--fc-accent)); transition: stroke-dashoffset var(--fc-slow) var(--fc-ease); }
.fc-ring text { fill: var(--fc-head); font: 700 var(--fc-fs-xs) var(--fc-font); }

.fc-empty { padding: 32px 16px; text-align: center; color: var(--fc-muted); font-family: var(--fc-font); }
.fc-empty > .fc-ic { width: 40px; height: 40px; margin-bottom: 10px; stroke-width: 1.5; opacity: .7; }
.fc-empty .t { font: 600 var(--fc-fs-lg)/1.3 var(--fc-font); color: var(--fc-head); }
.fc-empty .s { margin-top: 4px; font: var(--fc-fs-ui)/1.45 var(--fc-font); }
.fc-empty .fc-btn { margin-top: 14px; }

.fc-pop { position: fixed; z-index: var(--fc-z-pop); min-width: 180px; max-width: calc(100vw - 24px); max-height: calc(100vh - 24px); overflow: auto;
  padding: 8px; border-radius: var(--fc-r3); background: var(--fc-s0); color: var(--fc-text); box-shadow: var(--fc-elev-2);
  font: var(--fc-fs-md)/1.4 var(--fc-font); animation: fcPop var(--fc-fast) var(--fc-ease) both; box-sizing: border-box; }
.fc-pop.fc-pop-card:not(.fc-out) { animation: fcCardIn var(--fc-slow) var(--fc-spring) both; }
.fc-menu-item { display: flex; align-items: center; padding: 7px 8px; border-radius: 6px; cursor: pointer; color: var(--fc-text); }
.fc-menu-item:hover { background: var(--fc-s4); color: var(--fc-head); }
.fc-menu-item.danger { color: var(--fc-danger); }
.fc-menu-item.danger:hover { background: var(--fc-danger); color: #fff; }
.fc-menu-item > .fc-ic { width: 16px; height: 16px; margin-right: 8px; }
.fc-menu-sep { height: 1px; margin: 4px 6px; background: var(--fc-divider); }

.fc-mask { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: var(--fc-z-modal); display: flex; align-items: center; justify-content: center;
  background: rgba(0,0,0,.72); animation: fcIn var(--fc-med) ease both; }
.fc-modal { width: var(--w, 440px); max-width: calc(100vw - 32px); max-height: calc(100vh - 48px); display: flex; flex-direction: column;
  border-radius: var(--fc-r2); background: var(--fc-s3); color: var(--fc-text); box-shadow: var(--fc-elev-3); overflow: hidden;
  font: var(--fc-fs-md)/1.45 var(--fc-font); animation: fcPop var(--fc-med) var(--fc-ease) both; }
.fc-modal-h { display: flex; align-items: center; padding: 16px 16px 8px; font: 700 var(--fc-fs-xl)/1.25 var(--fc-font); color: var(--fc-head); }
.fc-modal-h .fc-btn.icon { margin-left: auto; }
.fc-modal-b { padding: 8px 16px 16px; overflow: auto; }
.fc-modal-f { display: flex; justify-content: flex-end; padding: 16px; background: var(--fc-s2); }
.fc-modal-f > .fc-btn + .fc-btn { margin-left: 8px; }

.fc-page { position: fixed; top: 0; bottom: 0; right: 0; left: var(--fcd-left, 72px); z-index: var(--fc-z-page); display: flex; flex-direction: column;
  background: var(--fc-s3); color: var(--fc-text); font: var(--fc-fs-md)/1.45 var(--fc-font); animation: fcPageIn var(--fc-slow) var(--fc-ease) both; }
@keyframes fcPageIn { from { opacity: 0; transform: translateY(calc(10px * var(--fc-move, 1))); } to { opacity: 1; transform: none; } }
.fc-enter { animation: fcRise var(--fc-med) var(--fc-ease) both; }
.fc-skel i { display: block; margin-bottom: 6px; border-radius: var(--fc-r2); background: linear-gradient(90deg, rgba(255,255,255,.03), var(--fc-tint-3), rgba(255,255,255,.03));
  background-size: 200% 100%; animation: fcShim 1.2s linear infinite; }
@keyframes fcShim { from { background-position: 200% 0; } to { background-position: -200% 0; } }
html.fc-still .fc-skel i { animation: none !important; }
/* the Discover browse sidebar takes another 232px */
html.fcd-browse .fc-page { left: calc(var(--fcd-left, 72px) + 232px); }
.fc-page-h { flex: none; display: flex; align-items: center; height: 48px; padding: 0 16px; border-bottom: 1px solid var(--fc-divider); box-shadow: var(--fc-elev-0); }
.fc-page-h .t { display: flex; align-items: center; font: 600 var(--fc-fs-lg)/1 var(--fc-font); color: var(--fc-head); }
.fc-page-h .t > .fc-ic { margin-right: 8px; color: var(--fc-muted); }
.fc-page.bare > .fc-page-h { display: none; }
.fc-page-h .tools { display: flex; align-items: center; margin-left: auto; }
.fc-page-h .tools > * + * { margin-left: 8px; }
.fc-page-b { flex: 1; min-height: 0; overflow: auto; padding: 16px 24px 32px; }

.fc-toasts { position: fixed; right: 24px; bottom: 24px; z-index: var(--fc-z-toast); display: flex; flex-direction: column-reverse; align-items: flex-end; pointer-events: none; }
.fc-toast { pointer-events: auto; width: 340px; max-width: calc(100vw - 48px); margin-top: 8px; padding: 12px 14px; box-sizing: border-box;
  border-radius: var(--fc-r2); border-left: 3px solid var(--c, var(--fc-accent)); background: var(--fc-s0); color: var(--fc-text);
  box-shadow: var(--fc-elev-2); font: var(--fc-fs-md)/1.4 var(--fc-font); animation: fcSlide var(--fc-med) var(--fc-ease) both; cursor: pointer; }
.fc-toast.out { opacity: 0; transform: translateX(24px); transition: opacity var(--fc-med), transform var(--fc-med); }
.fc-toast.success { --c: var(--fc-success); }
.fc-toast.danger { --c: var(--fc-danger); }
.fc-toast.warning { --c: var(--fc-warning); }
.fc-toast .t { display: flex; align-items: center; font-weight: 600; color: var(--fc-head); }
.fc-toast .t > .fc-ic { margin-right: 8px; color: var(--c, var(--fc-accent)); }
.fc-toast .s { margin-top: 2px; font-size: var(--fc-fs-sm); color: var(--fc-muted); }
.fc-toast .a { display: flex; margin-top: 10px; }
.fc-toast .a > .fc-btn + .fc-btn { margin-left: 8px; }

.fc-chart { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; width: 100%;
    font-family: var(--fc-font); font-size: var(--fc-fs-xs); color: var(--fc-muted); font-variant-numeric: tabular-nums; }
.fc-chart.has-y { grid-template-columns: 3.6em minmax(0, 1fr); }
.fc-chart-plot { position: relative; grid-column: -2; grid-row: 1; margin: 8px 0; }
.fc-chart-plot svg { position: absolute; top: 0; left: 0; width: 100%; height: 100%; overflow: visible; }
.fc-chart .grid { stroke: var(--fc-divider); stroke-width: 1; vector-effect: non-scaling-stroke; }
.fc-chart .ln { fill: none; stroke: var(--c, var(--fc-accent)); stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.fc-chart .g0 { stop-color: var(--c, var(--fc-accent)); stop-opacity: .3; }
.fc-chart .g1 { stop-color: var(--c, var(--fc-accent)); stop-opacity: 0; }
.fc-chart .dot { position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; background: var(--c, var(--fc-accent)); box-shadow: 0 0 0 2px var(--fc-s2); }
.fc-chart-y { position: relative; grid-column: 1; grid-row: 1; margin: 8px 10px 8px 0; }
.fc-chart-y span { position: absolute; right: 0; transform: translateY(-50%); line-height: 1; white-space: nowrap; }
.fc-chart-x { position: relative; grid-column: -2; grid-row: 2; height: 1.5em; }
.fc-chart-x span { position: absolute; top: 2px; transform: translateX(-50%); white-space: nowrap; }
.fc-chart-x span.l { transform: none; }
.fc-chart-x span.r { transform: translateX(-100%); }
.fc-chart-bars { display: flex; align-items: stretch; justify-content: center; }
.fc-chart-bars .col { flex: 1 1 0; min-width: 0; max-width: 72px; display: flex; flex-direction: column; }
.fc-chart-bars .col + .col { margin-left: 8px; }
.fc-chart-bars .track { position: relative; flex: 1; display: flex; flex-direction: column; justify-content: flex-end; padding-top: 18px; border-bottom: 1px solid var(--fc-tint-3); }
.fc-chart-bars .bar { position: relative; display: block; min-height: 2px; font-style: normal; border-radius: var(--fc-r1) var(--fc-r1) 0 0; background: var(--c, var(--fc-accent));
    transition: filter var(--fc-fast) ease; }
.fc-chart-bars .col:hover .bar { filter: brightness(1.15); }
.fc-chart-bars .v { position: absolute; left: 50%; bottom: 100%; transform: translateX(-50%); padding-bottom: 3px; font-weight: 700; color: var(--fc-head); white-space: nowrap; }
.fc-chart-bars .l { margin-top: 5px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--fc-text); font-size: var(--fc-fs-sm); }
.fc-chart-bars .s { margin-top: 1px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--fc-muted); font-size: var(--fc-fs-xs); }
.fc-chart-bars.mid .track::before { content: ''; position: absolute; left: 0; right: -8px; bottom: calc((100% - 18px) * var(--mid)); border-top: 1px dashed var(--fc-muted); opacity: .45; }
.fc-chart-bars.mid .col:last-child .track::before { right: 0; }

/* card building blocks (ui.cardHead / ui.stats / ui.warn), 2.13; the Discord 2025 pop-out look, 3.2 */
.fc-ch { position: relative; }
.fc-ch-banner { height: 96px; }
.fc-ch .fc-ch-x { position: absolute; top: 8px; right: 8px; color: #fff; background: var(--fc-scrim-2); }
.fc-ch .fc-ch-x:hover { background: var(--fc-scrim-4); }
.fc-ch-body { position: relative; padding: 42px 16px 0; }
.fc-ch-av { position: absolute; left: 12px; top: -50px; line-height: 0; padding: 5px; border-radius: 50%; background: var(--fc-s0); }
.fc-ch-av .fc-avatar > .st { border-width: 4px; }
/* the status as a speech bubble next to the avatar */
/* 3.14: up beside the avatar, over the banner's edge, so a two-line status never runs into the name */
.fc-ch-bub { position: absolute; left: 106px; right: 12px; top: -30px; display: flex; align-items: flex-end; min-height: 34px; }
.fc-ch-bub > span { position: relative; max-width: 100%; box-sizing: border-box; padding: 6px 10px; border-radius: var(--fc-r3); background: var(--fc-s2);
  font: 500 var(--fc-fs-ui)/16px var(--fc-font); color: var(--fc-text); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-wrap: break-word;
  box-shadow: 0 2px 8px var(--fc-scrim-1); }
.fc-ch-bub::before { content: ''; position: absolute; left: -9px; top: 22px; width: 10px; height: 10px; border-radius: 50%; background: var(--fc-s2); }
.fc-ch-bub::after { content: ''; position: absolute; left: -15px; top: 33px; width: 5px; height: 5px; border-radius: 50%; background: var(--fc-s2); }
.fc-ch.has-bub .fc-ch-body { padding-top: 44px; }
.fc-ch-rk { display: none; }
.fc-ch-name { display: flex; align-items: center; min-width: 0; font: 800 var(--fc-fs-xl)/26px var(--fc-font); color: var(--fc-head); }
.fc-ch-name > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fc-ch-name > *:not(span) { flex: none; margin-left: 6px; }
.fc-ch-pn { margin-top: 1px; font: 500 var(--fc-fs-ui)/17px var(--fc-font); color: var(--fc-text); }
.fc-ch-meta { display: flex; flex-wrap: wrap; align-items: center; margin-top: 4px; font-size: var(--fc-fs-ui); color: var(--fc-muted); }
.fc-ch-meta .fc-flag { margin-right: 6px; }
.fc-ch-meta .fc-tag { margin-right: 6px; }
.fc-ch-sub { margin-top: 2px; font-size: var(--fc-fs-ui); color: var(--fc-muted); }
.fc-stats { display: flex; flex-wrap: wrap; margin: 12px -4px 0; }
.fc-stat { flex: 1 1 calc(50% - 8px); min-width: 0; margin: 0 4px 8px; padding: 8px 10px; box-sizing: border-box; border-radius: var(--fc-r2); background: var(--fc-s2); }
.fc-stats.three .fc-stat { flex-basis: calc(33.3% - 8px); }
.fc-stat > span { display: block; font: 600 var(--fc-fs-sm)/16px var(--fc-font); color: var(--fc-muted); }
.fc-stat > span::first-letter { text-transform: uppercase; }
.fc-stat > b { display: block; margin-top: 2px; font: 800 var(--fc-fs-lg)/20px var(--fc-font); color: var(--fc-head); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fc-stat > small { display: block; margin-top: 1px; font-size: var(--fc-fs-sm); color: var(--fc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fc-stat.up > b { color: var(--fc-success); }
.fc-stat.down > b { color: var(--fc-danger); }
.fc-warn { display: flex; align-items: center; margin-top: 8px; padding: 6px 10px; border-radius: var(--fc-r2); font-size: var(--fc-fs-ui); font-weight: 600;
  color: var(--fc-warning); background: rgba(240,178,50,.12); }
.fc-warn > .fc-ic { width: 14px; height: 14px; flex: none; margin-right: 6px; }
/* the inner panel of a card (about me, badges, numbers) and the "Message @name" box under it */
.fc-ch-sec { margin-top: 12px; padding: 10px 12px; border-radius: var(--fc-r3); background: var(--fc-s1); }
.fc-ch-sec > .fc-stats:first-child { margin-top: 0; }
.fc-ch-sec > .fc-stats:last-child { margin-bottom: -8px; }
.fc-cmsg { display: flex; align-items: center; height: 40px; margin-top: 12px; padding: 0 12px; box-sizing: border-box; border-radius: var(--fc-r2);
  background: var(--fc-input, var(--fc-s2)); box-shadow: var(--fc-edge); color: var(--fc-muted); font: var(--fc-fs-md)/1 var(--fc-font);
  cursor: text; transition: box-shadow var(--fc-fast) ease, color var(--fc-fast) ease; }
.fc-cmsg:hover { color: var(--fc-text); box-shadow: inset 0 0 0 1px var(--fc-muted); }
.fc-cmsg > span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fc-cmsg > .fc-ic { flex: none; width: 16px; height: 16px; margin-left: 8px; opacity: .7; }

/* pop-up parts (ui.popHead / ui.popFoot), 2.15 */
.fc-pop.fc-pop-card { padding: 0; }
.fc-ph { display: flex; align-items: center; padding: 14px 10px 10px 14px; }
.fc-ph > .fc-ic { width: 32px; height: 32px; flex: none; margin-right: 10px; padding: 7px; box-sizing: border-box; border-radius: 10px;
  color: var(--fc-accent); background: var(--fc-accent-soft); }
.fc-ph .tt { flex: 1; min-width: 0; }
.fc-ph .tt > b { display: block; font: 800 var(--fc-fs-lg)/1.25 var(--fc-font); color: var(--fc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fc-ph .tt > span { display: block; margin-top: 1px; font-size: var(--fc-fs-sm); line-height: 1.35; color: var(--fc-muted); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fc-ph > .fc-btn, .fc-ph > .fc-chip { flex: none; margin-left: 4px; }
.fc-pb { padding: 0 12px 10px; }
.fc-pf { display: flex; align-items: center; padding: 10px 12px; border-top: 1px solid var(--fc-divider); background: rgba(255,255,255,.02); }
.fc-pf .l { flex: 1; min-width: 0; margin-right: 8px; font-size: var(--fc-fs-sm); color: var(--fc-muted); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fc-pf .r { display: flex; align-items: center; flex: none; }
.fc-pf .r > * + * { margin-left: 6px; }

/* the channel header row (ui.header) */
.channelActions.fcHdr-native > .testGame, .channelActions.fcHdr-native > .trainingGame { display: none !important; }
.fcHdr { display: flex; align-items: center; }
.fc-hbtn { position: relative; display: inline-flex; align-items: center; justify-content: center; flex: none; width: 32px; height: 32px; margin-right: 6px;
  border-radius: var(--fc-r1); color: var(--fc-text); background: var(--fc-btn); cursor: pointer; transition: background-color var(--fc-fast), color var(--fc-fast); }
.fc-hbtn:hover { background: var(--fc-btn-h); color: var(--fc-head); }
.fc-hbtn > .fc-ic { width: 18px; height: 18px; }
.fc-hbtn .fc-hdot { position: absolute; top: 3px; right: 3px; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: var(--fc-r2);
  font: 700 var(--fc-fs-2xs)/16px var(--fc-font); text-align: center; color: #fff; background: var(--fc-danger); box-shadow: 0 0 0 2px var(--fc-s1); }
.fcHdrMoreBtn { margin-right: 0; }
.fcHdrMenu .fc-menu-item { min-width: 170px; }
.cbn-merged .fc-hbtn { background: var(--fc-scrim-2); box-shadow: inset 0 0 0 1px var(--fc-tint-4); color: #fff; }
.cbn-merged .fc-hbtn:hover { background: var(--fc-scrim-4); }
`;

function ensureStyle() {
    if (!hasDom() || document.getElementById('fcCoreStyle')) return;
    const st = document.createElement('style');
    st.id = 'fcCoreStyle';
    st.textContent = STYLE;
    (document.head || document.documentElement).appendChild(st);
}

// 4.2: Fightcord's own buttons, tabs and rows by keyboard. Most are plain spans with a click handler, so this
// makes them reachable (Tab) and works them with Enter / Space. Left out on purpose: the member list (hundreds
// of stops; Ctrl+K finds a player) and what's inside chat messages. html.fc-keys shows the outline, only
// while the keyboard is what you're using.
const KEY_SEL = ['[data-act]:not([data-act=""])', '[data-l4]', '[data-l3]:not(div)', '[data-dmx]', '[data-dm]', '.fc-tab', '.fcordSide .item', '.fcsSeg > span', '.fclbCh', '.fclbNext',
    '.fcdNavItem', '.fcdPCard', '.fcm-seg', '.dcSwatch', '.dcPreset', '.channelItemWrapper .channelItem', '#fclbRail > *:not(.fclbSep)'];
const KEY_NEW = KEY_SEL.map(s => s + ':not([data-fc-key])').join(',');
const KEY_SKIP = '.usersListWrapper, .chatContent, .fclbLog, .fclbMem, .fclbTb, [contenteditable], label';
const KEY_OWN = /^(BUTTON|INPUT|TEXTAREA|SELECT|A|SUMMARY|LABEL|OPTION|FORM)$/;
function markKeys() {
    document.querySelectorAll(KEY_NEW).forEach(el => {
        const own = KEY_OWN.test(el.tagName) && (el.tagName !== 'A' || el.hasAttribute('href'));
        // (a mark is written once per element, so this stays cheap however often the page changes)
        const skip = own || !!el.closest(KEY_SKIP);
        el.setAttribute('data-fc-key', skip ? '0' : '1');
        if (!skip && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
        if (!skip && !el.hasAttribute('role')) el.setAttribute('role', el.classList.contains('fc-tab') ? 'tab' : 'button');
        if (!el.hasAttribute('aria-label') && !el.textContent.trim()) {
            const t = el.title || el.getAttribute('data-tip') || (el.querySelector('[title]') || {}).title || '';
            if (t) el.setAttribute('aria-label', t);
        }
    });
}
// a key press on one of them -> its click; anything typed elsewhere is none of our business
function keyClick(e) {
    if (e.key === 'Tab') { document.documentElement.classList.add('fc-keys'); return; }
    if ((e.key !== 'Enter' && e.key !== ' ') || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const el = e.target;
    if (!el || el !== document.activeElement || !el.getAttribute || el.getAttribute('data-fc-key') !== '1') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    // the list it's in is often drawn again by its own click: stay on the same row
    const same = el.tagName + [...el.attributes].filter(a => /^data-/.test(a.name) && a.name !== 'data-fc-key').map(a => '[' + a.name + '=' + JSON.stringify(a.value) + ']').join('');
    const cls = el.classList[0];
    el.click();
    setTimeout(() => {
        if (el.isConnected || document.activeElement !== document.body || same === el.tagName) return;
        markKeys();
        try { const again = [...document.querySelectorAll(same)].find(x => x.offsetWidth && x.classList[0] === cls); if (again) again.focus(); } catch (err) { /* a value a selector can't hold */ }
    }, 60);
}
// Tab with something over the page: a window keeps it inside; with a Fightcord page open (a DM, a lobby, Your
// stats) it skips the channel hidden behind. (After everyone else had the key: the emoji list takes Tab too.)
const TAB_SEL = 'input, button, select, textarea, summary, a[href], [tabindex="0"]';
const shows = (m) => { const s = m.offsetWidth && getComputedStyle(m); return !!s && s.visibility !== 'hidden'; };
function onTab(e) {
    if (e.key !== 'Tab' || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
    // (the settings window stays on the page while it's closed, just invisible)
    const top = [...document.querySelectorAll('.fc-mask, #fcordModal')].filter(m => shows(m) && !m.classList.contains('fc-out') && +getComputedStyle(m).opacity > 0).pop();
    const page = !top && [...document.querySelectorAll('.fc-page')].filter(m => shows(m) && !m.classList.contains('fc-out')).pop();
    if (!top && !page) return;
    const list = [...(top || document).querySelectorAll(TAB_SEL)].filter(x => shows(x) && !x.disabled && x.tabIndex >= 0 &&
        (top || page.contains(x) || !!x.closest('.mainToolbar, #l3Panel, #l3Top, .l3Btn')));
    if (!list.length) return;
    const at = list.indexOf(document.activeElement);
    const next = at < 0 ? (page ? list.find(x => page.contains(x)) || list[0] : list[0]) : list[(at + (e.shiftKey ? -1 : 1) + list.length) % list.length];
    e.preventDefault();
    next.focus();
}
function startKeys() {
    document.documentElement.classList.remove('fc-keys');
    window.addEventListener('keydown', keyClick, true);
    window.addEventListener('keydown', onTab);
    window.addEventListener('mousedown', () => document.documentElement.classList.remove('fc-keys'), true);
    watchFor(CORE)(markKeys);
}

// Layers (popovers, modals, pages) close on Esc, topmost first (Fightcade handles keyup).
const layers = [];
let layerKeys = false;
function pushLayer(close) {
    layers.push(close);
    if (!layerKeys && hasDom()) {
        layerKeys = true;
        document.addEventListener('keyup', (e) => {
            if (e.key !== 'Escape' || !layers.length) return;
            e.stopPropagation();
            layers[layers.length - 1]();
        }, true);
    }
    return () => { const i = layers.indexOf(close); if (i >= 0) layers.splice(i, 1); };
}

// take a pop-up / modal / page away with its close animation (at once with Animations off)
const OUT_MS = 150;                 // (= --fc-out in the CSS)
function animateOut(el, done) {
    if (!el) return;
    const fin = () => { el.remove(); if (done) done(); };
    if (!hasDom() || document.documentElement.classList.contains('fc-still') || !el.isConnected) { fin(); return; }
    el.classList.add('fc-out');
    setTimeout(fin, OUT_MS);
}

function toEl(content) {
    if (content instanceof Element) return content;
    const d = document.createElement('div');
    d.innerHTML = content == null ? '' : String(content);
    return d;
}

function copyText(text) {
    try { require('electron').clipboard.writeText(String(text)); return true; } catch (e) { /* not Electron */ }
    try { if (navigator.clipboard) { navigator.clipboard.writeText(String(text)); return true; } } catch (e) { /* no clipboard */ }
    return false;
}

// 3.9: the small celebration -- a card bottom-right with a burst of confetti out of it. Clicks go
// through everywhere but the card (a click on it closes it)
function smallCelebrate(p, cols) {
    const old = document.getElementById('fcCelebS');
    if (old) old.remove();
    const el = document.createElement('div');
    el.id = 'fcCelebS';
    const still = document.documentElement.classList.contains('fc-still');
    let bits = '';
    for (let i = 0; i < (still ? 0 : 26); i++) {
        // out and down-left, into the room under the card
        const a = Math.PI * (0.45 + 0.6 * (i / 25)), d = 110 + Math.random() * 120;
        bits += `<span class="bit" style="background:${cols[i % cols.length]};--x:${(Math.cos(a) * d * 1.4).toFixed(0)}px;--y:${(Math.sin(a) * d).toFixed(0)}px;` +
            `--r:${Math.round(Math.random() * 720)}deg;animation-delay:${(0.15 + Math.random() * 0.15).toFixed(2)}s"></span>`;
    }
    el.innerHTML = `<div class="card" style="--c:${fmt.esc(p.glow || cols[0])}">${bits}` +
        `<span class="ic">${ui.icon(p.icon || 'trophy', 'fill')}</span>` +
        `<span class="tx"><b>${fmt.esc(p.big || '')}</b>${p.mid ? `<span class="mid">${p.mid}</span>` : ''}${p.sub ? `<small>${fmt.esc(p.sub)}</small>` : ''}</span></div>`;
    let done = false, timer = 0;
    const close = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        el.classList.add('out');
        setTimeout(() => el.remove(), 350);
    };
    el.querySelector('.card').addEventListener('click', (e) => { e.stopPropagation(); close(); });
    document.body.appendChild(el);
    if (!p.quiet) sound.play('success');
    timer = setTimeout(close, p.ms || 4500);
    return { close, el };
}

const TOAST_MAX = 2;            // toasts on screen at once

const ui = {
    ICONS,
    // join the Esc stack (topmost closes first) -> remove function
    layer: (close) => pushLayer(close),
    // a module's stylesheet: added once, replaced when the css changes (null removes it)
    style(id, css) {
        if (!hasDom()) return null;
        let st = document.getElementById(id);
        if (css == null) { if (st) st.remove(); return null; }
        if (!st) { st = document.createElement('style'); st.id = id; (document.head || document.documentElement).appendChild(st); }
        if (st.textContent !== css) st.textContent = css;
        return st;
    },
    icon(name, cls) { return `<svg class="fc-ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.info}</svg>`; },
    // el.innerHTML = html, only when it's different from what was put there last. (Comparing with
    // el.innerHTML doesn't work: the browser writes it back its own way, so it always looks
    // changed, and every rewrite wakes every fc.watch -- which rewrote it again, ~8 times a second)
    setHtml(el, html) {
        if (!el) return false;
        const s = String(html);
        if (el.__fcHtml === s && (el.childNodes.length || !s)) return false;
        el.innerHTML = s;
        el.__fcHtml = s;
        return true;
    },
    // an icon in a line of text, sized to the text ('fill' for a solid one: ic('star', 'fill'))
    ic(name, cls) { return ui.icon(name, 'inl' + (cls ? ' ' + cls : '')); },
    // an icon as a CSS url() (masks for ::before, or a one-colour picture: iconUrl('star', true, '#f0b232'))
    iconUrl: (name, fill, color) => iconUrl(name, fill, color),

    // fc.ui.btn('Save', { kind: 'sec'|'ghost'|'danger'|'success'|'brand', size: 'sm'|'lg', icon, act, title, attrs })
    btn(label, o) {
        const p = o || {};
        const cls = ['fc-btn', p.kind, p.size, label ? '' : 'icon', p.cls].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}"${p.act ? ` data-act="${fmt.esc(p.act)}"` : ''}${p.title ? ` title="${fmt.esc(tr(p.title))}"` : ''}${p.disabled ? ' disabled' : ''}${p.attrs ? ' ' + p.attrs : ''}>` +
            (p.icon ? ui.icon(p.icon) : '') + (label ? fmt.esc(tr(label)) : '') + '</button>';
    },
    chip(label, o) {
        const p = o || {};
        return `<span class="fc-chip${p.on ? ' on' : ''}"${p.act ? ` data-act="${fmt.esc(p.act)}"` : ''}${p.title ? ` title="${fmt.esc(tr(p.title))}"` : ''}>${p.icon ? ui.icon(p.icon) : ''}${fmt.esc(tr(label))}</span>`;
    },
    // rank badge: 'S' / 6 / 0 (unknown) -> Fightcade's own badge picture; the letter if it can't load
    tag(rank, title, size) {
        const l = data.rankLetter(rank) || '?';
        const t = title || (l === '?' ? tr('Unknown rank') : tr('Rank {rank}', { rank: l }));
        return `<span class="fc-tag" data-r="${l}" style="--c:${data.rankColor(rank)}${size ? ';--sz:' + (+size) + 'px' : ''}" title="${fmt.esc(t)}">` +
            `<img src="${fmt.esc(data.rankImg(rank))}" alt="${l}" draggable="false" onerror="this.parentNode.classList.add('nf');this.remove()"></span>`;
    },
    badge: (n) => n ? `<span class="fc-badge">${n > 99 ? '99+' : n}</span>` : '',
    // Fightcade's flag picture for a country code (a missing one just disappears)
    flag(cc, title) {
        if (!cc) return '';
        return `<img class="fc-flag" src="static/flags/${fmt.esc(String(cc).toLowerCase())}.png" alt=""${title ? ` title="${fmt.esc(title)}"` : ''} onerror="this.remove()">`;
    },
    // status: 'on' | 'away' | 'playing' | 'off' | '' (no dot); 'auto' reads Fightcade
    avatar(name, o) {
        const p = o || {};
        const [, u] = app.user(name);
        let st = p.status || '';
        if (st === 'auto') st = !u ? 'off' : (u.playing && u.playing.quarkId) ? 'playing' : u.away ? 'away' : 'on';
        // (data-av: whose it is, for their frame: profile-looks.js)
        return `<span class="fc-avatar"${name ? ` data-av="${fmt.esc(name)}"` : ''} style="--sz:${p.size || 32}px${p.ring ? ';--ring:' + p.ring : ''}"><img src="${fmt.esc(data.avatarUrl(name, u && u.gravatar, (p.size || 32) * 2))}" alt="" loading="lazy">` +
            (st ? `<i class="st ${st}"></i>` : '') + '</span>';
    },
    tile(value, caption, o) {
        const p = o || {};
        return `<div class="fc-tile${p.trend ? ' ' + p.trend : ''}"><div class="v">${fmt.esc(value)}</div><div class="k">${fmt.esc(tr(caption))}</div>${p.sub ? `<div class="s">${fmt.esc(tr(p.sub))}</div>` : ''}</div>`;
    },
    tabs(items, active) {
        return `<div class="fc-tabs">${items.map(([id, label, n]) => `<span class="fc-tab${id === active ? ' on' : ''}" data-tab="${fmt.esc(id)}">${fmt.esc(tr(label))}${n != null ? `<span class="n">${n}</span>` : ''}</span>`).join('')}</div>`;
    },
    empty(o) {
        const p = o || {};
        return `<div class="fc-empty">${ui.icon(p.icon || 'info')}<div class="t">${fmt.esc(tr(p.title || 'Nothing here yet'))}</div>` +
            (p.sub ? `<div class="s">${fmt.esc(tr(p.sub))}</div>` : '') + (p.action ? ui.btn(p.action, { act: p.act || 'empty' }) : '') + '</div>';
    },
    progress(frac, color) {
        const w = Math.max(0, Math.min(1, +frac || 0)) * 100;
        return `<div class="fc-progress"${color ? ` style="--c:${color}"` : ''}><i style="width:${w.toFixed(1)}%"></i></div>`;
    },
    ring(frac, o) {
        const p = o || {};
        const size = p.size || 36, sw = p.stroke || 4, r = (size - sw) / 2, c = 2 * Math.PI * r;
        const f = Math.max(0, Math.min(1, +frac || 0));
        return `<svg class="fc-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"${p.color ? ` style="--c:${p.color}"` : ''}>` +
            `<circle class="bg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${sw}"/>` +
            `<circle class="fg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${sw}" stroke-linecap="round" ` +
            `stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - f)).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` +
            (p.label != null ? `<text x="50%" y="50%" text-anchor="middle" dominant-baseline="central">${fmt.esc(p.label)}</text>` : '') + '</svg>';
    },

    // a full-screen moment with confetti: fc.ui.celebrate({ big, mid (html), sub, note, colors, glow, bigSize, ms })
    // Click (or ms, default 6 s) closes it. -> { close }
    // 3.9: small: true -> a card in the corner with its own burst, which doesn't block anything
    // ({ small, big, sub, mid (html), icon, colors, glow, ms (4.5 s) })
    celebrate(o) {
        if (!hasDom()) return { close() {} };
        ensureStyle();
        const p = o || {};
        const cols = p.colors && p.colors.length ? p.colors : ['#5865f2', '#eb459e', '#ffffff', '#fee75c'];
        if (p.small) return smallCelebrate(p, cols);
        const old = document.getElementById('fcCeleb');
        if (old) old.remove();
        const el = document.createElement('div');
        el.id = 'fcCeleb';
        let bits = '';
        for (let i = 0; i < 40; i++) {
            const a = (i / 40) * Math.PI * 2, d = 30 + Math.random() * 30;
            bits += `<span class="bit" style="background:${cols[i % cols.length]};--x:${(Math.cos(a) * d).toFixed(1)}vmax;--y:${(Math.sin(a) * d).toFixed(1)}vmax;` +
                `--r:${Math.round(Math.random() * 720)}deg;animation-delay:${(0.2 + Math.random() * 0.2).toFixed(2)}s"></span>`;
        }
        el.innerHTML = `<div class="glow" style="--c:${fmt.esc(p.glow || cols[0])}"></div>${bits}` +
            `<div class="big"${p.bigSize ? ` style="--big:${fmt.esc(p.bigSize)}"` : ''}>${fmt.esc(p.big || '')}</div>` +
            (p.mid ? `<div class="mid">${p.mid}</div>` : '') + (p.sub ? `<div class="sub">${fmt.esc(p.sub)}</div>` : '') +
            (p.note ? `<div class="note">${fmt.esc(p.note)}</div>` : '') + `<div class="hint">${fmt.esc(tr('click to close'))}</div>`;
        let done = false, timer = 0;
        const close = () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            sound.duck(false);
            el.classList.add('out');
            setTimeout(() => el.remove(), 400);
        };
        el.addEventListener('mousedown', (e) => e.stopPropagation());
        el.addEventListener('click', (e) => { e.stopPropagation(); close(); });
        document.body.appendChild(el);
        sound.duck(true);
        sound.play('success');
        timer = setTimeout(close, p.ms || 6000);
        return { close };
    },

    // fc.ui.toast('Saved', { sub, kind: 'success'|'danger'|'warning', icon, ms, actions: [{ label, fn, kind }], onClick })
    toast(title, o) {
        if (!hasDom()) return { close() {} };
        ensureStyle();
        const p = o || {};
        if (coreStore && coreStore.data.dnd && !(p.actions || []).length && !p.urgent) return { close() {} };
        let host = document.getElementById('fcToasts');
        if (!host) { host = document.createElement('div'); host.id = 'fcToasts'; host.className = 'fc-toasts'; document.body.appendChild(host); }
        // above the message box you're typing in (4.2: they used to sit on its buttons)
        const box = [...document.querySelectorAll('.fc-page:not(.fc-out) .fclbFoot, .channelWrapper:not([style*="none"]) .chatInput')].find(b => b.offsetWidth && b.offsetHeight);
        const br = box && box.getBoundingClientRect();
        host.style.bottom = (br && br.bottom > window.innerHeight - 40 ? Math.round(window.innerHeight - br.top) + 12 : 24) + 'px';
        // the same toast again: bump it instead of stacking copies
        const key = title + '|' + (p.sub || '');
        const old = [...host.children].find(t => t.__fcKey === key);
        if (old && old.__fcClose) old.__fcClose(true);
        // at most 2 at once (2.13, was 4): the oldest goes, but one you can still act on outlasts plain ones
        while (host.children.length >= TOAST_MAX) {
            const plain = [...host.children].find(t => !t.__fcAct);
            (plain || host.firstChild).remove();
        }
        const el = document.createElement('div');
        el.className = 'fc-toast' + (p.kind ? ' ' + p.kind : '');
        el.__fcKey = key;
        el.__fcAct = (p.actions || []).length > 0;
        const icon = p.icon || ({ success: 'check', danger: 'warn', warning: 'warn' })[p.kind] || '';
        el.innerHTML = `<div class="t">${icon ? ui.icon(icon) : ''}<span>${fmt.esc(tr(title))}</span></div>` +
            (p.sub ? `<div class="s">${fmt.esc(tr(p.sub))}</div>` : '') +
            ((p.actions || []).length ? `<div class="a">${p.actions.map((a, i) => ui.btn(a.label, { size: 'sm', kind: a.kind || (i ? 'sec' : ''), attrs: `data-i="${i}"` })).join('')}</div>` : '');
        let timer = 0;
        const close = (fast) => {
            clearTimeout(timer);
            if (fast) { el.remove(); return; }
            el.classList.add('out');
            setTimeout(() => el.remove(), 220);
        };
        el.__fcClose = close;
        el.addEventListener('click', (e) => {
            const b = e.target.closest('[data-i]');
            if (b) { const a = p.actions[+b.getAttribute('data-i')]; try { a.fn(); } catch (err) { LOG.warn('toast action', err); } }
            else if (p.onClick) { try { p.onClick(); } catch (err) { LOG.warn('toast click', err); } }
            close();
        });
        el.addEventListener('mouseenter', () => clearTimeout(timer));
        el.addEventListener('mouseleave', () => { if (p.ms !== 0) timer = setTimeout(close, 2000); });
        host.appendChild(el);
        if (p.ms !== 0) timer = setTimeout(close, p.ms || 4500);
        return { el, close };
    },

    // fc.ui.popover(anchor (Element | DOMRect | {x, y}), content, { side: 'bottom'|'top'|'right'|'left', cls, width, onClose })
    popover(anchor, content, o) {
        ensureStyle();
        const p = o || {};
        const el = document.createElement('div');
        el.className = 'fc-pop' + (p.cls ? ' ' + p.cls : '');
        if (p.width) el.style.width = p.width + 'px';
        el.appendChild(toEl(content));
        document.body.appendChild(el);
        const rect = anchor instanceof Element ? anchor.getBoundingClientRect()
            // a box without width (scout's ⋯ → Notes & tags) is still a box, not an {x, y}: NaN left it at 0,0 (issue #1)
            : anchor && (anchor.width != null || typeof anchor.left === 'number') ? anchor : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 };
        ui.place(el, rect, p.side || 'bottom');
        let closed = false;
        const outside = (e) => { if (!el.contains(e.target) && !(anchor instanceof Element && anchor.contains(e.target))) close(); };
        const unlayer = pushLayer(() => close());
        el.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-act="pop-close"]')) { e.stopPropagation(); close(); } }, true);
        const close = () => {
            if (closed) return;
            closed = true;
            unlayer();
            document.removeEventListener('mousedown', outside, true);
            animateOut(el);
            if (p.onClose) p.onClose();
        };
        setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
        return { el, close };
    },

    // keep a floating element on screen next to a rect
    place(el, rect, side) {
        const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight, m = 8;
        let x, y;
        if (side === 'right' || side === 'left') {
            x = side === 'right' ? rect.right + m : rect.left - w - m;
            if (x + w > vw - m) x = rect.left - w - m;
            if (x < m) x = Math.min(vw - w - m, rect.right + m);
            y = rect.top;
        } else {
            y = side === 'top' ? rect.top - h - m : rect.bottom + m;
            if (y + h > vh - m) y = rect.top - h - m;
            if (y < m) y = Math.min(vh - h - m, rect.bottom + m);
            x = rect.left;
        }
        el.style.left = Math.max(m, Math.min(vw - w - m, x)) + 'px';
        el.style.top = Math.max(m, Math.min(vh - h - m, y)) + 'px';
    },

    // a little menu: items [{ label, icon, fn, danger }] | 'sep'
    menu(anchor, items, o) {
        const box = document.createElement('div');
        box.innerHTML = items.map((it, i) => it === 'sep' ? '<div class="fc-menu-sep"></div>'
            : `<div class="fc-menu-item${it.danger ? ' danger' : ''}" data-i="${i}">${it.icon ? ui.icon(it.icon) : ''}${fmt.esc(it.label)}</div>`).join('');
        const pop = ui.popover(anchor, box, o);
        box.addEventListener('click', (e) => {
            const row = e.target.closest('[data-i]');
            if (!row) return;
            pop.close();
            try { items[+row.getAttribute('data-i')].fn(); } catch (err) { LOG.warn('menu', err); }
        });
        return pop;
    },

    // fc.ui.modal({ title, body, width, actions: [{ label, kind, fn, keep }], onClose })
    modal(o) {
        ensureStyle();
        const p = o || {};
        const mask = document.createElement('div');
        mask.className = 'fc-mask';
        mask.innerHTML = `<div class="fc-modal"${p.width ? ` style="--w:${p.width}px"` : ''}><div class="fc-modal-h"><span>${fmt.esc(tr(p.title || ''))}</span>` +
            ui.btn('', { kind: 'ghost', icon: 'close', act: 'close', title: tr('Close') }) + '</div><div class="fc-modal-b"></div>' +
            ((p.actions || []).length ? `<div class="fc-modal-f">${p.actions.map((a, i) => ui.btn(a.label, { kind: a.kind || (i === p.actions.length - 1 ? '' : 'ghost'), attrs: `data-i="${i}"` })).join('')}</div>` : '') + '</div>';
        const body = mask.querySelector('.fc-modal-b');
        body.appendChild(toEl(p.body));
        let closed = false;
        const unlayer = pushLayer(() => close());
        const close = () => {
            if (closed) return;
            closed = true;
            unlayer();
            animateOut(mask);
            if (p.onClose) p.onClose();
        };
        mask.addEventListener('mousedown', (e) => { if (e.target === mask) close(); });
        mask.addEventListener('click', (e) => {
            if (e.target.closest('[data-act="close"]')) { close(); return; }
            const b = e.target.closest('.fc-modal-f [data-i]');
            if (!b) return;
            const a = p.actions[+b.getAttribute('data-i')];
            let keep = !!a.keep;
            try { if (a.fn && a.fn(body) === false) keep = true; } catch (err) { LOG.warn('modal action', err); }
            if (!keep) close();
        });
        document.body.appendChild(mask);
        return { el: mask, body, close };
    },

    confirm(title, text, o) {
        const p = o || {};
        return new Promise(res => {
            let answered = false;
            ui.modal({
                title, body: `<p style="margin:0">${fmt.esc(text || '')}</p>`, width: 420,
                actions: [{ label: p.cancel || tr('Cancel'), kind: 'ghost', fn: () => { answered = true; res(false); } },
                    { label: p.ok || 'OK', kind: p.danger ? 'danger' : '', fn: () => { answered = true; res(true); } }],
                onClose: () => { if (!answered) res(false); }
            });
        });
    },

    // a full page over the main area (like Stats / Friends): one per id
    // fc.ui.page('stats', { title, icon, tools: html, render(body, page), onClose }) -> { el, body, close, setTitle }
    page(id, o) {
        ensureStyle();
        const p = o || {};
        const existing = document.getElementById('fcPage-' + id);
        if (existing && existing.__fcPage) { existing.__fcPage.refresh(); return existing.__fcPage; }
        const el = document.createElement('div');
        el.id = 'fcPage-' + id;
        // bare: the page draws its own header (the title is still there to read, for the window's title bar)
        el.className = 'fc-page' + (p.bare ? ' bare' : '') + (p.cls ? ' ' + p.cls : '');
        el.innerHTML = `<div class="fc-page-h"><span class="t">${p.icon ? ui.icon(p.icon) : ''}<span class="tt">${fmt.esc(tr(p.title || ''))}</span></span>` +
            `<span class="tools">${p.tools || ''}${ui.btn('', { kind: 'ghost', icon: 'close', act: 'close', title: tr('Close (Esc)') })}</span></div><div class="fc-page-b"></div>`;
        const body = el.querySelector('.fc-page-b');
        let closed = false;
        // onEsc() returning false keeps the page open (e.g. Esc steps back a level first)
        const unlayer = pushLayer(() => { if (p.onEsc && p.onEsc() === false) return; page.close(); });
        const page = {
            el, body,
            setTitle(t) { el.querySelector('.tt').textContent = t; },
            refresh() { if (p.render) { try { p.render(body, page); } catch (e) { LOG.warn('page ' + id, e); } } },
            close() {
                if (closed) return;
                closed = true;
                unlayer();
                animateOut(el);
                if (p.onClose) p.onClose();
            }
        };
        el.__fcPage = page;
        el.querySelector('.fc-page-h [data-act="close"]').addEventListener('click', () => page.close());
        document.body.appendChild(el);
        page.refresh();
        return page;
    },

    // Charts (strings). series: [{ points: [[x, y]], color, area }]
    // (3.9: they fill their box's width at a fixed height (o.h px) and the labels are HTML, so text
    //  stays its real size however wide the card is; the SVG only draws the lines, stretched)
    chart: {
        line(series, o) {
            const p = Object.assign({ h: 160, dots: false, grid: 4 }, o || {});
            const all = [].concat(...series.map(s => s.points));
            if (!all.length) return `<div class="fc-chart" style="height:${p.h}px"></div>`;
            const xs = all.map(q => q[0]), ys = all.map(q => q[1]);
            const x0 = Math.min(...xs), x1 = Math.max(...xs);
            const y0 = p.yMin != null ? p.yMin : Math.min(...ys), y1 = p.yMax != null ? p.yMax : Math.max(...ys);
            // 0..100 both ways; the plot box stretches it to fit
            const X = (x) => x1 === x0 ? 50 : (x - x0) / (x1 - x0) * 100;
            const Y = (y) => 100 - (y1 === y0 ? 50 : (y - y0) / (y1 - y0) * 100);
            const f2 = (n) => n.toFixed(2);
            const id = 'fcg' + (++chartSeq);
            let svg = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>';
            series.forEach((s, i) => { svg += `<linearGradient id="${id}-${i}" x1="0" x2="0" y1="0" y2="1"${s.color ? ` style="--c:${s.color}"` : ''}><stop offset="0" class="g0"/><stop offset="1" class="g1"/></linearGradient>`; });
            svg += '</defs>';
            let ylab = '';
            for (let i = 0; i <= p.grid; i++) {
                const gy = 100 * i / p.grid;
                svg += `<line class="grid" x1="0" x2="100" y1="${f2(gy)}" y2="${f2(gy)}"/>`;
                if (p.yLabel) ylab += `<span style="top:${f2(gy)}%">${fmt.esc(p.yLabel(y1 - (y1 - y0) * i / p.grid))}</span>`;
            }
            let dots = '';
            series.forEach((s, i) => {
                const pts = s.points.map(q => f2(X(q[0])) + ',' + f2(Y(q[1])));
                const style = s.color ? ` style="--c:${s.color}"` : '';
                if (s.area && pts.length > 1) svg += `<path class="area" fill="url(#${id}-${i})" d="M${f2(X(s.points[0][0]))},100 L${pts.join(' L')} L${f2(X(s.points[s.points.length - 1][0]))},100 Z"/>`;
                if (pts.length > 1) svg += `<polyline class="ln"${style} points="${pts.join(' ')}"/>`;
                if (p.dots || s.points.length < 2) s.points.forEach(q => { dots += `<i class="dot" style="left:${f2(X(q[0]))}%;top:${f2(Y(q[1]))}%${s.color ? ';--c:' + s.color : ''}"></i>`; });
            });
            svg += '</svg>';
            // the first and last x labels line up with the plot's edges instead of hanging past them
            const xlab = (p.xLabels || []).map(([x, label]) => { const at = X(x); return `<span class="${at < 8 ? 'l' : at > 92 ? 'r' : ''}" style="left:${f2(at)}%">${fmt.esc(label)}</span>`; }).join('');
            return `<div class="fc-chart fc-chart-ln${ylab ? ' has-y' : ''}" style="height:${p.h}px">` +
                (ylab ? `<div class="fc-chart-y">${ylab}</div>` : '') +
                `<div class="fc-chart-plot">${svg}${dots}</div>` +
                (xlab ? `<div class="fc-chart-x">${xlab}</div>` : '') + '</div>';
        },
        // bars: [{ label, value, text, color, title }]
        bars(bars, o) {
            const p = Object.assign({ h: 160, values: true }, o || {});
            const max = p.max != null ? p.max : Math.max(1, ...bars.map(b => +b.value || 0));
            return `<div class="fc-chart fc-chart-bars${p.mid != null ? ' mid' : ''}" style="height:${p.h}px${p.mid != null ? ';--mid:' + (p.mid / max).toFixed(3) : ''}">` + bars.map(b => {
                const v = Math.max(0, Math.min(max, +b.value || 0));
                return `<div class="col"${b.title ? ` title="${fmt.esc(b.title)}"` : ''}><div class="track">` +
                    `<i class="bar" style="height:${(v / max * 100).toFixed(1)}%${b.color ? ';--c:' + b.color : ''}">` +
                    (p.values && b.text != null ? `<b class="v">${fmt.esc(b.text)}</b>` : '') + '</i></div>' +
                    (b.label != null ? `<span class="l">${fmt.esc(b.label)}</span>` : '') + (b.sub != null ? `<span class="s">${fmt.esc(b.sub)}</span>` : '') + '</div>';
            }).join('') + '</div>';
        }
    },

    copy: copyText,

    // Card building blocks (2.13), so every card looks the same. Values are HTML (escape your own text).
    // The top of a player card: banner, avatar over its edge, name (+ marks), one meta line, one sub line
    //   fc.ui.cardHead({ name, banner, avatar, marks, meta, sub, status, close, rank })   (status: text, a bubble by the avatar)
    //   (rank: their rank, drawn as a big letter plate by the 4.0 layout; hidden otherwise)
    // (3.7: data-fclook = whose card, for their theme colours; pn = pronouns, else what the looks hook says)
    cardHead(o) {
        const p = o || {};
        const pn = p.pn != null ? p.pn : lookHook && p.name ? lookHook(p.name, 'pn') : '';
        return `<div class="fc-ch${p.status ? ' has-bub' : ''}"${p.name ? ` data-fclook="${fmt.esc(p.name)}"` : ''}><div class="fc-ch-banner" style="background:${p.banner || 'var(--fc-s3)'}"></div>` +
            (p.close ? ui.btn('', { kind: 'ghost', size: 'sm', icon: 'close', act: 'close', title: 'Close', cls: 'fc-ch-x' }) : '') +
            `<div class="fc-ch-body"><div class="fc-ch-av">${p.avatar || ''}</div>` +
            (p.rank != null && data.rankLetter(p.rank) ? `<span class="fc-ch-rk" style="--c:${data.rankColor(p.rank)}" title="${fmt.esc(tr('Rank {rank}', { rank: data.rankLetter(p.rank) }))}">${data.rankLetter(p.rank)}</span>` : '') +
            (p.status ? `<div class="fc-ch-bub" title="${fmt.esc(p.status)}"><span>${fmt.esc(p.status)}</span></div>` : '') +
            `<div class="fc-ch-name"><span title="${fmt.esc(p.name || '')}">${fmt.esc(p.name || '')}</span>${p.marks || ''}</div>` +
            (pn ? `<div class="fc-ch-pn">${fmt.esc(pn)}</div>` : '') +
            (p.meta ? `<div class="fc-ch-meta">${p.meta}</div>` : '') + (p.sub ? `<div class="fc-ch-sub">${p.sub}</div>` : '') + '</div></div>';
    },
    // a row of stat boxes: [{ label, value, sub, tone: 'up'|'down', title }] (2 or 4 = a 2-column grid)
    stats(items) {
        const list = (items || []).filter(Boolean);
        return `<div class="fc-stats${list.length === 3 ? ' three' : ''}">` + list.map(s =>
            `<div class="fc-stat${s.tone ? ' ' + s.tone : ''}"${s.title ? ` title="${fmt.esc(s.title)}"` : ''}><span>${fmt.esc(tr(s.label))}</span>` +
            `<b>${s.value}</b>${s.sub ? `<small>${s.sub}</small>` : ''}</div>`).join('') + '</div>';
    },
    // a card's banner: the game's art darkened at the bottom, over a colour (no art: just the colour)
    cardBanner(rom, color) {
        const c = color || 'var(--fc-s3)';
        return rom ? `linear-gradient(180deg,rgba(0,0,0,.05),rgba(0,0,0,.5)),url(&quot;${fmt.esc(data.artUrl(rom, 'https://web.fightcade.com/'))}&quot;) center 30%/cover,${c}` : c;
    },
    // the "Message @name" box at the bottom of a card (attrs: what the card's click handler looks for)
    // (title: what clicking it does, when it isn't the mention: 3.6's DMs)
    cardMsg(name, attrs, title) {
        return `<div class="fc-cmsg" role="button" ${attrs || ''} title="${fmt.esc(title || tr('Put @{name} in the chat box', { name }))}">` +
            `<span>${fmt.esc(tr('Message @{name}', { name }))}</span>${ui.icon('chat')}</div>`;
    },
    // grey placeholder rows that shimmer while something loads (3.3): n rows of h px
    skeleton(n, h) {
        return `<div class="fc-skel">${`<i style="height:${h || 40}px"></i>`.repeat(n || 6)}</div>`;
    },
    // the numbers in stat boxes / tiles count up from 0 (3.3). Only the text node changes (no
    // element is added or replaced, so nothing watching the page wakes up); "4–2" and "#12" stay put.
    countUp(root, ms) {
        if (!hasDom() || !root || document.documentElement.classList.contains('fc-still')) return;
        const dur = ms || 700, t0 = Date.now();
        const jobs = [];
        root.querySelectorAll('.fc-tile .v, .fc-stat > b, .fc-countup').forEach(el => {
            const tn = [...el.childNodes].reverse().find(x => x.nodeType === 3 && x.nodeValue.trim());
            const m = tn && /^(\s*[+~]?)(\d{1,3}(?:[,.  ]\d{3})+|\d+)(\s*%?\s*)$/.exec(tn.nodeValue);
            if (!m) return;
            const to = +m[2].replace(/\D/g, ''), sep = (m[2].match(/\D/) || [''])[0];
            if (!to || to > 1e7) return;
            jobs.push({ tn, m, to, sep });
        });
        if (!jobs.length) return;
        const put = (j, v) => { j.tn.nodeValue = j.m[1] + (j.sep ? String(v).replace(/\B(?=(\d{3})+(?!\d))/g, j.sep) : String(v)) + j.m[3]; };
        const step = () => {
            const k = Math.min(1, (Date.now() - t0) / dur), e = 1 - Math.pow(1 - k, 3);
            jobs.forEach(j => { if (j.tn.isConnected) put(j, Math.round(j.to * e)); });
            if (k < 1 && jobs.some(j => j.tn.isConnected)) requestAnimationFrame(step);
        };
        jobs.forEach(j => put(j, 0));
        requestAnimationFrame(step);
    },
    // new content (a tab you switched to) rises in once
    enter(el) {
        if (!el || !el.classList) return;
        el.classList.remove('fc-enter');
        void el.offsetWidth;
        el.classList.add('fc-enter');
    },
    // take a card away with its close animation (cards with fc-cardpop)
    animateOut: (el, done) => animateOut(el, done),
    // one warning line (several reasons joined)
    warn(text, title) {
        const t = Array.isArray(text) ? text.filter(Boolean).join(' · ') : text;
        return t ? `<div class="fc-warn"${title ? ` title="${fmt.esc(title)}"` : ''}>${ui.icon('warn')}<span>${fmt.esc(t)}</span></div>` : '';
    },

    // Pop-up parts (2.15), so every pop-up from the header looks the same:
    //   fc.ui.popover(anchor, popHead({...}) + '<div class="fc-pb">…</div>' + popFoot(…), { cls: 'fc-pop-card' })
    // the title row: icon, title (text), sub (HTML), extra (HTML before the close button), close (default on)
    popHead(o) {
        const p = o || {};
        return `<div class="fc-ph">${p.icon ? ui.icon(p.icon) : ''}<div class="tt"><b>${fmt.esc(p.title || '')}</b>${p.sub ? `<span>${p.sub}</span>` : ''}</div>` +
            (p.extra || '') + (p.close === false ? '' : ui.btn('', { kind: 'ghost', size: 'sm', icon: 'close', act: 'pop-close', title: 'Close (Esc)' })) + '</div>';
    },
    // the bottom row: a muted note (or a button) on the left, buttons on the right (both HTML)
    popFoot(left, right) {
        return `<div class="fc-pf"><div class="l">${left || ''}</div><div class="r">${right || ''}</div></div>`;
    },

    // Do not disturb (2.15): only toasts you can act on (challenges, mentions) come through
    dnd(on) {
        if (on === undefined) return !!(coreStore && coreStore.data.dnd);
        if (!coreStore) return false;
        coreStore.data.dnd = !!on;
        coreStore.save();
        emit('dnd:changed', { on: !!on });
        return !!on;
    },

    // 3.6.1: Fightcade isn't in front (a match, another app, minimised), so a toast inside it is never seen
    away() {
        if (!hasDom()) return false;
        const w = fcWin();
        try { if (w) return !w.isFocused() || w.isMinimized(); } catch (e) { /* remote gone */ }
        return !(document.hasFocus && document.hasFocus());
    },
    // flash the taskbar button and show a Windows notification; clicking it brings Fightcade back
    // fc.ui.attention(title, { body, icon (a picture URL), tag, onClick, notify: false (flash only) })
    attention(title, o) {
        const p = o || {};
        if (!ui.away()) return false;
        const w = fcWin();
        try {
            if (w) {
                w.flashFrame(true);
                if (!flashOff) { flashOff = () => { try { w.flashFrame(false); } catch (e) { /* closed */ } }; window.addEventListener('focus', flashOff); }
            }
        } catch (e) { LOG.warn('flash', e); }
        if (p.notify === false || typeof Notification !== 'function') return true;
        try {
            const n = new Notification(tr(title), { body: tr(p.body || ''), icon: p.icon || '', tag: p.tag || '', silent: true });
            n.onclick = () => {
                try { if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } } catch (e) { /* closed */ }
                if (p.onClick) { try { p.onClick(); } catch (err) { LOG.warn('notification click', err); } }
                n.close();
            };
        } catch (e) { LOG.warn('notification', e); }
        return true;
    },
    // a red count on Fightcade's taskbar icon, like Discord (0 clears it)
    taskbar(n) {
        n = Math.max(0, n | 0);
        if (!hasDom() || n === taskN) return;
        const w = fcWin();
        if (!w) return;
        taskN = n;
        try {
            if (!n) { w.setOverlayIcon(null, ''); return; }
            const c = document.createElement('canvas');
            c.width = c.height = 32;
            const g = c.getContext('2d');
            g.fillStyle = '#f23f43';
            g.beginPath(); g.arc(16, 16, 15, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#fff';
            g.font = 'bold ' + (n > 9 ? 17 : 21) + 'px "Segoe UI", sans-serif';
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(n > 9 ? '9+' : String(n), 16, 17);
            const { remote } = require('electron');
            w.setOverlayIcon(remote.nativeImage.createFromDataURL(c.toDataURL()), tr('{n} unread', { n }));
        } catch (e) { taskN = -1; LOG.warn('taskbar', e); }
    }
};
let flashOff = null, taskN = 0, winRef;
function fcWin() {
    if (winRef === undefined) { try { winRef = require('electron').remote.getCurrentWindow(); } catch (e) { winRef = null; } }
    return winRef;
}

/* ================================================================ channel header */

// One calm row in each game channel's header (2.13). Modules hand their pills to
// fc.ui.header.place(actions, el, id) instead of pushing them in anywhere; small icon buttons and
// the items of the ⋯ menu are registered with fc.ui.header.icon({...}) / .more({...}) and drawn here.
// Fightcade's own Test Game / Training buttons move into the ⋯ menu (clicked for real from there).
// Left to right: LIVE · voice · tonight + goals · Find a match · Feed · icons · ⋯
const HDR_ORDER = { live: 10, voice: 20, session: 30, goals: 31, findmatch: 40, feed: 60, hub: 70, stats: 80, more: 99 };
const hdrIcons = new Map(), hdrMore = new Map();
let hdrWatching = false;
const NATIVE_HDR = [['testGame', 'Test Game', 'pad'], ['trainingGame', 'Training', 'target']];

function hdrCtx(actions) {
    const wrapper = actions.closest('.channelWrapper');
    const c = app.channelOf(actions);
    const romEl = wrapper && wrapper.querySelector('.channelInfo .name[title="Rom name"]');
    const links = {};
    if (wrapper) wrapper.querySelectorAll('.channelToolbar a.link').forEach(a => { links[a.textContent.trim().toLowerCase()] = a.href; });
    return { actions, wrapper, channel: c ? c.name || c.id : '', rom: (c && c.gameid) || (romEl ? romEl.textContent.trim() : ''), links };
}
function hdrBox(actions) {
    let box = actions.querySelector(':scope > .fcHdr');
    if (!box) {
        box = document.createElement('div');
        box.className = 'fcHdr';
        box.addEventListener('mousedown', (e) => e.stopPropagation());
        box.addEventListener('click', onHdrClick);
        actions.insertBefore(box, actions.firstChild);
    }
    return box;
}
// the native buttons this header can take over (the ones Fightcade drew here)
const hdrNatives = (actions) => NATIVE_HDR.filter(([cls]) => actions.querySelector(':scope > .' + cls));
function hdrMenuItems(ctx) {
    const items = [];
    hdrNatives(ctx.actions).forEach(([cls, label, icon]) => items.push({ label: tr(label), icon, fn: () => { const b = ctx.actions.querySelector(':scope > .' + cls); if (b) b.click(); } }));
    const mine = [...hdrMore.values()].filter(m => !m.show || m.show(ctx)).sort((a, b) => (a.order || 50) - (b.order || 50));
    if (items.length && mine.length) items.push('sep');
    mine.forEach(m => items.push({ label: typeof m.label === 'function' ? m.label(ctx) : tr(m.label), icon: m.icon, fn: () => m.fn(ctx) }));
    return items;
}
function onHdrClick(e) {
    const b = e.target.closest('[data-hdr-core]');
    if (!b) return;
    e.stopPropagation();
    const actions = b.closest('.channelActions');
    const ctx = hdrCtx(actions);
    if (b.dataset.hdrCore === 'more') { ui.menu(b, hdrMenuItems(ctx), { side: 'bottom', cls: 'fcHdrMenu' }); return; }
    const it = hdrIcons.get(b.dataset.hdrCore);
    if (it) { try { it.fn(ctx); } catch (err) { LOG.warn('header ' + it.id, err); } }
}

// draws the registered icons + ⋯ in every game channel's header, takes the native buttons in
function hdrRender() {
    if (!hasDom()) return;
    document.querySelectorAll('.channelToolbar .channelActions').forEach(actions => {
        if (actions.closest('.searchResultsGrid')) return;
        const ctx = hdrCtx(actions);
        if (!ctx.channel) return;
        const box = hdrBox(actions);
        const want = [...hdrIcons.values()].filter(i => !i.show || i.show(ctx));
        box.querySelectorAll(':scope > [data-hdr-core]').forEach(el => {
            if (el.dataset.hdrCore !== 'more' && !want.some(i => i.id === el.dataset.hdrCore)) el.remove();
        });
        want.forEach(i => {
            let el = box.querySelector(':scope > [data-hdr-core="' + i.id + '"]');
            if (!el) {
                el = document.createElement('span');
                el.className = 'fc-hbtn';
                el.dataset.hdrCore = i.id;
                el.innerHTML = ui.icon(i.icon);
                box.appendChild(el);
            }
            el.title = typeof i.title === 'function' ? i.title(ctx) : tr(i.title || '');
            el.style.order = String(i.order != null ? i.order : HDR_ORDER[i.id] || 50);
        });
        const natives = hdrNatives(actions);
        actions.classList.toggle('fcHdr-native', natives.length > 0);
        const hasMenu = natives.length > 0 || [...hdrMore.values()].some(m => !m.show || m.show(ctx));
        let more = box.querySelector(':scope > [data-hdr-core="more"]');
        if (hasMenu && !more) {
            more = document.createElement('span');
            more.className = 'fc-hbtn fcHdrMoreBtn';
            more.dataset.hdrCore = 'more';
            more.title = tr('More');
            more.innerHTML = ui.icon('more');
            more.style.order = String(HDR_ORDER.more);
            box.appendChild(more);
        } else if (!hasMenu && more) more.remove();
    });
}
function hdrEnsure() {
    if (hdrWatching || !hasDom()) return;
    hdrWatching = true;
    watchFor(CORE)(hdrRender, { selector: '.channelToolbar' });
}

ui.header = {
    ORDER: HDR_ORDER,
    // put a module's own pill in the row, at its place (id: one of HDR_ORDER, or give order)
    place(actions, el, id, order) {
        if (!actions || !el) return el;
        const box = hdrBox(actions);
        el.dataset.hdr = id;
        el.style.order = String(order != null ? order : HDR_ORDER[id] != null ? HDR_ORDER[id] : 50);
        if (el.parentNode !== box) box.appendChild(el);
        hdrEnsure();
        return el;
    },
    // find a module's pill in this header (wherever it sits)
    find: (actions, sel) => (actions ? actions.querySelector(sel) : null),
    // a small icon button: { id, icon, title, order, fn(ctx), show(ctx) } -> remove()
    icon(def) { hdrIcons.set(def.id, def); hdrEnsure(); setTimeout(hdrRender, 0); return () => { hdrIcons.delete(def.id); hdrRender(); }; },
    // a ⋯ menu item: { id, label (text or fn(ctx)), icon, order, fn(ctx), show(ctx) } -> remove()
    more(def) { hdrMore.set(def.id, def); hdrEnsure(); setTimeout(hdrRender, 0); return () => { hdrMore.delete(def.id); hdrRender(); }; },
    refresh: () => hdrRender(),
    _menu: (actions) => hdrMenuItems(hdrCtx(actions))
};

/* ========================================================================= sound */

// One AudioContext for every little sound. Music (music.js) listens to 'sound:duck'.
let actx = null;
const SOUNDS = {
    ping: [[880, 0, .12], [1320, .09, .18]],
    ring: [[660, 0, .16], [880, .16, .16], [660, .32, .16], [880, .48, .22]],
    success: [[523, 0, .12], [659, .1, .12], [784, .2, .26]],
    fail: [[392, 0, .18], [311, .16, .3]],
    click: [[1200, 0, .04]],
    chime: [[660, 0, .3], [880, .18, .35]]
};

const sound = {
    ctx() {
        if (!actx) { const C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (C) actx = new C(); }
        if (actx && actx.state === 'suspended') actx.resume();
        return actx;
    },
    volume: () => coreStore ? Math.max(0, Math.min(1, +coreStore.data.sfxVolume || 0)) : .6,
    // notes: [[freq, startSec, durSec, type?]]
    tone(notes, o) {
        const c = sound.ctx();
        if (!c) return false;
        const p = o || {};
        const vol = (p.volume != null ? p.volume : 1) * sound.volume() * .5;
        if (vol <= 0) return false;
        const t = c.currentTime;
        notes.forEach(([f, d, len, type]) => {
            const osc = c.createOscillator(), g = c.createGain();
            osc.type = type || 'sine';
            osc.frequency.value = f;
            g.gain.setValueAtTime(0.0001, t + d);
            g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + d + 0.015);
            g.gain.exponentialRampToValueAtTime(0.0001, t + d + len);
            osc.connect(g);
            g.connect(c.destination);
            osc.start(t + d);
            osc.stop(t + d + len + 0.05);
        });
        return true;
    },
    play(name, o) { return SOUNDS[name] ? sound.tone(SOUNDS[name], o) : false; },
    // an audio file / blob URL through the same volume
    file(url, o) {
        try {
            const a = new Audio(url);
            a.volume = Math.max(0, Math.min(1, ((o && o.volume) != null ? o.volume : 1) * sound.volume()));
            a.play().catch(() => {});
            return a;
        } catch (e) { return null; }
    },
    duck(on) { emit('sound:duck', !!on); },
    names: () => Object.keys(SOUNDS),

    // 4.1: your own clips. <kind>.wav/.mp3/.ogg in the sounds folder the match screens already use
    // (inject/fightcord/match-screens, which uninstall keeps). A clip plays instead of the built-in
    // sound; with none, `fallback` plays. Clips stop after CLIP_MAX_S so a long song can't take over
    kinds: () => SOUND_KINDS.slice(),
    dir: () => path.join(DIR, 'match-screens'),
    custom(kind) {
        if (!/^[a-z]+$/.test(kind || '')) return '';
        for (const ext of CLIP_EXT) {
            const f = path.join(sound.dir(), kind + '.' + ext);
            try { fs.statSync(f); return f; } catch (e) { /* not this one */ }
        }
        return '';
    },
    customUrl(kind) {
        const file = sound.custom(kind);
        if (!file) return '';
        let st;
        try { st = fs.statSync(file); } catch (e) { return ''; }
        const c = clipCache[kind];
        if (c && c.file === file && c.mtime === st.mtimeMs) return c.url;
        if (c) { try { URL.revokeObjectURL(c.url); } catch (e) { /* gone */ } }
        try {
            const ext = path.extname(file).slice(1).toLowerCase();
            const url = URL.createObjectURL(new Blob([fs.readFileSync(file)], { type: CLIP_MIME[ext] }));
            clipCache[kind] = { file, mtime: st.mtimeMs, url };
            return url;
        } catch (e) { return ''; }
    },
    notify(kind, fallback, o) {
        const url = sound.customUrl(kind);
        if (!url) return fallback ? fallback() : false;
        const a = sound.file(url, o);
        if (a) setTimeout(() => { try { a.pause(); } catch (e) { /* done */ } }, Math.min(CLIP_MAX_S, (o && o.max) || CLIP_MAX_S) * 1000);
        return !!a;
    },
    // a picked file (name + bytes) -> <kind>.<ext> in the sounds folder. '' when fine, else why not
    setCustom(kind, name, buf) {
        if (!/^[a-z]+$/.test(kind || '')) return 'bad kind';
        const ext = (String(name || '').match(/\.(\w+)$/) || [])[1];
        const e = ext && ext.toLowerCase();
        if (CLIP_EXT.indexOf(e) < 0) return 'type';
        if (!buf || buf.length > CLIP_MAX_MB * 1024 * 1024) return 'size';
        try {
            fs.mkdirSync(sound.dir(), { recursive: true });
            sound.clearCustom(kind);
            fs.writeFileSync(path.join(sound.dir(), kind + '.' + e), buf);
        } catch (err) { return err.message || 'write'; }
        emit('sound:custom', { kind });
        return '';
    },
    clearCustom(kind) {
        CLIP_EXT.forEach(ext => { try { fs.unlinkSync(path.join(sound.dir(), kind + '.' + ext)); } catch (e) { /* none */ } });
        const c = clipCache[kind];
        if (c) { try { URL.revokeObjectURL(c.url); } catch (e) { /* gone */ } delete clipCache[kind]; }
        emit('sound:custom', { kind });
    }
};
// the notifications you can give your own clip (the match screens' vs/win/lose/draw/goal live in the same folder)
const SOUND_KINDS = ['dm', 'mention', 'challenge', 'call', 'friend', 'event'];
const CLIP_EXT = ['wav', 'mp3', 'ogg'];
const CLIP_MIME = { wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg' };
const CLIP_MAX_MB = 2, CLIP_MAX_S = 8;
sound.maxMb = CLIP_MAX_MB;
sound.maxSeconds = CLIP_MAX_S;
const clipCache = {};

/* =================================================================== diagnostics */

function anchors() {
    const r = app.root();
    const has = (v) => v != null;
    return {
        app: !!r,
        global: !!(r && app.global().localUser),
        me: !!app.me(),
        globalUsers: !!(r && has(r.globalUsers)),
        channels: !!(r && Array.isArray(r.channels)),
        connectionCallbacks: !!(r && r.connectionCallbacks && typeof r.connectionCallbacks.onChallengeRequest === 'function'),
        selectChannel: !!(r && typeof r.selectChannel === 'function'),
        getChannelComponentById: !!(r && typeof r.getChannelComponentById === 'function'),
        acceptChallenge: !!(r && typeof r.acceptChallenge === 'function'),
        declineChallenge: !!(r && typeof r.declineChallenge === 'function'),
        $watch: !!(r && typeof r.$watch === 'function'),
        settingsPage: hasDom() && !!document.querySelector('.frontendOptions, .settingsWrapper')
    };
}

function diag() {
    let counts = 0;
    listeners.forEach(l => { counts += l.length; });
    return {
        core: CORE_API, fightcord: bootInfo.version || '', fightcade: app.version(), safeMode,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'node',
        modules: modules.list(),
        tick: { jobs: tasks.size, runs: tickRuns, base: !!tickBase },
        watch: { watchers: watchers.size, runs: moRuns, observing: !!mo },
        events: counts, commands: cmds.size, settingsBlocks: blocks.size, configs: [...stores.keys()],
        hooks: { challenge: !!chActive, handlers: chHandlers.length, methods: methodHooks.length },
        api: api.stats(),
        history: historyCache ? historyCache.sets.length : null,
        anchors: anchors(),
        errors: RING.filter(e => e.level !== 'info').slice(-25)
    };
}

function diagText() {
    const d = diag();
    const lines = [
        'Fightcord ' + (d.fightcord || '?') + ' (core ' + d.core + ')' + (d.safeMode ? ' SAFE MODE' : ''),
        'Fightcade ' + (d.fightcade || '?') + ' · ' + d.userAgent,
        '',
        'Modules:',
        ...d.modules.map(m => '  ' + (m.state === 'running' ? '✓' : m.state === 'failed' ? '✗' : '–') + ' ' + m.id + (m.legacy ? ' (old)' : '') + (m.error ? ' — ' + m.error.split('\n')[0] : '')),
        '',
        'Timers ' + d.tick.jobs + ' · watchers ' + d.watch.watchers + ' · listeners ' + d.events + ' · commands ' + d.commands,
        'API: ' + JSON.stringify(d.api),
        'Missing Fightcade anchors: ' + (Object.keys(d.anchors).filter(k => !d.anchors[k]).join(', ') || 'none'),
        '',
        // (3.14.3) a module can add its own lines: an api.diag() that returns them
        ...d.modules.filter(m => m.state === 'running').reduce((out, m) => {
            const a = modules.get(m.id);
            if (!a || typeof a.diag !== 'function') return out;
            try { return out.concat(a.diag().map(String), ''); } catch (e) { return out.concat(m.id + ': diag failed ' + (e && e.message), ''); }
        }, []),
        'Recent problems:',
        ...(d.errors.length ? d.errors.map(e => '  ' + new Date(e.at).toISOString().slice(11, 19) + ' ' + e.level + ' [' + e.scope + '] ' + e.text.split('\n')[0]) : ['  none'])
    ];
    return lines.join('\n');
}

/* ===================================================================== assembly */

let coreStore = null;
const bootInfo = { version: '', at: 0 };

// the `fc` a module gets: the shared parts plus registration functions tagged with it
function api_for(owner) {
    const ev = eventsFor(owner);
    const config = configFor(owner);
    config.exportAll = exportAll;
    config.importAll = importAll;
    config.queueRestore = queueRestore;
    config.pendingRestore = pendingRestore;
    config.cancelRestore = cancelRestore;
    config.flush = flushStores;
    const watch = watchFor(owner);
    const appScoped = Object.assign(Object.create(app), { watch: appWatchFor(owner) });
    return {
        id: owner.id, core: CORE_API,
        get safeMode() { return safeMode; },
        get version() { return bootInfo.version; },
        app: appScoped,
        modules,
        events: ev, on: ev.on, emit,
        tick: tickFor(owner),
        watch,
        config, files,
        settings: settingsFor(owner),
        cmd: cmdFor(owner),
        api,
        hooks: hooksFor(owner),
        history,
        emu,
        elo,
        t: tr,
        ui, sound, fmt, data,
        log: makeLog(owner.name),
        guard: (fn, where) => guard(owner, fn, where),
        own: (dispose) => own(owner, dispose),
        diag, diagText
    };
}

/* =========================================================================== elo */

// Exact ELO, when Fightcade sends it. Its socket's stplaying / stnoplaying events carry the
// player's ELO (filled in for Fightcade Patreon supporters, 0 for everyone else) and hand it to
// root.onUserPlayingStateChanges(user, isStart, channel, quark, gameid, playerid, port, ranked, elo, rank, scores).
// Yours is kept per game in fightcord-core-config.json (myElo: {rom: {elo, at, start, end}});
// anyone else's only in memory. Without it, fc.data.eloFor keeps estimating.
const ELO_SEEN_MAX = 2000;
const eloSeen = new Map();               // lower(name)|rom -> { elo, at }
function recordElo(name, rom, value, isStart, rank) {
    if (typeof value !== 'number' || !(value > 0) || !name || !rom) return false;
    const v = Math.round(value), t = now();
    const key = String(name).toLowerCase() + '|' + rom;
    eloSeen.delete(key);
    eloSeen.set(key, { elo: v, at: t });
    if (eloSeen.size > ELO_SEEN_MAX) eloSeen.delete(eloSeen.keys().next().value);
    const mine = app.isMe(name);
    if (mine && coreStore) {
        if (!coreStore.data.myElo || typeof coreStore.data.myElo !== 'object') coreStore.data.myElo = {};
        const prev = coreStore.data.myElo[rom] || {};
        // start = when this match began, end = when it finished (a start with no end = still playing)
        coreStore.data.myElo[rom] = isStart ? { elo: v, at: t, start: v }
            : { elo: v, at: t, start: prev.start && !prev.end && t - prev.at < 3 * 3600e3 ? prev.start : undefined, end: v };
        coreStore.save();
    }
    emit('elo:real', { name, rom, elo: v, start: !!isStart, mine, rank: typeof rank === 'number' && rank > 0 ? rank : undefined });
    return true;
}
const elo = {
    // a player's real ELO in a game, or null (then estimate with fc.data.eloFor)
    value(name, rom) {
        if (!name || !rom) return null;
        const hit = eloSeen.get(String(name).toLowerCase() + '|' + rom);
        if (hit) return hit.elo;
        if (app.isMe(name)) { const m = elo.mine(rom); return m ? m.elo : null; }
        return null;
    },
    // yours, with the last match's start / end values: { elo, at, start, end } | null
    mine(rom) {
        const m = coreStore && coreStore.data.myElo && rom ? coreStore.data.myElo[rom] : null;
        return m && m.elo > 0 ? Object.assign({}, m) : null;
    }
};

const fc = api_for(CORE);

function applyCoreSettings() {
    if (!coreStore || !hasDom()) return;
    debugFile = !!coreStore.data.debugLog;
    document.documentElement.classList.toggle('fc-still', coreStore.data.animations === false);
    document.documentElement.classList.toggle('fc-subtle', coreStore.data.animations === 'subtle');
}

// called by the loader (or by an old loader as if this were a plugin)
function boot(fcade, opts) {
    const o = opts || {};
    if (fcade) FCADE = fcade;
    if (bootInfo.at) return fc;
    bootInfo.at = now();
    bootInfo.version = o.version || readJson(path.join(DIR, 'fightcord.json'), {}).version || '';
    safeMode = !!o.safe;
    bootInfo.restored = applyRestore();
    coreStore = configFor(CORE)('fightcord-core', { animations: true, sfxVolume: 0.6, debugLog: false, profile: 'full', myElo: {}, lang: 'auto', dnd: false });
    // the language, before any module starts (the harness can force one: opts.lang)
    setLang(o.lang || pickLang(coreStore.data.lang));
    coreStore.on(applyCoreSettings);
    applyCoreSettings();
    if (hasDom()) {
        // exact ELO from Fightcade's playing events (see recordElo)
        hooksFor(CORE).method(() => app.root(), 'onUserPlayingStateChanges', {
            before(user, isStart, channel, quark, gameid, playerid, port, ranked, value, rank) { recordElo(user, gameid, value, isStart, rank); }
        });
        ensureStyle();
        window.fightcord = fc;
        window.addEventListener('beforeunload', flushStores);
        startKeys();
        if (safeMode) setTimeout(() => ui.toast(tr('Fightcord is in safe mode'), {
            sub: tr('Only the settings are on. Restart Fightcade to start normally.'), kind: 'warning', icon: 'shield', ms: 12000
        }), 1500);
    }
    if (hasDom() && bootInfo.restored) setTimeout(() => ui.toast(tr('Your backup is restored'), { sub: tr('How things were before is in the list too, in case you want it back.'), kind: 'success', icon: 'check', ms: 10000 }), 2500);
    LOG('core ready' + (safeMode ? ' (safe mode)' : ''));
    return fc;
}

module.exports = (fcade) => boot(fcade);
module.exports.boot = boot;
module.exports.fc = fc;
module.exports.isCore = true;
module.exports.CORE_API = CORE_API;
// for the tests (plain Node, no page)
module.exports._test = {
    settingsApi: () => settingsFor(CORE),
    valueText: (f, v) => valueText(f, v),
    fmt, data, sound, history, emu, api, apiState, modules, makeOwner, fault, guard, emit, eventsFor, configFor, tickFor, runTasks, tasks,
    exportAll, importAll, queueRestore, pendingRestore, applyRestore, flushStores, inChain, installChallengeHook, hooksFor, diag, diagText, ui, elo, recordElo, boot, tr, setLang, pickLang, N_,
    readKept, writeKept, writeKeptSync, files,
    setDir(d) { DIR = d; historyCache = null; historyMtime = 0; emuAt = 0; stores.clear(); unread.clear(); },
    setRoot(r) { FCADE = r; },
    reset() { mods.clear(); order.length = 0; chHandlers.length = 0; chActive = null; tasks.clear(); }
};
