const { parse } = require('graphql');
const { verify, endpoints, checkOpeningCaps } = require('../scripts/check-pintostalk');
const { rewardFixture } = require('./fixtures/pintostalk-rewards');
const { metadata } = require('../src/services/pinto-readiness');
const cid = 'QmSsyYxM9nJi5wsQM21Ej6AWGpb4oLY1dhxNgF5GSrLnwC';
const tokenCid = 'QmS3nQBJYoJhRh2T5jhgRVAN1jSfKFbDTgM4enFPm5JtHv';
const eth = '0x3e111115a82df6190e36adf0d552880663a4dbf1';
const btc = '0x3e11226fe3d85142b734abce6e58918d5828d1b4';
const usd = '0x3e1133ac082716ddc3114bbefeed8b1731ea9cb1';
const toHex = (n) => '0x' + n.toString(16);
const word = (n) => '0x' + n.toString(16).padStart(64, '0');
function fixture() {
  const now = Math.floor(Date.now() / 1000);
  const head = 75783942;
  const meta = (offset = 0, token = false) => ({
    _meta: {
      deployment: token ? tokenCid : cid,
      hasIndexingErrors: false,
      block: { number: head - 20 + offset, timestamp: now - 4 + offset }
    },
    version: { chain: 'base', subgraphName: token ? 'pinto' : 'pintostalk', versionNumber: token ? '1.4.1' : '1.13.4' }
  });
  const latest = { season: 18397, sunriseBlock: '75768228', timestamp: String(now - 600) };
  const first = meta(),
    second = {
      ...meta(1),
      ...rewardFixture(),
      seasons: [latest],
      farmers: [{ id: usd }, { id: eth }],
      silo: { stalk: '411707229116370366962213' },
      policies: [usd, eth, btc, usd, btc].map((well, i) => ({ well, configVersion: i ? '3' : '2' }))
    };
  const end = { ...meta(2), seasons: [{ ...latest }] };
  const samples = [first, second, end];
  const heads = [head, head + 1, head + 2];
  const checkpoints = {
    47808826: {
      ...meta(1),
      seasons: [
        { season: 13973, sunriseBlock: '47790826', beans: '10642681298306' },
        {
          season: 13974,
          sunriseBlock: '47808826',
          beans: '10642688614324',
          incentiveBeans: '7316018',
          price: '0.029047',
          marketCap: '309138.176180269228'
        }
      ],
      fields: [
        { season: 13973, temperature: '3244.5', unharvestablePods: '43189584791166' },
        {
          season: 13974,
          temperature: '3245',
          deltaTemperature: '0.5',
          podRate: String(43189584791166 / 10642681298306)
        }
      ]
    },
    75768228: {
      ...meta(1),
      seasons: [
        { season: 18396, sunriseBlock: '75750228', beans: '10734900565229' },
        {
          ...latest,
          incentiveBeans: '1244716',
          beans: '10734901809945',
          price: '0.054324',
          marketCap: '583162.80592345218'
        }
      ],
      fields: [
        { season: 18396, temperature: '5213', unharvestablePods: '46629995413273' },
        {
          season: 18397,
          temperature: '5213.5',
          deltaTemperature: '0.5',
          podRate: String(46629995413273 / 10734900565229)
        }
      ]
    }
  };
  const token = {};
  for (const [n, data] of Object.entries(checkpoints)) {
    token[n] = {
      ...meta(1, true),
      seasons: data.seasons.map(({ season, beans }) => ({ season, beanHourlySnapshot: { supply: beans } }))
    };
  }
  const cached = {
    history: [{ ...checkpoints[47808826].seasons[1] }],
    recent: [{ ...checkpoints[75768228].seasons[1] }]
  };
  const base = {
    47808825: [10642681298306, 3244500000],
    47808826: [10642688614324, 3245000000],
    75768227: [10734900565229, 5213000000],
    75768228: [10734901809945, 5213500000]
  };
  const graph = jest.fn(async (name, query) => {
    parse('{' + metadata + ' ' + query + '}');
    if (name === 'pinto' || query.includes('fields:fieldHourlySnapshots')) {
      const block = query.match(/block:\{number:(\d+)\}/)[1];
      return (name === 'pinto' ? token : checkpoints)[block];
    }
    return samples.shift();
  });
  const rpc = jest.fn(async (method, params) => {
    if (method === 'eth_chainId') return '0x2105';
    if (method === 'eth_blockNumber') return toHex(heads.shift());
    expect(method).toBe('eth_call');
    const [{ to, data }, at] = params;
    if (data === '0xa035b1fe') {
      const old = Number(at) === 47808826;
      expect(to).toBe(
        old ? '0x13d25abcb6a19948d35654715c729c6501230b49' : '0x38675f7ea2416f3214c4a83215d11ebdb0230838'
      );
      return word(32) + word(old ? 29047 : 54324).slice(2);
    }
    const supply = data === '0x18160ddd';
    expect([to, data]).toEqual(
      supply
        ? ['0xb170000aeefa790fa61d6e837d1035906839a3c8', '0x18160ddd']
        : ['0xd1a0d188e861ed9d15773a2f3574a2e94134ba8f', '0x7907091f']
    );
    return word(base[Number(at)][supply ? 0 : 1]);
  });
  const wait = jest.fn();
  const cache = jest.fn(async (query) => {
    parse('{' + query + '}');
    return cached;
  });
  return {
    graph,
    rpc,
    wait,
    cache,
    heads,
    first,
    second,
    end,
    token,
    base,
    cached,
    anchor: checkpoints[47808826],
    recent: checkpoints[75768228]
  };
}

test.each([true, false])('check Base, token index and both checkpoints with public cache = %s', async (useCache) => {
  const f = fixture();
  const result = await verify({ ...f, cache: useCache ? f.cache : null });
  expect(result).toEqual({
    deployment: cid,
    version: '1.13.4',
    heads: [75783942, 75783943],
    blocks: [75783922, 75783923],
    season: 18397,
    cache: useCache
  });
  expect(f.wait).toHaveBeenCalledWith(15000);
  expect(f.cache).toHaveBeenCalledTimes(useCache ? 1 : 0);
  expect(f.graph).toHaveBeenCalledTimes(7);
  expect(f.rpc.mock.calls.filter(([method]) => method === 'eth_call')).toHaveLength(10);
  for (const height of [74696500, 74696501, 75630781])
    expect(f.graph.mock.calls[1][1]).toContain('block:{number:' + height + '}');
});
test.each([
  [
    'incomplete graft',
    (f) => {
      f.first._meta.deployment = 'QmSxHEe9rbJ3iXJrXwFvm23ZFj1TxQXaSaV3cXdwHTQANA';
    },
    /exact CID/
  ],
  [
    'indexing error',
    (f) => {
      f.second._meta.hasIndexingErrors = true;
    },
    /exact CID/
  ],
  [
    'old timestamp',
    (f) => {
      f.first._meta.block.timestamp -= 180;
    },
    /Stale/
  ],
  [
    'behind',
    (f) => {
      f.first._meta.block.number -= 30;
    },
    /near-head/
  ],
  [
    'stalled Base',
    (f) => {
      f.heads[1] = f.heads[0];
    },
    /Base head/
  ],
  [
    'stalled index',
    (f) => {
      f.second._meta.block.number--;
    },
    /not advanced/
  ],
  [
    'late Sunrise',
    (f) => {
      f.second.seasons[0].timestamp = '1';
    },
    /Sunrise/
  ],
  [
    'missing Farmer',
    (f) => {
      f.second.rows[0].farmer = null;
    },
    /Reward/
  ],
  [
    'missing policy',
    (f) => {
      f.second.policies.pop();
    },
    /policy/
  ],
  [
    'bad app result',
    (f) => {
      f.second.farmers.pop();
    },
    /Farmer query/
  ],
  [
    'skipped recovery',
    (f) => {
      f.anchor.seasons.pop();
    },
    /duplicate Season/
  ],
  [
    'incentive',
    (f) => {
      f.anchor.seasons[1].incentiveBeans = '0';
    },
    /incentive/
  ],
  [
    'prior temperature',
    (f) => {
      f.base[47808825][1]--;
    },
    /Base Temperature/
  ],
  [
    'prior supply',
    (f) => {
      f.base[75768227][0]--;
    },
    /Base supply/
  ],
  [
    'recent Temperature',
    (f) => {
      f.base[75768228][1]--;
    },
    /Base Temperature/
  ],
  [
    'recent Pod Rate',
    (f) => {
      f.recent.fields[1].podRate = '0';
    },
    /Pod Rate/
  ],
  [
    'recent market cap',
    (f) => {
      f.recent.seasons[1].marketCap = '1';
    },
    /market cap/
  ],
  [
    'stale oracle with internally consistent cap',
    (f) => {
      f.recent.seasons[1].price = '0.054237';
      f.recent.seasons[1].marketCap = '582228.869465986965';
    },
    /Base price mismatch/
  ],
  [
    'token supply',
    (f) => {
      f.token[47808826].seasons[1].beanHourlySnapshot.supply = '1';
    },
    /token index/
  ],
  [
    'token deployment',
    (f) => {
      f.token[75768228]._meta.deployment = cid;
    },
    /token index/
  ],
  [
    'missing cached Season',
    (f) => {
      f.cached.history = [];
    },
    /Cached recovery/
  ],
  [
    'stale cached data',
    (f) => {
      f.cached.recent[0].marketCap = '5001.367090896177';
    },
    /Cached latest/
  ],
  [
    'backend drift',
    (f) => {
      f.end.version.versionNumber = '1.12.2';
    },
    /exact CID/
  ],
  [
    'Sunrise boundary',
    (f) => {
      f.end.seasons[0].season++;
    },
    /Index changed/
  ]
])('fails closed on %s', async (_, change, message) => {
  const f = fixture();
  change(f);
  await expect(verify(f)).rejects.toThrow(message);
});

const org = 'https://api.subgraph.ormilabs.com/api/public/project/subgraphs/';
const env = { PINTO_REPLAY_URL: org + 'pintostalk-release/1.13.4/gn', BASE_RPC_URL: 'https://example.org/' };
test('use only the requested direct deployment or public route and reject partial GraphQL data', async () => {
  const direct = endpoints('direct', env);
  const live = endpoints('public', env);
  const mock = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue({ ok: true, json: async () => ({ data: {}, errors: [{ message: 'partial' }] }) });
  try {
    expect(direct.cache).toBeNull();
    for (const get of [direct, live])
      for (const name of ['pintostalk', 'pinto']) await expect(get.graph(name, '')).rejects.toThrow(/Provider/);
    await expect(live.cache('cache_seasons(first:1){season}')).rejects.toThrow(/Provider/);
    expect(mock.mock.calls.map(([url]) => url)).toEqual([
      env.PINTO_REPLAY_URL,
      org + 'pinto-fast/1.4.1/gn',
      ...['pintostalk', 'pinto', 'cache'].map((s) => 'https://graph.pinto.money/' + s)
    ]);
    for (const [, opts] of mock.mock.calls) {
      expect(opts.redirect).toBe('error');
      expect(opts.method).toBe('POST');
      expect(parse(JSON.parse(opts.body).query).definitions[0].operation).toBe('query');
    }
  } finally {
    mock.mockRestore();
  }
});
test('reject unrelated targets and old grafts', () => {
  expect(() => endpoints('activate', env)).toThrow();
  for (const url of [
    env.PINTO_REPLAY_URL.replace('1.13.4', '1.13.3'),
    env.BASE_RPC_URL,
    env.PINTO_REPLAY_URL + '?x=1'
  ]) {
    expect(() => endpoints('direct', { ...env, PINTO_REPLAY_URL: url })).toThrow();
  }
});

function historyFixture() {
  const { anchor, token } = fixture();
  const rows = Array.from({ length: 252 }, (_, i) => ({
    season: 13974 + i,
    beans: '10642681298306',
    incentiveBeans: '7316018',
    sunriseBlock: String(47808826 + 1800 * i),
    price: '0.029047',
    marketCap: '309138.176180269228'
  }));
  const snapshots = rows.map(({ season, sunriseBlock, price }) => ({
    seasonNumber: season,
    supply: '10642688614324',
    instPrice: price,
    lastUpdateBlockNumber: sunriseBlock
  }));
  const graph = jest.fn(async (name, fields) => {
    const ast = parse('{' + fields + '}').definitions[0].selectionSet.selections;
    if (name === 'pintostalk') {
      const [, lo, hi] = fields.match(/season_gte:(\d+),season_lte:(\d+)/);
      return { ...anchor, seasons: rows.filter((r) => r.season >= Number(lo) && r.season <= Number(hi)) };
    }
    expect(name).toBe('pinto');
    expect(ast.length).toBeLessThanOrEqual(25);
    const result = { ...token[47808826] };
    for (const entry of ast) {
      const n = Number(entry.alias.value.slice(1));
      expect(entry.name.value).toBe('beanHourlySnapshot');
      expect(fields).toContain(
        'id:"0xb170000aeefa790fa61d6e837d1035906839a3c8-' + n + '",block:{number:' + rows[n - 13974].sunriseBlock + '}'
      );
      result['s' + n] = snapshots[n - 13974];
    }
    return result;
  });
  return { graph, rows, snapshots, latest: { ...rows.at(-1) }, token: token[47808826] };
}
test('independently compares each historic opening cap, including the last partial page', async () => {
  const { graph, latest } = historyFixture();
  expect(await checkOpeningCaps(graph, latest)).toBe(252);
  expect(graph).toHaveBeenCalledTimes(13);
});
test.each([
  [
    'mid-page price',
    (f) => {
      f.rows[32].price = '0.029048';
    },
    /Price mismatch at Season 14006/
  ],
  [
    'wrong cap by one unit',
    (f) => {
      f.rows[250].marketCap = '309138.176180269229';
    },
    /market cap at Season 14224/
  ],
  [
    'skipped Season',
    (f) => {
      f.rows.splice(45, 1);
    },
    /Incomplete Season/
  ],
  [
    'incorrect block',
    (f) => {
      f.snapshots[2].lastUpdateBlockNumber = '47808826';
    },
    /Wrong PINTO snapshot/
  ],
  [
    'missing supply',
    (f) => {
      f.snapshots[0].supply = '0';
    },
    /Wrong PINTO snapshot/
  ],
  [
    'different index',
    (f) => {
      f.token._meta.deployment = cid;
    },
    /Unexpected token index/
  ],
  [
    'changed final block',
    (f) => {
      f.latest.sunriseBlock = String(Number(f.latest.sunriseBlock) + 1);
    },
    /Final Sunrise changed/
  ]
])('rejects a historical %s', async (_, change, error) => {
  const f = historyFixture();
  change(f);
  await expect(checkOpeningCaps(f.graph, f.latest)).rejects.toThrow(error);
});
