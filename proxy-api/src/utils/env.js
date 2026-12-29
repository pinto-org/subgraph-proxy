const RequestError = require('../error/request-error');
require('dotenv').config();

// Need to replace "<sg>" with the name/id of the subgraph to use
const ENDPOINTS = process.env.ENDPOINTS?.split('|');
const ENDPOINT_TYPES = process.env.ENDPOINT_TYPES?.split('|');
const ENDPOINT_RATE_LIMITS = process.env.ENDPOINT_RATE_LIMITS?.split('|').map((sg) =>
  sg.split(',').map((s) => parseInt(s))
);
const RATE_LIMIT_TYPE = process.env.RATE_LIMIT_TYPE?.split('|');
const ENDPOINT_UTILIZATION_PREFERENCE = process.env.ENDPOINT_UTILIZATION_PREFERENCE?.split('|').map((s) =>
  parseFloat(s)
);
const ENABLED_SUBGRAPHS = process.env.ENABLED_SUBGRAPHS?.split(',');
const ENDPOINT_SG_IDS = process.env.ENDPOINT_SG_IDS?.split('|').map((sg) => sg.split(','));
const EVM_RPC_URLS = process.env.EVM_RPC_URLS?.split(',');

const ENABLED_CRON_JOBS = process.env.ENABLED_CRON_JOBS?.split(',');

const ENDPOINT_TIMEOUT_MS = Number(process.env.ENDPOINT_TIMEOUT_MS || 25000);

const CACHE_GQL_URL = process.env.CACHE_GQL_URL;

// Validation
for (const endpointIds of ENDPOINT_SG_IDS) {
  if (endpointIds.length !== ENABLED_SUBGRAPHS.length) {
    throw new Error('Invalid environment configured: underlying subgraph ids could not pair with enabled subgraphs.');
  }
}

if (ENDPOINTS.length !== ENDPOINT_RATE_LIMITS.length || ENDPOINTS.length !== ENDPOINT_UTILIZATION_PREFERENCE.length) {
  throw new Error('Invalid environment configured: endpoin configuration incomplete');
}

if (ENDPOINT_UTILIZATION_PREFERENCE.some((u) => u < 0 || u > 1)) {
  throw new Error('Invalid environment configured: utilization out of range');
}

if (!Number.isInteger(ENDPOINT_TIMEOUT_MS) || ENDPOINT_TIMEOUT_MS <= 0) {
  throw new Error('Invalid environment configured: ENDPOINT_TIMEOUT_MS must be a number of milliseconds');
}

if (!CACHE_GQL_URL) {
  throw new Error('Invalid environment configured: CACHE_GQL_URL is not configured');
}

class EnvUtil {
  static throwOnInvalidName(subgraphName) {
    if (!ENABLED_SUBGRAPHS.includes(subgraphName)) {
      throw new RequestError(`Subgraph name '${subgraphName}' is not configured for use in this gateway.`);
    }
  }

  static underlyingUrl(endpointIndex, subgraphName) {
    if (!ENDPOINTS[endpointIndex]) {
      throw new Error(`Unsupported endpoint: ${endpointIndex}`);
    }
    const subgraphIndex = ENABLED_SUBGRAPHS.indexOf(subgraphName);
    if (subgraphIndex === -1) {
      throw new Error(`Unsupported subgraph: ${subgraphName}`);
    }
    const url = ENDPOINTS[endpointIndex].replace('<sg-id>', ENDPOINT_SG_IDS[endpointIndex][subgraphIndex]);
    // Select the verified Farm Exchange release before the first client is cached.
    if (subgraphName === 'exchange') {
      const { candidateUrl } = require('../services/pinto-readiness');
      return candidateUrl(subgraphName, ENDPOINT_TYPES[endpointIndex], url) ?? url;
    }
    // Pin the verified replay before caching the client. A later candidate
    // must not change this route until it receives a separate release review.
    if (
      subgraphName === 'pintostalk' &&
      ENDPOINT_TYPES[endpointIndex] === 'ormi' &&
      url.startsWith('https://api.subgraph.ormilabs.com/')
    ) {
      const path = new URL(url).pathname;
      const pinned = path.replace(
        /\/subgraphs\/pintostalk\/1\.12\.3\/gn(\/?)$/,
        '/subgraphs/pintostalk-release/1.13.4/gn$1'
      );
      return url.replace(path, pinned);
    }
    // Retire the legacy Ormi price route. Explicit future releases and other providers take precedence.
    if (
      subgraphName === 'pinto' &&
      ENDPOINT_TYPES[endpointIndex] === 'ormi' &&
      url.startsWith('https://api.subgraph.ormilabs.com/')
    ) {
      return url.replace(/\/subgraphs\/pinto\/1\.2\.7(?=\/gn\/?(?:[?#]|$))/, '/subgraphs/pinto-fast/1.4.1');
    }
    return url;
  }

  static endpointsForSubgraph(subgraphName) {
    const subgraphIndex = ENABLED_SUBGRAPHS.indexOf(subgraphName);
    const validIndices = [];
    for (let i = 0; i < ENDPOINTS.length; ++i) {
      if (ENDPOINT_SG_IDS[i][subgraphIndex]?.trim()) {
        validIndices.push(i);
      }
    }
    return validIndices;
  }

  static subgraphsForEndpoint(endpointIndex) {
    const subgraphNames = [];
    for (let i = 0; i < ENDPOINT_SG_IDS[endpointIndex].length; ++i) {
      if (ENDPOINT_SG_IDS[endpointIndex][i]?.trim()) {
        subgraphNames.push(ENABLED_SUBGRAPHS[i]);
      }
    }
    return subgraphNames;
  }

  // Getters for actual env values
  static getEndpoints() {
    return ENDPOINTS;
  }

  static getEndpointTypes() {
    return ENDPOINT_TYPES;
  }

  static getEndpointRateLimits() {
    return ENDPOINT_RATE_LIMITS;
  }

  static getEndpointRateLimitType(endpointIndex) {
    return RATE_LIMIT_TYPE[endpointIndex];
  }

  static getEndpointUtilizationPreference() {
    return ENDPOINT_UTILIZATION_PREFERENCE;
  }

  // Longest time in ms to wait for one response from an endpoint
  static getEndpointTimeout() {
    return ENDPOINT_TIMEOUT_MS;
  }

  static getEnabledSubgraphs() {
    return ENABLED_SUBGRAPHS;
  }

  static getEndpointSgIds() {
    return ENDPOINT_SG_IDS;
  }

  static getEvmRpcUrls() {
    return EVM_RPC_URLS;
  }

  static getEnabledCronJobs() {
    return ENABLED_CRON_JOBS?.filter((s) => s.length > 0) ?? [];
  }

  static getStatusCheckMaxUtilization() {
    return parseFloat(process.env?.STATUS_CHECK_MAX_UTILIZATION ?? '0');
  }

  static allowUnsyncd() {
    return process.env?.ALLOW_UNSYNCD === 'true';
  }

  static getGqlCacheEndpoint() {
    return CACHE_GQL_URL;
  }
}

module.exports = EnvUtil;
