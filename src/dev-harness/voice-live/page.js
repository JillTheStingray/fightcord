const q = new URLSearchParams(location.search), name = q.get('name'), path = require('path');
const RealWS = WebSocket; let wsN = 0;
window.WebSocket = function (url) { if (!/nos\.lol/.test(url)) throw new Error('offline'); return new RealWS('ws://127.0.0.1:' + q.get('port')); };
const RealPC = RTCPeerConnection; window.pcs = [];
window.RTCPeerConnection = function () { const pc = new RealPC({ iceServers: [] }); pcs.push(pc); return pc; };
const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.mics = []; window.micDelay = 0; window.micFail = false;
navigator.mediaDevices.getUserMedia = async (c) => { if (window.micFail) throw Object.assign(new Error('nope'), { name: 'NotFoundError' }); if (micDelay) await new Promise(r => setTimeout(r, micDelay)); const s = await gum(c); mics.push(s); return s; };
let ac; const stores = {}, ls = {}, modules = {}; window.toasts = []; window.logs = [];
const log = Object.assign((...a) => logs.push(a.join(' ')), { warn: (...a) => logs.push('WARN ' + a.join(' ')) });
window.fc = { config(id, d) { return stores[id] || (stores[id] = { data: JSON.parse(JSON.stringify(d)), save() {}, saveNow() {} }); }, own() {}, watch(f) { (window.watchers = window.watchers || []).push(f); },
  emit(e, x) { (ls[e] || []).forEach(f => f(x)); }, on(e, f) { (ls[e] = ls[e] || []).push(f); }, settings: { section() {}, block() {}, refresh() {} }, modules: { get: (k) => modules[k] || null },
  t: Object.assign((s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m)), { plural: (n, a, b) => (n === 1 ? a : b).replace('{n}', n), locale: () => 'en-US' }),
  fmt: { esc: String, short: String }, data: { hashColor: () => '#fff', avatarUrl: () => '', artUrl: () => '' }, sound: { tone() {}, duck() {}, notify() { return false; }, ctx() { return ac || (ac = new AudioContext()); } }, log,
  ui: { ic: () => '', icon: () => '', style() {}, setHtml(el, h) { el.innerHTML = h; }, menu() {}, btn: () => '', toast: (t, o) => { const x = { t: t + (o && o.sub ? ' / ' + o.sub : ''), o, closed: false, close() { x.closed = true; } }; toasts.push(x); return x; }, header: { place(a, p) { a.appendChild(p); } } },
  app: { me: () => name, user: (n) => [n, null], status: () => 'on', isMe: (n) => n === name, joinedChannels: () => [], activeChannel: () => null, activeChannelId: () => '', channel: () => null, root: () => null } };
const src = q.get('src');
window.voice = modules.voice = require(path.join(src, 'voice.js'));
stores.voice = { data: { enabled: true, join: 'ask', startMuted: false, gate: 0.08, volume: .9, mic: '', output: '', blocked: [] }, save() {}, saveNow() {} };
voice.start(fc); window.vcfg = stores.voice.data;
if (/lobbies/.test(q.get('mods'))) { window.lob = modules.lobbies = require(path.join(src, 'lobbies.js')); lob.start(fc); window.lcfg = stores.lobbies.data; }
// what really arrives from the other side, and what our mic sends, every 100 ms
window.heard = (ms) => new Promise((res) => { const pc = pcs.filter(p => p.connectionState === 'connected').pop(); if (!pc) return res('no connection');
  const r = pc.getReceivers().find(x => x.track && x.track.kind === 'audio'); const s = new MediaStream([r.track]); const a = new Audio(); a.srcObject = s; a.play();
  const c = fc.sound.ctx(), n = c.createMediaStreamSource(s), an = c.createAnalyser(); an.fftSize = 2048; n.connect(an); const b = new Uint8Array(2048); let line = '', sent = '';
  const t = setInterval(() => { an.getByteTimeDomainData(b); let p = 0; b.forEach(v => { p = Math.max(p, Math.abs(v - 128)); }); line += p > 5 ? '#' : '.'; const sn = pc.getSenders().find(x => x.track && x.track.kind === 'audio'); sent += sn && sn.track.enabled ? 'O' : '-'; }, 100);
  setTimeout(() => { clearInterval(t); n.disconnect(); res({ heard: line, gate: sent }); }, ms); });
window.liveMics = () => mics.filter(s => s.getTracks().some(t => t.readyState === 'live')).length;
window.st = () => { const s = voice._session(), p = document.querySelector('.fcvPill'); return { s, pill: p ? p.innerText.replace(/\s+/g, ' ') : null, liveMics: liveMics(), openPcs: pcs.filter(x => x.connectionState !== 'closed').length, toasts: toasts.filter(t => !t.closed).map(t => t.t) }; };
