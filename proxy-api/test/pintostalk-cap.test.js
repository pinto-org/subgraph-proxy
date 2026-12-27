const { checkCap } = require('../scripts/pintostalk-cap');
const { id, ZeroHash, zeroPadValue, toBeHex } = require('ethers');
const diamond = '0xd1a0d188e861ed9d15773a2f3574a2e94134ba8f';
const token = '0xb170000aeefa790fa61d6e837d1035906839a3c8';
const recipient = zeroPadValue('0x3e111115a82df6190e36adf0d552880663a4dbf1', 32);
const transfer = id('Transfer(address,address,uint256)');
const incentive = id('Incentivization(address,uint256)');
const internal = id('InternalBalanceChanged(address,address,int256)');
const word = (n) => toBeHex(n, 32);
// Project the three relevant events from Base tx 0xf3b1...4e34.
function fixture() {
  const block = '0x483950b';
  const context = {
    blockNumber: block,
    blockHash: '0x2293199264411c890bd16497a8ae3a1b25c7bf5ef2fd36a1474b9e3420e084c7',
    transactionIndex: '0x1d',
    transactionHash: '0xf3b1c56eb0f175fc6c888212399dfcfc3499a7df33bcc624e2f838b48d1d4e34',
    removed: false
  };
  const logs = [
    { ...context, address: token, logIndex: '0x6f', topics: [transfer, ZeroHash, recipient], data: word(1244716) },
    { ...context, address: diamond, logIndex: '0x70', topics: [incentive, recipient], data: word(1244716) },
    { ...context, address: token, logIndex: '0xa2', topics: [transfer, recipient, ZeroHash], data: word(3112) }
  ];
  const rpc = jest.fn(async (method, params) => {
    if (method === 'eth_getLogs') {
      expect(params).toEqual([
        { fromBlock: block, toBlock: block, address: [diamond, token], topics: [[transfer, incentive, internal]] }
      ]);
      return logs;
    }
    expect(method).toBe('eth_call');
    expect(params[0]).toEqual({ to: token, data: '0x18160ddd' });
    return word({ '0x483950a': 10735028345360, '0x483950b': 10735029586964 }[params[1]]);
  });
  const row = {
    season: 18395,
    sunriseBlock: '75732235',
    incentiveBeans: '1244716',
    price: '0.054203',
    marketCap: '581870.808870889428'
  };
  return { logs, row, rpc, check: () => checkCap(rpc, row, '10735028345360', '10735029586964') };
}
test('the market cap uses supply at log 112 before log 162 burns 3112 units', async () => {
  const f = fixture();
  await f.check();
  expect(f.rpc).toHaveBeenCalledTimes(3);
  f.row.marketCap = '581870.808702209692';
  await expect(f.check()).rejects.toThrow(/market cap/);
});
test('internal beneficiary needs a matching credit before the incentive', async () => {
  const { logs, check } = fixture();
  logs[0].topics[2] = zeroPadValue(diamond, 32);
  logs[0].logIndex = '0x6e';
  await expect(check()).rejects.toThrow(/market cap at Season 18395/);
  logs.splice(1, 0, { ...logs[1], logIndex: '0x6f', topics: [internal, recipient, zeroPadValue(token, 32)] });
  await check();
  logs[1].topics[1] = zeroPadValue(token, 32);
  await expect(check()).rejects.toThrow(/market cap at Season 18395/);
});
test.each([
  ['missing burn', (l) => l.pop()],
  ['reordered receipt', (l) => l.reverse()],
  [
    'inconsistent block',
    (l) => {
      l[2].blockHash = word(1);
    }
  ],
  [
    'removed event',
    (l) => {
      l[1].removed = true;
    }
  ],
  [
    'incentive changed',
    (l) => {
      l[1].data = word(1);
    }
  ],
  [
    'mint to another beneficiary',
    (l) => {
      l[0].topics[2] = zeroPadValue(token, 32);
    }
  ],
  [
    'different transaction',
    (l) => {
      l[0].transactionHash = word(1);
    }
  ],
  [
    'different fee',
    (l) => {
      l[2].data = word(3113);
    }
  ]
])('fails closed on %s', async (_, change) => {
  const { logs, check } = fixture();
  change(logs);
  await expect(check()).rejects.toThrow();
});
