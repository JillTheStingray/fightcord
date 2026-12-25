// Voice for real: hidden windows with the real voice.js / lobbies.js, a local relay and a fake mic.
//   1. copy Fightcade's fc2-electron folder somewhere (without resources/app)
//   2. copy this folder to <copy>/resources/app and put a talk.wav in it (bursts of voice-like sound with silences)
//   3. <copy>/fc2-electron.exe --t-run=t1 --t-src=<folder with voice.js> --t-ws=<path of the ws package>
//      t1 joining + hearing, t3 mute + a broken line, t4 a lobby call (--t-mods=lobbies), t6 a one-sided loss,
//      t5 minimized + the mute key (--t-remote=1 --t-throttle=1). One at a time: they slow each other down.
const { app, BrowserWindow } = require('electron'); const path = require('path');
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith('--t-' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const { Server } = require(arg('ws', 'ws'));
app.setPath('userData', path.join(__dirname, '../../ud-' + process.pid));
const sw = app.commandLine;
sw.appendSwitch('use-fake-device-for-media-stream'); sw.appendSwitch('use-fake-ui-for-media-stream'); sw.appendSwitch('mute-audio');
sw.appendSwitch('use-file-for-fake-audio-capture', path.join(__dirname, 'talk.wav'));
if (arg('throttle','') !== '1') { sw.appendSwitch('disable-renderer-backgrounding'); sw.appendSwitch('disable-background-timer-throttling'); }
const relay = { stored: [], conns: new Set(), drop: null };
const match = (f, ev) => (!f.kinds || f.kinds.includes(ev.kind)) && (!f['#t'] || ev.tags.some(t => t[0] === 't' && f['#t'].includes(t[1]))) && (!f.since || ev.created_at >= f.since) && (!f.authors || f.authors.includes(ev.pubkey));
function serve(cb) {
  const w = new Server({ port: 0, host: '127.0.0.1' }, () => cb(w.address().port));
  w.on('connection', (c) => { c.subs = new Map(); relay.conns.add(c); c.on('close', () => relay.conns.delete(c));
    c.on('message', (m) => { const d = JSON.parse(m);
      if (d[0] === 'EVENT') { const ev = d[1]; if (!(ev.kind >= 20000 && ev.kind < 30000)) relay.stored.push(ev); c.send(JSON.stringify(['OK', ev.id, true, '']));
        relay.conns.forEach(x => x.subs.forEach((fs, id) => { if (fs.some(f => match(f, ev))) x.send(JSON.stringify(['EVENT', id, ev])); })); }
      else if (d[0] === 'REQ') { const [, id, ...fs] = d; c.subs.set(id, fs); fs.forEach(f => relay.stored.filter(e => match(f, e)).slice(-(f.limit || 500)).forEach(e => c.send(JSON.stringify(['EVENT', id, e])))); c.send(JSON.stringify(['EOSE', id])); }
      else if (d[0] === 'CLOSE') c.subs.delete(d[1]); }); });
}
app.on('ready', () => serve(async (port) => {
  const out = (o) => console.log('T ' + JSON.stringify(o));
  setTimeout(() => { out('TIMEOUT'); app.exit(1); }, 75000);
  try {
    const open = async (name) => { const w = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: arg("throttle", "") === "1", enableRemoteModule: arg("remote", "") === "1" } });
      w.webContents.on('console-message', (e, l, m) => { if (l >= 2 && !/Security Warning/.test(m)) out({ [name]: m.slice(0, 300) }); });
      await w.loadFile('page.html', { query: { name, port: String(port), src: arg('src'), mods: arg('mods', 'voice') } });
      await w.webContents.executeJavaScript(`require(${JSON.stringify(path.join(__dirname, 'page.js'))}); 1`); return (js) => w.webContents.executeJavaScript(`(async()=>{${js}})()`); };
    await require(path.join(__dirname, arg('run') + '.js'))({ open, out, relay, sleep: (ms) => new Promise(r => setTimeout(r, ms)) });
  } catch (e) { out('ERR ' + (e.stack || e)); }
  app.exit(0);
}));
