const EvmProviders = require('../../datasources/evm-providers');

// The chain head can be this old, in ms
const BLOCK_REFRESH_FREQUENCY = 5000;

// Time between two blocks in ms
const BLOCK_FREQUENCY = {
  ethereum: 12000,
  arbitrum: 250,
  base: 200
};

class ChainState {
  // Latest block available on the chain
  static chainHeads = {};
  // Last time requesting the chain head for each block
  static lastChainHeadTime = {};
  static pendingChainHeads = {};

  static async getChainHead(chain) {
    const lastRefresh = this.lastChainHeadTime[chain];
    if (lastRefresh && Date.now() - lastRefresh <= BLOCK_REFRESH_FREQUENCY) {
      return this.chainHeads[chain];
    }

    // Share a single refresh when multiple GraphQL requests need the same chain head.
    this.pendingChainHeads[chain] ??= EvmProviders.getBlockNumber(chain)
      .then((blockNumber) => {
        this.chainHeads[chain] = blockNumber;
        this.lastChainHeadTime[chain] = Date.now();
        return blockNumber;
      })
      .finally(() => {
        delete this.pendingChainHeads[chain];
      });

    return this.pendingChainHeads[chain];
  }

  // The number of blocks which the chain produces in this interval in ms
  static blocksPerInterval(chain, interval) {
    return Math.floor(interval / (BLOCK_FREQUENCY[chain] ?? 2000));
  }
}

module.exports = ChainState;
