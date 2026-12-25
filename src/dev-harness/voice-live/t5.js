const { globalShortcut, BrowserWindow } = require('electron');
module.exports = async ({ open, out, sleep }) => {
  const A = await open('Alice'), B = await open('Bob');
  globalShortcut.register('CommandOrControl+Shift+M', () => {});
  const rate = `let n=0; const t=setInterval(()=>n++,50); await new Promise(r=>setTimeout(r,3000)); clearInterval(t); return n`;
  BrowserWindow.getAllWindows().forEach(w => { w.showInactive(); w.minimize(); }); await sleep(11000);
  out({ ticks3s_idle: await A(rate), vis: await A('return document.visibilityState') });
  for (const W of [A, B]) await W(`vcfg.join = 'everyone'`);
  await A(`voice._begin('Bob')`); await B(`voice._begin('Alice')`); await sleep(9000);
  await A(`voice._toggleMute()`); await sleep(500);
  out({ ticks3s_inCall: await A(rate), key: globalShortcut.isRegistered('CommandOrControl+Shift+M'), st: await A('return voice._session()') });
  out({ aliceHearsBob: await A('return heard(7000)'), bobGate: (await B('return heard(4000)')).gate });
  await A(`voice._end()`); await B(`voice._end()`); await sleep(11000); out({ keyAfter: globalShortcut.isRegistered('CommandOrControl+Shift+M'), ticks3s_after: await A(rate) });
};
