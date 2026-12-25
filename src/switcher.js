/**
 * Fightcord quick switcher + keyboard shortcuts (4.0)
 *
 *   - Ctrl+K: one box that finds games, players, direct messages, lobbies, settings and actions
 *     (Find a match, Tonight's sets, your goals, stats...). Enter opens it; a player row also has
 *     Message and Challenge (Tab moves between them). An empty box shows what you picked last.
 *   - shortcuts that work anywhere: Alt+Up / Alt+Down for the previous / next game channel,
 *     Ctrl+Shift+M for Find a match, Ctrl+Shift+P to fold the match panel, Ctrl+/ (or ? outside a
 *     text box) for the list of every shortcut, the other modules' ones too
 *
 * Every shortcut has Ctrl / Alt in it: Fightcade's chat box is usually focused, so a bare letter
 * would be typed into the chat. A challenge from here is only ever sent by Enter / a click on
 * Challenge, and without an FT, so Fightcade still asks for it.
 */
'use strict';

let fc = null;
let store = null, cfg = null;            // switcher-config.json

const E = (s) => fc.fmt.esc(s);
const T = (s, v) => fc.t(s, v);
const N_ = (s) => s;
const mod = (id) => fc.modules.get(id);

const RECENT_MAX = 8;
const SHOW_MAX = 40;
const PLAYERS_MAX = 600;                 // players searched (this channel first, then friends, then everyone)

/* ================================================================ pure parts */

// how well text matches one query word: whole 100, prefix 80, a word's start 60, inside 40, else 0
function scoreWord(text, w) {
    const t = String(text || '').toLowerCase();
    if (!w) return 0;
    if (t === w) return 100;
    if (t.startsWith(w)) return 80;
    if (new RegExp('(^|[\\s_\\-.:(/])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(t)) return 60;
    return t.indexOf(w) >= 0 ? 40 : 0;
}

// the order kinds are listed in when they score the same
const KIND_ORDER = ['action', 'game', 'dm', 'player', 'lobby', 'setting'];

// items: [{ kind, id, label, words? }] -> the ones matching q, best first. Every word of q has to
// match the label or the item's extra words; the label counts more. An empty q: recents first
// (recents: [{ kind, id }], newest first), then the actions and games.
function search(items, q, recents) {
    const list = items || [];
    const words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const key = (it) => it.kind + ':' + it.id;
    if (!words.length) {
        const byKey = new Map(list.map(it => [key(it), it]));
        const rec = (recents || []).map(r => byKey.get(r.kind + ':' + r.id)).filter(Boolean);
        const seen = new Set(rec.map(key));
        const rest = list.filter(it => (it.kind === 'action' || it.kind === 'game') && !seen.has(key(it)));
        return rec.map(it => Object.assign({ recent: true }, it)).concat(rest);
    }
    const out = [];
    list.forEach((it, i) => {
        let total = 0;
        for (const w of words) {
            const s = Math.max(scoreWord(it.label, w), scoreWord(it.words, w) * 0.75);
            if (!s) return;
            total += s;
        }
        out.push({ it, total, i });
    });
    out.sort((a, b) => b.total - a.total || KIND_ORDER.indexOf(a.it.kind) - KIND_ORDER.indexOf(b.it.kind) || a.i - b.i);
    return out.map(x => x.it);
}

// a picked item at the front of the recents, once, at most RECENT_MAX
function remember(recents, it) {
    const k = it.kind + ':' + it.id;
    return [{ kind: it.kind, id: it.id }].concat((recents || []).filter(r => r.kind + ':' + r.id !== k)).slice(0, RECENT_MAX);
}

// 'Ctrl+Shift+M' / 'Alt+ArrowUp' / 'Ctrl+/' against a keydown event (Cmd counts as Ctrl)
function matchKey(e, combo) {
    if (!e || !combo) return false;
    const parts = combo.split('+');
    let key = parts.pop();
    if (key === '') key = '+';
    const want = { ctrl: parts.includes('Ctrl'), shift: parts.includes('Shift'), alt: parts.includes('Alt') };
    if (!!(e.ctrlKey || e.metaKey) !== want.ctrl || !!e.altKey !== want.alt) return false;
    // (Shift is part of some keys: '?' is Shift+/ on most layouts, so a one-character key ignores it)
    if (key.length > 1 || /[a-z0-9]/i.test(key)) { if (!!e.shiftKey !== want.shift) return false; }
    const k = String(e.key || '');
    if (key.length === 1 && /[a-z]/i.test(key)) return k.toLowerCase() === key.toLowerCase() || e.code === 'Key' + key.toUpperCase();
    return k === key;
}

// is the user typing somewhere (a single-key shortcut must leave that alone)
function typing(t) {
    if (!t) return false;
    const tag = String(t.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!t.isContentEditable;
}

// the channel after / before the active one in the rail's order, wrapping round ('' when there's none)
function stepChannel(ids, active, dir) {
    const list = (ids || []).filter(Boolean);
    if (!list.length) return '';
    const i = list.indexOf(active);
    if (i < 0) return list[dir > 0 ? 0 : list.length - 1];
    if (list.length === 1) return '';
    return list[(i + dir + list.length) % list.length];
}

/* ================================================================= the items */

const shortName = (full) => String(full || '').replace(/\s*\([^)]*\)\s*$/, '');

// somewhere for a pop-over to open from when the switcher is gone: the match panel's button, else
// the header pill, else the middle of the window
function anchorFor(what) {
    const l4 = mod('layout4');
    const a = l4 && l4.anchor ? l4.anchor(what) : null;
    if (a) return a;
    const pill = document.querySelector('.fcHdr > [data-hdr="' + (what === 'find' ? 'findmatch' : what) + '"]');
    if (pill && pill.offsetWidth) return pill;
    let mid = document.getElementById('fcSwAnchor');
    if (!mid) {
        mid = document.createElement('span');
        mid.id = 'fcSwAnchor';
        mid.style.cssText = 'position:fixed;left:50%;top:96px;width:1px;height:1px;pointer-events:none;';
        document.body.appendChild(mid);
    }
    return mid;
}
const midRect = () => ({ left: window.innerWidth / 2 - 10, right: window.innerWidth / 2 + 10, top: 90, bottom: 110, width: 20, height: 20 });

function actions() {
    const out = [];
    const add = (id, label, icon, run, show) => { if (show === false) return; out.push({ kind: 'action', id, label: T(label), words: label, icon, run }); };
    const fm = mod('find-match'), mm = mod('matchmaking'), ms = mod('match-screens'), g = mod('goals'), st = mod('stats'), hub = mod('game-hub'), dms = mod('dms');
    const game = fc.app.isGameChannel(fc.app.activeChannelId());
    add('find', N_('Find a match'), 'sword', () => fm.open(anchorFor('find')), !!(fm && fm.open && game));
    add('queue-leave', N_('Leave the matchmaking queue'), 'close', () => mm.cancel(), !!(mm && mm.queued && mm.queued()));
    add('tonight', N_('Tonight’s sets'), 'flame', () => ms.openSession(anchorFor('session')), !!(ms && ms.openSession));
    add('goals', N_('Your goals'), 'target', () => g.openPop(anchorFor('goals')), !!(g && g.openPop));
    add('stats', N_('Your stats'), 'chart', () => st.open({}), !!(st && st.open));
    add('hub', N_('Game hub: rankings, replays, events'), 'trophy', () => { const c = fc.app.activeChannel(); hub.open({ tab: 'rankings', channel: c.name, rom: c.gameid }); }, !!(hub && hub.open && game && fc.app.activeChannel()));
    add('friends', N_('Friends and direct messages'), 'users', () => dms.openHome(), !!(dms && dms.openHome));
    add('settings', N_('Fightcord settings'), 'gear', () => { const f = mod('fightcord'); if (f) f.open(); }, !!mod('fightcord'));
    add('keys', N_('Keyboard shortcuts'), 'help', () => sheet());
    return out;
}

function games() {
    const active = fc.app.activeChannelId();
    return fc.app.joinedChannels().map(c => ({ kind: 'game', id: c.id, label: shortName(c.name), words: c.name + ' ' + (c.gameid || ''), rom: c.gameid,
        sub: c.id === active ? T('You’re here') : '', run: () => fc.app.select(c.id) }));
}

function players() {
    const all = fc.app.users();
    const ch = fc.app.activeChannel();
    const here = [], rest = [];
    Object.keys(all).forEach(n => {
        if (fc.app.isMe(n)) return;
        const u = all[n] || {};
        ((ch && (u.channels || []).includes(ch.name)) ? here : rest).push(n);
    });
    const fr = mod('friends');
    const friends = new Set(fr && fr.list ? fr.list() : []);
    const order = here.concat([...friends].filter(n => !here.includes(n)), rest.filter(n => !friends.has(n)));
    return order.slice(0, PLAYERS_MAX).map(n => {
        const st = fc.app.status ? fc.app.status(n) : '';
        return { kind: 'player', id: n, label: n, friend: friends.has(n), here: here.includes(n), status: st,
            sub: friends.has(n) ? T('Friend') : here.includes(n) ? T('In this channel') : '',
            run: () => { const sc = mod('scout'); if (sc && sc.openCard) sc.openCard(n, midRect(), 'beside'); } };
    });
}

function dmItems() {
    const lb = mod('lobbies'), dms = mod('dms');
    if (!lb || !lb.dmList) return [];
    return lb.dmList().filter(d => !d.hidden && !d.req).map(d => ({ kind: 'dm', id: d.id, label: d.n || '', words: d.nick || '', group: !!d.group, unread: d.unread || 0,
        sub: d.group ? T('Group DM') : T('Direct message'),
        run: () => { if (!d.group && d.pk && dms && dms.openDm) dms.openDm(d.pk); else if (lb.open) lb.open(d.id); } }));
}

function lobbyItems() {
    const lb = mod('lobbies');
    if (!lb || !lb.list) return [];
    return lb.list().map(l => ({ kind: 'lobby', id: l.id, label: l.name || '', words: shortName(l.game || ''), sub: T('Lobby'), run: () => lb.open(l.id) }));
}

function settingItems() {
    const out = [];
    const f = mod('fightcord');
    if (!f || !fc.settings || !fc.settings.sections) return out;
    fc.settings.sections().forEach(s => {
        out.push({ kind: 'setting', id: s.id, label: T(s.label), words: s.label, icon: s.icon || 'gear', sub: T('Settings'), run: () => f.open(s.id) });
        (fc.settings.blocks(s.id) || []).forEach(b => {
            if (!b || !b.title) return;
            const fields = (b.fields || []).filter(x => x && x.label && x.type !== 'note' && x.type !== 'html');
            const labels = fields.map(x => T(x.label) + ' ' + x.label).join(' ');
            out.push({ kind: 'setting', id: s.id + '/' + b.id, label: T(b.title), words: b.title + ' ' + labels, icon: s.icon || 'gear', sub: T(s.label),
                run: () => (f.openAt ? f.openAt(s.id, T(b.title)) : f.open(s.id)) });
        });
    });
    return out;
}

function allItems() {
    const parts = [actions, games, dmItems, players, lobbyItems, settingItems];
    let out = [];
    parts.forEach(p => { try { out = out.concat(p()); } catch (err) { fc.log('switcher items', err && err.message); } });
    return out;
}

/* ================================================================ the window */

const KIND_LABEL = { action: N_('Action'), game: N_('Game'), player: N_('Player'), dm: N_('Message'), lobby: N_('Lobby'), setting: N_('Setting') };

let box = null, items = [], shown = [], sel = 0, sub = 0, unlayer = null;

function iconOf(it) {
    if (it.kind === 'player') return fc.ui.avatar(it.id, { size: 24, status: it.status === 'playing' ? 'playing' : it.status || '' });
    if (it.kind === 'game') return it.rom ? `<span class="fcswIc g" style="background-image:url(&quot;${E(fc.data.artUrl(it.rom, 'https://web.fightcade.com/'))}&quot;)"></span>` : `<span class="fcswIc">${fc.ui.ic('pad')}</span>`;
    if (it.kind === 'dm') return it.group ? `<span class="fcswIc">${fc.ui.ic('users')}</span>` : fc.ui.avatar(it.label, { size: 24 });
    if (it.kind === 'lobby') return `<span class="fcswIc">${fc.ui.ic('hash')}</span>`;
    return `<span class="fcswIc">${fc.ui.ic(it.icon || 'bolt')}</span>`;
}

// a player row's extra buttons (Tab moves to them): Message, Challenge
function subActs(it) {
    if (!it || it.kind !== 'player') return [];
    const out = [];
    const dms = mod('dms'), ms = mod('match-screens');
    if (dms && dms.canDm && dms.canDm(it.id)) out.push({ id: 'dm', label: T('Message'), icon: 'chat' });
    const cs = ms && ms.challengeState ? ms.challengeState(it.id) : null;
    if (cs && cs.ok) out.push({ id: 'challenge', label: T('Challenge'), icon: 'sword' });
    return out;
}

function rowHtml(it, i) {
    const on = i === sel;
    const acts = on ? subActs(it) : [];
    const subTxt = it.sub || T(KIND_LABEL[it.kind]);
    return `<div class="fcswRow${on ? ' on' : ''}" data-i="${i}">${iconOf(it)}<span class="t"><b>${E(it.label)}</b>${it.unread ? `<em class="u">${it.unread > 99 ? '99+' : it.unread}</em>` : ''}</span>` +
        `<span class="k">${E(subTxt)}</span>` +
        (acts.length ? `<span class="acts">${acts.map((a, j) => `<span class="a${sub === j + 1 ? ' on' : ''}" data-sub="${j + 1}" title="${E(a.label)}">${fc.ui.ic(a.icon)}${E(a.label)}</span>`).join('')}</span>` : '') +
        '</div>';
}

function draw() {
    if (!box) return;
    const q = box.querySelector('input').value;
    shown = search(items, q, cfg.recent).slice(0, SHOW_MAX);
    if (sel >= shown.length) sel = Math.max(0, shown.length - 1);
    const list = box.querySelector('.fcswList');
    if (!shown.length) { list.innerHTML = `<div class="fcswNone">${E(T('Nothing matches “{q}”', { q: q.trim() }))}</div>`; return; }
    const recentN = q.trim() ? 0 : shown.filter(x => x.recent).length;
    list.innerHTML = shown.map((it, i) => (!q.trim() && i === 0 && recentN ? `<div class="fcswH">${E(T('Recent'))}</div>` : '') +
        (!q.trim() && i === recentN ? `<div class="fcswH">${E(T('Jump to'))}</div>` : '') + rowHtml(it, i)).join('');
    const r = list.querySelector('.fcswRow.on');
    if (r) r.scrollIntoView({ block: 'nearest' });
}

function pick(i, which) {
    const it = shown[i];
    if (!it) return;
    cfg.recent = remember(cfg.recent, it);
    store.save();
    close();
    const acts = subActs(it);
    const a = which ? acts[which - 1] : null;
    try {
        if (a && a.id === 'dm') { const dms = mod('dms'); dms.openWith(it.id); return; }
        if (a && a.id === 'challenge') {
            const ms = mod('match-screens');
            // (no FT: Fightcade asks for it, like its own Challenge)
            const st = ms.challenge(it.id);
            if (!st.ok) fc.ui.toast(st.why || T('Couldn’t challenge'), { kind: 'warning', icon: 'sword' });
            return;
        }
        if (it.run) it.run();
    } catch (err) { fc.log('switcher pick', err && err.message); }
}

function onKey(e) {
    e.stopPropagation();                 // Fightcade's chat shortcuts stay out of it
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (shown.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; sub = 0; draw(); }
        return;
    }
    if (e.key === 'Tab') {
        e.preventDefault();
        const n = subActs(shown[sel]).length;
        if (n) { sub = (sub + (e.shiftKey ? n : 1)) % (n + 1); draw(); }
        return;
    }
    if (e.key === 'Enter') { e.preventDefault(); pick(sel, sub); return; }
    if (matchKey(e, 'Ctrl+K')) { e.preventDefault(); close(); }
}

function open() {
    if (box) { box.querySelector('input').select(); return; }
    const fm = fc.modules.get('find-match');
    if (fm && fm.closePop) fm.closePop();
    items = allItems();
    sel = 0; sub = 0;
    box = document.createElement('div');
    box.id = 'fcSwitch';
    box.className = 'fc-mask';
    box.innerHTML = `<div class="fcswWin" role="dialog" aria-label="${E(T('Quick switcher'))}">
        <div class="fcswIn">${fc.ui.ic('search')}<input type="text" spellcheck="false" placeholder="${E(T('Find a game, a player, a message, a setting…'))}"><kbd>Esc</kbd></div>
        <div class="fcswList"></div>
        <div class="fcswFoot"><span><kbd>↑</kbd><kbd>↓</kbd>${E(T('choose'))}</span><span><kbd>Enter</kbd>${E(T('open'))}</span><span><kbd>Tab</kbd>${E(T('Message or Challenge'))}</span></div>
    </div>`;
    const input = box.querySelector('input');
    input.addEventListener('input', () => { sel = 0; sub = 0; draw(); });
    input.addEventListener('keydown', onKey);
    input.addEventListener('keypress', (e) => e.stopPropagation());
    input.addEventListener('keyup', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    box.addEventListener('mousedown', (e) => { e.stopPropagation(); if (e.target === box) close(); });
    box.addEventListener('mousemove', (e) => {
        const r = e.target.closest('.fcswRow');
        if (r && +r.dataset.i !== sel) { sel = +r.dataset.i; sub = 0; draw(); }
    });
    box.addEventListener('click', (e) => {
        const r = e.target.closest('.fcswRow');
        if (!r) return;
        const s = e.target.closest('[data-sub]');
        pick(+r.dataset.i, s ? +s.dataset.sub : 0);
    });
    document.body.appendChild(box);
    unlayer = fc.ui.layer(close);
    draw();
    setTimeout(() => input.focus(), 0);
}

function close() {
    if (!box) return;
    const b = box;
    box = null;
    items = []; shown = [];
    if (unlayer) { unlayer(); unlayer = null; }
    if (fc.ui.animateOut) fc.ui.animateOut(b); else b.remove();
}

/* ============================================================== the shortcuts */

function stepGame(dir) {
    const ids = [...document.querySelectorAll('.channelItemWrapper .channelItem')].length ? railIds() : fc.app.joinedChannels().map(c => c.id);
    const next = stepChannel(ids, fc.app.activeChannelId(), dir);
    if (next) fc.app.select(next);
}
// the game channels in the order the rail shows them (Fightcade's own list; else its channel list)
function railIds() {
    const joined = fc.app.joinedChannels();
    const out = [];
    document.querySelectorAll('.channelItemWrapper .channelItem').forEach(el => {
        const t = (el.getAttribute('title') || el.textContent || '').trim();
        const c = joined.find(x => x.name === t || shortName(x.name) === t || x.id === t || (el.__vue__ && el.__vue__.channel && el.__vue__.channel.id === x.id));
        if (c && out.indexOf(c.id) < 0) out.push(c.id);
    });
    return out.length ? out : joined.map(c => c.id);
}

// every shortcut, for the sheet. own: handled here; the rest belong to other modules (listed only)
const KEYS = [
    { combo: 'Ctrl+K', label: N_('Quick switcher'), own: true, run: () => (box ? close() : open()) },
    { combo: 'Ctrl+/', label: N_('Keyboard shortcuts'), own: true, run: () => sheet() },
    { combo: 'Alt+ArrowUp', label: N_('Previous game channel'), own: true, run: () => stepGame(-1) },
    { combo: 'Alt+ArrowDown', label: N_('Next game channel'), own: true, run: () => stepGame(1) },
    { combo: 'Ctrl+Shift+M', label: N_('Find a match'), own: true, run: () => { const fm = mod('find-match'); if (fm && fm.open && fc.app.isGameChannel(fc.app.activeChannelId())) fm.open(anchorFor('find')); } },
    { combo: 'Ctrl+Shift+P', label: N_('Fold or unfold the match panel'), own: true, show: () => { const l4 = mod('layout4'); return !!(l4 && l4.fold && l4.active && l4.active()); }, run: () => { const l4 = mod('layout4'); if (l4 && l4.fold) l4.fold(); } },
    { combo: 'Ctrl+,', label: N_('Fightcord settings'), mod: 'fightcord' },
    { combo: 'Ctrl+Shift+H', label: N_('Streamer mode on or off'), mod: 'streamer' },
    { combo: 'Ctrl+Shift+T', label: N_('Discord theme on or off'), mod: 'discord-theme' },
    { combo: 'Ctrl+Shift+X', label: N_('Chat text style on or off'), mod: 'fontstyle' },
    { combo: 'Ctrl+Shift+F', label: N_('Next favorite chat text style'), mod: 'fontstyle' },
    { combo: 'F1–F8', label: N_('Your chat macros (in the chat box)'), mod: 'fontstyle' },
    { combo: '←→ ↑↓', label: N_('Move through the game library in Discover'), mod: 'discover-library' },
    { combo: 'Esc', label: N_('Close the top pop-up or page') }
];

const KEY_NAMES = { ArrowUp: '↑', ArrowDown: '↓', Ctrl: 'Ctrl', Shift: 'Shift', Alt: 'Alt' };
const capsHtml = (combo) => combo === 'F1–F8' ? '<kbd>F1</kbd>–<kbd>F8</kbd>' : combo === '←→ ↑↓' ? '<kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd>' : combo.split('+').map(k => `<kbd>${E(KEY_NAMES[k] || k)}</kbd>`).join('<i>+</i>');

let sheetOpen = null;
function sheet() {
    if (sheetOpen) { sheetOpen.close(); return; }
    const rows = KEYS.filter(k => (!k.mod || mod(k.mod)) && (!k.show || k.show())).map(k =>
        `<div class="fcswKey"><span>${E(T(k.label))}</span><span class="c">${capsHtml(k.combo)}</span></div>`).join('');
    sheetOpen = fc.ui.modal({ title: 'Keyboard shortcuts', width: 760, body: `<div class="fcswKeys">${rows}</div>` +
        `<p class="fcswKNote">${E(T('Shortcuts with Ctrl or Alt work anywhere, the chat box too. ? opens this list when you’re not typing.'))}</p>`,
        onClose: () => { sheetOpen = null; } });
}

function onKeyDown(e) {
    if (!cfg || cfg.enabled === false || e.repeat) return;
    for (const k of KEYS) {
        if (!k.own || !matchKey(e, k.combo)) continue;
        if (k.show && !k.show()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        k.run();
        return;
    }
    // ?: the sheet, only when nobody's typing
    if (e.key === '?' && !e.ctrlKey && !e.altKey && !e.metaKey && !typing(e.target) && !box) { e.preventDefault(); sheet(); }
}

/* ===================================================================== style */

const CSS = `
#fcSwitch { align-items: flex-start; }
#fcSwitch .fcswWin { width: 600px; max-width: calc(100vw - 48px); margin-top: 12vh; overflow: hidden; border-radius: var(--fc-r4); background: var(--fc-s1);
    box-shadow: 0 0 0 1px var(--fc-divider), var(--fc-elev-3); font: var(--fc-fs-md)/1.3 var(--fc-font); color: var(--fc-text); animation: fcCardIn var(--fc-med) var(--fc-ease) both; }
#fcSwitch .fcswIn { display: flex; align-items: center; height: 54px; padding: 0 16px; box-shadow: inset 0 -1px 0 var(--fc-divider); }
#fcSwitch .fcswIn > .fc-ic { flex: none; width: 18px; height: 18px; color: var(--fc-muted); }
#fcSwitch .fcswIn input { flex: 1 1 auto; min-width: 0; height: 54px; margin: 0 12px; padding: 0; border: 0; outline: 0; background: transparent;
    font: 500 var(--fc-fs-lg)/54px var(--fc-font); color: var(--fc-head); }
#fcSwitch .fcswIn input::placeholder { color: var(--fc-muted); }
#fcSwitch kbd { display: inline-block; min-width: 18px; height: 20px; padding: 0 5px; margin: 0 2px; box-sizing: border-box; border-radius: 4px; text-align: center;
    font: 600 var(--fc-fs-xs)/20px var(--fc-font); color: var(--fc-text); background: var(--fc-tint-2); box-shadow: inset 0 -1px 0 var(--fc-tint-3); }
#fcSwitch .fcswList { max-height: min(56vh, 460px); overflow-y: auto; padding: 6px 8px 8px; }
#fcSwitch .fcswH { margin: 8px 8px 4px; font-size: var(--fc-fs-sm); font-weight: 600; color: var(--fc-muted); }
#fcSwitch .fcswRow { display: flex; align-items: center; height: 40px; padding: 0 10px; border-radius: var(--fc-r2); cursor: pointer; }
#fcSwitch .fcswRow.on { background: var(--fc-tint-2); }
#fcSwitch .fcswRow > .fc-avatar, #fcSwitch .fcswIc { flex: none; margin-right: 12px; }
#fcSwitch .fcswIc { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 6px; color: var(--fc-muted); background: var(--fc-tint-1); }
#fcSwitch .fcswIc .fc-ic { width: 15px; height: 15px; }
#fcSwitch .fcswIc.g { background: var(--fc-s3) center / cover no-repeat; }
#fcSwitch .fcswRow .t { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; }
#fcSwitch .fcswRow .t b { font-weight: 600; color: var(--fc-head); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#fcSwitch .fcswRow .t .u { flex: none; margin-left: 8px; padding: 0 6px; border-radius: 8px; font: 700 var(--fc-fs-xs)/16px var(--fc-font); font-style: normal; color: #fff; background: var(--fc-danger); }
#fcSwitch .fcswRow .k { flex: none; margin-left: 12px; font-size: var(--fc-fs-sm); color: var(--fc-muted); }
#fcSwitch .fcswRow .acts { flex: none; display: flex; margin-left: 10px; }
#fcSwitch .fcswRow .acts .a { display: inline-flex; align-items: center; height: 26px; padding: 0 9px; margin-left: 6px; border-radius: var(--fc-r2); font-size: var(--fc-fs-sm); font-weight: 600;
    color: var(--fc-text); background: var(--fc-tint-2); }
#fcSwitch .fcswRow .acts .a .fc-ic { width: 13px; height: 13px; margin-right: 5px; }
#fcSwitch .fcswRow .acts .a:hover, #fcSwitch .fcswRow .acts .a.on { background: var(--fc-accent); color: var(--fc-on-accent, #fff); }
#fcSwitch .fcswNone { padding: 22px 12px; text-align: center; color: var(--fc-muted); }
#fcSwitch .fcswFoot { display: flex; padding: 8px 16px; font-size: var(--fc-fs-sm); color: var(--fc-muted); box-shadow: inset 0 1px 0 var(--fc-divider); }
#fcSwitch .fcswFoot > span { margin-right: 18px; }
#fcSwitch .fcswFoot kbd { margin: 0 4px 0 0; }
.fcswKeys { columns: 2; column-gap: 36px; }
.fcswKey { display: flex; align-items: center; justify-content: space-between; break-inside: avoid; padding: 7px 0; box-shadow: inset 0 -1px 0 var(--fc-divider); }
.fcswKey > span:first-child { margin-right: 12px; color: var(--fc-text); }
.fcswKey .c { flex: none; display: inline-flex; align-items: center; color: var(--fc-muted); }
.fcswKey .c i { margin: 0 2px; font-style: normal; }
.fcswKey kbd { display: inline-block; min-width: 20px; height: 22px; padding: 0 6px; box-sizing: border-box; border-radius: 4px; text-align: center;
    font: 600 var(--fc-fs-xs)/22px var(--fc-font); color: var(--fc-head); background: var(--fc-tint-2); box-shadow: inset 0 -2px 0 var(--fc-tint-3); }
.fcswKNote { margin: 14px 0 0; font-size: var(--fc-fs-sm); color: var(--fc-muted); }
/* 4.0: a plate with the accent's edge, the search in the display font, square keys */
html.l4 #fcSwitch .fcswWin { border-radius: 6px; background: var(--dc-bg3, var(--fc-s1)); box-shadow: inset 0 3px 0 var(--fc-accent), 0 0 0 1px var(--dc-divider), 0 24px 60px rgba(0,0,0,.6); }
html.l4 #fcSwitch .fcswIn input { font: 400 22px/54px var(--l4-display); letter-spacing: .02em; }
html.l4 #fcSwitch .fcswIn input::placeholder { font-family: var(--fc-font); font-size: var(--fc-fs-lg); letter-spacing: 0; }
html.l4 #fcSwitch .fcswRow { border-radius: 3px; }
html.l4 #fcSwitch .fcswRow.on { background: var(--fc-tint-2); box-shadow: inset 3px 0 0 var(--fc-accent); }
html.l4 #fcSwitch .fcswRow .fc-avatar img, html.l4 #fcSwitch .fcswIc { border-radius: 4px !important; }
html.l4 #fcSwitch .fcswRow .acts .a { border-radius: 3px; }
html.l4 #fcSwitch .fcswRow .acts .a:hover, html.l4 #fcSwitch .fcswRow .acts .a.on { color: var(--dc-on-accent, #14100a); }
html.l4 #fcSwitch .fcswH { font: 700 13px/1 var(--fc-font); letter-spacing: .01em; color: var(--dc-muted); }
html.l4 #fcSwitch kbd, html.l4 .fcswKey kbd { border-radius: 2px; }
`;

/* ==================================================================== module */

function start(f) {
    fc = f;
    store = fc.config('switcher', { enabled: true, recent: [] });
    cfg = store.data;
    if (!Array.isArray(cfg.recent)) cfg.recent = [];
    fc.ui.style('fcswStyle', CSS);
    window.addEventListener('keydown', onKeyDown, true);
    fc.own(() => { window.removeEventListener('keydown', onKeyDown, true); close(); if (sheetOpen) sheetOpen.close(); fc.ui.style('fcswStyle', null); const a = document.getElementById('fcSwAnchor'); if (a) a.remove(); });
    fc.own(fc.ui.header.more({ id: 'switcher', label: N_('Quick switcher (Ctrl+K)'), icon: 'search', order: 5, fn: () => open() }));
    fc.own(fc.ui.header.more({ id: 'shortcuts', label: N_('Keyboard shortcuts'), icon: 'help', order: 96, fn: () => sheet() }));
    fc.settings.block({
        id: 'switcher', section: 'appearance', title: 'Quick switcher & shortcuts', hint: '— Ctrl+K finds anything; Alt+↑ / ↓ moves between your games', store, order: 6,
        fields: [
            { key: 'enabled', type: 'switch', label: 'Keyboard shortcuts', hint: 'Ctrl+K, Ctrl+/, Alt+↑ / ↓, Ctrl+Shift+M and Ctrl+Shift+P' },
            { key: 'list', type: 'button', label: 'Every shortcut', button: 'Show the list', icon: 'help', onClick: () => sheet() },
            { key: 'clear', type: 'button', label: 'Recent picks in the quick switcher', button: 'Forget them', kind: 'sec', show: (d) => (d.recent || []).length > 0,
                onClick: () => { cfg.recent = []; store.save(); fc.settings.refresh('switcher'); } }
        ]
    });
    return api;
}

const api = {
    open: () => open(),
    close: () => close(),
    sheet: () => sheet(),
    isOpen: () => !!box,
    _items: () => allItems(),
    _type: (q) => { if (!box) open(); const i = box.querySelector('input'); i.value = q; sel = 0; sub = 0; draw(); }
};

module.exports = { id: 'switcher', name: 'Quick switcher & shortcuts', start, scoreWord, search, remember, matchKey, typing, stepChannel, KEYS, RECENT_MAX };
Object.keys(api).forEach(k => { if (!(k in module.exports)) Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)); });
