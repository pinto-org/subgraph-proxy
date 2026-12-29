// Base Pintostalk Fast 1.13.1 at block 74,696,500, CID QmVcRqDBDUY2tEBQMzNhjscGy34UZGW6B9wGF3v3YoBPUp.
// tractorRewards(first: 100, orderBy: id) projected to account (the first 42 ID
// characters), publisher and operator counts, then their positive raw amounts.
// Both negative counters were zero. Keep all 65 rows, including the split ID.
const source = [
  ['0x000000f554789256cc89cb9ec6ec947f42df63d4', 10, 0, 1900000, 0],
  ['0x043a17c853a97f540b95684ce249a1774d8823f5', 78, 0, 14820000, 0],
  ['0x06cd1643bb9ca24d0f96d2b7419188071c4c7a8e', 7, 0, 1330000, 0],
  ['0x1ad90720f34d199ebc5afdd882b00b173925450e', 2, 0, 300000, 0],
  ['0x2d0e2ca6f18e109b172a1b47f5168c015f720195', 74, 0, 14060000, 0],
  ['0x2e701470cbe598fd5dc2d10e8106a8dcdc4c7500', 1, 0, 130000, 0],
  ['0x2f1d7c6b2efbd335981bb8ae9f05ea30ad93092d', 0, 1, 0, 6000000],
  ['0x33027f7ffe145896a2ca0ae7808a0b307a0600c2', 3, 0, 1200000, 0],
  ['0x34a649fde43ce36882091a010aae2805a9fcff0d', 11, 0, 2490000, 0],
  ['0x376d1856049d2c5d66111e0d7e5374f0b2d1995a', 46, 2, 6970000, 200000],
  ['0x38fff44b544a58a57e91b2fcae3f3ff080a29d57', 5, 0, 900000, 0],
  ['0x3c43674dfa916d791614827a50353fe65227b7f3', 10, 0, 800000, 0],
  ['0x3c43674dfa916d791614827a50353fe65227b7f3', 57, 2, 342000000, 12000000],
  ['0x3edbff944935941aa5461c4dab2ad543fba0968c', 36, 0, 7200000, 0],
  ['0x44815c3e2b65e39709e3c9f8540b78874a3b0c3f', 0, 54, 0, 366430212],
  ['0x458d53760c21dcb0b61553b98632cd7071084245', 20, 0, 400000, 0],
  ['0x474fd8f11450af961502fb6b76ff9a78aa787781', 33, 0, 4900000, 0],
  ['0x4e1ed194fafd5dca2198f87f229457fac7b0c027', 12, 0, 2400000, 0],
  ['0x51a62aa0ef3f0425d2d5bc28036dc8b3bdeda7e7', 18, 0, 7380000, 0],
  ['0x5270c860a816290a71494e7cd58e7ad6d12aad9f', 36, 0, 10880000, 0],
  ['0x52761a16f1053fcef0d3cf233522e78f5593cbdd', 27, 0, 2900000, 0],
  ['0x52cdd9e52c1daa1e25b693c24b48996b7c284bc1', 0, 1, 0, 6000000],
  ['0x52d3aba582a24eeb9c1210d83ec312487815f405', 103, 3, 23170000, 1420000],
  ['0x54201e6a63794512a6ccbe9d4397f68b37c18d5d', 39, 0, 5740000, 0],
  ['0x56252722978228d34bff32b33a81d46c8ec4e97c', 0, 1, 0, 270000],
  ['0x59dfec49b7291c64c8bda09635666fd2628cd7d4', 0, 22, 0, 180000000],
  ['0x5b45b0a5c1e3d570282bddfe01b0465c1b332430', 3, 0, 480000, 0],
  ['0x5f4e21fda6e41b4fc91fefd6cff71ce0736f83e0', 23, 0, 4600000, 0],
  ['0x5fa91319e131bd39de83d31f6679d096801af24c', 0, 3, 0, 18000000],
  ['0x6f22c9cd10064f91e6d523e4cb707393df545305', 167, 0, 31730000, 0],
  ['0x777b4d699eb716bc206d8d90a219289b697d501f', 10, 0, 1500000, 0],
  ['0x78306b8d45856d0bec9a14924cc7b5ea80fb49d8', 0, 1, 0, 6000000],
  ['0x7e6393de00d7870127fc5786c5b7040a156e78a0', 51, 0, 10730000, 0],
  ['0x82691b2f5714c021c14ba24a73cdc01fd9796184', 46, 0, 8740000, 0],
  ['0x8ecb6912d43a0e096501deb215fe553db89966de', 12, 0, 2280000, 0],
  ['0x9383e26556018f0e14d8255c5020d58b3f480dac', 39, 0, 7800000, 0],
  ['0x973f09c1759cb4df65a267f1a9b683ffeb94d75a', 0, 44, 0, 299819754],
  ['0x9acc596e15d9ac657c3663eeb9cdc2b55f638a7c', 458, 2, 67090000, 330000],
  ['0x9c695f16975b57f730727f30f399d110cfc71f10', 72, 0, 558651128, 0],
  ['0x9e0cb69ae6a5ad4eb870eb18d051efe642ed7db4', 28, 0, 5600000, 0],
  ['0xa5b0461cc01637d1a700b4e42085f0e7616b7796', 143, 3, 24220000, 380000],
  ['0xa64489f00072316baabba627a41d8e700d188796', 137, 1, 20240000, 500000],
  ['0xaa1023faf6cccd96983a6230087e56e83b575072', 4, 0, 1000000, 0],
  ['0xaad938805e85f3404e3dbd5a501f9e43672037bb', 109, 0, 21800000, 0],
  ['0xab37beadc3142ecab27fc597c995fef4f7bc1b75', 0, 1, 0, 6000000],
  ['0xb009714a5a4963d40ac0625db643e3eb6e755c25', 85, 0, 16150000, 0],
  ['0xbc70dbba6f62d7bef0a058d13302aede6ad4cf65', 0, 1, 0, 6000000],
  ['0xbeef00004af22dec89638e82e42995c07b0e29be', 0, 2148, 0, 380090000],
  ['0xbeef000403479e601d887bcca6df462055cc3582', 0, 34, 0, 11830000],
  ['0xbeef000560a477b342bee1ffca6a2d28ec9edc59', 0, 25, 0, 8430000],
  ['0xbeef000655904bcf9a783da439d85c004bedc6f0', 0, 1, 0, 900000],
  ['0xbeef00069349cee8aee3d97095bd6a0d4b2a9c04', 0, 115, 0, 17690000],
  ['0xbeef01efd4cf2ed1a4f383f2c41c82391df7e14e', 0, 1, 0, 360000],
  ['0xc9b8a4b3a31b2819f79073a0a958c5e002e68429', 31, 0, 8680000, 0],
  ['0xca11bde05977b3631167028862be2a173976ca11', 0, 1, 0, 6401162],
  ['0xd226f6edcc6a3b8d3e4205554fa5eac98f607b93', 48, 0, 6450000, 0],
  ['0xd4b5541b7d82c6284e54910ab6068dc218da1d1c', 60, 0, 12000000, 0],
  ['0xd558b4c2992bba0050bf30e6e614fa75b9afc070', 1, 0, 500000, 0],
  ['0xde3e4d173f754704a763d39e1dcf0a90c37ec7f0', 20, 0, 6600000, 0],
  ['0xdf125f3ff80e17eda0c1c3741b579b8d8a17e0d3', 8, 0, 1520000, 0],
  ['0xe11107bacd8b291135e9a13d234f6e902831dd33', 15, 0, 2850000, 0],
  ['0xe8cb5d786af68cea68f64dbc3031f748b72f0451', 3, 0, 600000, 0],
  ['0xf0209d7aa99a41603e9dcd60c755c53ab9d1be6b', 0, 1, 0, 200000],
  ['0xf95209818d9989fdf1e134e3c70ac5038b668fa2', 203, 0, 40150000, 0],
  ['0xf9d183af486a973b7921ceb5fdc9908d12aab440', 56, 0, 7490000, 0]
];

// Base OperatorReward receipts in block order, with raw PINTO amounts.
// https://github.com/pinto-org/subgraphs/blob/4eee416385a9c125dd18e92ebe8ab793f1bbff61/scripts/pintostalk-reward-evidence.json
const selfTips = [
  [29115470, '0xa64489f00072316baabba627a41d8e700d188796', 500000],
  [29317637, '0x52d3aba582a24eeb9c1210d83ec312487815f405', 900000],
  [31373324, '0x376d1856049d2c5d66111e0d7e5374f0b2d1995a', 100000],
  [31447668, '0x376d1856049d2c5d66111e0d7e5374f0b2d1995a', 100000],
  [36786373, '0xa5b0461cc01637d1a700b4e42085f0e7616b7796', 180000],
  [37208652, '0xa5b0461cc01637d1a700b4e42085f0e7616b7796', 150000],
  [71673201, '0x3c43674dfa916d791614827a50353fe65227b7f3', 6000000],
  [71696065, '0x3c43674dfa916d791614827a50353fe65227b7f3', 6000000]
];
const publisher = '0x3c43674dfa916d791614827a50353fe65227b7f3';
const laterTips = [
  [74727338, '0x44815c3e2b65e39709e3c9f8540b78874a3b0c3f', 6000000],
  [74781359, '0x78306b8d45856d0bec9a14924cc7b5ea80fb49d8', 6000000],
  [74853359, '0x44815c3e2b65e39709e3c9f8540b78874a3b0c3f', 6000000],
  [74907317, '0x78306b8d45856d0bec9a14924cc7b5ea80fb49d8', 6000000],
  [74961289, '0x39f02ca7bec0660a095dd153b6d4d191d5090536', 6000000],
  [75015287, '0x39f02ca7bec0660a095dd153b6d4d191d5090536', 6000000],
  [75069288, '0x39f02ca7bec0660a095dd153b6d4d191d5090536', 6000000],
  [75123288, '0x39f02ca7bec0660a095dd153b6d4d191d5090536', 6000000]
];

// Construction dates here are placeholders for relation/range tests. They do
// not enter the reference balances, which are derived only from the source and receipts.
function rewardFixture() {
  const balances = new Map();
  function account(id, creationBlock = 22622961) {
    if (!balances.has(id)) {
      const rewardToken = '0xb170000aeefa790fa61d6e837d1035906839a3c8';
      balances.set(id, {
        id: id + '-0-' + rewardToken,
        farmer: { id, creationBlock: String(creationBlock) },
        rewardType: 0,
        rewardToken,
        publisherExecutions: 0,
        operatorExecutions: 0,
        publisherPosAmount: 0,
        publisherNegAmount: 0,
        operatorPosAmount: 0,
        operatorNegAmount: 0
      });
    }
    return balances.get(id);
  }
  function snapshot() {
    return [...balances.values()].map((r) => ({
      ...r,
      farmer: { ...r.farmer },
      publisherPosAmount: String(r.publisherPosAmount),
      publisherNegAmount: '0',
      operatorPosAmount: String(r.operatorPosAmount),
      operatorNegAmount: '0'
    }));
  }
  for (const [id, pubs, ops, paid, earned] of source) {
    const row = account(id);
    row.publisherExecutions += pubs;
    row.operatorExecutions += ops;
    row.publisherPosAmount += paid;
    row.operatorPosAmount += earned;
  }
  // The old handler saved only the operator side of each self-tip.
  for (const [, id, amount] of selfTips) {
    account(id).publisherExecutions++;
    account(id).publisherPosAmount += amount;
  }
  const before = snapshot(),
    rows = snapshot();
  for (const [block, operator, amount] of laterTips) {
    const recipient = account(operator, block);
    account(publisher).publisherExecutions++;
    account(publisher).publisherPosAmount += amount;
    recipient.operatorExecutions++;
    recipient.operatorPosAmount += amount;
  }
  return { before, rows, later: snapshot() };
}

// Run node test/fixtures/pintostalk-rewards.js to reproduce the reference digests.
if (require.main === module) {
  for (const [label, rows] of Object.entries(rewardFixture())) {
    const records = rows
      .map((r) => [
        r.farmer.id,
        r.publisherExecutions,
        r.operatorExecutions,
        r.publisherPosAmount,
        r.publisherNegAmount,
        r.operatorPosAmount,
        r.operatorNegAmount
      ])
      .sort();
    console.log(label, require('node:crypto').createHash('sha256').update(JSON.stringify(records)).digest('hex'));
  }
}

module.exports = { rewardFixture };
