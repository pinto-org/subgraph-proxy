// Release checks for the Base upgrades at blocks 69,998,926 and 74,696,501.
// Never substitute a different provider, deployment tag or future explicit version.
const eth = '0x3e111115a82df6190e36adf0d552880663a4dbf1';
const btc = '0x3e11226fe3d85142b734abce6e58918d5828d1b4';
const usd = '0x3e1133ac082716ddc3114bbefeed8b1731ea9cb1';
const metadata =
  '_meta { deployment hasIndexingErrors block { number timestamp } } version(id:"subgraph") { subgraphName versionNumber chain }';
const fields = [
  'publisherExecutions',
  'operatorExecutions',
  'publisherPosAmount',
  'publisherNegAmount',
  'operatorPosAmount',
  'operatorNegAmount'
];
const releases = {
  exchange: {
    autoActivate: true,
    from: 'exchange2/1.3.0',
    to: 'exchange2-release',
    version: '1.3.1',
    cid: 'QmTXQ45wrEkQPjmHJNKRPhbASga3Mp6ziLB7sR8ucoYuUm',
    query: `seasons(first:1,orderBy:season,orderDirection:desc){season timestamp}
      prior:wells(block:{number:72220000},first:100){id reserves}
      cut:wells(block:{number:74696501},first:100){
        id boredWell pumps{id} wellFunction{id} tokenRates
        upgradeHistory(where:{effectiveBlock:"74696501"}){boredWell}
      }
      fees:pintoFeeBurnWellTotals(block:{number:74696501},first:100){id burnCount cumulativeBurned}
      trades(first:1,orderBy:blockNumber,orderDirection:desc){account blockNumber}`,
    valid: verifyExchange
  },
  pintostalk: {
    // The graft parent is missing Season 13974. Reward checks alone cannot
    // authorize a switch. Keep this off until a clean index is reconciled.
    autoActivate: false,
    from: 'pintostalk/1.12.3',
    to: 'pintostalk-release',
    version: '1.13.3',
    cid: 'QmSxHEe9rbJ3iXJrXwFvm23ZFj1TxQXaSaV3cXdwHTQANA',
    query: `seasons(first:1,orderBy:season,orderDirection:desc){season sunriseBlock timestamp:createdAt}
      silo(id:"0xd1a0d188e861ed9d15773a2f3574a2e94134ba8f",block:{number:72220000}){stalk}
      before:tractorRewards(first:100,block:{number:74696500}){id ${fields.join(' ')}}
      rows:tractorRewards(first:100,block:{number:74696501}){id farmer{id creationBlock} ${fields.join(' ')}}
      later:tractorRewards(first:100,block:{number:75630781}){id farmer{id} ${fields.join(' ')}}
      policies:autoConvertWellPolicyRecords(where:{transactionHash:"0xdf9864c812293a967230d3d028852c90c27790adea49e802008f3c9ee5338a79"},orderBy:logIndex){well configVersion}`,
    valid: verifyRewards
  }
};

function candidateUrl(name, type, url) {
  if (type !== 'ormi' || !Object.hasOwn(releases, name) || !url.startsWith('https://api.subgraph.ormilabs.com/'))
    return;
  const { from, to, version } = releases[name];
  const path = '/subgraphs/' + from + '/gn';
  if (!new URL(url).pathname.replace(/\/$/, '').endsWith(path)) return;
  return url.replace(path, '/subgraphs/' + to + '/' + version + '/gn');
}

// getReserves() at 72,220,000. The old index overstated PINTO by the fees burned.
const wells = [
  [eth, ['467244834521', '8392308511981901459'], ['0x613865ad9d67d284a0985a5b7d7574058458e558']],
  [btc, ['432682802945', '29453375'], ['0x708cc27c9ea9f9bad6d9b43261d27730d4904b68']],
  [
    usd,
    ['458615878550', '5676985596'],
    ['0xcce5e2be5a9cabe720c74f9109882efd53b9aa9c', '0x06755615792fb9a6dff4196012302bb2bccd1263']
  ]
];
const implementations = new Set([
  ...wells.flatMap(([, , bores]) => bores),
  '0x62480de09c50e953f0c062b792e323216cf85d24',
  '0xd3b42ec42218619ee6081eca2d81a2dd487216f5',
  '0xf9896dce7de3e9229562544b5b9556c0807c1183'
]);

function verifyExchange({ prior, cut, fees, trades }) {
  if (cut.length >= 100 || cut.some((w) => implementations.has(w.id))) return false;
  if (!/^0x[\da-f]{40}$/.test(trades[0].account) || !(Number(trades[0].blockNumber) >= 74696501)) return false;
  return wells.every(([id, reserves, bores]) => {
    const well = cut.find((w) => w.id === id);
    const fee = fees.find((w) => w.id === id);
    const pump =
      id === usd ? '0x17a6ae8b6c25be3f3b602806e9b4b462a411ddb9' : '0xba51aaaa66dab6c236b356ad713f759c206dcb93';
    const fn = id === usd ? '0xdea2f49b2db14c1bc30685529ff09251ef342397' : '0xba510c289fd067ebba41335afa11f0591940d6fe';
    return (
      prior.find((w) => w.id === id).reserves.join() === reserves.join() &&
      fee.burnCount > 0 &&
      BigInt(fee.cumulativeBurned) > 0n &&
      well.pumps.length === 1 &&
      well.pumps[0].id === pump &&
      well.wellFunction.id === fn &&
      well.boredWell === bores.at(-1) &&
      well.upgradeHistory.length === bores.length &&
      bores.every((b) => well.upgradeHistory.some((h) => h.boredWell === b)) &&
      (id !== usd ||
        (well.tokenRates.length === 2 && well.tokenRates.every((n) => Number(n) > 0.0001 && Number(n) < 10000)))
    );
  });
}

function verifyRewards({ before, rows, later, policies, seasons, silo, _meta }) {
  const season = seasons[0];
  if (
    !(Number(season.sunriseBlock) >= 74796359 && Number(season.sunriseBlock) <= _meta.block.number) ||
    silo.stalk !== '411707229116370366962213'
  )
    return false;
  if (
    policies.length !== 5 ||
    ![usd, eth, btc, usd, btc].every(
      (id, i) => policies[i].well === id && policies[i].configVersion === (i ? '3' : '2')
    )
  )
    return false;
  if (
    before.length !== 65 ||
    rows.length !== 64 ||
    rows.filter((r) => r.farmer.creationBlock === '74696501').length !== 15
  )
    return false;
  const balances = new Map();
  const sums = fields.map(() => 0n);
  for (const r of before) {
    const id = r.id.replace('-<\u0014-', '-0-');
    const prev = balances.get(id);
    balances.set(
      id,
      fields.map((k, i) => {
        sums[i] += BigInt(r[k]);
        return (prev?.[i] ?? 0n) + BigInt(r[k]);
      })
    );
  }
  if (sums.join() !== '2460,2468,1321321128,0,1335251128,0') return false;
  for (const r of rows) {
    if (r.id !== r.farmer.id + '-0-0xb170000aeefa790fa61d6e837d1035906839a3c8') return false;
    if (!fields.every((k, i) => balances.get(r.id)?.[i] === BigInt(r[k]))) return false;
    balances.delete(r.id);
  }
  if (balances.size || later.length >= 100 || _meta.block.number < 75630781) return false;

  // Check the eight subsequent tips at a fixed height. In 1.13.2 these
  // events recreated malformed keys even after the one-time repair.
  const byId = new Map(rows.map((r) => [r.id, r]));
  const totals = fields.map(() => 0n);
  const seen = new Set();
  for (const r of later) {
    if (seen.has(r.id) || r.id !== r.farmer.id + '-0-0xb170000aeefa790fa61d6e837d1035906839a3c8') return false;
    seen.add(r.id);
    const prior = byId.get(r.id);
    for (const [i, k] of fields.entries()) {
      if (BigInt(r[k]) < BigInt(prior?.[k] ?? 0)) return false;
      totals[i] += BigInt(r[k]);
    }
    byId.delete(r.id);
  }
  return byId.size === 0 && totals.join() === '2468,2476,1369321128,0,1383251128,0';
}

function current(name, data, head) {
  const release = releases[name];
  const { _meta, version } = data;
  const height = _meta.block.number;
  return (
    !data.errors &&
    _meta.hasIndexingErrors === false &&
    _meta.deployment === release.cid &&
    version.subgraphName === name &&
    version.chain === 'base' &&
    version.versionNumber === release.version &&
    Number.isSafeInteger(height) &&
    height >= 74698475 &&
    Number.isSafeInteger(head) &&
    Math.abs(head - height) < 50
  );
}

function ready(name, data, head) {
  try {
    if (!current(name, data, head)) return false;
    // Require a recent Sunrise in addition to indexed blocks. A paused
    // protocol can delay activation, without interrupting the existing route.
    const latest = data.seasons[0];
    const age = data._meta.block.timestamp - Number(latest.timestamp);
    return latest.season >= 18343 && age >= 0 && age < 7200 && releases[name].valid(data);
  } catch {
    return false;
  }
}

module.exports = { releases, candidateUrl, metadata, current, ready };
