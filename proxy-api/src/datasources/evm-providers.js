const { JsonRpcProvider } = require('ethers');
const EnvUtil = require('../utils/env');

const BASE_RPC_BACKUP = 'https://mainnet.base.org';
const BASE_RPC_TIMEOUT_MS = 4000;

async function fetchBaseBlockNumber(url) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [], id: 1 }),
    signal: AbortSignal.timeout(BASE_RPC_TIMEOUT_MS)
  });
  if (!response.ok) {
    throw new Error(`Base RPC returned HTTP ${response.status}.`);
  }

  const { result } = await response.json();
  if (typeof result !== 'string' || !/^0x[0-9a-f]+$/i.test(result) || !Number.isSafeInteger(Number(result))) {
    throw new Error('Base RPC did not return a valid block number.');
  }
  return Number(result);
}

class EvmProviders {
  // Contains a provider by chain
  static providers = {};
  static baseRpcUrl;

  static {
    const pattern = /^([^:]+):(.*)$/;
    for (const rpc of EnvUtil.getEvmRpcUrls()) {
      const match = rpc.match(pattern);
      if (!match) {
        throw new Error('Invalid environment configured: rpc did not match expected format.');
      }
      const chain = match[1];
      const url = match[2];
      this.providers[chain] = new JsonRpcProvider(url);
      if (chain === 'base') {
        this.baseRpcUrl = url;
      }
    }
  }
  static async getBlockNumber(chain) {
    if (chain !== 'base') {
      return this.providerForChain(chain).getBlockNumber();
    }

    if (this.baseRpcUrl && this.baseRpcUrl !== BASE_RPC_BACKUP) {
      try {
        return await fetchBaseBlockNumber(this.baseRpcUrl);
      } catch {
        // Use Base's public RPC when the configured provider fails.
      }
    }
    return fetchBaseBlockNumber(BASE_RPC_BACKUP);
  }

  static providerForChain(chain) {
    return this.providers[chain];
  }
}

module.exports = EvmProviders;
