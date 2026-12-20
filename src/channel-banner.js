/**
 * Fightcord channel banner
 *
 * A Discord "server banner" at the top of every game channel, merged with Fightcade's own
 * channel header: the game's art, how many players are online and how many matches are
 * live, your rank and record in this game, friends who are here, and quick buttons (your
 * stats for this game, rankings, replays, events, profile). The chevron shrinks it to a
 * slim bar -- remembered.
 *
 * 4.0: the banner is a slim bar over the chat, and the game gets a card at the top of the member
 * list instead (art, name, who's online, live matches, your rank and record, friends here).
 */
'use strict';

let fc = null;
let store = null, cfg = null;          // channel-banner-config.json

const E = (s) => fc.fmt.esc(s);
const T = (s, v) => fc.t(s, v);
T.plural = (n, one, many, v) => fc.t.plural(n, one, many, v);
const N_ = (s) => s;
const shortName = (full) => String(full || '').replace(/\s*\([^)]*\)\s*$/, '');
const mod = (id) => fc.modules.get(id);

/* --------------------------------------------------------------------- data */

function channelOf(wrapper) {
    const t = wrapper.querySelector('.channelToolbar .channelInfo .name.title');
    const name = t ? (t.getAttribute('title') || t.textContent.replace(/^#/, '')).trim() : '';
    const romEl = wrapper.querySelector('.channelToolbar .channelInfo .name[title="Rom name"]');
    const links = {};
    wrapper.querySelectorAll('.channelToolbar a.link').forEach(a => { links[a.textContent.trim().toLowerCase()] = a.href; });
    return { name, rom: romEl ? romEl.textContent.trim() : '', links, ranked: !!wrapper.querySelector('.channelToolbar .channelInfo .rankedWrapper') };
}

function statsFor(ch) {
    const all = fc.app.users();
    let online = 0;
    const quarks = new Set();
    Object.keys(all).forEach(n => {
        const u = all[n];
        if ((u.channels || []).includes(ch.name)) online++;
        if (u.playing && u.playing.quarkId && u.playing.channelId === ch.name) quarks.add(u.playing.quarkId);
    });
    const me = all[fc.app.me()] || {};
    const rank = fc.data.rankLetter((me.channelRank && me.channelRank[ch.name]) || 0);
    const sets = fc.history.all().filter(s => s.channel === ch.name || (s.rom && s.rom === ch.rom));
    const r = fc.data.recordOf(sets);
    const fr = mod('friends');
    const friends = fr && fr.list ? fr.list().filter(n => { const u = fc.app.user(n)[1]; return u && (u.channels || []).includes(ch.name); }) : [];
    return { online, live: quarks.size, rank, w: r.w, l: r.l, sets: sets.length, friends };
}

const is4 = () => { const l3 = mod('layout3'); return !!(l3 && l3.is4 && l3.is4()); };

/* --------------------------------------------------------------- 4.0: the card */

function onCardClick(e, ch) {
    const f = e.target.closest('[data-fr]');
    const a = e.target.closest('[data-cb]');
    if (!f && !a) return;
    e.stopPropagation();
    if (f) { const sc = mod('scout'); if (sc && sc.openCard) sc.openCard(f.dataset.fr, f.getBoundingClientRect(), 'right'); return; }
    const act = a.dataset.cb;
    if (act === 'stats') { const st = mod('stats'); if (st && st.open) st.open({ game: shortName(ch.name) }); return; }
    const hub = mod('game-hub');
    if (hub && hub.open) hub.open({ tab: act, channel: ch.name, rom: ch.rom, links: ch.links });
}

function buildCard(ch) {
    const c = document.createElement('div');
    c.className = 'cbnCard';
    c.innerHTML = `<div class="cbnCTop"><div class="cbnCImg"></div><div class="cbnCShade"></div>
            ${ch.ranked ? `<span class="cbnCRanked" title="${E(T('Ranked channel'))}">${E(T('Ranked'))}</span>` : ''}
            <div class="cbnCName" title="${E(ch.name)}">${E(shortName(ch.name))}</div></div>
        <div class="cbnCBody"><div class="cbnCLine"></div><div class="cbnCMine"></div><div class="cbnCFr"></div></div>`;
    // (Fightcade opens its menus on mousedown: keep ours to ourselves)
    c.addEventListener('mousedown', (e) => e.stopPropagation());
    c.addEventListener('click', (e) => onCardClick(e, ch));
    if (ch.rom) {
        const url = fc.data.artUrl(ch.rom, 'https://web.fightcade.com/');
        const img = new Image();
        img.onload = () => { c.querySelector('.cbnCImg').style.setProperty('background-image', 'url("' + url + '")', 'important'); c.classList.add('art'); };
        img.src = url;
    }
    c.__ch = ch.name;
    return c;
}

function updateCard(c, ch) {
    const s = statsFor(ch);
    fc.ui.setHtml(c.querySelector('.cbnCLine'),
        `<span class="on" title="${E(T('{n} online', { n: s.online }))}"><i></i><b>${fc.fmt.num ? fc.fmt.num(s.online) : s.online}</b>${E(T('online'))}</span>` +
        `<span class="lv${s.live ? '' : ' none'}" title="${E(T.plural(s.live, '{n} live match', '{n} live matches'))}"><i></i><b>${s.live}</b>${E(T('live'))}</span>`);
    const rec = s.w + s.l ? `<span class="rec"><b>${s.w}–${s.l}</b><em>${Math.round(s.w / (s.w + s.l) * 100)}%</em></span>` : `<span class="rec none">${E(T('No sets here yet'))}</span>`;
    fc.ui.setHtml(c.querySelector('.cbnCMine'),
        `<span class="me" data-cb="stats" title="${E(T('Your sets in this channel'))}">${s.rank ? fc.ui.tag(s.rank, '', 20) : ''}${rec}</span>` +
        `<span class="cbnCBtn" data-cb="rankings" title="${E(T('Rankings'))}">${fc.ui.ic('trophy')}</span>`);
    const fr = s.friends.slice(0, 6).map(n => `<img data-fr="${E(n)}" src="${E(fc.data.avatarUrl(n, (fc.app.user(n)[1] || {}).gravatar, 64))}" title="${E(T('{name} (friend) is here', { name: n }))}" alt="" onerror="this.style.visibility='hidden'">`).join('') +
        (s.friends.length > 6 ? `<span class="more">+${s.friends.length - 6}</span>` : '');
    const fb = c.querySelector('.cbnCFr');
    if (fb.__html !== fr) { fb.__html = fr; fb.innerHTML = fr ? '<span class="lbl">' + E(T('Friends here')) + '</span>' + fr : ''; }
}

function placeCard(w, ch, four) {
    const list = w.querySelector('.usersListWrapper');
    let c = list ? list.querySelector(':scope > .cbnCard') : null;
    if (!four || !list) { if (c) c.remove(); return; }
    if (c && c.__ch !== ch.name) { c.remove(); c = null; }
    if (!c) { c = buildCard(ch); list.insertAdjacentElement('afterbegin', c); }
    if (w.style.display !== 'none') updateCard(c, ch);
}

/* ------------------------------------------------------------------- banner */

function build(wrapper, ch) {
    const b = document.createElement('div');
    b.className = 'cbnBanner';
    b.innerHTML = `<div class="cbnBg"></div><div class="cbnShade"></div>
        <div class="cbnArt"></div>
        <div class="cbnText"><div class="cbnName" title="${E(ch.name)}">${E(shortName(ch.name))}${ch.ranked ? `<span class="cbnRanked" title="${E(T('Ranked channel'))}">${E(T('RANKED'))}</span>` : ''}</div><div class="cbnLine"></div></div>
        <div class="cbnRight">
            <div class="cbnFriends"></div>
        </div>
`;
    b.addEventListener('mousedown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
        const f = e.target.closest('[data-fr]');
        if (f) {
            e.stopPropagation();
            const sc = mod('scout');
            if (sc && sc.openCard) sc.openCard(f.dataset.fr, f.getBoundingClientRect(), 'right');
            return;
        }
        const a = e.target.closest('[data-cb]');
        if (!a) return;
        e.stopPropagation();
        const act = a.dataset.cb;
        if (act === 'fold') { cfg.collapsed = !cfg.collapsed; store.save(); applyFold(); fc.settings.refresh('channel-banner'); return; }
        if (act === 'stats') { const st = mod('stats'); if (st && st.open) st.open({ game: shortName(ch.name) }); return; }
        // Rankings / Replays / Events / Profile open inside Fightcade (2.10); the site is a link in each tab
        const hub = mod('game-hub');
        if (hub && hub.open && ['rankings', 'replays', 'events', 'profile'].includes(act)) { hub.open({ tab: act, channel: ch.name, rom: ch.rom, links: ch.links }); return; }
        if (ch.links[act]) { try { window.open(ch.links[act], '_blank'); } catch (err) { /* ignore */ } }
    });
    if (ch.rom) {
        const url = fc.data.artUrl(ch.rom, 'https://web.fightcade.com/');
        const img = new Image();
        img.onload = () => {
            b.querySelector('.cbnBg').style.setProperty('background-image', 'url("' + url + '")', 'important');
            b.querySelector('.cbnArt').style.setProperty('background-image', 'url("' + url + '")', 'important');
            b.classList.add('art');
        };
        img.src = url;
    }
    b.__ch = ch.name;
    return b;
}

function update(b, ch) {
    const s = statsFor(ch);
    const bits = [`<span class="on"><i></i>${E(T('{n} online', { n: s.online }))}</span>`];
    if (s.live) bits.push(`<span>${fc.ui.ic('swords')}${E(T.plural(s.live, '{n} live match', '{n} live matches'))}</span>`);
    if (s.rank) bits.push(`<span class="cbnRk">${E(T('your rank'))} ${fc.ui.tag(s.rank, '', 26)}</span>`);
    // (3.14: grouped by spacing and icons instead of a dot-joined line)
    if (s.w + s.l) bits.push(`<span class="cbnRec" title="${E(T('Your sets in this channel'))}">${fc.ui.ic('trophy')}<b>${s.w}–${s.l}</b><em>${Math.round(s.w / (s.w + s.l) * 100)}%</em></span>`);
    const line = bits.join('');
    const ln = b.querySelector('.cbnLine');
    fc.ui.setHtml(ln, line);
    const fr = s.friends.slice(0, 5).map(n => `<img data-fr="${E(n)}" src="${E(fc.data.avatarUrl(n, (fc.app.user(n)[1] || {}).gravatar, 64))}" title="${E(T('{name} (friend) is here', { name: n }))}" alt="" onerror="this.style.visibility='hidden'">`).join('') +
        (s.friends.length > 5 ? `<span class="more">+${s.friends.length - 5}</span>` : '');
    const fb = b.querySelector('.cbnFriends');
    if (fb.__html !== fr) {
        fb.__html = fr;
        fb.innerHTML = fr ? '<span class="lbl">' + E(T('Friends here')) + '</span>' + fr : '';
    }
}

// (4.0: always the slim bar; the card in the member list has the rest)
const slim = () => !!cfg.collapsed || is4();
function applyFold() {
    document.querySelectorAll('.cbnBanner').forEach(b => b.classList.toggle('slim', slim()));
    document.querySelectorAll('.channelToolbar.cbn-merged').forEach(t => t.classList.toggle('cbn-slim', slim()));
}

function tick() {
    const on = cfg.enabled;
    document.documentElement.classList.toggle('cbn-on', on);
    const four = on && is4();
    document.querySelectorAll('.channelWrapper').forEach(w => {
        if (w.closest('.searchResultsGrid')) return;
        const tb = w.querySelector(':scope > .channelToolbar');
        let b = w.querySelector(':scope > .cbnBanner');
        if (!on || !tb) { if (b) b.remove(); if (tb) tb.classList.remove('cbn-merged', 'cbn-slim'); placeCard(w, {}, false); return; }
        const ch = channelOf(w);
        if (!ch.name) return;
        placeCard(w, ch, four);
        if (b && b.__ch !== ch.name) { b.remove(); b = null; }
        if (!b) {
            b = build(w, ch);
            tb.insertAdjacentElement('afterend', b);
        }
        if (b.classList.contains('slim') !== slim()) b.classList.toggle('slim', slim());
        if (!tb.classList.contains('cbn-merged')) tb.classList.add('cbn-merged');
        if (tb.classList.contains('cbn-slim') !== slim()) tb.classList.toggle('cbn-slim', slim());
        if (w.style.display !== 'none') {
            update(b, ch);
            const act = tb.querySelector('.channelActions');
            const aw = (act ? act.offsetWidth : 0) + 'px';
            if (b.style.getPropertyValue('--cbn-act') !== aw) b.style.setProperty('--cbn-act', aw);
        }
    });
}

function teardown() {
    document.querySelectorAll('.cbnBanner, .cbnCard').forEach(b => b.remove());
    document.querySelectorAll('.channelToolbar.cbn-merged').forEach(t => t.classList.remove('cbn-merged', 'cbn-slim'));
    document.documentElement.classList.remove('cbn-on');
}

const CSS = `
.channelWrapper > .channelToolbar.cbn-merged { height: 0 !important; min-height: 0 !important; padding: 0 !important; overflow: visible !important;
    background: transparent !important; box-shadow: none !important; border: 0 !important; position: relative !important; z-index: 4 !important; }
.channelWrapper > .channelToolbar.cbn-merged > .channelInfo { display: none !important; }
.channelWrapper > .channelToolbar.cbn-merged > .channelActions { position: absolute !important; top: 12px !important; right: 16px !important;
    height: auto !important; display: flex !important; align-items: center !important; }
.channelWrapper > .channelToolbar.cbn-merged.cbn-slim > .channelActions { top: 8px !important; }
.channelWrapper > .channelToolbar.cbn-merged > .channelActions .button-alt {
    background: var(--fc-scrim-2) !important; box-shadow: inset 0 0 0 1px var(--fc-tint-4) !important; }
.channelWrapper > .channelToolbar.cbn-merged > .channelActions .button-alt:hover { background: var(--fc-scrim-4) !important; }
.cbnBanner { position: relative; flex: none; overflow: hidden; height: 96px; display: flex; align-items: center; padding: 0 16px;
    background: var(--fc-s2); color: var(--fc-text); font: var(--fc-fs-md)/1.3 var(--fc-font);
    box-shadow: 0 1px 0 var(--fc-scrim-1); transition: height var(--fc-med) ease; z-index: 1; }
.cbnBg { position: absolute; top: -30px; left: -30px; right: -30px; bottom: -30px; background-size: cover; background-position: center;
    filter: blur(22px) saturate(1.4) brightness(.55); opacity: 0; transition: opacity .6s ease; }
.cbnBanner.art .cbnBg { opacity: 1; }
.cbnShade { position: absolute; top: 0; left: 0; right: 0; bottom: 0;
    background: linear-gradient(90deg, rgba(10,10,14,.35) 0%, rgba(10,10,14,.55) 45%, rgba(10,10,14,.75) 100%),
                radial-gradient(ellipse at 12% 120%, var(--fc-accent-soft), transparent 60%); }
.cbnArt { position: relative; flex: none; width: 88px; height: 66px; border-radius: var(--fc-r2); background: var(--fc-s1) center / cover no-repeat;
    image-rendering: pixelated; box-shadow: 0 0 0 1px var(--fc-tint-4), 0 6px 16px var(--fc-scrim-3); transition: width var(--fc-med) ease, height var(--fc-med) ease, opacity var(--fc-med) ease; }
.cbnText { position: relative; flex: 1; min-width: 0; margin-left: 14px; }
.cbnName { font-size: var(--fc-fs-xl); font-weight: 800; color: #fff; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-shadow: 0 2px 10px var(--fc-scrim-3); }
.cbnLine { margin-top: 6px; display: flex; flex-wrap: wrap; align-items: center; font-size: var(--fc-fs-ui); color: rgba(255,255,255,.82); }
.cbnLine > span { display: inline-flex; align-items: center; white-space: nowrap; margin-right: 18px; }
.cbnLine > span:last-child { margin-right: 0; }
.cbnLine > span > .fc-ic { width: 15px; height: 15px; margin: 0 6px 0 0; opacity: .7; }
.cbnLine .cbnRec em { margin-left: 6px; font-style: normal; color: rgba(255,255,255,.6); }
.cbnLine .on { display: inline-flex; align-items: center; }
.cbnLine .on i { width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: var(--fc-success); box-shadow: 0 0 8px var(--fc-success); }
.cbnLine .dot { margin: 0 8px; opacity: .45; }
/* your rank: big enough to read, without making the line taller */
.cbnLine .cbnRk { display: inline-flex; align-items: center; }
.cbnLine .cbnRk .fc-tag { margin: -6px 0 -6px 5px; }
.cbnLine b { color: #fff; }
.cbnRanked { display: inline-block; margin-left: 10px; padding: 1px 7px; border-radius: var(--fc-r1); vertical-align: 3px; font-size: var(--fc-fs-2xs); font-weight: 800;
    letter-spacing: .06em; color: var(--fc-warning); background: rgba(240,178,50,.16); text-shadow: none; }
.cbnRight { position: relative; flex: none; align-self: stretch; display: flex; align-items: flex-end; justify-content: flex-end;
    min-width: var(--cbn-act, 0px); margin-left: 14px; padding: 0 34px 12px 0; box-sizing: content-box; }
.cbnFriends { position: relative; flex: none; display: flex; align-items: center; margin-right: 6px; height: 30px; }
.cbnFriends .lbl { margin-right: 8px; font-size: var(--fc-fs-xs); font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: rgba(255,255,255,.6); }
.cbnFriends img { width: 28px; height: 28px; margin-left: -6px; border-radius: 50%; cursor: pointer; background: var(--fc-s1);
    box-shadow: 0 0 0 2px var(--fc-warning); transition: transform var(--fc-fast) ease; }
.cbnFriends img:first-of-type { margin-left: 0; }
.cbnFriends img:hover { transform: translateY(-2px); z-index: 1; }
.cbnFriends .more { margin-left: 6px; font-size: var(--fc-fs-sm); color: rgba(255,255,255,.7); }
.cbnBtns { position: relative; flex: none; display: flex; }
.cbnBtn { width: 30px; height: 30px; margin-left: 6px; padding: 0; justify-content: center; border-radius: 6px; display: inline-flex; align-items: center; cursor: pointer;
    font-size: var(--fc-fs-ui); font-weight: 600; color: #fff; background: var(--fc-tint-4); box-shadow: inset 0 0 0 1px var(--fc-tint-4);
    transition: background-color var(--fc-fast) ease; white-space: nowrap; }
.cbnBtn:hover { background: rgba(255,255,255,.22); }
.cbnFold { position: absolute; right: 12px; bottom: 14px; width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; cursor: pointer; color: rgba(255,255,255,.7); font-size: var(--fc-fs-md); transition: transform var(--fc-med) ease, background-color var(--fc-fast) ease; }
.cbnFold:hover { background: var(--fc-tint-4); color: #fff; }
.cbnBanner.slim { height: 48px; padding-right: calc(var(--cbn-act, 0px) + 56px); }
.cbnBanner.slim .cbnRight { display: none; }
.cbnBanner.slim .cbnFold { bottom: auto; top: 11px; right: calc(var(--cbn-act, 0px) + 24px); }
.cbnBanner.slim .cbnArt { width: 0; height: 0; opacity: 0; }
.cbnBanner.slim .cbnText { margin-left: 0; display: flex; align-items: center; }
.cbnBanner.slim .cbnName { font-size: var(--fc-fs-md); flex: 0 1 auto; margin-right: 12px; }
.cbnBanner.slim .cbnLine { margin-top: 0; flex-wrap: nowrap; overflow: hidden; }
.cbnBanner.slim .cbnFold { transform: rotate(180deg); }
@media (max-width: 1300px) { .cbnFriends .lbl { display: none; } }
.cbnBtn > .fc-ic { width: 16px; height: 16px; margin: 0; }
.cbnFold > .fc-ic { width: 16px; height: 16px; }
.cbnBanner .cbnFold { transform: rotate(180deg); }
.cbnBanner.slim .cbnFold { transform: none; }
/* 4.0: the slim bar over the chat has only the name (the card has the numbers) */
html.l4 .cbnBanner.slim .cbnLine { display: none; }
html.l4 .cbnBanner.slim .cbnName { font: 400 22px/1 var(--l4-display); letter-spacing: .02em; }
/* 4.0: the game card at the top of the member list */
/* (its numbers and the group heads say how many are here: no "Looking to play" line under it) */
html.l4 body .usersListWrapper .usersOnlineTitle { display: none !important; }
.cbnCard { position: relative; flex: none; margin: 8px 8px 6px; overflow: hidden; border-radius: 6px; background: var(--dc-bg3, var(--fc-s2));
    box-shadow: inset 0 0 0 1px var(--dc-divider); font: var(--fc-fs-ui)/1.3 var(--fc-font); color: var(--dc-text, var(--fc-text)); }
.cbnCTop { position: relative; height: 88px; clip-path: polygon(0 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%); background: var(--fc-s1); }
.cbnCImg { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: center 30% / cover no-repeat; opacity: 0; transition: opacity .5s ease; }
.cbnCard.art .cbnCImg { opacity: 1; }
.cbnCShade { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, rgba(8,10,14,.05) 0%, rgba(8,10,14,.45) 45%, rgba(8,10,14,.92) 100%); }
.cbnCName { position: absolute; left: 12px; right: 12px; bottom: 9px; font: 400 21px/1.02 var(--l4-display); letter-spacing: .02em; color: #fff; text-shadow: 0 2px 0 rgba(0,0,0,.5);
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.cbnCRanked { position: absolute; top: 8px; right: 10px; padding: 0 8px; font: 400 12px/18px var(--l4-display); letter-spacing: .06em;
    color: var(--dc-on-accent, #14100a); background: var(--fc-accent); transform: skewX(-10deg); }
.cbnCBody { padding: 8px 12px 10px; }
.cbnCLine { display: flex; align-items: center; color: var(--dc-muted); }
.cbnCLine > span { display: inline-flex; align-items: center; margin-right: 14px; white-space: nowrap; }
.cbnCLine b { margin-right: 4px; font-weight: 700; color: var(--dc-head); }
.cbnCLine i { width: 7px; height: 7px; margin-right: 6px; transform: skewX(-12deg); }
.cbnCLine .on i { background: var(--fc-success); }
.cbnCLine .lv i { background: #ff3d5a; }
.cbnCLine .lv.none { opacity: .55; }
.cbnCMine { display: flex; align-items: center; margin-top: 8px; }
.cbnCMine .me { flex: 1 1 auto; min-width: 0; display: inline-flex; align-items: center; height: 28px; padding: 0 8px 0 6px; border-radius: 4px; cursor: pointer;
    background: var(--fc-tint-1); transition: background-color var(--fc-fast) ease; }
.cbnCMine .me:hover { background: var(--fc-tint-2); }
.cbnCMine .me .fc-tag { margin-right: 8px; }
.cbnCMine .rec b { font: 400 17px/1 var(--l4-display); letter-spacing: .03em; color: var(--dc-head); }
.cbnCMine .rec em { margin-left: 6px; font-style: normal; color: var(--dc-muted); }
.cbnCMine .rec.none { color: var(--dc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cbnCBtn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin-left: 6px; border-radius: 4px; cursor: pointer;
    color: var(--dc-icon, var(--fc-muted)); background: var(--fc-tint-1); }
.cbnCBtn:hover { background: var(--fc-tint-2); color: var(--dc-head); }
.cbnCBtn .fc-ic { width: 15px; height: 15px; }
.cbnCFr { display: flex; align-items: center; margin-top: 8px; }
.cbnCFr:empty { display: none; }
.cbnCFr .lbl { margin-right: 8px; font-size: var(--fc-fs-sm); color: var(--dc-muted); }
.cbnCFr img { width: 22px; height: 22px; margin-right: 4px; border-radius: 5px; cursor: pointer; background: var(--fc-s1); }
.cbnCFr .more { font-size: var(--fc-fs-sm); color: var(--dc-muted); }
`;

/* -------------------------------------------------------------------- module */

function start(f) {
    fc = f;
    store = fc.config('channel-banner', { enabled: true, collapsed: false });
    cfg = store.data;
    window.__fcBannerLoaded = true;
    fc.ui.style('cbnStyle', CSS);
    fc.own(() => { fc.ui.style('cbnStyle', null); teardown(); window.__fcBannerLoaded = false; });
    fc.watch(tick, { selector: '.channelWrapper' });
    fc.tick(tick, 2000);
    fc.on('friends:changed', tick);
    fc.on('set:recorded', tick);
    fc.on('layout:changed', () => { applyFold(); tick(); });
    // shrink / grow it from the header's ⋯ menu (2.13)
    fc.own(fc.ui.header.more({ id: 'banner-slim', icon: 'chevronDown', order: 40, show: () => !!cfg.enabled,
        label: () => T(cfg.collapsed ? 'Full banner' : 'Slim banner'),
        fn: () => { cfg.collapsed = !cfg.collapsed; store.save(); applyFold(); fc.settings.refresh('channel-banner'); } }));
    fc.settings.block({
        id: 'channel-banner', section: 'appearance', title: 'Channel banner', hint: '— game art, who’s online and your record at the top of each channel',
        store, order: 20,
        fields: [
            { key: 'enabled', type: 'switch', label: 'Show the banner', onChange: tick },
            { key: 'collapsed', type: 'switch', label: 'Slim (one line)', show: (d) => d.enabled, onChange: applyFold }
        ]
    });
    tick();
    return api;
}

const api = {
    _tick: () => tick(),
    _statsFor: (ch) => statsFor(ch),
    get _config() { return cfg; }
};

module.exports = { id: 'channel-banner', name: 'Channel banner', start };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
