jest.mock('../src/utils/env', () => ({
  getEvmRpcUrls: () => ['base:https://configured.example/rpc']
}));
jest.unmock('../src/datasources/evm-providers');

const ChainState = require('../src/utils/state/chain');

const PRIMARY_URL = 'https://configured.example/rpc';
const BACKUP_URL = 'https://mainnet.base.org';

const blockResponse = (result) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));

describe('Base chain head for subgraph freshness', () => {
  beforeEach(() => {
    ChainState.chainHeads = {};
    ChainState.lastChainHeadTime = {};
    ChainState.pendingChainHeads = {};
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('prefers the configured provider and caches its block number', async () => {
    const request = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(blockResponse('0x1234'));

    await expect(ChainState.getChainHead('base')).resolves.toBe(4660);
    await expect(ChainState.getChainHead('base')).resolves.toBe(4660);

    expect(request.mock.calls.map(([url]) => url)).toEqual([PRIMARY_URL]);
  });

  test('shares one fallback request when the configured provider is rate limited', async () => {
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(blockResponse('0x2345'));

    const heads = await Promise.all([ChainState.getChainHead('base'), ChainState.getChainHead('base')]);

    expect(heads).toEqual([9029, 9029]);
    expect(request.mock.calls.map(([url]) => url)).toEqual([PRIMARY_URL, BACKUP_URL]);
  });

  test('allows a new refresh after both providers fail', async () => {
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(blockResponse('invalid'))
      .mockResolvedValueOnce(blockResponse('0x2345'));

    await expect(ChainState.getChainHead('base')).rejects.toThrow('valid block number');
    await expect(ChainState.getChainHead('base')).resolves.toBe(9029);

    expect(request.mock.calls.map(([url]) => url)).toEqual([PRIMARY_URL, BACKUP_URL, PRIMARY_URL]);
  });
});
