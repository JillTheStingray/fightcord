/**
 * Fightcord player notes & tags
 *
 * Private notes and coloured tags on any player ("mashes DP", Laggy, Good sparring...).
 * Only on your PC (notes-config.json) -- nobody else ever sees them.
 *
 * Shown on the scout card, the member list (coloured dots), the challenge card, the
 * member hover card and the head-to-head page. Edit them from any of those (Notes),
 * or /note <name> in chat. Event: notes:changed (name).
 *
 * Ragequitter (3.8.1): a tag Fightcord puts on by itself (and takes off again) from what it sees: their
 * recent ranked sets left unfinished (the scout), or ranked sets with you they left while behind (the
 * result card). A heads-up, not a block: it says why, and if you take it off it stays off.
 *
 * Matchup notes (2.10): one note per game + opponent character ("parry the dive kick"). When the
 * emulator shows who they picked, a card in the lobby says your record vs that character and the
 * note; Analytics lists every matchup with its note. Same file, key "<rom>|<character>".
 *
 * Mains (3.9.1): up to 3 characters per player and game, as faces next to their tags. Yours tag wins,
 * then the ones they share (Edit profile, presence.js), then the characters they picked in your sets
 * with them. Your own: the ones you picked in Edit profile, else the ones you play most.
 */
'use strict';

let fc = null;
let store = null, cfg = null;            // notes-config.json

const DEFAULT_TAGS = [
    { id: 'spar', label: 'Good sparring', color: '#23a55a' },
    { id: 'friendly', label: 'Friendly', color: '#00a8fc' },
    { id: 'rival', label: 'Rival', color: '#a35cf6' },
    { id: 'laggy', label: 'Laggy', color: '#f0a232' },
    { id: 'mash', label: 'Mashes', color: '#f23f43' },
    { id: 'avoid', label: 'Avoid', color: '#80848e' },
    { id: 'rq', label: 'Ragequitter', color: '#ff6a2b' }
];
const RQ = 'rq';

const E = (s) => fc.fmt.esc(s);
const T = (s, v) => fc.t(s, v);
T.plural = (n, one, many, v) => fc.t.plural(n, one, many, v);
const key = (n) => String(n || '').toLowerCase();

/* ---------------------------------------------------------------------- data */

// -> { name, note, tags: [tag objects] } (always an object)
function get(name) {
    if (!cfg) return { name, note: '', tags: [] };
    const p = cfg.people[key(name)] || {};
    const tags = (p.tags || []).map(id => cfg.tags.find(t => t.id === id)).filter(Boolean);
    return { name: p.name || name, note: p.note || '', tags, rq: p.rq || null, mains: p.mains || {} };
}

const has = (name) => { const p = get(name); return !!(p.note || p.tags.length); };

function changed(name) {
    store.save();
    fc.emit('notes:changed', name || '');
    fc.settings.refresh('notes');
}

function set(name, patch) {
    if (!name || !cfg) return;
    const k = key(name);
    const p = Object.assign({ name, note: '', tags: [] }, cfg.people[k], patch, { name });
    p.note = String(p.note || '').slice(0, 500);
    if (p.mains) Object.keys(p.mains).forEach(g => { if (!Array.isArray(p.mains[g]) || !p.mains[g].length) delete p.mains[g]; });
    if (p.mains && !Object.keys(p.mains).length) delete p.mains;
    if (!p.note && !(p.tags || []).length && !p.rq && !p.rqOff && !p.mains) delete cfg.people[k];
    else cfg.people[k] = p;
    changed(name);
}

function toggleTag(name, id) {
    const cur = (cfg.people[key(name)] || {}).tags || [];
    const on = !cur.includes(id);
    // your call on Ragequitter sticks: taken off, Fightcord doesn't put it back
    set(name, Object.assign({ tags: on ? cur.concat(id) : cur.filter(x => x !== id) }, id === RQ ? { rqOff: !on, rqAuto: false } : {}));
}

/* --------------------------------------------------------------- ragequitter */

// enough to call it: 2+ of 4+ recent ranked sets left unfinished (1 in 5 or more), or 2 left on you while behind
function rqVerdict(rq) {
    if (!rq) return false;
    return (rq.total >= 4 && rq.n >= 2 && rq.n / rq.total >= 0.2) || (rq.you || 0) >= 2;
}
// what Fightcord learned: { scout: { ranked, unfinished, behind } } (their recent sets) or { onYou: id } (a
// ranked set with you they left while behind; id = its replay / quark, counted once)
function quitEvidence(name, ev) {
    if (!cfg || !name || !ev) return;
    const k = key(name);
    const p = Object.assign({ name, note: '', tags: [] }, cfg.people[k]);
    const rq = Object.assign({ n: 0, total: 0, behind: 0, you: 0, ids: [] }, p.rq);
    if (ev.scout) {
        const q = ev.scout;
        if (!(q.ranked > 0)) return;
        rq.n = q.unfinished || 0; rq.total = q.ranked; rq.behind = q.behind || 0;
    }
    if (ev.onYou) {
        if (rq.ids.indexOf(String(ev.onYou)) >= 0) return;
        rq.ids = rq.ids.concat(String(ev.onYou)).slice(-20);
        rq.you++;
    }
    const same = p.rq && p.rq.n === rq.n && p.rq.total === rq.total && p.rq.behind === rq.behind && p.rq.you === rq.you;
    const tagged = (p.tags || []).includes(RQ), want = rqVerdict(rq);
    const canTag = cfg.autoRq !== false && cfg.tags.some(t => t.id === RQ);
    let tags = p.tags || [];
    if (canTag && want && !tagged && !p.rqOff) { tags = tags.concat(RQ); p.rqAuto = true; }
    // it put the tag on, and they've cleaned up since: it comes off
    else if (canTag && !want && tagged && p.rqAuto) { tags = tags.filter(x => x !== RQ); p.rqAuto = false; }
    if (same && tags === p.tags) return;
    // nothing to say about someone who's never left a set (no entry for them)
    if (!rq.n && !rq.you && !cfg.people[k]) return;
    rq.at = Date.now();
    p.rq = rq;
    p.tags = tags;
    cfg.people[k] = p;
    changed(name);
}
// why someone has the tag, in words
function rqWhy(rq) {
    if (!rq) return '';
    const bits = [];
    if (rq.total && rq.n) bits.push(rq.behind ? T('left {n} of {total} recent ranked sets unfinished ({behind} while behind)', rq) : T('left {n} of {total} recent ranked sets unfinished', rq));
    if (rq.you) bits.push(T.plural(rq.you, 'left {n} ranked set with you while behind', 'left {n} ranked sets with you while behind'));
    return bits.join(' · ');
}

/* ------------------------------------------------------------------ matchups */

const muKey = (rom, ch) => String(rom || '') + '|' + String(ch || '').toLowerCase();
// (3.15) the same character in the same game, whatever the spelling or rom version: a note written in the game
// hub ("Remy", sfiii3nr1) is the one the match shows when the emulator says "Remya"
const sameChar = (romA, chA, romB, chB) => gameKey(romA) === gameKey(romB) && canon(romA, chA).toLowerCase() === canon(romB, chB).toLowerCase();
function muFind(rom, ch) {
    if (!cfg || !ch) return null;
    const k = muKey(rom, ch);
    if (cfg.matchups[k]) return { k, m: cfg.matchups[k] };
    const hit = Object.keys(cfg.matchups).find(x => { const m = cfg.matchups[x]; return m && sameChar(m.rom, m.char, rom, ch); });
    return hit ? { k: hit, m: cfg.matchups[hit] } : null;
}
const matchup = (rom, ch) => { const f = muFind(rom, ch); return f ? f.m : null; };

function setMatchup(rom, ch, text) {
    if (!cfg || !ch) return;
    const f = muFind(rom, ch), k = f ? f.k : muKey(rom, ch), t = String(text || '').trim().slice(0, 500);
    if (t) cfg.matchups[k] = { rom: f ? f.m.rom : rom || '', char: f ? f.m.char : ch, text: t, updated: Date.now() };
    else delete cfg.matchups[k];
    changed('');
}

// your record vs a character in a game, from the sets that know the characters (2.6+)
function matchupRecord(rom, ch) {
    const sets = fc.history.all().filter(s => s.oppChar && (!rom || !s.rom ? String(s.oppChar).toLowerCase() === String(ch || '').toLowerCase() : sameChar(s.rom, s.oppChar, rom, ch)));
    return Object.assign({ n: sets.length }, fc.data.recordOf(sets));
}

// the character you play most in a game (the guide has tips for some matchups of your own)
function myMain(rom) {
    const n = {};
    fc.history.all().forEach(s => { if (s.myChar && (!rom || !s.rom || s.rom === rom)) n[s.myChar] = (n[s.myChar] || 0) + 1; });
    return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || '';
}

// as: the character you play (the game hub's choice), else your most-played one
function editMatchup(rom, ch, rect, as) {
    if (!cfg || !ch) return;
    closeEditor();
    const box = document.createElement('div');
    box.id = 'ntEdit';
    const r = matchupRecord(rom, ch), cur = matchup(rom, ch);
    // 3.5: the matchup guide's page on this character, above your own note
    const mg = fc.modules.get('matchup-guide');
    const guide = mg ? mg.cardHtml(rom, ch, as || myMain(rom)) : '';
    // 3.16: a trial for this matchup (trials.js): practise it offline in Fightcade's training mode
    const tr = fc.modules.get('trials'), trial = tr && tr.forMatchup ? tr.forMatchup(rom, canon(rom, ch))[0] : null;
    const tres = trial && tr.result ? tr.result(trial.id) : null;
    // 3.16: the same in a window of its own (matchup-window.js), to keep open during matches
    const mw = fc.modules.get('matchup-window');
    const trialHtml = trial ? `<div class="ntTrial">${fc.ui.ic('target')}<div class="tx"><b>${E(T(trial.title))}</b><span>${E(tres && tres.best
        ? T('Best {best} in a row of {goal}', { best: tres.best, goal: trial.goal }) + (tres.passed ? ' · ' + T('cleared') : '')
        : T('Offline, in training mode: the dummy plays {char}', { char: trial.opp }))}</span></div>` +
        fc.ui.btn('Practice', { size: 'sm', icon: 'play', act: 'practice', title: T(trial.hint) }) + '</div>' : '';
    box.innerHTML = fc.ui.popHead({ icon: 'note', title: T('Matchup notes vs {char}', { char: ch }), sub: r.w || r.l ? E(T('Your record: {wl}', { wl: fc.fmt.wl(r) })) : '' }) +
        `<div class="fc-pb">${guide ? `<div class="ntGuide">${guide}</div>${trialHtml}<small class="ntMine">${E(T('Your note'))}</small>` : trialHtml}` +
        `<textarea class="fc-input" maxlength="500" placeholder="${E(T('What works against {char}…', { char: ch }))}">${E(cur ? cur.text : '')}</textarea></div>` +
        fc.ui.popFoot(E(T('Shown when you face {char}', { char: ch })),
            (mw ? fc.ui.btn('Pop out', { size: 'sm', kind: 'sec', icon: 'expand', act: 'popout', title: T('Keep this in its own window next to the game, even during matches') }) : '') +
            fc.ui.btn('Save', { size: 'sm', act: 'save' }));
    const save = () => { setMatchup(rom, ch, box.querySelector('textarea').value); closeEditor(); };
    box.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && (e.ctrlKey || !e.shiftKey) && e.target.tagName === 'TEXTAREA') { e.preventDefault(); save(); }
    }, true);
    box.addEventListener('click', (e) => {
        e.stopPropagation();
        const src = e.target.closest('.fc-mu-src');
        if (src) { e.preventDefault(); try { window.open(src.href, '_blank'); } catch (er) { /* ignore */ } return; }
        if (e.target.closest('[data-act="save"]')) save();
        if (e.target.closest('[data-act="practice"]') && trial) { closeEditor(); tr.start(trial.id, rom); }
        if (e.target.closest('[data-act="popout"]') && mw) {
            // (what you typed here isn't lost: it's saved first, and the window shows it)
            const t = box.querySelector('textarea').value;
            if (t.trim() !== (cur ? cur.text : '')) setMatchup(rom, ch, t);
            closeEditor(); mw.open(rom, ch, as || myMain(rom));
        }
    });
    const w = guide ? 400 : 320;
    const at = rect || { left: window.innerWidth / 2 - w / 2, right: window.innerWidth / 2 - w / 2, top: window.innerHeight / 5, bottom: window.innerHeight / 5, width: 0, height: 0 };
    const me = editor = fc.ui.popover(at, box, { cls: 'ntPop fc-pop-card' + (guide ? ' ntPop-guide' : ''), width: w, onClose: () => { if (editor === me) editor = null; } });
    box.querySelector('textarea').focus();
}

// the emulator shows who they picked: your record and your note, once per set and character
const muShown = new Set();
function onCharacter(ev) {
    if (!cfg || !ev || !ev.char) return;
    const k = ev.quark + '|' + ev.char;
    if (muShown.has(k)) return;
    muShown.add(k);
    const r = matchupRecord(ev.rom, ev.char), note = matchup(ev.rom, ev.char);
    if (!note && r.n < 3) return;
    if (!cfg.matchupToast) return;                  // 2.13: off by default (the VS screen shows "last time")
    fc.ui.toast(T('vs {char}', { char: ev.char }) + (r.w || r.l ? ' · ' + fc.fmt.wl(r) : ''), {
        icon: 'sword', ms: 12000,
        sub: note ? '“' + note.text + '”' : T('No matchup note yet'),
        actions: [{ label: note ? T('Edit note') : T('Add a note'), kind: 'sec', fn: () => editMatchup(ev.rom, ev.char) }]
    });
}

// [data-mu="rom|Character"] anywhere (Analytics, the challenge card) opens the editor
function onMuClick(e) {
    const el = e.target.closest && e.target.closest('[data-mu]');
    if (!el) return;
    e.stopPropagation();
    e.preventDefault();
    const v = el.getAttribute('data-mu'), i = v.indexOf('|');
    editMatchup(v.slice(0, i), v.slice(i + 1), el.getBoundingClientRect());
}

/* --------------------------------------------------------------------- mains */

const MAINS_MAX = 3;
const guide = () => (fc.modules ? fc.modules.get('matchup-guide') : null);
// one key per game: the guide's (all of 3rd Strike's roms are one game), else the rom itself
function gameKey(rom) {
    const g = guide(), x = g && g.gameOf ? g.gameOf(rom) : null;
    return x ? x.id : String(rom || '').toLowerCase();
}
// the guide's spelling of a character ("Remya" -> "Remy"), else the emulator's
function canon(rom, ch) {
    const g = guide(), e = g && g.find ? g.find(rom, ch) : null;
    return e ? e.name : String(ch || '').trim();
}

// the characters someone picked in your sets with them, in one game, most-picked first. A pick
// under a fifth of those sets is a pocket character, not a main. -> { chars, n: {char: sets}, total }
// (field: 'myChar' for your own)
function mainsFrom(sets, gk, keyOf, canonOf, field) {
    const f = field || 'oppChar';
    const n = {};
    let total = 0;
    (sets || []).forEach(s => {
        if (!s || !s[f] || !s.rom || keyOf(s.rom) !== gk) return;
        const c = canonOf(s.rom, s[f]);
        if (!c) return;
        n[c] = (n[c] || 0) + 1;
        total++;
    });
    const chars = Object.keys(n).filter(c => n[c] * 5 >= total).sort((a, b) => n[b] - n[a] || a.localeCompare(b)).slice(0, MAINS_MAX);
    return { chars, n, total };
}

// -> { rom, chars, auto, n, total } or null; rom = the game on screen when not given
function mains(name, rom) {
    rom = rom || (fc.app ? fc.app.activeGameId() : '');
    if (!rom || !cfg || !name) return null;
    const gk = gameKey(rom), pr = fc.modules ? fc.modules.get('presence') : null;
    if (fc.app.isMe(name)) {
        const mine = pr && pr.myMainsSet ? pr.myMainsSet()[gk] : null;
        if (mine && mine.length) return { rom, chars: mine.slice(0, MAINS_MAX), auto: false, own: true };
        if (cfg.autoMains === false) return null;
        const m = mainsFrom(fc.history.all(), gk, gameKey, canon, 'myChar');
        return m.chars.length ? Object.assign({ rom, auto: true, own: true }, m) : null;
    }
    const p = cfg.people[key(name)];
    const tagged = p && p.mains && p.mains[gk];
    if (tagged && tagged.length) return { rom, chars: tagged.slice(0, MAINS_MAX), auto: false };
    const shared = pr && pr.mainsOf ? pr.mainsOf(name)[gk] : null;
    if (shared && shared.length) return { rom, chars: shared.slice(0, MAINS_MAX).map(c => canon(rom, c)), auto: false, shared: true };
    if (cfg.autoMains === false) return null;
    const m = mainsFrom(fc.history.vs(name), gk, gameKey, canon);
    return m.chars.length ? Object.assign({ rom, auto: true }, m) : null;
}

// your most-played characters in each game you've played 5+ sets of (what you share without picking)
function myAutoMains() {
    if (!cfg || cfg.autoMains === false) return {};
    const per = {};
    fc.history.all().forEach(s => { if (s && s.rom && s.myChar) { const gk = gameKey(s.rom); per[gk] = per[gk] || []; per[gk].push(s); } });
    const out = {};
    Object.keys(per).filter(gk => per[gk].length >= 5).sort((a, b) => per[b].length - per[a].length).slice(0, 8).forEach(gk => {
        const m = mainsFrom(per[gk], gk, gameKey, canon, 'myChar');
        if (m.chars.length) out[gk] = m.chars;
    });
    return out;
}
const gameName = (rom) => { const g = guide(), x = g && g.gameOf ? g.gameOf(rom) : null; return x ? x.name : ''; };

function setMains(name, rom, chars) {
    if (!name || !rom || !cfg) return;
    const cur = (cfg.people[key(name)] || {}).mains || {};
    set(name, { mains: Object.assign({}, cur, { [gameKey(rom)]: (chars || []).slice(0, MAINS_MAX) }) });
}

// the characters the editor offers: the guide's list, else everyone picked in this game in your history
function pickable(rom) {
    const g = guide(), list = g && g.charsOf ? g.charsOf(rom) : [];
    if (list.length) return list;
    const gk = gameKey(rom), seen = new Set();
    fc.history.all().forEach(s => { if (s.rom && gameKey(s.rom) === gk) [s.myChar, s.oppChar].forEach(c => { if (c) seen.add(canon(s.rom, c)); }); });
    return [...seen].sort();
}

const faceOf = (rom, ch, size) => { const g = guide(); return g && g.faceHtml ? g.faceHtml(rom, ch, size) : ''; };
function mainsChips(m) {
    return m.chars.map(c => {
        const title = m.own ? (m.auto ? T('{char}: picked in {n} of your {total} sets', { char: c, n: m.n[c], total: m.total }) : T('{char}: your main', { char: c }))
            : m.auto ? T('{char}: picked in {n} of your {total} sets with them', { char: c, n: m.n[c], total: m.total })
            : m.shared ? T('{char}: their main (from their profile)', { char: c }) : T('{char}: their main (you tagged it)', { char: c });
        return `<span class="ntMain${m.auto ? ' auto' : ''}" title="${E(title)}">${faceOf(m.rom, c, 18)}${E(c)}</span>`;
    }).join('');
}

/* ------------------------------------------------------------------- display */

const tagChip = (t, extra, title) => `<span class="ntChip${t.id === RQ ? ' rq' : ''}${extra || ''}" data-tag="${E(t.id)}" style="--c:${E(t.color)}"${title ? ` title="${E(title)}"` : ''}>${E(t.label)}</span>`;

// tag chips + the note, for cards
function chips(name, opts) {
    const p = get(name);
    const o = opts || {};
    const mn = o.mains === false || (cfg && cfg.showMains === false) ? null : mains(name, o.rom);
    if (!p.tags.length && !p.note && !mn) return o.empty || '';
    const why = p.tags.some(t => t.id === RQ) ? rqWhy(p.rq) : '';
    // (their mains first: who they play, then what you noted)
    return `<div class="ntChips">${mn ? mainsChips(mn) : ''}${p.tags.map(t => tagChip(t, '', t.id === RQ && why ? why + '. ' + T('Could also be disconnects.') : '')).join('')}</div>` +
        (why && !o.noWhy ? `<div class="ntWhy">${fc.ui.ic('warn')}<span>${E(why)}</span></div>` : '') +
        (p.note && !o.noNote ? `<div class="ntNote">“${E(p.note)}”</div>` : '');
}

// up to two coloured dots (member list)
function dots(name) {
    const p = get(name);
    if (!p.tags.length && !p.note) return '';
    // (Ragequitter first: it's the heads-up)
    const tags = p.tags.slice().sort((a, b) => (b.id === RQ) - (a.id === RQ));
    const ds = tags.slice(0, 2).map(t => `<i style="background:${E(t.color)}"></i>`).join('') || '<i class="n"></i>';
    const why = p.tags.some(t => t.id === RQ) ? rqWhy(p.rq) : '';
    return `<span class="ntDots" title="${E(tags.map(t => t.label).concat(why ? [why] : [], p.note ? ['“' + p.note + '”'] : []).join(' · '))}">${ds}</span>`;
}

/* -------------------------------------------------------------------- editor */

let editor = null;
function closeEditor() { if (editor) editor.close(); }

function edit(name, rect) {
    if (!name || !cfg) return;
    closeEditor();
    const box = document.createElement('div');
    box.id = 'ntEdit';
    const rom = fc.app.activeGameId();
    const roster = rom && !fc.app.isMe(name) ? pickable(rom) : [];
    const mainsPick = () => {
        if (!roster.length) return '';
        const m = mains(name, rom), mine = m && !m.auto ? m.chars : [], sug = m && m.auto ? m.chars : [];
        const g = guide(), game = g && g.gameOf ? g.gameOf(rom) : null;
        return `<span class="ntMine">${E(T('Their mains'))}${game ? ' · ' + E(game.name) : ''}</span><div class="ntPick">${roster.map(c =>
            `<button type="button" data-main="${E(c)}" class="${mine.includes(c) ? 'on' : sug.includes(c) ? 'sug' : ''}" title="${E(c)}">${faceOf(rom, c, 30)}</button>`).join('')}</div>`;
    };
    const draw = () => {
        const p = get(name);
        const on = new Set(p.tags.map(t => t.id));
        box.innerHTML = fc.ui.popHead({ icon: 'note', title: T('Notes on {name}', { name }) }) +
            `<div class="fc-pb"><div class="tags">${cfg.tags.map(t => tagChip(t, ' pick' + (on.has(t.id) ? ' on' : ''))).join('')}</div>${mainsPick()}
            <textarea class="fc-input" maxlength="500" placeholder="${E(T('Anything to remember about {name}…', { name }))}">${E(p.note)}</textarea></div>` +
            fc.ui.popFoot(E(T('Only you can see this')), fc.ui.btn('Save', { size: 'sm', act: 'save' }));
    };
    draw();
    const save = () => { set(name, { note: box.querySelector('textarea').value.trim() }); closeEditor(); };
    box.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && (e.ctrlKey || !e.shiftKey) && e.target.tagName === 'TEXTAREA') { e.preventDefault(); save(); }
    }, true);
    box.addEventListener('click', (e) => {
        e.stopPropagation();
        const mb = e.target.closest('[data-main]');
        if (mb) {
            const note = box.querySelector('textarea').value;
            const m = mains(name, rom), cur = m && !m.auto ? m.chars.slice() : [], c = mb.dataset.main;
            // a 4th pick pushes the oldest one out
            const next = cur.includes(c) ? cur.filter(x => x !== c) : cur.concat(c).slice(-MAINS_MAX);
            setMains(name, rom, next);
            draw();
            box.querySelector('textarea').value = note;
            return;
        }
        const t = e.target.closest('[data-tag]');
        if (t) {
            const note = box.querySelector('textarea').value;
            toggleTag(name, t.dataset.tag);
            draw();
            box.querySelector('textarea').value = note;
            return;
        }
        if (e.target.closest('[data-act="save"]')) save();
    });
    const r = rect || { left: window.innerWidth / 2 - 160, right: window.innerWidth / 2 - 160, top: window.innerHeight / 3, bottom: window.innerHeight / 3, width: 0, height: 0 };
    const me = editor = fc.ui.popover(r, box, { cls: 'ntPop fc-pop-card', width: 320, onClose: () => { if (editor === me) editor = null; } });
    box.querySelector('textarea').focus();
}

/* ------------------------------------------------------------------ settings */

// the tag list: colour + name per tag, + Add
function renderTags(el) {
    const n = Object.keys(cfg.people).length;
    el.innerHTML = `<div class="fc-set-title">${E(T('Player notes & tags'))} <small>${E(T.plural(n, '{n} player noted', '{n} players noted'))} · ${E(T('only on your PC'))} · /note name</small></div>
        <div class="ntTagList">${cfg.tags.map((t, i) => `<div class="fc-field ntTagRow" data-i="${i}">
            <input type="color" class="fc-input fc-color" value="${E(t.color)}" data-f="color">
            <input type="text" class="fc-input" value="${E(t.label)}" data-f="label" maxlength="24">
            <span class="fc-grow"></span>${fc.ui.btn('', { kind: 'ghost', size: 'sm', icon: 'trash', title: 'Remove tag', attrs: `data-del="${i}"` })}</div>`).join('')}</div>
        <div class="ntAddRow">${fc.ui.btn('Add a tag', { kind: 'sec', size: 'sm', icon: 'plus', act: 'addtag' })}</div>`;
}

function wireTags(el) {
    renderTags(el);
    el.addEventListener('change', (e) => {
        const row = e.target.closest('.ntTagRow');
        const t = row && cfg.tags[+row.dataset.i];
        if (!t) return;
        if (e.target.dataset.f === 'label') t.label = e.target.value.trim() || t.label;
        else if (e.target.dataset.f === 'color') t.color = e.target.value;
        changed();
    });
    el.addEventListener('click', (e) => {
        const del = e.target.closest('[data-del]');
        if (del) {
            const t = cfg.tags[+del.dataset.del];
            if (!t) return;
            cfg.tags.splice(+del.dataset.del, 1);
            Object.keys(cfg.people).forEach(k => { const p = cfg.people[k]; p.tags = (p.tags || []).filter(id => id !== t.id); });
            changed();
        } else if (e.target.closest('[data-act="addtag"]')) {
            cfg.tags.push({ id: 't' + Date.now().toString(36), label: 'New tag', color: '#5865f2' });
            changed();
        }
    });
}

const CSS = `
.ntChips { display: flex; flex-wrap: wrap; margin: 2px -2px; }
.ntChip { display: inline-flex; align-items: center; height: 20px; margin: 2px; padding: 0 8px 0 6px; border-radius: 10px;
    font: 600 var(--fc-fs-sm)/1 var(--fc-font); color: var(--fc-text); background: var(--fc-tint-3);
    box-shadow: inset 0 0 0 1px var(--fc-tint-2); white-space: nowrap; }
.ntMain { display: inline-flex; align-items: center; height: 22px; margin: 1px 2px; padding: 0 8px 0 2px; border-radius: 11px;
    font: 600 var(--fc-fs-sm)/1 var(--fc-font); color: var(--fc-text); background: var(--fc-tint-3); box-shadow: inset 0 0 0 1px var(--fc-tint-2); white-space: nowrap; }
.ntMain .fc-mu-face { margin-right: 5px; border-radius: 50%; }
.ntMain.auto { background: transparent; color: var(--fc-muted); box-shadow: inset 0 0 0 1px var(--fc-tint-3); }
#ntEdit .ntPick { display: grid; grid-template-columns: repeat(auto-fill, 32px); grid-gap: 4px; margin: 0 0 10px; }
#ntEdit .ntPick button { display: block; width: 32px; height: 32px; padding: 1px; border: 0; border-radius: 9px; background: none; cursor: pointer; opacity: .55;
    transition: opacity var(--fc-fast), box-shadow var(--fc-fast); }
#ntEdit .ntPick button:hover, html.fc-keys #ntEdit .ntPick button:focus { opacity: .9; }
#ntEdit .ntPick button.sug { opacity: .85; box-shadow: inset 0 0 0 1.5px var(--fc-tint-4); }
#ntEdit .ntPick button.on { opacity: 1; box-shadow: 0 0 0 2px var(--fc-accent); }
.ntChip::before { content: ''; width: 8px; height: 8px; margin-right: 5px; border-radius: 50%; background: var(--c); flex: none; }
.ntNote { margin-top: 4px; font-size: var(--fc-fs-ui); line-height: 1.35; font-style: italic; color: var(--fc-text); opacity: .9;
    overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.ntDots { display: inline-flex; align-items: center; margin-left: 5px; vertical-align: middle; }
.ntDots i { width: 7px; height: 7px; margin-right: 2px; border-radius: 50%; display: inline-block; }
.ntDots i.n { background: transparent; box-shadow: inset 0 0 0 1.5px var(--fc-muted); }
#ntEdit .tags { display: flex; flex-wrap: wrap; margin: 0 -2px 8px; }
#ntEdit .ntChip.pick { cursor: pointer; opacity: .55; transition: opacity var(--fc-fast), box-shadow var(--fc-fast); }
#ntEdit .ntChip.pick:hover { opacity: .85; }
#ntEdit .ntChip.pick.on { opacity: 1; box-shadow: inset 0 0 0 1.5px var(--c); }
#ntEdit textarea { width: 100%; height: 80px; padding: 8px 10px; resize: none; line-height: 1.4; }
#ntEdit .ntGuide { max-height: 46vh; overflow-y: auto; margin: 0 -4px 10px; padding: 10px 12px; border-radius: var(--fc-r3); background: var(--fc-s1, rgba(0,0,0,.2)); }
#ntEdit .ntMine { display: block; margin-bottom: 4px; color: var(--fc-muted); font-size: var(--fc-fs-xs); font-weight: 700; text-transform: uppercase; letter-spacing: .02em; }
#ntEdit .ntGuide + .ntMine + textarea, #ntEdit .ntTrial + .ntMine + textarea { height: 64px; }
/* 3.16: the matchup's trial */
#ntEdit .ntTrial { display: flex; align-items: center; margin: 0 -4px 10px; padding: 8px 10px; border-radius: var(--fc-r3);
    background: var(--fc-accent-soft); box-shadow: inset 3px 0 0 var(--fc-accent); }
#ntEdit .ntTrial > .fc-ic { flex: none; width: 18px; height: 18px; margin-right: 10px; color: var(--fc-accent); }
#ntEdit .ntTrial .tx { flex: 1; min-width: 0; }
#ntEdit .ntTrial b { display: block; color: var(--fc-head); font-size: var(--fc-fs-ui); }
#ntEdit .ntTrial span { display: block; color: var(--fc-muted); font-size: var(--fc-fs-xs); }
#ntEdit .ntTrial .fc-btn { flex: none; margin-left: 10px; }
#ntEdit .f { display: flex; align-items: center; justify-content: space-between; margin-top: 8px; font-size: var(--fc-fs-sm); }
.ntTagRow .fc-input[type="text"] { width: 180px; margin-left: 8px; height: 30px; }
.ntTagRow .fc-color { height: 30px; }
.ntAddRow { margin-top: 10px; }
.ntChip.rq { background: rgba(255,106,43,.16); color: #ffb08a; box-shadow: inset 0 0 0 1px rgba(255,106,43,.35); }
.ntWhy { display: flex; align-items: flex-start; margin-top: 3px; color: #ffb08a; font: var(--fc-fs-sm)/1.35 var(--fc-font); }
.ntWhy .fc-ic { flex: none; margin: 1px 5px 0 0; }
`;

/* -------------------------------------------------------------------- module */

function start(f) {
    fc = f;
    store = fc.config('notes', { people: {}, tags: DEFAULT_TAGS.map(t => Object.assign({}, t)), matchups: {}, matchupToast: false, autoRq: true, showMains: true, autoMains: true });
    cfg = store.data;
    if (!cfg.people || typeof cfg.people !== 'object') cfg.people = {};
    if (!Array.isArray(cfg.tags) || !cfg.tags.length) cfg.tags = DEFAULT_TAGS.map(t => Object.assign({}, t));
    if (!cfg.matchups || typeof cfg.matchups !== 'object') cfg.matchups = {};
    // 3.8.1: the Ragequitter tag joins your tags once (deleted after that, it stays deleted)
    if (!cfg.rqTag) { if (!cfg.tags.some(t => t.id === RQ)) cfg.tags.push(Object.assign({}, DEFAULT_TAGS.find(t => t.id === RQ))); cfg.rqTag = true; store.save(); }
    fc.on('match:character', onCharacter);
    if (typeof document !== 'undefined') {
        document.addEventListener('click', onMuClick, true);
        fc.own(() => document.removeEventListener('click', onMuClick, true));
    }
    window.__fcNotesLoaded = true;
    fc.ui.style('ntStyle', CSS);
    fc.own(() => { fc.ui.style('ntStyle', null); closeEditor(); window.__fcNotesLoaded = false; });

    fc.cmd('note', 'Notes & tags on a player', (arg, ctx) => { if (arg) edit(arg.split(/\s+/)[0], ctx.input ? ctx.input.getBoundingClientRect() : null); }, { args: '<name>' });
    fc.cmd('notes', 'Notes & tags on a player', (arg, ctx) => { if (arg) edit(arg.split(/\s+/)[0], ctx.input ? ctx.input.getBoundingClientRect() : null); }, { args: '<name>' });

    fc.settings.block({ id: 'notes', section: 'members', order: 30, render: wireTags, refresh: renderTags });
    fc.settings.block({ id: 'notes-rq', section: 'members', title: 'Ragequitters', hint: '— a heads-up, not a block', store, order: 31,
        fields: [{ key: 'autoRq', type: 'switch', label: 'Tag ragequitters for me',
            hint: 'The Ragequitter tag goes on players who often leave ranked sets unfinished (their recent sets, or two with you while behind), and off again when they stop. Take it off a player and it stays off' }] });
    fc.settings.block({ id: 'notes-mains', section: 'members', title: 'Players’ mains', hint: '— character faces next to their tags', store, order: 32,
        fields: [{ key: 'showMains', type: 'switch', label: 'Show players’ mains', hint: 'On scout cards, challenge cards and hover cards, for the game you’re in. Tag them in Notes & tags' },
            { key: 'autoMains', type: 'switch', label: 'Fill them in from my sets', show: (d) => d.showMains !== false,
                hint: 'Until you tag someone’s mains, the characters they picked in your sets with them (from the emulator)' }] });
    fc.settings.block({ id: 'notes-matchups', section: 'match', title: 'Matchup notes', hint: '— your notes per character', store, order: 40,
        fields: [{ key: 'matchupToast', type: 'switch', label: 'Pop-up when your opponent picks a character', hint: 'Your record and note against that character, during the match' }] });
    fc.log('ready,', Object.keys(cfg.people).length, 'players noted');
    return api;
}

const api = {
    get, has, set, toggleTag, chips, dots, edit, quitEvidence, rqWhy, mains, setMains, myAutoMains, gameKey, gameName, pickable,
    faceHtml: (rom, ch, size) => faceOf(rom, ch, size),
    isRagequitter: (name) => get(name).tags.some(t => t.id === RQ),
    matchup, setMatchup, matchupRecord, editMatchup, myMain, canon, _onCharacter: (ev) => onCharacter(ev),
    tags: () => (cfg ? cfg.tags : DEFAULT_TAGS),
    get _config() { return cfg; }
};

module.exports = { id: 'notes', name: 'Player notes & tags', start, rqVerdict, mainsFrom };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
