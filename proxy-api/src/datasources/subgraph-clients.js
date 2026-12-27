const { GraphQLClient } = require('graphql-request');
const EnvUtil = require('../utils/env');
const BottleneckLimiters = require('../utils/load/bottleneck-limiters');
const EndpointConnectionError = require('../error/endpoint-connection-error');
const EndpointTimeoutError = require('../error/endpoint-timeout-error');

class SubgraphClients {
  // Stores the clients, key format endpointIndex-subgraphName (based on the ordering in .env)
  static clients = {};

  static getClient(endpointIndex, subgraphName) {
    const key = `${endpointIndex}-${subgraphName}`;
    if (!this.clients[key]) {
      // The client's default is an older implementation which rejects compressed responses on recent versions of Node.
      this.clients[key] = new GraphQLClient(EnvUtil.underlyingUrl(endpointIndex, subgraphName), { fetch });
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
        if (signal.aborted) {
          throw new EndpointTimeoutError();
        }
        // Without a usable response, the error describes the connection and not the query of the user
        if (!e.response) {
          console.log(`No response from e-${endpointIndex} for ${subgraphName}: ${e.cause?.code ?? e.name}`);
          throw new EndpointConnectionError();
        }
        throw e;
      }
    };
    const limiterWrapped = await BottleneckLimiters.wrap(endpointIndex, subgraphName, callableClient);
    return limiterWrapped;
  }
}

module.exports = SubgraphClients;
