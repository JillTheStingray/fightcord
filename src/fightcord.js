/**
 * Fightcord settings (Settings 2.0) and the updater
 *
 * Settings: one Discord-style "User Settings" screen for all of Fightcord (Settings ->
 * "Open Fightcord settings", the gear in the Discover sidebar, Ctrl+, or /fightcord). Its
 * sections come from fc.settings (modules can add their own); each section is a pane the
 * core mounts that section's blocks into. On top: a search box over every setting, profiles
 * (Lite / Full / Competitive), backup & restore of all settings, and a Diagnostics page.
 * Fightcade's own settings page keeps just a way in.
 *
 * Updates (updater.js does the work): Fightcord updates itself while Fightcade starts. For
 * long sessions this checks once a day too; an update found then is installed right away and
 * a green button in the left rail (and a pop-up) offers to restart Fightcade to finish.
 * The release notes show here, so nobody has to go to GitHub.
 */
'use strict';

const fs = require('fs');
const path = require('path');

let fc = null;
const DIR = __dirname;
const MANIFEST = path.join(DIR, 'fightcord.json');
const STATE_PATH = path.join(DIR, 'fightcord-state.json');
const RPC_CONFIG = path.join(DIR, 'discord-rpc-config.json');
const REPO = 'XavierJoe03/fightcord';
// (before start(), e.g. in the tests: plain escaping, English with {placeholders} filled)
const E = (s) => fc ? fc.fmt.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const T = (s, v) => fc ? fc.t(s, v) : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
T.plural = (n, one, many, v) => fc.t.plural(n, one, many, v);
const ET = (s, v) => fc.fmt.esc(fc.t(s, v));
const N_ = (s) => s;          // translated where shown
// module states in Diagnostics: N_('running') N_('failed') N_('off') N_('loaded')
const LOG = (...a) => fc.log(...a);

function readJson(p, fallback) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; } }
function writeJson(p, v) { try { fs.writeFileSync(p, JSON.stringify(v, null, 2)); return true; } catch (e) { LOG('could not write', p, e.message); return false; } }

const manifest = () => readJson(MANIFEST, {});
const version = () => manifest().version || '0.0.0';

// updater state lives apart from fightcord.json (the installer rewrites that one)
let state = null;
const saveState = () => writeJson(STATE_PATH, state);

/* ----------------------------------------------------------------- sections */

// the built-in sections (modules can add more with fc.settings.section)
const BUILTIN = [
    ['home', N_('My Fightcord'), 'home', 0], ['appearance', N_('Appearance'), 'palette', 10], ['chat', N_('Chat'), 'chat', 20],
    ['members', N_('Member list & friends'), 'users', 30], ['search', N_('Search tab'), 'search', 40],
    ['challenges', N_('Scout & challenges'), 'sword', 50], ['match', N_('Match screens'), 'trophy', 60], ['music', N_('Music'), 'music', 70],
    ['rpc', N_('Discord status'), 'link', 80],
    ['updates', N_('Updates'), 'download', 900], ['changed', N_('Changed settings'), 'edit', 905], ['backup', N_('Backup & restore'), 'copy', 910], ['diagnostics', N_('Diagnostics'), 'bug', 920], ['about', N_('About'), 'info', 930]
];
const APP_FROM = 900;

// 4.0: one line under a section's title, saying what's in it
const SECTION_HINTS = {
    appearance: N_('The layout, your look, fonts and the window'), chat: N_('Messages, pictures, mentions and text styles'),
    members: N_('The member list, player cards and your friends'), search: N_('The Discover tab: your games, live matches and rivals'),
    challenges: N_('Scouting, challenge cards and challenge filters'), match: N_('VS and result screens, tonight’s sets, the emulator'),
    music: N_('Background music and sounds'), rpc: N_('What Discord shows while you play'), goals: N_('What you’re working on, and how it’s going'),
    voice: N_('Talking with your opponent'), lobbies: N_('Your private lobbies and direct messages'), streamer: N_('Hiding names and an overlay for OBS')
};
const is4 = () => { const l3 = fc.modules.get('layout3'); return !!(l3 && l3.is4 && l3.is4()); };

// 4.0: the features list in groups (by file; anything not listed is an App one)
const PLUGIN_GROUPS = [
    [N_('Look'), ['discord-theme.js', 'branding.js', 'layout3.js', 'layout4.js', 'channel-banner.js', 'backgrounds.js', 'rank-icons.js', 'system-logos.js', 'login-screen.js', 'emu-skin.js', 'music.js']],
    [N_('Chat'), ['chat-extras.js', 'translate.js', 'emoji.js', 'fontstyle.js', 'uploads.js', 'inbox.js', 'context-menu.js']],
    [N_('Players & friends'), ['member-list.js', 'hover-cards.js', 'profile-card.js', 'notes.js', 'friends.js', 'presence.js', 'headcount.js', 'lobbies.js', 'voice.js']],
    [N_('Matches'), ['scout.js', 'challenge-filters.js', 'find-match.js', 'discord-link.js', 'match-screens.js', 'challenge-card.js', 'goals.js']],
    [N_('Stats & games'), ['stats.js', 'analytics.js', 'progress.js', 'game-hub.js', 'feed.js', 'events.js', 'welcome.js']]
];
const APP_GROUP = N_('App');
// [[group label, [[file, label]...]]...] in PLUGIN_GROUPS' order, App last; empty groups left out (pure: the tests)
function groupPlugins(list) {
    const byFile = new Map(list.map(p => [p[0], p]));
    const used = new Set();
    const out = PLUGIN_GROUPS.map(([g, files]) => [g, files.filter(fl => byFile.has(fl)).map(fl => { used.add(fl); return byFile.get(fl); })]);
    out.push([APP_GROUP, list.filter(p => !used.has(p[0]))]);
    return out.filter(g => g[1].length);
}

const PLUGINS = [
    ['discord-theme.js', N_('Discord theme')], ['branding.js', N_('FightCord logo')], ['discover.js', N_('Search tab (Discover)')], ['discover-library.js', N_('Discover: game library')], ['chat-extras.js', N_('Chat extras')],
    ['translate.js', N_('Translator')], ['emoji.js', N_(':emoji: shortcodes')], ['fontstyle.js', N_('Chat font styles')],
    ['member-list.js', N_('Member list')], ['scout.js', N_('Scout card, ELO & odds')], ['challenge-filters.js', N_('Challenge filters')], ['find-match.js', N_('Find a match')], ['discord-link.js', N_('Discord challenges')],
    ['match-screens.js', N_('Match screens & session tracker')], ['stats.js', N_('Stats, head-to-head & share card')],
    ['analytics.js', N_('Match analytics')], ['progress.js', N_('Rank & ELO history')], ['goals.js', N_('Training goals')], ['feed.js', N_('Lobby feed')], ['welcome.js', N_('Welcome screen & tour')], ['events.js', N_('Event reminders')], ['friends.js', N_('Friends')], ['notes.js', N_('Player notes & tags')],
    ['challenge-card.js', N_('Challenge card')], ['channel-banner.js', N_('Channel banner')], ['hover-cards.js', N_('Member hover cards')],
    ['profile-card.js', N_('Profile popout')], ['context-menu.js', N_('Right-click menu')], ['inbox.js', N_('Notification inbox')], ['backgrounds.js', N_('Animated backgrounds')], ['music.js', N_('Background music')], ['discord-rpc.js', N_('Discord status')], ['streamer.js', N_('Streamer mode & OBS overlay')], ['login-screen.js', N_('Login screen')], ['emu-skin.js', N_('Emulator overlay')], ['game-hub.js', N_('Game hub (Rankings, Replays, Events, Profile)')], ['presence.js', N_('Fightcord players (who has Fightcord)')], ['headcount.js', N_('Fightcord player count')], ['rank-icons.js', N_('Rank icons')], ['system-logos.js', N_('System logos')], ['voice.js', N_('Voice chat with opponents')], ['lobbies.js', N_('Private lobbies')], ['uploads.js', N_('Pictures in chat')], ['layout3.js', N_('Fightcord layout (title bar, your panel)')], ['layout4.js', N_('Match panel (4.0 layout)')], ['switcher.js', N_('Quick switcher & shortcuts')],
    ['backup.js', N_('Automatic backups')], ['saved-replays.js', N_('Saved replays')], ['lobby-tournament.js', N_('Lobby tournaments')],
    ['snapshot.js', N_('Snapshot tool (dev)')]
];

// one click sets which modules run (applies after a restart)
const PROFILES = {
    lite: { label: 'Lite', icon: 'bolt', desc: 'Fightcord’s look and the essentials. Lightest on your PC.',
        off: ['backgrounds.js', 'music.js', 'feed.js', 'inbox.js', 'context-menu.js', 'hover-cards.js', 'profile-card.js', 'channel-banner.js', 'challenge-filters.js', 'translate.js', 'fontstyle.js', 'snapshot.js'] },
    full: { label: 'Full', icon: 'star', desc: 'Everything Fightcord has.', off: ['snapshot.js'] },
    competitive: { label: 'Competitive', icon: 'target', desc: 'Scouting, filters, stats and match screens — no music or moving background.',
        off: ['backgrounds.js', 'music.js', 'fontstyle.js', 'snapshot.js'] }
};

function currentProfile() {
    if (!PLUGINS.some(([f]) => fs.existsSync(path.join(DIR, f)))) return '';          // can't tell (no plugin files here)
    const off = new Set((manifest().off || []).filter(f => fs.existsSync(path.join(DIR, f))));
    return Object.keys(PROFILES).find(k => {
        const p = new Set(PROFILES[k].off.filter(f => fs.existsSync(path.join(DIR, f))));
        return p.size === off.size && [...p].every(f => off.has(f));
    }) || '';
}

let current = 'home';

/* --------------------------------------------------------------- pane heads */

function toggle(label, hint, checked, attrs) {
    return `<label class="fc-field"><span class="fc-field-text"><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>` +
        `<input type="checkbox" class="fc-switch-in" ${attrs || ''} ${checked ? 'checked' : ''}><i class="fc-switch"></i></label>`;
}

/* ---------------------------------------------------------- setup codes (2.17) */

// what a setup code carries: the look and the layout, never anything personal
const SETUP_IDS = ['discord-theme', 'backgrounds', 'emu-skin', 'rank-icons', 'channel-banner', 'chat-extras', 'member-list', 'login-screen',
    'fontstyle', 'match-screens', 'hover-cards', 'challenge-card', 'find-match', 'scout', 'discover'];
const SETUP_SKIP = /^(_v|bgFile|written|originals|lastUser|sessionClearedAt|macros|folded|noticeOpen|playingOpen|filter|sort|on|secret|klipyId|favorites|blocked|lobbies|track|seenSettings|myElo)$/;
const SETUP_KEEP_ON = ['fightcord.js', 'fightcord-core.js', 'updater.js'];
// a value small and plain enough to pass on: no file paths, no pictures, no long text
function setupSafe(v, depth) {
    if (v === null || typeof v === 'number' || typeof v === 'boolean') return true;
    if (typeof v === 'string') return v.length <= 300 && !/^data:/i.test(v) && !/^[a-z]:[\\/]|^[\\/]|\\/i.test(v);
    if ((depth || 0) > 2) return false;
    if (Array.isArray(v)) return v.length <= 50 && v.every(x => setupSafe(x, (depth || 0) + 1));
    if (typeof v === 'object') return Object.keys(v).length <= 50 && Object.keys(v).every(k => setupSafe(v[k], (depth || 0) + 1));
    return false;
}
// configs ({ id: data }) + the modules that are off -> what the code holds
function setupPayload(configs, off) {
    const cfg = {};
    SETUP_IDS.forEach(id => {
        const d = configs[id];
        if (!d || typeof d !== 'object') return;
        const out = {};
        Object.keys(d).forEach(k => { if (!SETUP_SKIP.test(k) && setupSafe(d[k])) out[k] = d[k]; });
        if (Object.keys(out).length) cfg[id] = out;
    });
    return { v: 1, cfg, off: (off || []).filter(x => typeof x === 'string' && /^[a-z0-9-]+\.js$/.test(x) && SETUP_KEEP_ON.indexOf(x) < 0) };
}
function encodeSetup(p) { return 'FCSETUP1:' + require('zlib').deflateRawSync(Buffer.from(JSON.stringify(p), 'utf8')).toString('base64'); }
// a pasted code -> a clean payload (checked again: a code can come from anyone), or null
function decodeSetup(text) {
    const m = String(text || '').trim().match(/^FCSETUP1:([A-Za-z0-9+/=]+)$/);
    if (!m) return null;
    let p;
    try { p = JSON.parse(require('zlib').inflateRawSync(Buffer.from(m[1], 'base64')).toString('utf8')); } catch (e) { return null; }
    if (!p || p.v !== 1 || typeof p.cfg !== 'object' || !p.cfg) return null;
    return setupPayload(p.cfg, Array.isArray(p.off) ? p.off : []);
}
// what applying it would change: [{ id, keys: [...] }] and the module switches
function setupDiff(p, current, off) {
    const out = [];
    Object.keys(p.cfg).forEach(id => {
        const cur = current[id] || {};
        const keys = Object.keys(p.cfg[id]).filter(k => JSON.stringify(cur[k]) !== JSON.stringify(p.cfg[id][k]));
        if (keys.length) out.push({ id, keys });
    });
    const was = new Set(off || []), will = new Set(p.off);
    return { cfg: out, turnOff: [...will].filter(x => !was.has(x)), turnOn: [...was].filter(x => !will.has(x) && SETUP_KEEP_ON.indexOf(x) < 0) };
}

// as saved right now (exportAll writes any pending saves first)
function readCfgs() {
    const files = (fc.config.exportAll() || {}).files || {};
    const o = {};
    SETUP_IDS.forEach(id => { const d = files[id + '-config.json']; if (d) o[id] = d; });
    return o;
}

function copySetup() {
    try {
        const code = encodeSetup(setupPayload(readCfgs(), manifest().off || []));
        fc.ui.copy(code);
        note('setup', T('Copied your setup code ({n} characters). Send it to a friend; they paste it in “Use a setup code”.', { n: code.length }));
    } catch (e) { note('setup', T('Couldn’t make the code: {error}', { error: e.message })); }
}

const MOD_LABEL = (file) => { const p = PLUGINS.find(x => x[0] === file); return p ? T(p[1]) : file; };
function useSetup() {
    let parsed = null;
    const body = `<div class="fcordSetup"><textarea class="fc-input" placeholder="FCSETUP1:…" spellcheck="false"></textarea><div class="fcordSetupWhat"></div></div>`;
    const m = fc.ui.modal({
        title: T('Use a setup code'), body, width: 520,
        actions: [{ label: T('Cancel'), kind: 'ghost' }, { label: T('Apply'), fn: () => {
            if (!parsed) return false;
            applySetup(parsed);
        } }]
    });
    const ta = m.body.querySelector('textarea'), what = m.body.querySelector('.fcordSetupWhat');
    ta.addEventListener('keydown', (e) => e.stopPropagation());
    ta.addEventListener('input', () => {
        parsed = decodeSetup(ta.value);
        if (!ta.value.trim()) { what.innerHTML = ''; return; }
        if (!parsed) { what.innerHTML = `<div class="bad">${ET('That isn’t a Fightcord setup code.')}</div>`; return; }
        const d = setupDiff(parsed, readCfgs(), manifest().off || []);
        const th = parsed.cfg['discord-theme'];
        const presets = (fc.modules.get('discord-theme') || {}).PRESETS || {};
        const look = th && th.preset ? T(presets[th.preset] || th.preset) : '';
        const areas = d.cfg.map(x => { const b = fc.settings.blocks().find(bb => bb.id === x.id); return T(b ? b.title : x.id); });
        const n = d.cfg.reduce((t, x) => t + x.keys.length, 0);
        what.innerHTML = !n && !d.turnOff.length && !d.turnOn.length ? `<div>${ET('You already have this setup.')}</div>`
            : (look ? `<div><b>${ET('Theme')}:</b> ${E(look)}</div>` : '') +
              (n ? `<div>${ET('{n} settings in: {areas}', { n, areas: areas.join(', ') })}</div>` : '') +
              (d.turnOff.length ? `<div>${ET('Turns off: {list}', { list: d.turnOff.map(MOD_LABEL).join(', ') })}</div>` : '') +
              (d.turnOn.length ? `<div>${ET('Turns on: {list}', { list: d.turnOn.map(MOD_LABEL).join(', ') })}</div>` : '') +
              `<small>${ET('Your notes, friends, history, lobbies and account stay as they are.')}</small>`;
    });
    setTimeout(() => ta.focus(), 30);
}
function applySetup(p) {
    try {
        Object.keys(p.cfg).forEach(id => fc.config(id, {}).patch(p.cfg[id]));
        const m = manifest();
        const before = JSON.stringify((m.off || []).slice().sort());
        m.off = p.off.slice();
        const modules = before !== JSON.stringify(m.off.slice().sort());
        if (modules) writeJson(MANIFEST, m);
        fc.settings.refresh();
        fc.emit('config:restored', { files: Object.keys(p.cfg).length });
        note('setup', T('Setup applied. Restart Fightcade so every module picks it up.'));
        fc.ui.toast(T('Setup applied'), { icon: 'check', kind: 'success', sub: T('Restart Fightcade so every module picks it up.'),
            actions: [{ label: T('Restart now'), fn: () => restartFightcade() }] });
        refreshProfiles();
    } catch (e) { note('setup', T('Couldn’t apply it: {error}', { error: e.message })); }
}

function hero(sub) {
    return `<div class="fcordHero"><div class="logo">${fc.ui.icon('bolt')}</div><div><b>Fightcord ${E(version())}</b><span>${sub}</span></div></div>`;
}

// 3.13: how many people have Fightcord (headcount.js), under the hero
function headcountHtml() {
    const hc = fc.modules.get('headcount');
    if (!hc || !hc.tilesHtml) return '';
    hc.refresh();
    return `<div class="fcordCount">${hc.tilesHtml()}</div>`;
}

function paneHtml(id) {
    if (id === 'home') {
        const m = manifest();
        const off = new Set(m.off || []);
        const prof = currentProfile();
        const running = fc.modules.list().filter(x => x.state === 'running').length;
        return `<h2>${ET('My Fightcord')}</h2>
            <div class="fcordTop">${hero(ET('{n} features on', { n: running }) + (fc.safeMode ? ' <em class="fcordSafe">' + ET('SAFE MODE') + '</em>' : ''))}
            ${headcountHtml()}</div>
            <div class="fc-set">${toggle(ET('Fightcord on'), ET('Off = plain Fightcade after a restart'), !m.disabled, 'data-man="disabled"')}
            ${toggle(ET('Startup splash screen'), ET('The FightCord logo while Fightcade logs in'), m.splash !== false, 'data-man="splash"')}</div>
            <h3>${ET('Profile')} <small>${ET('Which features run. Changes apply after a restart.')}</small></h3>
            <div class="fcordProfiles">${Object.keys(PROFILES).map(k => `<div class="fcordProfile${prof === k ? ' on' : ''}" data-profile="${k}">
                ${fc.ui.icon(PROFILES[k].icon)}<b>${ET(PROFILES[k].label)}</b><span>${ET(PROFILES[k].desc)}</span></div>`).join('')}</div>
            <h3>${ET('Features')} <small>${prof ? ET('Set by the {name} profile', { name: T(PROFILES[prof].label) }) : ET('Your own mix')}</small></h3>
            ${(() => {
                const here = PLUGINS.filter(([f]) => fs.existsSync(path.join(DIR, f)));
                const row = ([f, label]) => {
                    const mod = fc.modules.list().find(x => x.file === f);
                    const why = mod && mod.state === 'failed' ? ' — ' + T('couldn’t start: {error}', { error: (mod.error || '').split('\n')[0] }) : '';
                    return toggle(ET(label) + (why ? ' <em class="bad">' + E(why) + '</em>' : ''), '', !off.has(f), `data-plugin="${E(f)}" title="${E(f)}"`);
                };
                // (4.0: in groups; 3.0 and Classic keep the one list)
                return is4() ? groupPlugins(here).map(([g, list]) => `<h4 class="fcordGrp">${ET(g)}</h4><div class="fc-set">${list.map(row).join('')}</div>`).join('')
                    : `<div class="fc-set">${here.map(row).join('')}</div>`;
            })()}
            <div class="fcordBtns">${fc.ui.btn('Restart Fightcade', { kind: 'sec', icon: 'refresh', act: 'restart' })}<span class="fcordNote" data-note="restart"></span></div>`;
    }
    if (id === 'rpc') {
        const c = Object.assign({ showScore: true, showRanks: true, showNames: true, showSession: true, showCharacters: true, debug: false }, readJson(RPC_CONFIG, {}));
        return `<h2>${ET('Discord status')}</h2>
            <p class="lead">${ET('What your Discord profile shows while you’re on Fightcade. Changes apply after a restart.')}</p>
            <div class="fc-set">${toggle(ET('Show the score'), ET('The set score during a match'), c.showScore, 'data-rpc="showScore"')}
            ${toggle(ET('Show ranks'), ET('Your rank and your opponent’s'), c.showRanks, 'data-rpc="showRanks"')}
            ${toggle(ET('Show opponent names'), '"vs KenjiRival"', c.showNames, 'data-rpc="showNames"')}
            ${toggle(ET('Show characters'), ET('"Akuma vs Yang", from the emulator (most games)'), c.showCharacters, 'data-rpc="showCharacters"')}
            ${toggle(ET('Tonight’s record'), ET('"· 7–3 tonight" from the session tracker'), c.showSession, 'data-rpc="showSession"')}
            ${toggle(ET('Debug log'), ET('Writes discord-rpc-debug.log — leave off unless something is wrong'), c.debug, 'data-rpc="debug"')}</div>`;
    }
    if (id === 'updates') {
        const L = state.latest;
        return `<h2>${ET('Updates')}</h2>
            ${hero(E(state.ready ? T('Fightcord {version} is installed — restart Fightcade to finish', { version: state.ready }) : state.status || (state.lastCheck ? T('Checked {when}', { when: new Date(state.lastCheck).toLocaleString(fc.t.locale()) }) : T('Not checked yet'))))}
            <div class="fcordBtns">${fc.ui.btn('Check for updates', { icon: 'refresh', act: 'check' })}
                ${L && newer(L.version, version()) && !state.ready ? fc.ui.btn(T('Install {version}', { version: L.version }), { kind: 'success', icon: 'download', act: 'install' }) : ''}
                ${state.ready ? fc.ui.btn('Restart Fightcade', { kind: 'sec', icon: 'refresh', act: 'restart' }) : ''}</div>
            <div class="fc-set">${toggle(ET('Update automatically'), ET('When Fightcade starts, and once a day while it’s open'), state.autoInstall, 'data-state="autoInstall"')}
            ${toggle(ET('Tell me in the chat'), ET('A line in your chat when a new Fightcord is out, ready or installed, with what’s new (only you see it)'), state.updateLine !== false, 'data-state="updateLine"')}</div>
            ${L && L.notes ? `<h3>${ET('What’s new in {version}', { version: L.version })}</h3><div class="fcordNotes">${notesHtml(L.notes)}</div>` : ''}
            <p class="lead small">${ET('Updates come straight from Fightcord’s releases on GitHub and are checked against a checksum before anything is installed. You never need to download the installer again.')}</p>`;
    }
    if (id === 'backup') {
        return `<h2>${ET('Backup & restore')}</h2>
            <p class="lead">${ET('Every Fightcord setting in one file, with your match, rank and feed history. Your own pictures, sounds and music files aren’t in it.')}</p>
            ${autoBackupHtml()}
            <h3>${ET('By hand')}</h3>
            <div class="fcordBtns">${fc.ui.btn('Back up my settings', { icon: 'download', act: 'backup' })}
                ${fc.ui.btn('Restore from a file…', { kind: 'sec', icon: 'refresh', act: 'restore' })}
                <input type="file" class="fcordRestoreFile" accept=".json,application/json" style="display:none"></div>
            <div class="fcordNote" data-note="backup"></div>
            <p class="lead small">${ET('The file also holds your Fightcord ID (for friends, DMs and lobbies): keep it to yourself, like a password. To use Fightcord on a second PC, Friends & DMs → Link a PC is easier.')}</p>
            <h3>${ET('Share your setup')}</h3>
            <p class="lead">${ET('A code with your look and layout (theme, background, emulator bar, member list, chat options…) that a friend can paste to get the same Fightcord. Never your notes, friends, history, lobbies or account.')}</p>
            <div class="fcordBtns">${fc.ui.btn('Copy my setup code', { icon: 'copy', act: 'setup-copy' })}${fc.ui.btn('Use a setup code…', { kind: 'sec', icon: 'download', act: 'setup-use' })}</div>
            <div class="fcordNote" data-note="setup"></div>`;
    }
    if (id === 'changed') {
        const list = fc.settings.changed();
        const secName = (sid) => { const sc = fc.settings.sections().find(x => x.id === sid); return sc ? T(sc.label) : sid; };
        return `<h2>${ET('Changed settings')}</h2>
            <p class="lead">${ET('Everything you changed from Fightcord’s defaults, in one place. Reset puts one setting back.')}</p>` +
            (list.length ? `<div class="fc-set fcordChanged">${list.map(c => `<div class="fcordChg">
                <div class="t"><span class="where" data-go="${E(c.section)}">${E(secName(c.section))} › ${ET(c.title)}</span><b>${ET(c.label)}</b></div>
                <span class="v">${E(c.text)}</span>${fc.ui.btn('Reset', { kind: 'ghost', size: 'sm', act: 'reset-field', attrs: `data-block="${E(c.block)}" data-key="${E(c.key)}"` })}</div>`).join('')}</div>`
                : fc.ui.empty({ icon: 'check', title: 'Everything is on its defaults', sub: 'Settings you change show up here.' }));
    }
    if (id === 'diagnostics') return diagnosticsHtml();
    if (id === 'about') {
        return `<h2>${ET('About')}</h2>
            <p class="lead">${ET('Fightcord turns Fightcade into something that looks and works like Discord: the theme, chat, member list, search tab, match screens, stats and your Discord status. Fightcord isn’t made by or affiliated with Fightcade or Discord.')}</p>
            <div class="fcordBtns">${fc.ui.btn('GitHub page', { kind: 'sec', icon: 'link', act: 'repo' })}${fc.ui.btn('Open Fightcord folder', { kind: 'sec', icon: 'copy', act: 'folder' })}</div>
            <p class="lead small">${ET('Settings, match history and sounds are kept in the Fightcord folder. The installer keeps your previous setup in fightcord-backup next to it; Uninstall can put it back.')}</p>`;
    }
    const sec = fc.settings.sections().find(s => s.id === id);
    if (!is4()) return `<h2>${ET(sec ? sec.label : id)}</h2>`;
    const n = fc.settings.changed().filter(c => c.section === id).length;
    return `<h2>${ET(sec ? sec.label : id)}</h2>` + (SECTION_HINTS[id] || n ? `<div class="fcordSub">${SECTION_HINTS[id] ? `<span>${ET(SECTION_HINTS[id])}</span>` : ''}` +
        (n ? `<span class="fcordChgN" data-go="changed">${E(T.plural ? T.plural(n, 'You changed {n} setting here', 'You changed {n} settings here') : fc.t.plural(n, 'You changed {n} setting here', 'You changed {n} settings here'))}</span>` : '') + '</div>' : '');
}

function diagnosticsHtml() {
    const d = fc.diag();
    const mods = d.modules;
    const running = mods.filter(m => m.state === 'running').length, failed = mods.filter(m => m.state === 'failed');
    const missing = Object.keys(d.anchors).filter(k => !d.anchors[k]);
    const cfg = fc.config('fightcord-core').data;
    return `<h2>${ET('Diagnostics')}</h2>
        <div class="fcordTiles">${fc.ui.tile(running + '/' + mods.length, 'modules running', { trend: failed.length ? 'down' : '' })}
            ${fc.ui.tile(String(d.tick.jobs), 'timers (one base loop)')}${fc.ui.tile(String(d.watch.watchers), 'page watchers (one observer)')}
            ${fc.ui.tile(d.api.requests + ' / ' + d.api.cached, 'API requests / from cache', { sub: d.api.errors ? d.api.errors + ' errors' : '' })}</div>
        ${d.safeMode ? '<div class="fc-note">' + ET('Safe mode: only the settings are running. Restart Fightcade to start normally.') + '</div>' : ''}
        <h3>${ET('Modules')}</h3>
        <div class="fcordMods">${mods.map(m => `<div class="fcordMod ${m.state}"><i></i><b>${ET(m.name || m.id)}</b>` +
            `<span>${ET(m.state)}${m.legacy ? ' · ' + ET('old-style plugin') : ''}${m.error ? ' — ' + E(m.error.split('\n')[0]) : ''}</span></div>`).join('')}</div>
        <h3>Fightcade</h3>
        <div class="fc-note">${missing.length ? ET('Not found (a Fightcade update may have changed these): {list}', { list: missing.join(', ') }) : ET('Everything Fightcord hooks into is where it should be.')}</div>
        <h3>${ET('Recent problems')}</h3>
        <pre class="fcordLog">${E(d.errors.length ? d.errors.map(e => new Date(e.at).toLocaleTimeString() + ' ' + e.level + ' [' + e.scope + '] ' + e.text.split('\n')[0]).join('\n') : T('None — all quiet.'))}</pre>
        <div class="fcordBtns">${fc.ui.btn('Copy debug info', { icon: 'copy', act: 'copydiag' })}${fc.ui.btn('Open Fightcord folder', { kind: 'sec', act: 'folder' })}<span class="fcordNote" data-note="diag"></span></div>
        <div class="fc-set">${toggle(ET('Debug log'), ET('Writes fightcord-debug.log next to the plugins — for bug reports'), !!cfg.debugLog, 'data-core="debugLog"')}
        ${toggle(ET('Safe mode on the next start'), ET('Only the settings run (you can also hold Shift while Fightcade starts)'), manifest().safeMode === true, 'data-man="safeMode"')}</div>`;
}

/* -------------------------------------------------------------------- modal */

let navSig = '';
let downOnShade = false;

function ensureModal() {
    let m = document.getElementById('fcordModal');
    if (m) { syncNav(m); return m; }
    m = document.createElement('div');
    m.id = 'fcordModal';
    // 3.3: one floating window over the dimmed app (a click on the dimmed part closes it)
    m.innerHTML = `<div class="fcordWin" role="dialog"><div class="fcordSide"><nav>
            <div class="fcordSearch">${fc.ui.icon('search')}<input type="text" placeholder="${ET('Search settings')}" spellcheck="false"></div>
            <div class="fcordNav"></div>
            <div class="sep"></div><div class="ver">Fightcord ${E(version())}</div></nav></div>
        <div class="fcordMain"><div class="fcordContent"><div class="fcordPane fcordResults" data-results="1"></div></div>
            <div class="fcordClose" title="${ET('Close (Esc)')}">${fc.ui.icon('close')}<small>ESC</small></div></div></div>`;
    m.addEventListener('click', onModalClick);
    m.addEventListener('change', onModalChange);
    m.addEventListener('mousedown', (e) => { e.stopPropagation(); downOnShade = e.target === m; });
    const search = m.querySelector('.fcordSearch input');
    search.addEventListener('input', () => runSearch(search.value));
    search.addEventListener('keydown', (e) => { e.stopPropagation(); onSearchKey(e); }, true);
    document.body.appendChild(m);
    syncNav(m);
    return m;
}

// sidebar + one pane per section (a module may add a section later: picked up here)
function syncNav(m) {
    const secs = fc.settings.sections();
    const sig = secs.map(s => s.id + ':' + s.label).join('|');
    if (sig === navSig) return;
    navSig = sig;
    const group = (title, list) => list.length ? `<div class="sec">${title}</div>` + list.map(s =>
        `<div class="item" data-sec="${E(s.id)}">${fc.ui.icon(s.icon)}<span>${ET(s.label)}</span><i class="nb"></i></div>`).join('') : '';
    m.querySelector('.fcordNav').innerHTML = group(ET('Fightcord settings'), secs.filter(s => s.order < APP_FROM)) + '<div class="sep"></div>' + group(ET('App'), secs.filter(s => s.order >= APP_FROM));
    const content = m.querySelector('.fcordContent');
    secs.forEach(s => {
        if (content.querySelector(':scope > .fcordPane[data-sec="' + s.id + '"]')) return;
        const p = document.createElement('div');
        p.className = 'fcordPane';
        p.setAttribute('data-sec', s.id);
        p.innerHTML = '<div class="fcordHead"></div>';
        content.appendChild(p);
        fc.settings.mount(p, s.id);
    });
}

// NEW on a section with settings you haven't seen yet; how many settings you changed
function refreshBadges(m) {
    fc.settings.initSeen();
    const changed = fc.settings.changed().length;
    m.querySelectorAll('.fcordNav .item').forEach(i => {
        const b = i.querySelector('.nb');
        if (!b) return;
        const sec = i.dataset.sec;
        const html = sec === 'changed' ? (changed ? String(changed) : '') : fc.settings.newIn(sec) ? ET('New') : '';
        b.className = 'nb' + (html ? (sec === 'changed' ? ' n' : ' new') : '');
        if (b.textContent !== html) b.textContent = html;
    });
}

function show(sec) {
    const m = ensureModal();
    fc.settings.initSeen();
    if (current && sec && sec !== current) fc.settings.markSeen(current);     // leaving it: what was new isn't any more
    current = sec || current;
    const search = m.querySelector('.fcordSearch input');
    if (search.value) { search.value = ''; }
    m.querySelectorAll('.fcordNav .item').forEach(i => i.classList.toggle('on', i.dataset.sec === current));
    m.querySelectorAll('.fcordPane').forEach(p => {
        const on = p.dataset.sec === current;
        p.classList.toggle('on', on);
        if (on) {
            p.querySelector('.fcordHead').innerHTML = paneHtml(current);
            fc.settings.mount(p, current);
            const empty = !p.querySelector('.fcBlock') && !BUILTIN.some(b => b[0] === current && ['home', 'rpc', 'updates', 'changed', 'backup', 'diagnostics', 'about'].includes(b[0]));
            let em = p.querySelector(':scope > .fc-empty');
            if (empty && !em) p.insertAdjacentHTML('beforeend', fc.ui.empty({ icon: 'gear', title: 'Nothing to set here', sub: 'The modules for this section are switched off (My Fightcord → Modules).' }));
            else if (!empty && em) em.remove();
        }
    });
    m.querySelector('.fcordContent').scrollTop = 0;
    refreshBadges(m);
}

let unlayer = null;
function open(sec) {
    const m = ensureModal();
    show(sec || 'home');
    m.classList.add('open');
    if (!unlayer) unlayer = pushEsc();
}
function close() {
    const m = document.getElementById('fcordModal');
    if (m && m.classList.contains('open') && current) fc.settings.markSeen(current);
    if (m) m.classList.remove('open');
    if (unlayer) { unlayer(); unlayer = null; }
}
const isOpen = () => { const m = document.getElementById('fcordModal'); return !!(m && m.classList.contains('open')); };

// Esc closes it (keyup: Fightcade swallows Escape on keydown), unless a popup is on top
function pushEsc() {
    const h = (e) => {
        if (e.key !== 'Escape' || !isOpen()) return;
        if (document.querySelector('.fc-mask:not(.fc-out), .fc-pop:not(.fc-out)')) return;          // the popup closes first
        close();
    };
    window.addEventListener('keyup', h, true);
    return () => window.removeEventListener('keyup', h, true);
}

function note(key, text) {
    document.querySelectorAll(`#fcordModal [data-note="${key}"]`).forEach(n => { n.textContent = text; });
}

/* ------------------------------------------------------------------- search */

// every setting row and block title, across all sections
function runSearch(q) {
    const m = ensureModal();
    const res = m.querySelector('.fcordResults');
    q = String(q || '').trim().toLowerCase();
    if (!q) { show(current); return; }
    const words = q.split(/\s+/);
    const secs = fc.settings.sections();
    const hits = [];
    secs.forEach(s => {
        const pane = m.querySelector('.fcordPane[data-sec="' + s.id + '"]');
        if (!pane) return;
        if (!pane.querySelector('.fcBlock')) fc.settings.mount(pane, s.id);
        // the built-in heads too (they're drawn when shown): draw them once, off-screen
        const head = pane.querySelector('.fcordHead');
        if (head && !head.innerHTML) head.innerHTML = paneHtml(s.id);
        pane.querySelectorAll('.fc-field, .fc-set-title, h2, h3, .fcordProfile').forEach(el => {
            // (without the block's Reset button / New pill: "ResetLayout" read as one word)
            const c = el.cloneNode(true);
            c.querySelectorAll('.fc-btn, button, .fc-new, .fc-pill').forEach(x => x.remove());
            const text = c.textContent.replace(/\s+/g, ' ').trim();
            const low = (text + ' ' + T(s.label) + ' ' + s.label).toLowerCase();
            if (text && words.every(w => low.indexOf(w) >= 0)) hits.push({ s, el, text });
        });
    });
    m.querySelectorAll('.fcordPane').forEach(p => p.classList.toggle('on', p === res));
    m.querySelectorAll('.fcordNav .item').forEach(i => i.classList.remove('on'));
    res.__hits = hits;
    res.innerHTML = `<h2>${ET('Search')}</h2>` + (hits.length ? hits.slice(0, 60).map((h, i) =>
        `<div class="fcordHit" data-hit="${i}">${fc.ui.icon(h.s.icon)}<span class="where">${ET(h.s.label)}</span><span class="what">${E(h.text.slice(0, 120))}</span></div>`).join('')
        : fc.ui.empty({ icon: 'search', title: T('No settings match “{q}”', { q }) }));
}

// ↑ / ↓ move through the results, Enter goes there
function onSearchKey(e) {
    const res = document.querySelector('#fcordModal .fcordResults');
    if (!res || !res.classList.contains('on') || !res.__hits || !res.__hits.length) return;
    const rows = [...res.querySelectorAll('.fcordHit')];
    let i = rows.findIndex(r => r.classList.contains('sel'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        i = i < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
        rows.forEach((r, j) => r.classList.toggle('sel', j === i));
        rows[i].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
        e.preventDefault();
        goToHit(res.__hits[+(rows[i < 0 ? 0 : i].dataset.hit)]);
    }
}

function goToHit(h) {
    show(h.s.id);
    setTimeout(() => {
        if (!h.el.isConnected) return;
        h.el.scrollIntoView({ block: 'center' });
        h.el.classList.add('fcordFlash');
        setTimeout(() => h.el.classList.remove('fcordFlash'), 1400);
    }, 30);
}

// open a section at the block (or setting) that says this, and flash it
function openAt(sec, text) {
    open(sec);
    const want = String(text || '').trim().toLowerCase();
    if (!want) return;
    const pane = ensureModal().querySelector('.fcordPane[data-sec="' + sec + '"]');
    if (!pane) return;
    const el = [...pane.querySelectorAll('.fc-set-title, .fc-field')].find(x => x.textContent.replace(/\s+/g, ' ').trim().toLowerCase().indexOf(want) >= 0);
    if (el) goToHit({ s: { id: sec }, el });
}

/* ------------------------------------------------------------------ actions */

function onModalClick(e) {
    e.stopPropagation();
    // (only a click that also started on the dimmed part: not a text selection dragged out of the window)
    if (e.target === e.currentTarget) { if (downOnShade) close(); return; }
    if (e.target.closest('.fcordClose')) { close(); return; }
    const item = e.target.closest('.fcordNav .item');
    if (item) { show(item.dataset.sec); return; }
    const hit = e.target.closest('[data-hit]');
    if (hit) { const res = document.querySelector('#fcordModal .fcordResults'); goToHit(res.__hits[+hit.dataset.hit]); return; }
    const go = e.target.closest('[data-go]');
    if (go) { show(go.dataset.go); return; }
    const prof = e.target.closest('[data-profile]');
    if (prof) { setProfile(prof.dataset.profile); return; }
    const a = e.target.closest('[data-act]');
    const act = a && a.getAttribute('data-act');
    if (act === 'restart') restartFightcade();
    else if (act === 'check') checkUpdates(true);
    else if (act === 'install') checkUpdates('install');
    else if (act === 'repo') openExternal('https://github.com/' + REPO);
    else if (act === 'folder') openExternal(DIR);
    else if (act === 'backup') backup();
    else if (act === 'bk-now') backupNow();
    else if (act === 'bk-folder') openExternal(BK().folder());
    else if (act === 'bk-restore') askRestore(() => BK().restore(a.dataset.name), +a.dataset.at);
    else if (act === 'bk-cancel') { fc.config.cancelRestore(); show('backup'); }
    else if (act === 'setup-copy') copySetup();
    else if (act === 'setup-use') useSetup();
    else if (act === 'reset-field') { fc.settings.resetField(a.dataset.block, a.dataset.key); show('changed'); }
    else if (act === 'restore') document.querySelector('#fcordModal .fcordRestoreFile').click();
    else if (act === 'copydiag') note('diag', T(fc.ui.copy(fc.diagText()) ? 'Copied — paste it in a bug report.' : 'Couldn’t copy.'));
}

function onModalChange(e) {
    const t = e.target;
    if (t.dataset.man === 'disabled') { const m = manifest(); m.disabled = !t.checked; writeJson(MANIFEST, m); }
    else if (t.dataset.man === 'splash') { const m = manifest(); m.splash = t.checked; writeJson(MANIFEST, m); }
    else if (t.dataset.man === 'safeMode') { const m = manifest(); if (t.checked) m.safeMode = true; else delete m.safeMode; writeJson(MANIFEST, m); }
    else if (t.dataset.core) { const st = fc.config('fightcord-core'); st.data[t.dataset.core] = t.checked; st.save(); }
    else if (t.dataset.plugin) {
        const m = manifest();
        const off = new Set(m.off || []);
        if (t.checked) off.delete(t.dataset.plugin); else off.add(t.dataset.plugin);
        m.off = [...off];
        writeJson(MANIFEST, m);
        note('restart', T('Restart Fightcade to apply.'));
        refreshProfiles();
    } else if (t.dataset.rpc) {
        const c = readJson(RPC_CONFIG, {});
        c[t.dataset.rpc] = t.checked;
        writeJson(RPC_CONFIG, c);
    } else if (t.dataset.state) {
        state[t.dataset.state] = t.checked;
        saveState();
    } else if (t.dataset.bk) {
        if (BK()) BK().setOn(t.checked);
    } else if (t.classList.contains('fcordRestoreFile')) restore(t);
}

// which modules run from the next start (true when written)
function applyProfile(k) {
    const p = PROFILES[k];
    if (!p) return false;
    const m = manifest();
    m.off = p.off.slice();
    return writeJson(MANIFEST, m);
}

function setProfile(k) {
    const p = PROFILES[k];
    if (!p || !applyProfile(k)) return;
    show('home');
    note('restart', T('{name} profile set — restart Fightcade to apply.', { name: T(p.label) }));
}

function refreshProfiles() {
    const prof = currentProfile();
    document.querySelectorAll('#fcordModal .fcordProfile').forEach(el => el.classList.toggle('on', el.dataset.profile === prof));
}

/* automatic backups (4.2, backup.js) */
const BK = () => fc.modules.get('backup');
const whenText = (at) => new Date(at).toLocaleString(fc.t.locale(), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function autoBackupHtml() {
    const b = BK();
    const wait = fc.config.pendingRestore() ? `<div class="fcordBkWait">${fc.ui.icon('refresh')}<span>${ET('Your backup is restored the next time Fightcade starts.')}</span>` +
        `${fc.ui.btn('Restart Fightcade', { size: 'sm', act: 'restart' })}${fc.ui.btn('Don’t restore', { kind: 'ghost', size: 'sm', act: 'bk-cancel' })}</div><div class="fcordNote" data-note="restart"></div>` : '';
    if (!b) return wait;
    const list = b.list();
    const row = (x) => `<div class="fcordBk"><span class="tx"><b>${E(whenText(x.at))}</b><span>${x.undo ? ET('Before a restore') + ', ' : ''}${E(fc.fmt.num(Math.max(1, Math.round(x.size / 1024))))} KB</span></span>` +
        `${fc.ui.btn('Restore', { kind: 'sec', size: 'sm', act: 'bk-restore', attrs: `data-name="${E(x.name)}" data-at="${x.at}"` })}</div>`;
    return `${wait}<div class="fc-set">${toggle(ET('Back up automatically'), ET('Once a day, never during a match. The last 7 are kept on this PC.'), b.on, 'data-bk="on"')}</div>
        ${list.length ? `<div class="fcordBks">${list.map(row).join('')}</div>` : `<p class="lead small">${ET('No backups yet. The first one is made a few minutes after Fightcade starts.')}</p>`}
        <div class="fcordBtns">${fc.ui.btn('Back up now', { kind: 'sec', icon: 'download', act: 'bk-now' })}${list.length ? fc.ui.btn('Open folder', { kind: 'ghost', act: 'bk-folder' }) : ''}</div>
        <div class="fcordNote" data-note="bk"></div>`;
}
function backupNow() {
    BK().make().then(name => {
        if (current === 'backup') show('backup');
        note('bk', name ? T('Backed up.') : T('Couldn’t back up: {error}', { error: BK().error }));
    });
}
// queue() saves the restore for the next start; at: when the backup is from (0 = a file you picked)
function askRestore(queue, at) {
    fc.ui.confirm(at ? T('Go back to {when}?', { when: whenText(at) }) : T('Restore this backup?'),
        T('Your settings and history go back to how they were then. How they are now is saved first, so you can undo it. Fightcade has to restart.'), { ok: T('Restore and restart') }).then(ok => {
        if (!ok) return;
        try { queue(); } catch (e) { note('backup', T('That isn’t a Fightcord backup ({error}).', { error: e.message })); return; }
        show('backup');
        restartFightcade();
    });
}

function backup() {
    try {
        const data = fc.config.exportAll(true);
        const dir = path.join(require('os').homedir(), 'Documents', 'Fightcord');
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, 'fightcord-settings-' + new Date().toISOString().slice(0, 10) + '.json');
        fs.writeFileSync(file, JSON.stringify(data, null, 2));
        note('backup', T('Saved {n} settings files to {file}', { n: Object.keys(data.files).length, file }));
        try { require('electron').shell.showItemInFolder(file); } catch (e) { /* harness */ }
    } catch (e) { note('backup', T('Couldn’t back up: {error}', { error: e.message })); }
}

function restore(input) {
    const f = input.files && input.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
        try {
            const data = JSON.parse(String(rd.result));
            if (!data || !data.files) throw new Error('files');
            askRestore(() => (BK() ? BK().restoreData(data) : fc.config.queueRestore(data, '')), 0);
        } catch (e) { note('backup', T('That isn’t a Fightcord backup ({error}).', { error: e.message })); }
        input.value = '';
    };
    rd.readAsText(f);
}

function openExternal(target) {
    try { require('electron').shell[target.indexOf('http') === 0 ? 'openExternal' : 'openPath'](target); }
    catch (e) { LOG('could not open', target, e.message); }
}

// Relaunch the app -- never while an emulator (a match) is running
function restartFightcade(popup) {
    fc.emu.running(true).then((busyGame) => {
        if (busyGame === true) {
            note('restart', T('A match is running — restart after it.'));
            if (popup) fc.ui.toast(T('A match is running — restart after it.'), { icon: 'refresh', kind: 'warning' });
            return;
        }
        fc.config.flush();
        try {
            const { remote } = require('electron');
            remote.app.relaunch();
            remote.app.exit(0);
        } catch (e) {
            note('restart', T('Close Fightcade from its tray icon (Quit) and open it again.'));
            if (popup) fc.ui.toast(T('Close Fightcade from its tray icon (Quit) and open it again.'), { icon: 'refresh' });
        }
    });
}

/* ----------------------------------------------- Fightcade's settings page */

// Fightcade's own settings page gets a way into the Fightcord screen
function decorateFcSettings() {
    document.querySelectorAll('.settingsWrapper .frontendOptions').forEach(host => {
        if (host.querySelector('.fcordOpenBlock')) return;
        const div = document.createElement('div');
        div.className = 'option fcordOpenBlock';
        div.style.cssText = 'display:block;width:100%;';
        div.innerHTML = `<div class="fcordOpenRow"><div><b>${ET('Fightcord settings')}</b><span>${ET('Theme, chat, member list, search tab, match screens, challenges, music, Discord status, updates')}</span></div>
            ${fc.ui.btn('Open', { act: 'open' })}</div>`;
        div.addEventListener('click', (e) => { e.stopPropagation(); open(); });
        host.appendChild(div);
    });
}

/* ------------------------------------------------------------------ updates */

const UPD = () => fc.modules.get('updater');
const newer = (a, b) => { const u = UPD(); return u ? u.newer(a, b) : false; };
let busy = false;

// the release notes (Markdown from the changelog): bold, and "- " bullets
function notesHtml(md) {
    const lines = String(md || '').replace(/\r/g, '').split('\n');
    let html = '', item = '', lead = '';
    const flush = () => { if (item) html += '<li>' + E(item).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>') + '</li>'; item = ''; };
    lines.forEach(l => {
        if (/^\s*>/.test(l)) { flush(); if (!lead) lead = headlineOf(l); return; }   // the release's headline (4.0.1)
        if (/^\s*- /.test(l)) { flush(); item = l.replace(/^\s*- /, ''); }
        else if (l.trim()) item = item ? item + ' ' + l.trim() : l.trim();
        else flush();
    });
    flush();
    return (lead ? '<p class="fcordLead"><b>' + E(lead) + '</b></p>' : '') + (html ? '<ul>' + html + '</ul>' : '');
}

/* ------------------------------------------- the update line in your chat (4.0.1) */
// Like the newcomer line: Fightcord adds it to the chat of the channel you're looking at, only you see it,
// nothing is sent. Fightcord draws it (headline + buttons), so Fightcade's chat formatting never touches it.

// a release's headline: its notes' first "> " line, else the first bold item ("A new layout")
function headlineOf(md) {
    const lines = String(md || '').replace(/\r/g, '').split('\n');
    const q = lines.find(l => /^\s*>\s*\S/.test(l));
    let h = q ? q.replace(/^\s*>\s*/, '') : ((lines.find(l => /^\s*- \*\*/.test(l)) || '').match(/\*\*(.+?)\*\*/) || ['', ''])[1];
    h = h.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().replace(/[.:]$/, '');
    return h.length > 140 ? h.slice(0, 139).trim() + '…' : h;
}
// ready: installed, a restart finishes it · now: it updated itself when Fightcade started · out: there, not installed
const LINE_RANK = { out: 1, ready: 2, now: 3 };
function updateLine(kind, version, md) {
    const sub = headlineOf(md);
    const head = kind === 'ready' ? T('Fightcord {version} is ready', { version })
        : kind === 'now' ? T('You’re on Fightcord {version}', { version }) : T('Fightcord {version} is out', { version });
    // what goes into Fightcade's chat: plain, no characters its chat would turn into markup
    return { kind, version, head, sub, text: ('📣 ' + head + (sub ? ': ' + sub : '')).replace(/[<>]/g, '') };
}
// once per version and kind (a later kind of the same version may still come: out -> ready)
function lineDue(seen, kind, version) {
    const was = (seen || {})[version];
    return !was || (LINE_RANK[kind] || 0) > (LINE_RANK[was] || 0);
}
let pendingLine = null;
const lineTexts = new Map();
function queueLine(kind, version, md) {
    if (state.updateLine === false || !version || !lineDue(state.lineSeen, kind, version)) return false;
    pendingLine = updateLine(kind, version, md);
    showUpdateLine();
    return true;
}
function showUpdateLine() {
    if (!pendingLine || state.updateLine === false || typeof document === 'undefined') return;
    try { if (fc.app.inMatch()) return; } catch (e) { /* no app yet */ }
    const ch = fc.app.activeChannelId && fc.app.activeChannelId();
    const r = fc.app.root && fc.app.root();
    const comp = ch && r && typeof r.getChannelComponentById === 'function' ? r.getChannelComponentById(ch) : null;
    const chat = comp && comp.$refs && comp.$refs.chat;
    if (!chat || typeof chat.addBotMessage !== 'function') return;   // no channel open yet: when you open one
    const L = pendingLine;
    try { chat.addBotMessage(L.text); } catch (e) { fc.log('update line failed', e.message); return; }
    pendingLine = null;
    lineTexts.set(L.text, L);
    if (!L.preview) {
        state.lineSeen = state.lineSeen || {};
        state.lineSeen[L.version] = L.kind;
        // versions older than the one running can't be announced again
        Object.keys(state.lineSeen).forEach(v => { if (UPD() && UPD().newer(version(), v)) delete state.lineSeen[v]; });
        saveState();
    }
    setTimeout(dressLines, 60);
}
// Fightcade's grey bot line -> Fightcord's own: the icon, the headline as written, and buttons
function dressLines() {
    if (!lineTexts.size || typeof document === 'undefined') return;
    document.querySelectorAll('.chatContent .messageWrapper.bot:not(.fcUpdLine)').forEach(w => {
        const L = lineTexts.get(w.textContent.trim());
        if (!L) return;
        w.classList.add('fcUpdLine');
        const box = document.createElement('div');
        box.className = 'fcUpdBox';
        const act = L.kind === 'ready' ? fc.ui.btn('Restart Fightcade', { kind: 'success', size: 'sm', icon: 'refresh', attrs: 'data-upd="restart"' })
            : L.kind === 'out' && !state.ready ? fc.ui.btn(T('Install {version}', { version: L.version }), { kind: 'success', size: 'sm', icon: 'download', attrs: 'data-upd="install"' }) : '';
        box.innerHTML = `<span class="fcUpdIc">${fc.ui.icon('download')}</span>
            <div class="fcUpdTx"><b>${E(L.head)}</b>${L.sub ? `<span>${E(L.sub)}</span>` : ''}</div>
            <div class="fcUpdBtns">${act}${fc.ui.btn('What’s new', { kind: 'sec', size: 'sm', attrs: 'data-upd="notes"' })}</div>`;
        box.addEventListener('mousedown', (e) => e.stopPropagation());
        box.addEventListener('click', (e) => {
            const b = e.target.closest('[data-upd]');
            if (!b) return;
            e.stopPropagation();
            if (b.dataset.upd === 'restart') restartFightcade(true);
            else if (b.dataset.upd === 'install') { open('updates'); checkUpdates('install'); }
            else open('updates');
        });
        w.appendChild(box);
    });
}

async function checkUpdates(manual) {
    const u = UPD();
    if (busy || !u) return;
    busy = true;
    state.status = T('Checking…'); refreshUpdatesPane();
    const r = await u.run(DIR, { version: version(), force: manual === 'install',
        onStatus: (t, phase) => { if (phase === 'download') { state.status = T('Downloading {version}…', { version: r0(t) }); refreshUpdatesPane(); } } });
    const fresh = u.readState(DIR);
    state.lastCheck = fresh.lastCheck; state.latest = fresh.latest;
    if (r.installed) {
        state.ready = r.version;
        queueLine('ready', r.version, r.latest && r.latest.notes);
        state.status = T('Fightcord {version} is installed — restart Fightcade to finish.', { version: r.version });
        fc.ui.toast(T('Fightcord {version} is ready', { version: r.version }), { icon: 'download', kind: 'success', ms: 20000,
            sub: T('Restart Fightcade to finish updating.'), actions: [{ label: T('Restart now'), kind: 'success', fn: () => restartFightcade(true) }, { label: T('What’s new'), fn: () => open('updates') }] });
    } else if (r.error) {
        state.status = r.available ? T('Update failed: {error}. Nothing was changed.', { error: r.error })
            : T('Couldn’t check for updates ({error}). It tries again tomorrow.', { error: r.error });
    } else if (r.available) {
        state.status = T('Fightcord {version} is available.', { version: r.latest.version });
        queueLine('out', r.latest.version, r.latest.notes);
    } else if (!state.ready) {
        state.status = r.latest ? T('Up to date.') : T('No release published yet — you have the newest Fightcord.');
    }
    busy = false;
    saveState();
    refreshUpdatesPane();
    refreshUpdateButton();
}
// "Updating Fightcord to 2.4.0…" -> "2.4.0"
const r0 = (t) => (String(t).match(/\d+\.\d+\.\d+/) || [''])[0];

// Discord's green "update ready" button, at the top of the bottom of the left rail
function refreshUpdateButton() {
    document.querySelectorAll('.mainToolbar .buttonBar').forEach(bar => {
        let b = bar.querySelector(':scope > .fcordUpd');
        if (!state.ready) { if (b) b.remove(); return; }
        if (!b) {
            b = document.createElement('div');
            b.className = 'fcordUpd';
            b.innerHTML = fc.ui.icon('download');
            b.addEventListener('mousedown', (e) => e.stopPropagation());
            b.addEventListener('click', (e) => { e.stopPropagation(); restartFightcade(true); });
            bar.insertBefore(b, bar.firstChild);
        }
        const t = T('Fightcord {version} is ready — click to restart Fightcade and finish updating', { version: state.ready });
        if (b.title !== t) b.title = t;
    });
}

function refreshUpdatesPane() {
    if (isOpen() && current === 'updates') show('updates');
}

/* ------------------------------------------- 4.1: your own sounds (Settings -> Music) */

// what each clip replaces. The built-in sound plays for a preview when there's no clip
const SOUND_ROWS = [
    ['dm', N_('Direct messages'), N_('A new message in a DM or a group'), [[988, 0, .06], [1319, .07, .09]]],
    ['mention', N_('Mentions'), N_('Someone mentions you in a private lobby'), [[880, 0, .07], [1320, .08, .1]]],
    ['challenge', N_('Challenges'), N_('The ring when someone challenges you'), [0, 1, 2].reduce((n, r) => n.concat([[784, r * .8, .42, 'triangle'], [1047, r * .8 + .16, .42, 'triangle']]), [])],
    ['call', N_('Voice calls'), N_('Someone calls you in a lobby'), [[660, 0, .12], [880, .16, .12], [660, .32, .12]]],
    ['friend', N_('Friends'), N_('Friends coming online, friend requests and groups'), [[880, 0, .12], [1320, .09, .18]]],
    ['event', N_('Lobby events'), N_('An event in one of your lobbies is about to start'), [[660, 0, .08], [880, .1, .08], [1320, .2, .12]]]
];
// the match screens read the same folder (match-screens.js); these have no sound of their own
const MATCH_SOUND_ROWS = [
    ['vs', N_('VS screen'), N_('When a challenge is accepted')],
    ['win', N_('You won'), ''], ['lose', N_('You lost'), ''], ['draw', N_('Draw'), ''],
    ['goal', N_('Goal reached'), N_('When you reach one of your goals')]
];

function soundRowHtml([kind, label, hint], match) {
    const file = fc.sound.custom(kind);
    const oa = match && fc.modules.get('own-art');
    const own = !file && oa && oa.sound && oa.sound(kind);
    const status = file ? T('Your clip: {file}', { file: path.basename(file) })
        : own ? T('From your 3rd Strike files') : match ? T('No sound') : T('Built-in sound');
    const canPlay = !!(file || own || !match);
    return `<div class="fc-field fcSnd" data-kind="${E(kind)}"${match ? ' data-match="1"' : ''}>
        <span class="fc-field-text"><b>${ET(label)}</b>${hint ? `<small>${ET(hint)}</small>` : ''}<small class="fcSndSt${file ? ' on' : ''}">${E(status)}</small></span>
        ${canPlay ? fc.ui.btn('', { kind: 'ghost', size: 'sm', icon: 'play', act: 'snd-play', title: 'Play it' }) : ''}
        ${fc.ui.btn(file ? N_('Change…') : N_('Choose…'), { kind: 'sec', size: 'sm', act: 'snd-pick' })}
        ${file ? fc.ui.btn(match ? 'Remove' : N_('Use built-in'), { kind: 'ghost', size: 'sm', act: 'snd-clear' }) : ''}
    </div>`;
}

function soundsHtml() {
    return `<div class="fc-set-title">${ET('Your own sounds')} <small>${ET('WAV, MP3 or OGG up to {mb} MB. A clip plays for up to {s} seconds', { mb: fc.sound.maxMb, s: fc.sound.maxSeconds })}</small></div>
        ${SOUND_ROWS.map(r => soundRowHtml(r, false)).join('')}
        <div class="fcSndHead">${ET('Match screens')}</div>
        ${MATCH_SOUND_ROWS.map(r => soundRowHtml(r, true)).join('')}
        <input type="file" class="fcSndFile" accept=".wav,.mp3,.ogg,audio/wav,audio/mpeg,audio/ogg" style="display:none">
        <div class="fcSndMsg"></div>`;
}

function soundsRender(el) { el.innerHTML = soundsHtml(); }

function soundsWire(el) {
    soundsRender(el);
    let picking = '';
    const msg = (t, bad) => { const m = el.querySelector('.fcSndMsg'); if (m) { m.textContent = t; m.classList.toggle('bad', !!bad); } };
    const play = (kind, match) => {
        const url = fc.sound.customUrl(kind);
        if (url) { const a = fc.sound.file(url); if (a) setTimeout(() => { try { a.pause(); } catch (e) { /* done */ } }, fc.sound.maxSeconds * 1000); return; }
        if (match) { const ms = fc.modules.get('match-screens'); if (ms && ms.playSound) ms.playSound(kind); return; }
        const row = SOUND_ROWS.find(r => r[0] === kind);
        if (row) fc.sound.tone(row[3], { volume: .5 });
    };
    el.addEventListener('click', (e) => {
        const a = e.target.closest('[data-act]');
        const row = a && a.closest('.fcSnd');
        if (!row) return;
        const kind = row.getAttribute('data-kind'), match = row.hasAttribute('data-match');
        const act = a.getAttribute('data-act');
        if (act === 'snd-play') play(kind, match);
        else if (act === 'snd-pick') { picking = kind; el.querySelector('.fcSndFile').click(); }
        else if (act === 'snd-clear') {
            fc.sound.clearCustom(kind);
            soundsRender(el);
            msg(T(match ? 'Clip removed.' : 'Back to the built-in sound.'));
        }
    });
    el.addEventListener('change', (e) => {
        const t = e.target;
        if (!t.classList.contains('fcSndFile')) return;
        const f = t.files && t.files[0], kind = picking;
        t.value = '';
        if (!f || !kind) return;
        if (!/\.(wav|mp3|ogg)$/i.test(f.name)) { msg(T('Pick a WAV, MP3 or OGG file.'), true); return; }
        if (f.size > fc.sound.maxMb * 1024 * 1024) { msg(T('That clip is over {n} MB — pick a shorter one.', { n: fc.sound.maxMb }), true); return; }
        const rd = new FileReader();
        rd.onload = () => {
            const err = fc.sound.setCustom(kind, f.name, Buffer.from(rd.result));
            if (err) { msg(T('Couldn’t use that clip ({error}).', { error: err }), true); return; }
            soundsRender(el);
            msg(T('Sound set.'));
            play(kind, MATCH_SOUND_ROWS.some(r => r[0] === kind));
        };
        rd.onerror = () => msg(T('Couldn’t read that file.'), true);
        rd.readAsArrayBuffer(f);
    });
}

/* -------------------------------------------------------------------- style */

const CSS = `
.fcSndHead { margin: 14px 0 2px; font: 600 var(--fc-fs-sm)/1.3 var(--fc-font); color: var(--fc-muted); }
.fcSnd > .fc-btn + .fc-btn { margin-left: 8px; }
.fcSnd .fcSndSt { color: var(--fc-muted); }
.fcSnd .fcSndSt.on { color: var(--fc-success); }
.fcSndMsg { min-height: 16px; margin-top: 6px; font-size: var(--fc-fs-sm); color: var(--fc-success); }
.fcSndMsg.bad { color: var(--fc-danger); }
.mainToolbar .buttonBar > .fcordUpd { width: 40px; height: 40px; margin: 0 auto 8px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
    cursor: pointer; color: #fff; background: var(--fc-success); box-shadow: 0 0 0 0 rgba(35,165,90,.6); animation: fcordUpdPulse 2s ease-out infinite; transition: border-radius .15s ease; }
.mainToolbar .buttonBar > .fcordUpd:hover { border-radius: 14px; }
.mainToolbar .buttonBar > .fcordUpd .fc-ic { width: 22px; height: 22px; }
@keyframes fcordUpdPulse { 0% { box-shadow: 0 0 0 0 rgba(35,165,90,.6); } 70%, 100% { box-shadow: 0 0 0 10px rgba(35,165,90,0); } }
.fcordNotes ul { margin: 0; padding-left: 20px; list-style: disc outside; white-space: normal; }
.fcordNotes li { margin-bottom: 8px; }
.fcordNotes .fcordLead { margin: 0 0 10px; color: var(--fc-head); }
/* the update line (4.0.1): Fightcade's bot line, drawn by Fightcord (beats the theme's plain system line) */
html body .chatContent .messageWrapper.bot.fcUpdLine:not(.chat):not(.motd), html.dc-layout body .chatContent .messageWrapper.bot.fcUpdLine:not(.chat):not(.motd) {
    margin: 8px 48px 4px 72px !important; padding: 0 !important; background: none !important; box-shadow: none !important; font-style: normal !important; }
html body .chatContent .messageWrapper.bot.fcUpdLine > :not(.fcUpdBox) { display: none !important; }
html body .chatContent .messageWrapper.bot.fcUpdLine::before, html body .chatContent .messageWrapper.bot.fcUpdLine::after { display: none !important; }
.fcUpdBox { display: flex; align-items: center; padding: 8px 12px; border-radius: var(--fc-r2); white-space: normal;
    background: var(--fc-s2); box-shadow: inset 3px 0 0 var(--fc-accent), inset 0 0 0 1px var(--fc-divider); }
.fcUpdIc { flex: none; display: flex; color: var(--fc-accent); margin-right: 10px; }
.fcUpdIc .fc-ic { width: 18px; height: 18px; }
.fcUpdTx { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.35; }
.fcUpdTx b { color: var(--fc-head); font-weight: 700; font-size: var(--fc-fs-md); }
.fcUpdTx span { color: var(--fc-text); font-size: var(--fc-fs-ui); }
.fcUpdBtns { flex: none; display: flex; margin-left: 12px; }
.fcUpdBtns .fc-btn + .fc-btn { margin-left: 6px; }
.fcordNotes code { padding: 0 4px; border-radius: 3px; background: var(--fc-s1); font-size: 13px; }
/* 3.3: a floating window over the dimmed app (the title bar stays in view) */
#fcordModal { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: var(--fc-z-modal); display: flex; align-items: center; justify-content: center;
    padding: 24px; box-sizing: border-box; visibility: hidden; opacity: 0; transition: opacity .18s ease, visibility 0s linear .18s;
    background: rgba(0,0,0,.62); color: var(--fc-text); font: 16px/1.375 var(--fc-font); }
html.l3-tb #fcordModal { top: 32px; }
#fcordModal.open { visibility: visible; opacity: 1; transition: opacity .18s ease; }
#fcordModal .fcordWin { position: relative; display: flex; width: 100%; max-width: 1100px; height: 100%; max-height: 860px; overflow: hidden;
    border-radius: 16px; background: var(--fc-s3); box-shadow: var(--fc-elev-3);
    transform: translateY(calc(10px * var(--fc-move, 1))) scale(calc(1 - .03 * var(--fc-move, 1))); transition: transform var(--fc-slow) var(--fc-spring); }
#fcordModal.open .fcordWin { transform: none; }
#fcordModal .fcordSide { flex: none; width: 248px; background: var(--fc-s2); overflow-y: auto; box-shadow: inset -1px 0 0 var(--fc-divider); }
#fcordModal .fcordSide nav { padding: 20px 10px 20px 12px; }
#fcordModal .fcordSearch { position: relative; margin: 0 0 12px; }
#fcordModal .fcordSearch .fc-ic { position: absolute; left: 10px; top: 9px; width: 16px; height: 16px; color: var(--fc-muted); }
#fcordModal .fcordSearch input { width: 100%; height: 34px; padding: 0 8px 0 32px; box-sizing: border-box; border: 0; border-radius: var(--fc-r2);
    background: var(--fc-s1); color: var(--fc-text); font: 14px var(--fc-font); outline: none; }
#fcordModal .fcordSearch input:focus { box-shadow: 0 0 0 2px var(--fc-accent); }
#fcordModal .fcordSide .sec { padding: 6px 10px; font-size: 12px; font-weight: 700; text-transform: uppercase; color: var(--fc-muted); }
#fcordModal .fcordSide .item { display: flex; align-items: center; margin-bottom: 2px; padding: 7px 10px; border-radius: var(--fc-r2); font-size: 15px; font-weight: 500;
    color: var(--fc-muted); cursor: pointer; transition: background-color var(--fc-fast), color var(--fc-fast); }
#fcordModal .fcordSide .item .fc-ic { width: 16px; height: 16px; margin-right: 10px; opacity: .8; }
#fcordModal .fcordSide .item:hover { background: var(--fc-hover); color: var(--fc-text); }
#fcordModal .fcordSide .item.on { background: var(--fc-s4); color: var(--fc-head); }
#fcordModal .fcordSide .item > span { flex: 1; min-width: 0; }
#fcordModal .fcordSide .item .nb { display: none; flex: none; margin-left: 6px; padding: 0 6px; border-radius: 8px; font: 800 10px/16px var(--fc-font); font-style: normal; letter-spacing: .04em; text-transform: uppercase; }
#fcordModal .fcordSide .item .nb.new { display: inline-block; background: var(--fc-danger); color: #fff; }
#fcordModal .fcordSide .item .nb.n { display: inline-block; background: var(--fc-accent); color: var(--fc-on-accent, #fff); }
#fcordModal .fcordChanged { padding: 4px 16px; }
#fcordModal .fcordChg { display: flex; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--fc-divider); }
#fcordModal .fcordChg:last-child { border-bottom: 0; }
#fcordModal .fcordChg .t { flex: 1; min-width: 0; }
#fcordModal .fcordChg .where { display: block; font-size: 12px; color: var(--fc-muted); cursor: pointer; }
#fcordModal .fcordChg .where:hover { color: var(--fc-link); text-decoration: underline; }
#fcordModal .fcordChg b { display: block; font: 500 15px/1.3 var(--fc-font); color: var(--fc-text); }
#fcordModal .fcordChg .v { flex: none; max-width: 200px; margin: 0 12px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 600; color: var(--fc-head); }
.fcordSetup textarea { width: 100%; height: 90px; box-sizing: border-box; padding: 8px 10px; resize: none; font: 12px/1.4 Consolas, monospace; }
.fcordSetupWhat { margin-top: 10px; font-size: 13px; line-height: 1.5; color: var(--fc-text); }
.fcordSetupWhat .bad { color: var(--fc-danger); }
.fcordSetupWhat small { display: block; margin-top: 6px; color: var(--fc-muted); }
#fcordModal .fcordSide .sep { height: 1px; margin: 8px 10px; background: var(--fc-divider); }
#fcordModal .fcordSide .ver { padding: 6px 10px; font-size: 12px; color: var(--fc-muted); }
#fcordModal .fcordMain { flex: 1; display: flex; min-width: 0; }
#fcordModal .fcordContent { flex: 1; min-width: 0; padding: 28px 64px 48px 36px; overflow-y: auto; }
#fcordModal .fcordContent > * { max-width: 760px; }
#fcordModal .fcordClose { position: absolute; top: 16px; right: 16px; z-index: 2; display: flex; flex-direction: column; align-items: center; cursor: pointer; color: var(--fc-muted); }
#fcordModal .fcordClose .fc-ic { width: 32px; height: 32px; padding: 8px; box-sizing: border-box; border-radius: 50%; background: var(--fc-s2);
    box-shadow: inset 0 0 0 1px var(--fc-divider); transition: color var(--fc-fast), background-color var(--fc-fast); }
#fcordModal .fcordClose:hover { color: var(--fc-head); }
#fcordModal .fcordClose:hover .fc-ic { background: var(--fc-s4); }
#fcordModal .fcordClose small { margin-top: 4px; font-size: 10.5px; font-weight: 700; letter-spacing: .04em; }
#fcordModal .fcordPane { display: none; }
#fcordModal .fcordPane.on { display: block; animation: fcIn var(--fc-med) ease both; }
#fcordModal .fcordPane > .fcBlock { margin: 0 0 16px; padding: 16px 18px; border-radius: var(--fc-r3); background: var(--fc-s2); box-shadow: var(--fc-elev-1); }
/* the built-in pages' lists of switches: one card each */
#fcordModal .fcordHead > .fc-set > .fc-field:last-child { border-bottom: 0; }
#fcordModal .fcordHead > .fc-set { padding: 4px 18px; border-radius: var(--fc-r3); background: var(--fc-s2); box-shadow: var(--fc-elev-1); }
#fcordModal h2 { margin: 0 0 20px; font-size: 22px; font-weight: 800; color: var(--fc-head); }
/* 3.14: section headings in sentence case, with their note as a line under them (was caps + "— fragment") */
#fcordModal h3 { margin: 32px 0 10px; font: 600 var(--fc-fs-lg)/1.3 var(--fc-font); color: var(--fc-head); }
#fcordModal h3 small { display: block; margin-top: 2px; font: 400 var(--fc-fs-sm)/1.4 var(--fc-font); color: var(--fc-muted); }
#fcordModal .fcordSafe { margin-left: 8px; padding: 1px 6px; border-radius: var(--fc-r1); font: 700 var(--fc-fs-2xs)/16px var(--fc-font); font-style: normal; color: var(--fc-warning); background: rgba(240,178,50,.16); }
#fcordModal .lead { margin: 0 0 16px; font-size: 14px; color: var(--fc-muted); }
#fcordModal .lead.small { font-size: 12px; margin-top: 24px; }
#fcordModal .fcordHero { display: flex; align-items: center; margin-bottom: 16px; padding: 16px; border-radius: var(--fc-r2);
    background: linear-gradient(120deg, rgba(79,99,240,.25), rgba(139,92,246,.12) 60%, transparent), var(--fc-s2); }
#fcordModal .fcordHero .logo { flex: none; width: 56px; height: 56px; margin-right: 16px; border-radius: 16px; display: flex; align-items: center;
    justify-content: center; background: var(--fc-brand); color: #fff; box-shadow: var(--fc-glow); }
#fcordModal .fcordHero .logo .fc-ic { width: 28px; height: 28px; }
#fcordModal .fcordHero b { display: block; font-size: 18px; color: var(--fc-head); }
#fcordModal .fcordHero span { font-size: 14px; color: var(--fc-muted); }
#fcordModal .fcordCount { margin: -4px 0 18px; }
/* (Chromium 80: no flex gap, so margins) */
#fcordModal .fcordCount .fchcTiles { display: flex; margin: 0 -5px; }
#fcordModal .fcordCount .fc-tile { flex: 1; min-width: 0; margin: 0 5px; background: var(--fc-s2); box-shadow: var(--fc-elev-1); }
#fcordModal .fcordCount .fc-tile .v { font-variant-numeric: tabular-nums; }
#fcordModal .fcordCount .fchcNote { margin-top: 8px; font-size: var(--fc-fs-xs); color: var(--fc-muted); }
#fcordModal .fcordProfiles { display: flex; margin: 0 -6px; }
#fcordModal .fcordProfile { flex: 1; margin: 0 6px; padding: 14px; border-radius: var(--fc-r2); background: var(--fc-s2); cursor: pointer;
    box-shadow: inset 0 0 0 1px var(--fc-divider); transition: box-shadow var(--fc-fast), background-color var(--fc-fast); }
#fcordModal .fcordProfile:hover { background: var(--fc-s4); }
#fcordModal .fcordProfile.on { box-shadow: inset 0 0 0 2px var(--fc-accent); background: var(--fc-accent-soft); }
#fcordModal .fcordProfile .fc-ic { width: 22px; height: 22px; color: var(--fc-accent); }
#fcordModal .fcordProfile b { display: block; margin-top: 6px; font-size: 15px; color: var(--fc-head); }
#fcordModal .fcordProfile span { display: block; margin-top: 2px; font-size: 12px; line-height: 1.35; color: var(--fc-muted); }
#fcordModal .fc-field-text em.bad { font-style: normal; font-weight: 400; color: var(--fc-danger); font-size: 12px; }
#fcordModal .fcordBtns { display: flex; flex-wrap: wrap; align-items: center; margin: 16px 0 8px; }
#fcordModal .fcordBtns > .fc-btn { margin: 0 8px 8px 0; }
#fcordModal .fcordBks { margin: 12px 0 0; border-radius: var(--fc-r2); background: var(--fc-tint-1); }
#fcordModal .fcordBk { display: flex; align-items: center; padding: 8px 12px; }
#fcordModal .fcordBk + .fcordBk { border-top: 1px solid var(--fc-divider); }
#fcordModal .fcordBk .tx { flex: 1; min-width: 0; }
#fcordModal .fcordBk .tx b { display: block; color: var(--fc-head); font: 600 var(--fc-fs-md)/1.4 var(--fc-font); }
#fcordModal .fcordBk .tx span { color: var(--fc-muted); font: var(--fc-fs-sm)/1.3 var(--fc-font); }
#fcordModal .fcordBkWait { display: flex; align-items: center; margin: 12px 0; padding: 10px 12px; border-radius: var(--fc-r2); background: var(--fc-tint-2); color: var(--fc-head); }
#fcordModal .fcordBkWait > .fc-ic { flex: none; width: 18px; height: 18px; margin-right: 10px; color: var(--fc-accent); }
#fcordModal .fcordBkWait > span { flex: 1; min-width: 0; font: var(--fc-fs-md)/1.4 var(--fc-font); }
#fcordModal .fcordBkWait .fc-btn { margin-left: 8px; }
#fcordModal .fcordNote { font-size: 13px; color: var(--fc-warning); min-height: 18px; margin-bottom: 8px; }
#fcordModal .fcordNotes { white-space: normal; font-size: 14px; padding: 12px 16px; border-radius: var(--fc-r2); background: var(--fc-s2); }
#fcordModal .fcordTiles { display: flex; flex-wrap: wrap; margin: 0 -6px; }
#fcordModal .fcordTiles .fc-tile { flex: 1 1 140px; margin: 0 6px 12px; background: var(--fc-s2); }
#fcordModal .fcordMods { border-radius: var(--fc-r2); overflow: hidden; background: var(--fc-s2); }
#fcordModal .fcordMod { display: flex; align-items: center; padding: 7px 12px; font-size: 13px; border-top: 1px solid var(--fc-divider); }
#fcordModal .fcordMod:first-child { border-top: 0; }
#fcordModal .fcordMod i { flex: none; width: 8px; height: 8px; margin-right: 10px; border-radius: 50%; background: #80848e; }
#fcordModal .fcordMod.running i { background: var(--fc-success); }
#fcordModal .fcordMod.failed i { background: var(--fc-danger); }
#fcordModal .fcordMod b { flex: none; width: 210px; font-weight: 600; color: var(--fc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#fcordModal .fcordMod span { flex: 1; min-width: 0; color: var(--fc-muted); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#fcordModal .fcordLog { max-height: 220px; overflow: auto; margin: 0; padding: 10px 12px; border-radius: var(--fc-r2); background: var(--fc-s1);
    font: 12px/1.5 Consolas, monospace; color: var(--fc-text); white-space: pre-wrap; }
#fcordModal .fcordHit { display: flex; align-items: center; padding: 10px 12px; margin-bottom: 4px; border-radius: var(--fc-r2); cursor: pointer; background: var(--fc-s2); }
#fcordModal .fcordHit:hover { background: var(--fc-s4); }
#fcordModal .fcordHit .fc-ic { width: 16px; height: 16px; margin-right: 10px; color: var(--fc-muted); }
#fcordModal .fcordHit .where { flex: none; width: 180px; font-size: 12px; font-weight: 700; text-transform: uppercase; color: var(--fc-muted); }
#fcordModal .fcordHit .what { flex: 1; min-width: 0; font-size: 14px; color: var(--fc-head); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#fcordModal .fcordFlash { animation: fcordFlash 1.4s ease; border-radius: var(--fc-r1); }
@keyframes fcordFlash { 0%, 40% { background: var(--fc-accent-soft); box-shadow: 0 0 0 4px var(--fc-accent-soft); } 100% { background: transparent; box-shadow: none; } }
.fcordOpenBlock .fcordOpenRow { display: flex; align-items: center; padding: 12px 14px; border-radius: var(--fc-r2); background: rgba(88,101,242,.12);
    border: 1px solid rgba(88,101,242,.35); cursor: pointer; }
.fcordOpenBlock .fcordOpenRow > div { flex: 1; min-width: 0; }
.fcordOpenBlock b { display: block; font-size: 15px; }
.fcordOpenBlock span { font-size: 12px; opacity: .7; }
.fcordOpenBlock .fc-btn { margin-left: 12px; }
/* ============ 4.0: settings in the match panel's family (moved here from layout4.js) ============ */
html.l4 #fcordModal .fcordWin { border-radius: 8px; box-shadow: inset 0 2px 0 var(--fc-accent), var(--fc-elev-3); }
html.l4 #fcordModal h2 { font: 400 32px/1.1 var(--l4-display); letter-spacing: .02em; }
html.l4 #fcordModal .fcordSide .item { border-radius: 4px; }
html.l4 #fcordModal .fcordSide .item.on { box-shadow: inset 3px 0 0 var(--fc-accent); }
html.l4 #fcordModal .fcordSide .item.on .fc-ic { color: var(--fc-accent); opacity: 1; }
html.l4 #fcordModal .fcordSearch input { border-radius: 4px; }
html.l4 #fcordModal .fcordHero { border-radius: 0; clip-path: var(--l4-cut); background: linear-gradient(120deg, var(--fc-accent-soft), transparent 70%), var(--fc-s2); }
html.l4 #fcordModal .fcordHero .logo { border-radius: 4px; background: var(--fc-accent); color: var(--dc-on-accent, #11100c); box-shadow: none; transform: skewX(-8deg); }
html.l4 #fcordModal .fcordHero b { font: 400 24px/1.1 var(--l4-display); letter-spacing: .02em; }
html.l4 #fcordModal .fcordProfile { border-radius: 4px; }
html.l4 #fcordModal .fcordProfile.on { background: var(--fc-s4); box-shadow: inset 0 0 0 2px var(--fc-accent); }
html.l4 #fcordModal .fcordPane > .fcBlock, html.l4 #fcordModal .fcordHead > .fc-set, html.l4 #fcordModal .fcordCount .fc-tile { border-radius: 5px; box-shadow: inset 0 0 0 1px var(--fc-divider); }
html.l4 #fcordModal .fcordClose .fc-ic { border-radius: 4px; }
/* the hero and the player count in one row; section hints; feature groups; the search's chosen row */
html.l4 #fcordModal .fcordTop { display: flex; align-items: stretch; margin-bottom: 18px; }
html.l4 #fcordModal .fcordTop > .fcordHero { flex: 1 1 0; min-width: 0; margin: 0; }
html.l4 #fcordModal .fcordTop > .fcordCount { flex: 1.4 1 0; min-width: 0; margin: 0 0 0 12px; }
html.l4 #fcordModal .fcordTop > .fcordCount .fchcTiles { height: 100%; }
html.l4 #fcordModal .fcordTop > .fcordCount .fchcNote { display: none; }
html.l4 #fcordModal h2 { margin-bottom: 6px; }
html.l4 #fcordModal .fcordSub { display: flex; flex-wrap: wrap; align-items: center; margin: 0 0 20px; font-size: var(--fc-fs-md); color: var(--fc-muted); }
html.l4 #fcordModal .fcordSub > span { margin-right: 14px; }
html.l4 #fcordModal .fcordChgN { padding: 0 8px; border-radius: 2px; font-size: var(--fc-fs-sm); font-weight: 600; line-height: 20px; cursor: pointer; color: var(--fc-head); background: var(--fc-accent-soft); box-shadow: inset 2px 0 0 var(--fc-accent); }
html.l4 #fcordModal .fcordChgN:hover { background: var(--fc-tint-3); }
html.l4 #fcordModal h3 { position: relative; padding-left: 12px; font: 400 20px/1.2 var(--l4-display); letter-spacing: .03em; }
html.l4 #fcordModal h3::before { content: ''; position: absolute; left: 0; top: 3px; height: 18px; width: 4px; background: var(--fc-accent); transform: skewX(-12deg); }
html.l4 #fcordModal h3 small { font-family: var(--fc-font); letter-spacing: 0; }
html.l4 #fcordModal .fcordGrp { margin: 16px 0 6px; font: 700 14px/1.2 var(--fc-font); letter-spacing: .01em; color: var(--fc-muted); }
html.l4 #fcordModal .fcordSide .sec { font: 700 13px/1.2 var(--fc-font); letter-spacing: .01em; text-transform: none; }
html.l4 #fcordModal .fc-set-title { font-family: var(--l4-display); font-weight: 400; font-size: 17px; letter-spacing: .03em; }
html.l4 #fcordModal .fcordHit { border-radius: 3px; }
html.l4 #fcordModal .fcordHit.sel { background: var(--fc-s4); box-shadow: inset 3px 0 0 var(--fc-accent); }
html.l4 #fcordModal .fcordPane > .fcBlock { padding-top: 14px; }
#fcordModal .fcordHit.sel { background: var(--fc-s4); }
`;

/* ------------------------------------------------------------------- module */

function onKeyDown(e) {
    // Ctrl+, opens the screen
    if (e.key === ',' && e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); if (isOpen()) close(); else open(); }
}

function start(f) {
    fc = f;
    state = Object.assign({ autoInstall: true, lastCheck: 0, latest: null, status: '', ready: '', updateLine: true, lineSeen: {} }, readJson(STATE_PATH, {}));
    // already running the version that was waiting for a restart
    if (state.ready && !(UPD() && UPD().newer(state.ready, version()))) { state.ready = ''; state.status = T('Up to date.'); }
    const just = state.justUpdated;
    if (just) {
        delete state.justUpdated;
        state.status = T('Updated to Fightcord {version} when Fightcade started.', { version: just.version });
        const notes = state.latest && state.latest.version === just.version ? state.latest.notes : '';
        if (Date.now() - (just.at || 0) < 10 * 60000 && !queueLine('now', just.version, notes)) setTimeout(() => fc.ui.toast(T('Fightcord updated to {version}', { version: just.version }),
            { icon: 'download', kind: 'success', ms: 9000, sub: T('It updated itself while Fightcade started.'), actions: [{ label: T('What’s new'), fn: () => open('updates') }] }), 6000);
    }
    if (state.ready) queueLine('ready', state.ready, state.latest && state.latest.version === state.ready ? state.latest.notes : '');
    saveState();
    window.__fcordCoreLoaded = true;
    fc.ui.style('fcordStyle', CSS);
    BUILTIN.forEach(([id, label, icon, order]) => fc.settings.section(id, label, icon, order));
    // General: the core's own settings, on My Fightcord
    const core = fc.config('fightcord-core');
    fc.settings.block({ id: 'sounds', section: 'music', order: 20, render: soundsWire, refresh: soundsRender });
    fc.on('sound:custom', () => fc.settings.refresh('sounds'));
    fc.settings.block({
        id: 'core', section: 'home', title: 'General', store: core, order: 1, reset: false,
        fields: [
            { key: 'lang', type: 'select', label: 'Language', hint: 'Applies after a restart',
                options: [['auto', 'Automatic (Windows language)'], ['en', 'English'], ['pt', 'Português (Brasil)'], ['es', 'Español']],
                onChange: () => fc.ui.toast('Restart Fightcade to switch the language', { icon: 'globe', ms: 6000 }) },
            { key: 'animations', type: 'select', label: 'Animations', hint: 'Subtle: quick fades without movement. Off: no motion anywhere in Fightcord (and calmer Fightcade)',
                options: [[true, 'Full'], ['subtle', 'Subtle'], [false, 'Off']] },
            { key: 'sfxVolume', type: 'slider', label: 'Sound effects', hint: 'Pings, the challenge ring, chimes', scale: 100, unit: '%', onChange: () => fc.sound.play('ping') }
        ]
    });
    ensureModal();
    window.addEventListener('keydown', onKeyDown, true);
    fc.own(() => {
        window.removeEventListener('keydown', onKeyDown, true);
        close();
        const m = document.getElementById('fcordModal');
        if (m) m.remove();
        fc.ui.style('fcordStyle', null);
        document.querySelectorAll('.fcordUpd').forEach(b => b.remove());
        window.__fcordCoreLoaded = false;
    });
    fc.on('headcount:changed', () => {
        const el = document.querySelector('#fcordModal .fcordCount'), hc = fc.modules.get('headcount');
        if (el && hc && hc.tilesHtml) el.innerHTML = hc.tilesHtml();
    });
    fc.cmd('fightcord', 'Open the Fightcord settings', () => open());
    fc.cmd('help', 'Fightcord: every chat command', () => {
        fc.ui.toast('Fightcord commands', { icon: 'info', ms: 15000, sub: fc.cmd.list().map(c => '/' + c.name + (c.args ? ' ' + c.args : '')).join(' · ') });
    });
    fc.watch(decorateFcSettings, { selector: '.settingsWrapper' });
    fc.watch(refreshUpdateButton, { selector: '.mainToolbar' });
    // the update line: when a channel is open (and no match is on), and dressed again when the chat redraws
    fc.tick(showUpdateLine, 3000);
    fc.watch(dressLines, { selector: '.chatContent .messageWrapper.bot' });
    fc.cmd('update-line', 'Preview the line Fightcord puts in your chat for a new version', () => {
        const L = state.latest || {};
        pendingLine = updateLine(state.ready ? 'ready' : 'now', L.version || version(), L.notes || '');
        pendingLine.preview = true;
        showUpdateLine();
    });
    // the loader checked at startup; for long sessions, once a day after that
    fc.tick(() => { if (state.autoInstall && Date.now() - (state.lastCheck || 0) > 20 * 3600000) checkUpdates(false); }, 15 * 60000, { whileHidden: true });
    setTimeout(() => { if (Date.now() - (state.lastCheck || 0) > 20 * 3600000) checkUpdates(false); }, 20000);
    fc.log('settings ready - Fightcord ' + version());
    return api;
}

const api = {
    open: (sec) => open(sec),
    close: () => close(),
    version: () => version(),
    profiles: () => PROFILES,
    profile: () => currentProfile(),
    applyProfile: (k) => applyProfile(k),
    _notesHtml: (md) => notesHtml(md),
    _refreshUpdateButton: () => refreshUpdateButton(),
    _checkUpdates: (m) => checkUpdates(m),
    // the harness: show the update line now (marks nothing as announced)
    _showUpdateLine: (kind, v, md) => { pendingLine = Object.assign(updateLine(kind, v, md), { preview: true }); showUpdateLine(); },
    _state: () => state,
    _search: (q) => runSearch(q),
    // 4.0: a section, scrolled to the block / setting whose text has this in it (the quick switcher)
    openAt: (sec, text) => openAt(sec, text)
};

// (the tests)
module.exports._setup = { setupPayload, encodeSetup, decodeSetup, setupDiff, setupSafe, SETUP_IDS };
module.exports._groups = { groupPlugins, PLUGIN_GROUPS, PLUGINS };
module.exports._updateLine = { headlineOf, updateLine, lineDue, notesHtml: (md) => notesHtml(md) };
module.exports = Object.assign(module.exports, { id: 'fightcord', name: 'Fightcord settings & updates', essential: true, start });
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
