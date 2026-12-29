const Env = require('../utils/env');
const SubgraphClients = require('../datasources/subgraph-clients');
const Chain = require('../utils/state/chain');
const State = require('../utils/state/subgraph');
const Limiter = require('../utils/load/bottleneck-limiters');
const { candidateUrl, metadata, releases, current, ready } = require('./pinto-readiness');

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
  // Direct callers must observe the same hold as startup.
  if (!Object.hasOwn(releases, name) || releases[name].autoActivate !== true) return;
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
    if (!Object.hasOwn(releases, name) || releases[name].autoActivate !== true) continue;
    for (const index of Env.endpointsForSubgraph(name)) {
      const url = candidateUrl(name, Env.getEndpointTypes()[index], Env.underlyingUrl(index, name));
      if (url) void watch(index, name, url);
    }
  }
}

module.exports = { start, watch };
