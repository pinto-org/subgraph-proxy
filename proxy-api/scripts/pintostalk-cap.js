const assert = require('node:assert/strict');
const { id, parseUnits, ZeroHash, zeroPadValue } = require('ethers');

const diamond = '0xd1a0d188e861ed9d15773a2f3574a2e94134ba8f';
const token = '0xb170000aeefa790fa61d6e837d1035906839a3c8';
const transfer = id('Transfer(address,address,uint256)');
const incentiveTopic = id('Incentivization(address,uint256)');
const credit = id('InternalBalanceChanged(address,address,int256)');
const hex = (n) => '0x' + n.toString(16);

// Match the release validator in pinto-org/subgraphs scripts/check-pintostalk-history.mjs.
const indexedDiamond = zeroPadValue(diamond, 32),
  indexedPinto = zeroPadValue(token, 32);
const word = (s) => typeof s === 'string' && /^0x[0-9a-f]{64}$/.test(s);
const account = (s) => typeof s === 'string' && /^0x0{24}[0-9a-f]{40}$/.test(s);
const quantity = (s) => typeof s === 'string' && /^0x(?:0|[1-9a-f][0-9a-f]*)$/.test(s);

// The incentive fixes market cap before any later transfers, even within
// the same transaction. Count all supply changes against both archive reads.
function balanceAtIncentive(logs, height, prior, end, incentive) {
  assert.ok(Array.isArray(logs) && logs.length, 'Missing Sunrise logs');
  let net = 0n;
  let after = 0n;
  let priced = false;
  const mints = new Map();
  const credits = new Map();
  const transactions = new Set();
  let lastLog = -1n;
  let lastTx = -1n;
  let hash;
  for (const log of logs) {
    assert.ok(
      log.removed === false &&
        log.blockNumber === height &&
        word(log.blockHash) &&
        log.blockHash !== ZeroHash &&
        log.blockHash === logs[0].blockHash &&
        word(log.transactionHash) &&
        log.transactionHash !== ZeroHash &&
        quantity(log.logIndex) &&
        quantity(log.transactionIndex) &&
        Array.isArray(log.topics) &&
        word(log.data),
      'Malformed or inconsistent Sunrise log'
    );
    const index = BigInt(log.logIndex);
    const tx = BigInt(log.transactionIndex);
    assert.ok(index > lastLog && tx >= lastTx, 'Unordered Sunrise logs');
    if (tx !== lastTx) {
      assert.ok(!transactions.has(log.transactionHash), 'Repeated Sunrise transaction');
      hash = log.transactionHash;
      transactions.add(hash);
      mints.clear();
      credits.clear();
    }
    assert.equal(log.transactionHash, hash, 'Inconsistent Sunrise transaction');
    lastLog = index;
    lastTx = tx;

    const [topic, from, to] = log.topics;
    const amount = BigInt(log.data);
    if (log.address === diamond && topic === credit) {
      // Internal rewards first mint to the diamond, then credit the beneficiary.
      assert.ok(log.topics.length === 3 && account(from) && account(to), 'Malformed internal credit');
      if (to === indexedPinto && BigInt.asIntN(256, amount) === incentive) {
        // Only mints already observed in this transaction can fund this credit.
        credits.set(from, (credits.get(from) ?? 0) + (mints.get(indexedDiamond) ?? 0));
      }
    } else if (log.address === diamond) {
      assert.ok(
        !priced &&
          topic === incentiveTopic &&
          log.topics.length === 2 &&
          account(from) &&
          from !== ZeroHash &&
          amount === incentive,
        'Wrong or duplicate Incentivization'
      );
      assert.equal((mints.get(from) ?? 0) + (credits.get(from) ?? 0), 1, 'Expected one matching incentive mint');
      priced = true;
    } else {
      assert.ok(
        log.address === token &&
          topic === transfer &&
          log.topics.length === 3 &&
          account(from) &&
          account(to) &&
          !(from === ZeroHash && to === ZeroHash),
        'Invalid PINTO transfer'
      );
      if (from === ZeroHash && amount === incentive) mints.set(to, (mints.get(to) ?? 0) + 1);
      const change = from === ZeroHash ? amount : to === ZeroHash ? -amount : 0n;
      net += change;
      assert.ok(prior + net >= 0n, 'Negative PINTO supply');
      if (priced) after += change;
    }
  }
  assert.ok(priced, 'Missing Incentivization');
  assert.equal(prior + net, end, 'Sunrise logs disagree with Base supply');
  return end - after;
}

// The mapping records the cap during Incentivization. A subsequent fee burn
// can change totalSupply even within the same transaction (Season 18395).
async function supplyAtIncentive(rpc, height, before, after, amount) {
  const block = hex(height);
  const logs = await rpc('eth_getLogs', [
    { address: [diamond, token], fromBlock: block, toBlock: block, topics: [[transfer, incentiveTopic, credit]] }
  ]);
  const priced = balanceAtIncentive(logs, block, before, after, amount);
  for (const [n, expected] of [
    [height - 1, before],
    [height, after]
  ]) {
    const result = await rpc('eth_call', [{ to: token, data: '0x18160ddd' }, hex(n)]);
    assert.ok(word(result), 'Missing Base supply');
    assert.equal(BigInt(result), expected, 'Base supply differs');
  }
  return priced;
}

async function checkCap(rpc, row, previousSupply, endSupply) {
  const { price, marketCap, season, sunriseBlock, incentiveBeans } = row;
  const unit = parseUnits(price, 6);
  assert.ok(
    unit > 0n &&
      [previousSupply, endSupply, incentiveBeans].every((n) => typeof n === 'string' && /^[1-9]\d*$/.test(n)),
    'Invalid supply or incentive for Season ' + season
  );
  const before = BigInt(previousSupply),
    after = BigInt(endSupply),
    amount = BigInt(incentiveBeans);
  const cap = parseUnits(marketCap, 12);
  if (before + amount === after && unit * after === cap) return;
  const priced = await supplyAtIncentive(rpc, Number(sunriseBlock), before, after, amount).catch(() => {
    // Do not expose provider credentials in transport errors.
    assert.fail('Could not reconcile the market cap at Season ' + season + ' with Base logs and supply');
  });
  assert.equal(unit * priced, cap, 'Wrong opening market cap at Season ' + season);
}
module.exports = { checkCap };
