const { GraphQLClient } = require('graphql-request');
const EnvUtil = require('../utils/env');
const BottleneckLimiters = require('../utils/load/bottleneck-limiters');
const EndpointTimeoutError = require('../error/endpoint-timeout-error');

class SubgraphClients {
  // Stores the clients, key format endpointIndex-subgraphName (based on the ordering in .env)
  static clients = {};

  static getClient(endpointIndex, subgraphName) {
    const key = `${endpointIndex}-${subgraphName}`;
    if (!this.clients[key]) {
      this.clients[key] = new GraphQLClient(EnvUtil.underlyingUrl(endpointIndex, subgraphName));
    }
    return this.clients[key];
  }

  static async makeCallableClient(endpointIndex, subgraphName) {
    const callableClient = async (query, variables) => {
      const client = this.getClient(endpointIndex, subgraphName);
      // Covers the entire response. The time spent waiting for the limiter is not included.
      const signal = AbortSignal.timeout(EnvUtil.getEndpointTimeout());
      try {
        // The client does not accept an empty string here
        return await client.request({ document: query || ' ', variables, signal });
      } catch (e) {
        throw signal.aborted ? new EndpointTimeoutError() : e;
      }
    };
    const limiterWrapped = await BottleneckLimiters.wrap(endpointIndex, subgraphName, callableClient);
    return limiterWrapped;
  }
}

module.exports = SubgraphClients;
