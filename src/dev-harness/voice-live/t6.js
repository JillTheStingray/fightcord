// one side loses the line, the other doesn't notice
module.exports = async ({ open, out, sleep }) => {
  const A = await open('Ann'), B = await open('Ben');
  const id = await A(`return lob.create('Voice','SF3','sfiii3nr1').id`), code = await A(`return lob.code('${id}')`);
  await B(`lob.join(await lob.lookup('${code}'))`); await sleep(500); await A(`await lob.joinVoice('${id}')`); await B(`await lob.joinVoice('${id}')`); await sleep(6000);
  const up = async () => (await Promise.all([A, B].map(X => X(`return pcs.length && pcs[pcs.length-1].connectionState`)))).join();
  out({ up: await up(), pcs: [await A('return pcs.length'), await B('return pcs.length')] });
  for (const [n, X] of [['ann', A], ['ben', B]]) { await X(`pcs[pcs.length-1].close()`); const t0 = Date.now(); let ok = 0; await sleep(1500);
    while (!ok && Date.now() - t0 < 29000) { await sleep(500); if (await up() === 'connected,connected') ok = Date.now() - t0; } out({ closedAt: n, backAfterMs: ok, state: await up() }); }
};
