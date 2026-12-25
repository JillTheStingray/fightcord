/**
 * Automatic backups (Fightcord 4.2).
 *
 * Once a day, never during a match: every Fightcord setting plus your match, rank and feed history,
 * in one file. The last 7 are kept, in Fightcade's own data folder -- not in Documents, which is often
 * synced online: the file holds your Fightcord ID.
 *
 * Restoring doesn't touch anything while Fightcade runs (what's in memory would be saved right over it):
 * the core puts the files back at the next start, after saving how things were (…-before-restore.json).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const KEEP = 7, KEEP_UNDO = 3;
const NAME = /^fightcord-(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)(-before-restore)?\.json$/;
const HOUR = 3600000;

let fc = null, T = (s) => s, store = null, lastError = '';

const two = (n) => String(n).padStart(2, '0');
function fileName(at, undo) {
    const d = new Date(at);
    return `fightcord-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}${undo ? '-before-restore' : ''}.json`;
}
function parseName(name) {
    const m = NAME.exec(String(name || ''));
    return m ? { name, at: new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(), undo: !!m[7] } : null;
}
// newest first; anything that isn't ours is ignored (and never deleted)
const sorted = (names) => (names || []).map(parseName).filter(Boolean).sort((a, b) => b.at - a.at);
function tooOld(names) {
    const all = sorted(names);
    return all.filter(b => !b.undo).slice(KEEP).concat(all.filter(b => b.undo).slice(KEEP_UNDO)).map(b => b.name);
}
// one a day: due when the newest one is from another day (a clock set back doesn't stop them for good)
function due(names, now) {
    const last = sorted(names).find(b => !b.undo);
    return !last || new Date(last.at).toDateString() !== new Date(now).toDateString();
}

let dirWas;
function dir() {
    if (dirWas !== undefined) return dirWas;
    try { dirWas = path.join(require('electron').remote.app.getPath('userData'), 'fightcord-backups'); }
    catch (e) { dirWas = ''; }                       // the test pages
    return dirWas;
}
function names() { try { return dir() ? fs.readdirSync(dir()) : []; } catch (e) { return []; } }
function list() {
    return sorted(names()).map(b => {
        let size = 0;
        try { size = fs.statSync(path.join(dir(), b.name)).size; } catch (e) { /* just deleted */ }
        return Object.assign(b, { size });
    });
}

// -> a promise: the file's name, or '' when it couldn't be saved (lastError says why)
function make() {
    return new Promise((res) => {
        const fail = (why) => { lastError = String(why || ''); fc.log.warn('backup failed', lastError); res(''); };
        if (!dir()) { fail(T('No folder to save it in.')); return; }
        let text = '';
        try {
            const data = fc.config.exportAll(true);
            if (!Object.keys(data.files).length) { fail(T('Nothing to back up yet.')); return; }
            fs.mkdirSync(dir(), { recursive: true });
            text = JSON.stringify(data);
        } catch (e) { fail(e.message); return; }
        const name = fileName(Date.now());
        fc.files.saveAt(path.join(dir(), name), text, (e) => {
            if (e) { fail(e.message); return; }
            lastError = '';
            tooOld(names()).forEach(n => { try { fs.unlinkSync(path.join(dir(), n)); } catch (e2) { /* next time */ } });
            res(name);
        });
    });
}

function check() {
    if (!store.data.on || !dir() || fc.config.pendingRestore() || !due(names(), Date.now())) return;
    if (fc.app.inMatch(fc.app.me())) return;         // next hour
    make();
}

// data: a backup's contents. Applied by the core at the next start.
function restoreData(data) {
    fc.config.queueRestore(data, dir() ? path.join(dir(), fileName(Date.now(), true)) : '');
}
function restore(name) {
    const b = parseName(name);
    if (!b || !dir()) throw new Error(T('That backup is gone.'));
    restoreData(JSON.parse(fs.readFileSync(path.join(dir(), name), 'utf8')));
}

function start(core) {
    fc = core;
    T = fc.t;
    store = fc.config('backup', { on: true });
    const first = setTimeout(fc.guard(check, 'first backup'), 3 * 60000);
    fc.own(() => clearTimeout(first));
    fc.tick(check, HOUR, { whileHidden: true });
    return api;
}

const api = {
    list, make, restore, restoreData,
    folder: () => dir(),
    get on() { return !!(store && store.data.on); },
    setOn(v) { store.data.on = !!v; store.save(); if (v) check(); },
    get error() { return lastError; },
    _check: () => check(),
    _dir(d) { dirWas = d; }
};

module.exports = { id: 'backup', name: 'Automatic backups', start, fileName, parseName, tooOld, due, KEEP };
Object.keys(api).forEach(k => Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)));
