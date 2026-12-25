module.exports = async ({ open, out, sleep }) => {
  const A = await open('Alice'), B = await open('Bob');
  await A(`voice._begin('Bob')`); await B(`voice._begin('Alice')`); await sleep(1500);
  out({ asked: await A('return st()') });
  await A(`toasts[0].o.actions[0].fn()`); await sleep(700); out({ aliceJoined: await A('return st()') });
  await B(`toasts[0].o.actions[0].fn()`); await sleep(4500);
  out({ a: await A('return st()'), b: await B('return st()') });
  const [x, y] = await Promise.all([A('return heard(9000)'), B('return heard(9000)')]); out({ aliceHears: x, bobHears: y });
};
