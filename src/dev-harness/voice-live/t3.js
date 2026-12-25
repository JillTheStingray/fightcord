module.exports = async ({ open, out, sleep }) => {
  const A = await open('Alice'), B = await open('Bob');
  for (const W of [A, B]) await W(`vcfg.join = 'everyone'`);
  await A(`voice._begin('Bob')`); await B(`voice._begin('Alice')`); await sleep(4500);
  await A(`voice._toggleMute()`); out({ onlyBobTalks_aliceHears: (await A('return heard(5000)')).heard, bobHearsMutedAlice: (await B('return heard(3000)')).heard });
  await A(`voice._toggleMute()`); await B(`voice._toggleMute()`); out({ onlyAliceTalks_bobHears: (await B('return heard(5000)')).heard }); await B(`voice._toggleMute()`);
  // another mic picked mid-call
  await A(`fc.emit('x'); vcfg.mic=''; const r = voice.rtc; 1`);
  await B(`pcs[pcs.length-1].close()`); const t0 = Date.now(); let back = 0;
  await sleep(3000); while (!back && Date.now() - t0 < 40000) { await sleep(500); if (await A(`return pcs[pcs.length-1].connectionState==='connected'`) && await B(`return pcs[pcs.length-1].connectionState==='connected'`)) back = Date.now() - t0; }
  out({ lineBrokeBackAfterMs: back, a: await A('return st()'), b: await B('return st()') });
  await A(`voice._end('left')`); await sleep(800); out({ after: [await A('return st()'), await B('return st()')] });
};
