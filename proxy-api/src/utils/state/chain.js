const EvmProviders = require('../../datasources/evm-providers');

// Acceptable if the chain head remains within 5 blocks
const BLOCK_REFRESH_FREQUENCY = 5000;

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
}

module.exports = ChainState;
