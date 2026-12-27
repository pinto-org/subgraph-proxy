const Env = require('../utils/env');
const SubgraphClients = require('../datasources/subgraph-clients');
const Chain = require('../utils/state/chain');
const State = require('../utils/state/subgraph');
const Limiter = require('../utils/load/bottleneck-limiters');
const { candidateUrl, metadata, releases, current, ready } = require('./pinto-readiness');
const { id, parseUnits } = require('ethers');
const EvmProviders = require('../datasources/evm-providers');

const diamond = '0xd1a0d188e861ed9d15773a2f3574a2e94134ba8f';

function matchesCap({ price, marketCap, beans }) {
  // Six decimals each for the Sunrise oracle price and raw PINTO.
  const usd = parseUnits(price, 6);
  return usd > 0n && BigInt(beans) > 0n && usd * BigInt(beans) === parseUnits(marketCap, 12);
}

// Only run after the candidate has passed the existing head, CID and reward checks.
// Compare both indexes at the last block before the newest Sunrise, so a live
// mint/burn cannot make an incomplete Season look like a supply discrepancy.
async function checkHistory(index, url, latest) {
  const start = Number(latest.sunriseBlock);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(latest.season)) return false;
  if (!Env.endpointsForSubgraph('pinto').includes(index)) return false;
  const close = start - 1;
  const ids = [13973, 13974, 13975, 13976, latest.season - 2, latest.season - 1];
  const selection = `block:{number:${close}},first:6,orderBy:season,orderDirection:asc`;
  const filter = `season_in:[${ids.join(',')}]`;
  const seasons = `history:seasons(${selection},where:{${filter}})`;
  const opening = `opening:seasons(block:{number:${start}},where:{season:${latest.season}})`;
  const [candidate, token] = await Promise.all([
    probe(
      index,
      'pintostalk',
      url,
      `
      ${seasons}{season sunriseBlock incentiveBeans beans price marketCap}
      snapshots:fieldHourlySnapshots(${selection},where:{field:"${diamond}",${filter}}){
        season temperature deltaTemperature unharvestablePods podRate
      }
      ${opening}{season price marketCap beans}`
    ),
    probe(
      index,
      'pinto',
      Env.underlyingUrl(index, 'pinto'),
      `${seasons}{season beanHourlySnapshot{supply}} ${opening}{season beanHourlySnapshot{supply}}`
    )
  ]);
  if (
    candidate._meta.deployment !== releases.pintostalk.cid ||
    candidate._meta.hasIndexingErrors !== false ||
    token._meta.hasIndexingErrors !== false ||
    token.version.subgraphName !== 'pinto' ||
    token.version.chain !== 'base' ||
    !Number.isSafeInteger(token._meta.block.number) ||
    token._meta.block.number < start
  )
    return false;

  const { history, snapshots } = candidate;
  for (const rows of [history, snapshots, token.history]) {
    if (rows.length !== ids.length || !ids.every((season, i) => rows[i].season === season)) return false;
  }
  for (const [i, season] of history.entries()) {
    if (!/^[1-9]\d*$/.test(season.beans) || season.beans !== token.history[i].beanHourlySnapshot.supply) return false;
    if (i && !(BigInt(season.sunriseBlock) > BigInt(history[i - 1].sunriseBlock))) return false;
    if (
      ids[i - 1] === season.season - 1 &&
      parseUnits(snapshots[i].temperature, 6) - parseUnits(snapshots[i - 1].temperature, 6) !==
        parseUnits(snapshots[i].deltaTemperature, 6)
    )
      return false;
  }
  // Base receipt 0xb4273889f50503b09e15625f9ee641adaed413c16e7c4e15cd30db3d3c2c4847.
  if (
    history[1].sunriseBlock !== '47808826' ||
    history[1].incentiveBeans !== '7316018' ||
    parseUnits(snapshots[1].deltaTemperature, 6) !== 500000n ||
    !matchesCap(history[1])
  )
    return false;
  if (
    candidate.opening.length !== 1 ||
    token.opening.length !== 1 ||
    candidate.opening[0].season !== latest.season ||
    token.opening[0].season !== latest.season ||
    candidate.opening[0].beans !== token.opening[0].beanHourlySnapshot.supply ||
    !matchesCap(candidate.opening[0])
  )
    return false;

  // Sunrise records the Pod Rate before issuing rewards and the incentive.
  // Later activity changes the balances but does not rewrite that ratio.
  const previous = snapshots.at(-2);
  const completed = snapshots.at(-1);
  if (!/^\d+$/.test(previous.unharvestablePods) || !/^\d+(\.\d+)?$/.test(completed.podRate)) return false;
  const ratio = Number(previous.unharvestablePods) / Number(history.at(-2).beans);
  if (!(Math.abs(Number(completed.podRate) - ratio) < 1e-12)) return false;

  const temperature = await EvmProviders.providerForChain('base').call({
    to: diamond,
    data: id('maxTemperature()').slice(0, 10),
    blockTag: close
  });
  return /^0x[\da-f]{64}$/i.test(temperature) && BigInt(temperature) === parseUnits(completed.temperature, 6);
}

// Keep probes out of the user request path. Never log an endpoint, request or response body.
async function probe(index, name, url, checks) {
  return Limiter.schedule(index, name, async () => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '{' + metadata + ' ' + checks + '}' }),
      signal: AbortSignal.timeout(12000),
      redirect: 'error'
    });
    if (!response.ok) throw new Error('Ormi probe failed');
    const body = await response.json();
    if (body.errors || !body.data) throw new Error('Incomplete GraphQL result');
    return body.data;
  });
}

function watch(index, name, url) {
  let sample;
  let lastStage;
  function pending(stage) {
    if (lastStage !== stage) console.log('Base release pending', name, stage);
    lastStage = stage;
    sample = undefined;
  }
  async function check() {
    let next = 300000;
    let stage = sample ? 'checkpoint query' : 'metadata query';
    try {
      const data = await probe(index, name, url, sample ? releases[name].query : '');
      stage = 'Base head';
      const head = await Chain.getChainHead('base');
      stage = 'indexing';
      if (current(name, data, head)) {
        const block = data._meta.block.number;
        if (!sample) {
          sample = block;
          next = 15000;
        } else if (block > sample && ready(name, data, head)) {
          if (name === 'pintostalk') {
            stage = 'Season history';
            if (!(await checkHistory(index, url, data.seasons[0]))) throw new Error('Season check failed');
            stage = 'Base head';
            if (!current(name, data, await Chain.getChainHead('base'))) throw new Error('Checkpoint is stale');
          }
          // Every queued call obtains the cached client at execution time.
          SubgraphClients.getClient(index, name).setEndpoint(url);
          await State.updateStatesWithResult(index, name, data);
          console.log('Enabled Base release', name, releases[name].version, block);
          return;
        } else {
          pending(block > sample ? 'data check' : 'awaiting a newer block');
        }
      } else {
        pending(stage);
      }
    } catch {
      pending(stage);
    }
    setTimeout(check, next).unref();
  }
  return check();
}

function start() {
  for (const name of Env.getEnabledSubgraphs()) {
    if (!Object.hasOwn(releases, name)) continue;
    for (const index of Env.endpointsForSubgraph(name)) {
      const url = candidateUrl(name, Env.getEndpointTypes()[index], Env.underlyingUrl(index, name));
      if (url) void watch(index, name, url);
    }
  }
}

module.exports = { start, watch };
