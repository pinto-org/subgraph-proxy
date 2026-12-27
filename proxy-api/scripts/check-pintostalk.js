// Read-only preflight. Never load proxy state, cached clients, or the activation watcher.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { parseUnits, id } = require('ethers');
const { checkCap } = require('./pintostalk-cap');
const { current, ready, metadata, releases } = require('../src/services/pinto-readiness');

const diamond = '0xd1a0d188e861ed9d15773a2f3574a2e94134ba8f';
const token = '0xb170000aeefa790fa61d6e837d1035906839a3c8';
const tokenCid = 'QmS3nQBJYoJhRh2T5jhgRVAN1jSfKFbDTgM4enFPm5JtHv';
const release = releases.pintostalk;
const publicRoot = 'https://graph.pinto.money/';
const supply = '0x18160ddd';
const temperature = '0x7907091f';

function checkOpening(previous, priorField, row, field) {
  assert.ok(/^[1-9]\d*$/.test(row.beans) && /^[1-9]\d*$/.test(previous.beans), 'Missing PINTO supply');
  assert.ok(
    /^\d+$/.test(priorField.unharvestablePods) && /^\d+(\.\d+)?$/.test(field.podRate),
    'Missing Pod Rate inputs'
  );
  const rate = Number(priorField.unharvestablePods) / Number(previous.beans);
  assert.ok(Math.abs(Number(field.podRate) - rate) < 1e-12, 'Wrong Pod Rate at Sunrise');
  assert.equal(
    parseUnits(field.temperature, 6) - parseUnits(priorField.temperature, 6),
    parseUnits(field.deltaTemperature, 6),
    'Wrong Temperature change'
  );
}

function checkIndexes(a, b, block) {
  for (const data of [a, b]) {
    assert.ok(
      !data.errors &&
        data._meta.hasIndexingErrors === false &&
        Number.isSafeInteger(data._meta.block.number) &&
        data._meta.block.number >= block &&
        data.version.chain === 'base',
      'Stale or unhealthy index'
    );
  }
  assert.ok(
    a._meta.deployment === release.cid &&
      a.version.versionNumber === release.version &&
      a.version.subgraphName === 'pintostalk',
    'Pintostalk changed during verification'
  );
  assert.ok(
    b._meta.deployment === tokenCid && b.version.versionNumber === '1.4.1' && b.version.subgraphName === 'pinto',
    'Unexpected token index'
  );
}

// Market cap uses the opening supply. A Season's closing supply can differ,
// and the token snapshot's stored marketCap is rounded before the incentive.
// Read each supply and price at the exact Sunrise, with bounded serial requests.
async function checkOpeningCaps(graph, latest, rpc) {
  const height = Number(latest.sunriseBlock);
  assert.ok(Number.isSafeInteger(height) && height >= 47808826, 'Invalid final block');
  assert.ok(Number.isSafeInteger(latest.season) && latest.season >= 13974 && latest.season < 100000, 'Invalid range');
  let previous = 0;
  // Base totalSupply one block before the restored Sunrise, checked by the preflight.
  let priorSupply = '10642681298306';
  for (let first = 13974; first <= latest.season; first += 250) {
    const last = Math.min(first + 249, latest.season);
    const a = await graph(
      'pintostalk',
      `seasons(first:250,block:{number:${height}},orderBy:season,orderDirection:asc,
        where:{season_gte:${first},season_lte:${last}}){season sunriseBlock beans incentiveBeans price marketCap}`
    );
    assert.equal(a.seasons.length, last - first + 1, 'Incomplete Season page starting at ' + first);
    for (let offset = 0; offset < a.seasons.length; offset += 25) {
      const batch = a.seasons.slice(offset, offset + 25);
      const lookups = batch.map(({ season, sunriseBlock }, i) => {
        assert.equal(season, first + offset + i, 'Expected Season ' + (first + offset + i));
        const n = Number(sunriseBlock);
        assert.ok(
          Number.isSafeInteger(n) && String(n) === sunriseBlock && n > previous && n <= height,
          'Unordered Sunrise for Season ' + season
        );
        if (season === 13974) assert.equal(n, 47808826, 'Incorrect first Sunrise');
        previous = n;
        return `s${season}:beanHourlySnapshot(id:"${token}-${season}",block:{number:${n}}){
          seasonNumber supply instPrice lastUpdateBlockNumber
        }`;
      });
      const b = await graph('pinto', lookups.join(' '));
      checkIndexes(a, b, height);
      for (const row of batch) {
        const { season, sunriseBlock, price } = row;
        const snap = b['s' + season];
        assert.ok(
          snap?.seasonNumber === season &&
            snap.lastUpdateBlockNumber === sunriseBlock &&
            typeof snap.supply === 'string' &&
            /^[1-9]\d*$/.test(snap.supply),
          'Wrong PINTO snapshot at Season ' + season
        );
        const unit = parseUnits(snap.instPrice, 6);
        assert.ok(unit > 0n && unit === parseUnits(price, 6), 'Price mismatch at Season ' + season);
        await checkCap(rpc, row, priorSupply, snap.supply);
        priorSupply = row.beans;
      }
    }
  }
  assert.equal(previous, height, 'Final Sunrise changed');
  return latest.season - 13974 + 1;
}

// Like the full release check in subgraphs#49, compare opening balances at
// Sunrise and use the prior close for Pod Rate. Later transfers change supply.
async function checkCheckpoint({ graph, rpc }, season, block) {
  const selection = `first:2,block:{number:${block}},orderBy:season,orderDirection:asc`;
  const where = `season_in:[${season - 1},${season}]`;
  const rows = `seasons(${selection},where:{${where}})`;
  const [a, b] = await Promise.all([
    graph(
      'pintostalk',
      `${rows}{season beans sunriseBlock incentiveBeans price marketCap}
     fields:fieldHourlySnapshots(${selection},where:{field:"${diamond}",${where}}){season temperature deltaTemperature podRate unharvestablePods}`
    ),
    graph('pinto', `${rows}{season beanHourlySnapshot{supply}}`)
  ]);
  checkIndexes(a, b, block);
  for (const list of [a.seasons, a.fields, b.seasons]) {
    assert.deepEqual(
      list.map((x) => x.season),
      [season - 1, season],
      'Missing or duplicate Season'
    );
  }
  const [previous, row] = a.seasons;
  assert.ok(
    Number(previous.sunriseBlock) > 0 && Number(previous.sunriseBlock) < block && row.sunriseBlock === String(block),
    'Unexpected Sunrise block'
  );
  for (const [i, item] of a.seasons.entries())
    assert.equal(item.beans, b.seasons[i].beanHourlySnapshot.supply, 'Supply differs from token index');
  const [priorField, field] = a.fields;
  checkOpening(previous, priorField, row, field);
  if (season === 13974) {
    assert.equal(priorField.unharvestablePods, '43189584791166', 'Wrong prior Pod balance');
    assert.equal(row.incentiveBeans, '7316018', 'Missing Sunrise incentive');
    assert.equal(parseUnits(field.deltaTemperature, 6), 500000n, 'Missing 0.5 Temperature increase');
    assert.equal(row.beans, '10642688614324', 'Wrong recovered supply');
  }
  // price() returns a dynamic struct. Its first member is the 6-decimal PINTO price.
  // Check the historical contract as well as price * supply, which alone would
  // accept the pre-upgrade oracle when both price and market cap are stale.
  const oracle =
    block < 69998926 ? '0x13d25abcb6a19948d35654715c729c6501230b49' : '0x38675f7ea2416f3214c4a83215d11ebdb0230838';
  const result = await rpc('eth_call', [{ to: oracle, data: id('price()').slice(0, 10) }, '0x' + block.toString(16)]);
  assert.match(result, /^0x0{62}20(?:[0-9a-f]{64})+$/i, 'Malformed Base price');
  assert.equal(parseUnits(row.price, 6), BigInt('0x' + result.slice(66, 130)), 'Base price mismatch');
  async function read(to, data, height) {
    const result = await rpc('eth_call', [{ to, data }, '0x' + height.toString(16)]);
    assert.match(result, /^0x[0-9a-f]{64}$/i, 'Malformed Base result');
    return BigInt(result);
  }
  for (const [i, h] of [block - 1, block].entries()) {
    assert.equal(await read(token, supply, h), BigInt(a.seasons[i].beans), 'Base supply mismatch');
    assert.equal(
      await read(diamond, temperature, h),
      parseUnits(a.fields[i].temperature, 6),
      'Base Temperature mismatch'
    );
  }
  await checkCap(rpc, row, previous.beans, row.beans);
  return row;
}

async function verify({ graph, rpc, cache, wait = delay, allCaps = false }) {
  assert.equal(await rpc('eth_chainId', []), '0x2105', 'Expected Base');
  const sample = async (fields) => {
    const [data, height] = await Promise.all([graph('pintostalk', fields), rpc('eth_blockNumber', [])]);
    assert.match(height, /^0x[0-9a-f]+$/i, 'Invalid Base height');
    const head = Number(height);
    assert.ok(current('pintostalk', data, head), 'Expected healthy near-head 1.13.4 and its exact CID');
    const time = data._meta.block.timestamp;
    assert.ok(Number.isSafeInteger(time) && Math.abs(Date.now() / 1000 - time) < 120, 'Stale indexed block');
    return { data, head };
  };
  const { data: first, head: firstHead } = await sample('');
  await wait(15000);
  const { data: second, head: secondHead } = await sample(release.query + ' farmers(first:2){id}');
  assert.ok(secondHead > firstHead, 'Base head has not advanced');
  assert.ok(second._meta.block.number > first._meta.block.number, 'Pintostalk has not advanced');
  assert.ok(ready('pintostalk', second, secondHead), 'Reward, policy, Stalk or Sunrise mismatch');
  assert.ok(
    second.farmers.length === 2 &&
      second.farmers[0].id !== second.farmers[1].id &&
      second.farmers.every((f) => /^0x[0-9a-f]{40}$/.test(f.id)),
    'Farmer query failed'
  );
  const [latest] = second.seasons;
  assert.ok(Number.isSafeInteger(latest.season) && latest.season >= 18397, 'Invalid latest Season');
  const origin = await checkCheckpoint({ graph, rpc }, 13974, 47808826);
  const opening = await checkCheckpoint({ graph, rpc }, latest.season, Number(latest.sunriseBlock));
  if (cache) {
    const { history, recent } =
      await cache(`history:cache_seasons(first:1,where:"season: 13974"){season beans price marketCap}
      recent:cache_seasons(first:1,orderBy:"season",orderDirection:"desc"){season price marketCap}`);
    assert.ok(
      history.length === 1 &&
        history[0].season === 13974 &&
        history[0].beans === origin.beans &&
        parseUnits(history[0].price, 6) === parseUnits(origin.price, 6) &&
        parseUnits(history[0].marketCap, 12) === parseUnits(origin.marketCap, 12),
      'Cached recovery Season differs'
    );
    assert.ok(
      recent.length === 1 &&
        recent[0].season === opening.season &&
        parseUnits(recent[0].price, 6) === parseUnits(opening.price, 6) &&
        parseUnits(recent[0].marketCap, 12) === parseUnits(opening.marketCap, 12),
      'Cached latest Season differs'
    );
  }
  const marketCaps = allCaps ? await checkOpeningCaps(graph, latest, rpc) : undefined;
  // A long archive call may cross another Sunrise or change the backend.
  const { data: end, head: endHead } = await sample(
    'seasons(first:1,orderBy:season,orderDirection:desc){season sunriseBlock}'
  );
  assert.ok(
    endHead >= secondHead &&
      end._meta.block.number >= second._meta.block.number &&
      end.seasons[0].season === latest.season &&
      end.seasons[0].sunriseBlock === latest.sunriseBlock,
    'Index changed during verification. Sample again.'
  );
  return {
    deployment: release.cid,
    version: release.version,
    heads: [firstHead, secondHead],
    blocks: [first._meta.block.number, second._meta.block.number],
    season: latest.season,
    marketCaps,
    cache: !!cache
  };
}

function endpoints(mode, env) {
  assert.ok(['direct', 'public'].includes(mode), 'Choose direct or public');
  const routes = { pintostalk: publicRoot + 'pintostalk', pinto: publicRoot + 'pinto' };
  if (mode === 'direct') {
    const url = new URL(env.PINTO_REPLAY_URL);
    assert.ok(
      url.origin === 'https://api.subgraph.ormilabs.com' &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        /^\/api\/public\/[a-zA-Z0-9-]+\/subgraphs\/pintostalk-release\/1\.13\.4\/gn$/.test(url.pathname),
      'Expected direct 1.13.4 URL'
    );
    routes.pintostalk = url.href;
    url.pathname = url.pathname.replace('pintostalk-release/1.13.4/gn', 'pinto-fast/1.4.1/gn');
    routes.pinto = url.href;
  }
  const base = new URL(env.BASE_RPC_URL);
  assert.equal(base.protocol, 'https:', 'Use HTTPS for Base');
  async function post(url, payload) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000),
      redirect: 'error'
    });
    assert.ok(response.ok, 'Provider request failed');
    const body = await response.json();
    assert.ok(!body.error && !body.errors, 'Provider returned an error');
    return body;
  }
  return {
    graph: async (name, fields) => (await post(routes[name], { query: '{' + metadata + ' ' + fields + '}' })).data,
    rpc: async (method, params) => (await post(base, { jsonrpc: '2.0', method, params, id: 1 })).result,
    cache:
      mode === 'public'
        ? async (fields) => (await post(publicRoot + 'cache', { query: '{' + fields + '}' })).data
        : null
  };
}

if (require.main === module) {
  (async () => {
    const [mode, ...flags] = process.argv.slice(2);
    assert.ok(
      flags.length === 0 || (flags.length === 1 && flags[0] === '--all-caps'),
      'Use direct or public with optional --all-caps'
    );
    console.log(await verify({ ...endpoints(mode, process.env), allCaps: flags.length === 1 }));
  })().catch((e) => {
    console.error(e.code === 'ERR_ASSERTION' ? e.message : 'Verification failed. Check the URLs and archive data.');
    process.exitCode = 1;
  });
}
module.exports = { verify, endpoints, checkOpeningCaps };
