// a lobby voice room: three people, talk, volume, rejoin, broken line, no mic
module.exports = async ({ open, out, sleep }) => {
  const W = [await open('Ann'), await open('Ben'), await open('Cid')], [A, B, C] = W;
  const id = await A(`return lob.create('Voice','SF3','sfiii3nr1').id`), code = await A(`return lob.code('${id}')`);
  for (const X of [B, C]) await X(`lob.join(await lob.lookup('${code}'))`);
  await sleep(800); for (const X of W) { await X(`await lob.joinVoice('${id}')`); await sleep(300); }
  await sleep(7000); const peers = `return { peers: lob._voicePeers().map(p => p.state), liveMics: liveMics(), openPcs: pcs.filter(x => x.connectionState !== 'closed').length }`;
  out({ joined: await Promise.all(W.map(X => X(peers))) });
  out({ hear: await Promise.all(W.map(X => X('return heard(4000)'))) });
  await B(`pcs.filter(p=>p.connectionState==='connected')[0].close()`); await C(`lob.leaveVoice(); await lob.joinVoice('${id}')`); await sleep(24000);
  out({ afterBreakAndRejoin: await Promise.all(W.map(X => X(peers))) });
  await A(`lob.leaveVoice()`); await sleep(400); out({ annLeft: await A(peers), ben: await B(peers) });
  await A(`micFail = true; await lob.joinVoice('${id}')`); await sleep(8000); out({ noMic: await A(peers), toasts: await A('return toasts.map(t=>t.t).slice(-1)'), hears: await A('return heard(3500)') });
  await A(`micFail = false; fc.emit('voice:devices', { what: 'plugged' })`); await sleep(800); out({ plugged: await A(peers), benHearsAnn: (await B(`const n = pcs.filter(p=>p.connectionState==='connected').length; return n`)) });
};
