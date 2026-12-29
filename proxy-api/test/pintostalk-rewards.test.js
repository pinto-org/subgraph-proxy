const { verifyRewardRows } = require('../src/services/pintostalk-rewards');
const { rewardFixture } = require('./fixtures/pintostalk-rewards');

test('reconciles all three checkpoints regardless of row order', () => {
  const data = rewardFixture();
  data.before.reverse();
  data.later.unshift(data.later.pop());
  expect(verifyRewardRows(data)).toBe(true);
});

test('rejects the old publisher deficit even when both early snapshots match each other', () => {
  const data = rewardFixture();
  for (const rows of Object.values(data)) {
    const r = rows.find((x) => x.farmer.id === '0x3c43674dfa916d791614827a50353fe65227b7f3');
    r.publisherExecutions -= 2;
    r.publisherPosAmount = String(Number(r.publisherPosAmount) - 12000000);
  }
  expect(verifyRewardRows(data)).toBe(false);
});

test.each(['before', 'rows', 'later'])('rejects an invalid %s checkpoint', (name) => {
  for (const change of [
    (a) => a.pop(),
    (a) => a.push(a[0]),
    (a) => (a[0] = null),
    (a) => (a[0] = a[1]),
    (a) => (a[0].farmer = null),
    (a) => (a[0].farmer.id = a[1].farmer.id),
    (a) => (a[0].farmer.creationBlock = '22622960'),
    (a) => (a[0].farmer.creationBlock = '75630782'),
    (a) => (a[0].farmer.creationBlock = '24000000'),
    (a) => (a[0].id = a[0].id.replace('-0-', '-<\u0014-')),
    (a) => (a[0].rewardType = 1),
    (a) => (a[0].rewardToken = a[0].farmer.id),
    (a) => (a[0].publisherExecutions = String(a[0].publisherExecutions)),
    (a) => a[0].operatorExecutions++,
    (a) => (a[0].publisherNegAmount = '1'),
    (a) => (a[0].operatorNegAmount = '1'),
    (a) => (a[0].operatorPosAmount = '00'),
    (a) => (a[0].publisherPosAmount = Number(a[0].publisherPosAmount)),
    (a) => {
      a[0].publisherExecutions--;
      a[1].publisherExecutions++;
      a[0].publisherPosAmount = String(Number(a[0].publisherPosAmount) - 1);
      a[1].publisherPosAmount = String(Number(a[1].publisherPosAmount) + 1);
    }
  ]) {
    const data = rewardFixture();
    change(data[name]);
    expect(verifyRewardRows(data)).toBe(false);
  }
});

test('rejects a later tip credited to another operator with totals preserved', () => {
  const data = rewardFixture();
  const [from, to] = data.later.filter((r) => r.operatorExecutions >= 2 && Number(r.operatorPosAmount) >= 6000000);
  from.operatorExecutions--;
  to.operatorExecutions++;
  from.operatorPosAmount = String(Number(from.operatorPosAmount) - 6000000);
  to.operatorPosAmount = String(Number(to.operatorPosAmount) + 6000000);
  expect(verifyRewardRows(data)).toBe(false);
});

test('fails closed on unavailable responses', () => {
  for (const value of [null, undefined, {}, { before: null }, { before: { length: 64 } }])
    expect(verifyRewardRows(value)).toBe(false);
});
