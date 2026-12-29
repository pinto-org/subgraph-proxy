const { createHash } = require('node:crypto');

const token = '0xb170000aeefa790fa61d6e837d1035906839a3c8';
// Reproduce with node test/fixtures/pintostalk-rewards.js. Both early checkpoints
// include the eight self-tip publisher credits missing from the old graft.
// The last includes eight later transfers and the 65th account (subgraphs #49).
const early = '69c5e4f5cde788c3528b9189ffd1646b48595bbc8bbea572e2dd4d50b40adfa2';
const final = '0e1c497c81c55e27ef21f1af3f57ba043711984afe860bb27249057157a378de';

function verifyRewardRows(data) {
  const farmers = new Map();
  function check(rows, block, count, expected) {
    if (!Array.isArray(rows) || rows.length !== count) return false;
    const seen = new Set();
    const records = [];
    for (const row of rows) {
      const { id, creationBlock } = row?.farmer ?? {};
      if (
        typeof id !== 'string' ||
        !/^0x[0-9a-f]{40}$/.test(id) ||
        seen.has(id) ||
        row.rewardType !== 0 ||
        row.rewardToken !== token ||
        row.id !== id + '-0-' + token
      )
        return false;
      // A clean replay creates the Farmer at or before their first reward.
      if (
        typeof creationBlock !== 'string' ||
        !/^[0-9]{8}$/.test(creationBlock) ||
        Number(creationBlock) < 22622961 ||
        Number(creationBlock) > block ||
        (farmers.has(id) && farmers.get(id) !== creationBlock)
      )
        return false;
      seen.add(id);
      farmers.set(id, creationBlock);
      const counts = [row.publisherExecutions, row.operatorExecutions];
      const amounts = [row.publisherPosAmount, row.publisherNegAmount, row.operatorPosAmount, row.operatorNegAmount];
      if (
        !counts.every((n) => Number.isSafeInteger(n) && n >= 0) ||
        !amounts.every((n) => typeof n === 'string' && /^(0|[1-9]\d*)$/.test(n))
      )
        return false;
      records.push([id, ...counts, ...amounts]);
    }
    // Unique fixed-width addresses sort first. Cover every account and counter,
    // so redistributing a tip cannot pass even when the aggregate is unchanged.
    return createHash('sha256').update(JSON.stringify(records.sort())).digest('hex') === expected;
  }
  return (
    check(data?.before, 74696500, 64, early) &&
    check(data?.rows, 74696501, 64, early) &&
    check(data?.later, 75630781, 65, final)
  );
}

module.exports = { verifyRewardRows };
