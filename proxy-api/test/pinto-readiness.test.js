const { ready, releases, candidateUrl } = require('../src/services/pinto-readiness');

const block = 75631000;
function result(name) {
  return {
    _meta: {
      deployment: releases[name].cid,
      hasIndexingErrors: false,
      block: { number: block, timestamp: 1798150011 }
    },
    seasons: [{ season: 18343, timestamp: '1798149648' }],
    version: { subgraphName: name, chain: 'base', versionNumber: releases[name].version }
  };
}

const prefix = 'https://api.subgraph.ormilabs.com/api/public/project/subgraphs/';
test('only upgrades the two legacy production paths on Ormi', () => {
  expect(candidateUrl('exchange', 'ormi', prefix + 'exchange2/1.3.0/gn')).toBe(prefix + 'exchange2-release/1.3.1/gn');
  expect(candidateUrl('pintostalk', 'ormi', prefix + 'pintostalk/1.12.3/gn?x=1')).toBe(
    prefix + 'pintostalk-release/1.13.3/gn?x=1'
  );
  for (const path of [
    'exchange2/1.3.10/gn',
    'exchange2-fast/1.4.1/gn',
    'exchange2/1.3.0/gn/path',
    'pintostalk/1.12.3/gn'
  ]) {
    expect(candidateUrl('exchange', 'ormi', prefix + path)).toBeUndefined();
  }
  expect(candidateUrl('exchange', 'graph', prefix + 'exchange2/1.3.0/gn')).toBeUndefined();
  expect(candidateUrl('exchange', 'ormi', 'https://other.example/subgraphs/exchange2/1.3.0/gn')).toBeUndefined();
});

const eth = '0x3e111115a82df6190e36adf0d552880663a4dbf1',
  btc = '0x3e11226fe3d85142b734abce6e58918d5828d1b4',
  usd = '0x3e1133ac082716ddc3114bbefeed8b1731ea9cb1';
function exchange() {
  const cut = [
    [eth, '0x613865ad9d67d284a0985a5b7d7574058458e558'],
    [btc, '0x708cc27c9ea9f9bad6d9b43261d27730d4904b68'],
    [usd, '0x06755615792fb9a6dff4196012302bb2bccd1263']
  ].map(([id, boredWell]) => ({
    id,
    boredWell,
    tokenRates: ['24', '0.041'],
    pumps: [
      { id: id === usd ? '0x17a6ae8b6c25be3f3b602806e9b4b462a411ddb9' : '0xba51aaaa66dab6c236b356ad713f759c206dcb93' }
    ],
    wellFunction: {
      id: id === usd ? '0xdea2f49b2db14c1bc30685529ff09251ef342397' : '0xba510c289fd067ebba41335afa11f0591940d6fe'
    },
    upgradeHistory: [{ boredWell }]
  }));
  cut[2].upgradeHistory.unshift({ boredWell: '0xcce5e2be5a9cabe720c74f9109882efd53b9aa9c' });
  return {
    ...result('exchange'),
    cut,
    prior: [
      { id: eth, reserves: ['467244834521', '8392308511981901459'] },
      { id: btc, reserves: ['432682802945', '29453375'] },
      { id: usd, reserves: ['458615878550', '5676985596'] }
    ],
    fees: cut.map(({ id }) => ({ id, burnCount: 1, cumulativeBurned: '2' })),
    trades: [{ account: eth, blockNumber: '74796359' }]
  };
}

function stalk() {
  const rows = Array.from({ length: 64 }, (_, i) => {
    const id = '0x' + i.toString(16).padStart(40, '0');
    return {
      id: id + '-0-0xb170000aeefa790fa61d6e837d1035906839a3c8',
      farmer: { id, creationBlock: i < 15 ? '74696501' : '50000000' },
      publisherExecutions: i ? 0 : 2460,
      operatorExecutions: i ? 0 : 2468,
      publisherPosAmount: i ? '0' : '1321321128',
      publisherNegAmount: '0',
      operatorPosAmount: i ? '0' : '1335251128',
      operatorNegAmount: '0'
    };
  });
  const before = rows.map((r) => ({ ...r }));
  before[0].operatorExecutions--;
  before.push({ ...before[1], id: before[0].id.replace('-0-', '-<\u0014-'), operatorExecutions: 1 });
  const later = rows.map((r) => ({ ...r }));
  const extra = '0x39f02ca7bec0660a095dd153b6d4d191d5090536';
  later.push({
    ...rows[1],
    id: extra + '-0-0xb170000aeefa790fa61d6e837d1035906839a3c8',
    farmer: { id: extra },
    operatorExecutions: 4,
    operatorPosAmount: '24000000'
  });
  later[0].publisherExecutions += 8;
  later[0].publisherPosAmount = '1369321128';
  later[1].operatorExecutions += 4;
  later[1].operatorPosAmount = '24000000';
  return {
    ...result('pintostalk'),
    later,
    rows,
    before,
    seasons: [{ season: 18343, timestamp: '1798149648', sunriseBlock: '74796359' }],
    policies: [usd, eth, btc, usd, btc].map((well, i) => ({ well, configVersion: i ? '3' : '2' })),
    silo: { stalk: '411707229116370366962213' }
  };
}

test.each([
  ['exchange', exchange],
  ['pintostalk', stalk]
])('%s requires expected CID, healthy Base deployment and fresh head', (name, fixture) => {
  expect(ready(name, fixture(), block + 20)).toBe(true);
  for (const head of [NaN, undefined, block + 50, block - 1000]) expect(ready(name, fixture(), head)).toBe(false);
  for (const change of [
    (d) => (d._meta.deployment = 'other'),
    (d) => (d.version.chain = 'eth'),
    (d) => (d.version.versionNumber = '1.1.1'),
    (d) => (d._meta.hasIndexingErrors = true),
    (d) => (d._meta.block.number = '75631000'),
    (d) => (d.seasons[0].timestamp = '1798120000'),
    (d) => (d.errors = [{}])
  ]) {
    const value = fixture();
    change(value);
    expect(ready(name, value, block)).toBe(false);
  }
});

test('Exchange rejects a phantom, lost upgrade, old pump, wrong unit, wrong reserve, missing fees or changed trade type', () => {
  for (const change of [
    (d) => d.cut.push({ id: d.cut[2].boredWell }),
    (d) => d.cut[2].upgradeHistory.shift(),
    (d) => (d.cut[2].pumps = d.cut[1].pumps),
    (d) => (d.cut[2].tokenRates[0] = '1e-11'),
    (d) => (d.prior[0].reserves[0] = '467246460023'),
    (d) => d.fees.pop(),
    (d) => (d.trades[0].account = { id: eth })
  ]) {
    const value = exchange();
    change(value);
    expect(ready('exchange', value, block)).toBe(false);
  }
});
test('Pintostalk rejects a missing farmer, malformed key, shifted balance, missing policy or different Stalk', () => {
  for (const change of [
    (d) => d.rows.splice(0, 11),
    (d) => d.later.pop(),
    (d) => (d.later[1].id = d.later[1].id.replace('-0-', '-<\u0014-')),
    (d) => (d.later[1].operatorPosAmount = '12000000'),
    (d) => (d.later[0].publisherExecutions -= 1),
    (d) => (d.rows[0].farmer = null),
    (d) => (d.rows[0].id = 'broken'),
    (d) => {
      d.rows[0].operatorExecutions--;
      d.rows[1].operatorExecutions++;
    },
    (d) => d.policies.pop(),
    (d) => (d.seasons[0].sunriseBlock = '0'),
    (d) => (d.silo.stalk = '0')
  ]) {
    const value = stalk();
    change(value);
    expect(ready('pintostalk', value, block)).toBe(false);
  }
});

describe('staged deployment', () => {
  const { watch } = require('../src/services/pinto-cutover');
  const clients = require('../src/datasources/subgraph-clients');
  const state = require('../src/utils/state/subgraph');
  const chain = require('../src/utils/state/chain');
  const limiter = require('../src/utils/load/bottleneck-limiters');
  const original = global.fetch;
  const endpoint = prefix + 'exchange2-release/1.3.1/gn';
  const setEndpoint = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    setEndpoint.mockClear();
    jest.spyOn(clients, 'getClient').mockReturnValue({ setEndpoint });
    jest.spyOn(chain, 'getChainHead').mockResolvedValue(block + 10);
    jest.spyOn(state, 'updateStatesWithResult').mockResolvedValue();
    limiter.schedule = (_i, _n, task) => task();
    global.fetch = jest.fn();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    global.fetch = original;
  });
  function respond(data, errors) {
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ data, errors }) });
  }
  test('requires two advancing samples, updates the cached client and state, then stops polling', async () => {
    respond(exchange());
    const final = exchange();
    final._meta.block.number++;
    respond(final);
    await watch(0, 'exchange', endpoint);
    expect(setEndpoint).not.toHaveBeenCalled();
    expect(global.fetch.mock.calls[0][1].body).not.toContain('wells');
    await jest.advanceTimersByTimeAsync(15000);
    expect(global.fetch.mock.calls[1][1].body).toContain('wells');
    expect(setEndpoint).toHaveBeenCalledWith(endpoint);
    expect(state.updateStatesWithResult).toHaveBeenCalledWith(0, 'exchange', final);
    await jest.advanceTimersByTimeAsync(900000);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
  test('keeps serving production on timeouts, partial data, stale or stalled indexing and bad checkpoints', async () => {
    global.fetch.mockRejectedValueOnce(new Error('timeout'));
    respond(exchange(), [{ message: 'not yet synced' }]);
    const stale = exchange();
    stale._meta.block.number -= 100;
    respond(stale);
    respond(exchange());
    respond(exchange());
    const bad = exchange();
    bad._meta.block.number++;
    bad.fees = [];
    respond(exchange());
    respond(bad);
    await watch(0, 'exchange', endpoint);
    await jest.advanceTimersByTimeAsync(4 * 300000 + 30000);
    expect(global.fetch).toHaveBeenCalledTimes(7);
    expect(setEndpoint).not.toHaveBeenCalled();
    expect(state.updateStatesWithResult).not.toHaveBeenCalled();
  });

  describe('Pintostalk history', () => {
    const env = require('../src/utils/env');
    const evm = require('../src/datasources/evm-providers');
    const candidate = prefix + 'pintostalk-release/1.13.3/gn';
    const tokenUrl = prefix + 'pinto-fast/1.4.1/gn';
    const call = jest.fn();

    beforeEach(() => {
      env.endpointsForSubgraph.mockReturnValue([0]);
      env.underlyingUrl.mockReturnValue(tokenUrl);
      evm.providerForChain = jest.fn().mockReturnValue({ call });
      call.mockReset().mockResolvedValue('0x' + 5213500000n.toString(16).padStart(64, '0'));
    });

    function fixture() {
      const latest = stalk();
      latest._meta.block.number++;
      latest.seasons[0] = { season: 18395, sunriseBlock: String(block - 10), timestamp: '1798149648' };
      const seasons = [13973, 13974, 13975, 13976, 18393, 18394];
      // Vary both balances within the last complete Season. Pod Rate is set
      // before incentive minting; dividing the two closing balances is wrong.
      const supply = [
        '10642681298306',
        '10642688614324',
        '10642706175583',
        '10642723736842',
        '10735027384702',
        '10735028345360'
      ];
      const starts = [47807000, 47808826, 47810600, 47812400, block - 36010, block - 18010];
      const temps = ['3244.5', '3245', '3245.5', '3246', '5213', '5213.5'];
      const history = result('pintostalk');
      history.history = seasons.map((season, i) => ({
        season,
        sunriseBlock: String(starts[i]),
        beans: supply[i],
        incentiveBeans: '7316018',
        price: '0.05',
        marketCap: '532134.4307162'
      }));
      history.snapshots = seasons.map((season, i) => ({
        season,
        temperature: temps[i],
        deltaTemperature: '0.5',
        unharvestablePods: i === 5 ? '47000000000000' : '46623118045899',
        podRate: String(46623118045899 / Number(supply[i - 1] ?? supply[0]))
      }));
      history.opening = [{ season: 18395, price: '0.05', marketCap: '536751.45', beans: '10735029000000' }];
      const token = result('pintostalk');
      token.version = { subgraphName: 'pinto', chain: 'base', versionNumber: '1.4.1' };
      token._meta.deployment = 'token';
      token.opening = [{ season: 18395, beanHourlySnapshot: { supply: '10735029000000' } }];
      token.history = seasons.map((season, i) => ({ season, beanHourlySnapshot: { supply: supply[i] } }));
      return { latest, history, token };
    }

    async function check({ latest, history, token }) {
      respond(stalk());
      respond(latest);
      respond(history);
      respond(token);
      await watch(0, 'pintostalk', candidate);
      await jest.advanceTimersByTimeAsync(15000);
    }

    test('compares completed Seasons at one block before promoting only the pinned candidate', async () => {
      const data = fixture();
      await check(data);
      expect(setEndpoint).toHaveBeenCalledWith(candidate);
      expect(global.fetch.mock.calls.slice(2).map(([url]) => url)).toEqual([candidate, tokenUrl]);
      for (const [, options] of global.fetch.mock.calls.slice(2)) {
        const { query } = JSON.parse(options.body);
        expect(query).toContain('13974');
        expect(query).toContain(String(block - 11));
        expect(query).toContain('18394');
      }
      expect(call).toHaveBeenCalledWith(expect.objectContaining({ blockTag: block - 11 }));
      expect(state.updateStatesWithResult).toHaveBeenCalledWith(0, 'pintostalk', data.latest);
    });

    test.each([
      ['missing Sunrise', ({ history }) => history.history.splice(1, 1)],
      ['wrong Sunrise block', ({ history }) => (history.history[1].sunriseBlock = '47808827')],
      ['missing incentive', ({ history }) => (history.history[1].incentiveBeans = '0')],
      ['duplicate historical Season', ({ history }) => (history.history[1] = history.history[0])],
      ['missing Field record', ({ history }) => history.snapshots.splice(1, 1)],
      ['missed Temperature increase', ({ history }) => (history.snapshots[1].temperature = '3244.5')],
      ['bad Temperature delta', ({ history }) => (history.snapshots[1].deltaTemperature = '0')],
      ['post-gap supply reset', ({ history }) => (history.history[2].beans = '17561259')],
      ['missing token snapshot', ({ token }) => (token.history[2].beanHourlySnapshot = null)],
      ['token indexing error', ({ token }) => (token._meta.hasIndexingErrors = true)],
      ['different candidate between probes', ({ history }) => (history._meta.deployment = 'other')],
      ['stale token supply', ({ token }) => (token.history[5].beanHourlySnapshot.supply = '10735028345361')],
      ['unmatched opening supply', ({ token }) => (token.opening[0].beanHourlySnapshot.supply = '1')],
      ['recent supply lost', ({ history }) => (history.history[5].beans = '92339731036')],
      ['missing token height', ({ token }) => delete token._meta.block.number],
      ['wrong token network', ({ token }) => (token.version.chain = 'eth')],
      ['bad historical market cap', ({ history }) => (history.history[1].marketCap = '0.01')],
      [
        'stale head after verification',
        () =>
          chain.getChainHead
            .mockResolvedValueOnce(block)
            .mockResolvedValueOnce(block + 1)
            .mockResolvedValueOnce(block + 60)
      ],
      ['broken recent Pod Rate', ({ history }) => (history.snapshots[5].podRate = '504.9137849')],
      ['missing recent Pod Rate', ({ history }) => delete history.snapshots[5].podRate],
      ['broken opening market cap', ({ history }) => (history.opening[0].marketCap = '4975')],
      ['stale on-chain Temperature', () => call.mockResolvedValue('0x' + 5213000000n.toString(16).padStart(64, '0'))],
      ['Base RPC failure', () => call.mockRejectedValue(new Error('offline'))],
      ['unconfigured token index', () => env.endpointsForSubgraph.mockReturnValue([])]
    ])('retains the fallback on %s', async (_label, corrupt) => {
      const data = fixture();
      corrupt(data);
      await check(data);
      expect(setEndpoint).not.toHaveBeenCalled();
      expect(state.updateStatesWithResult).not.toHaveBeenCalled();
    });
  });
});
