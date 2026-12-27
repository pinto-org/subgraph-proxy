const SubgraphProxyService = require('../src/services/subgraph-proxy-service');
const SubgraphState = require('../src/utils/state/subgraph');
const EndpointBalanceUtil = require('../src/utils/load/endpoint-balance');
const SubgraphClients = require('../src/datasources/subgraph-clients');
const ChainState = require('../src/utils/state/chain');
const RequestError = require('../src/error/request-error');
const EndpointError = require('../src/error/endpoint-error');
const EndpointTimeoutError = require('../src/error/endpoint-timeout-error');
const { captureAndReturn } = require('./utils/capture-args');

const beanResponse = require('./mock-responses/bean.json');
const beanBehindResponse = require('./mock-responses/beanBehind.json');
const beanFarBehindResponse = require('./mock-responses/beanFarBehind.json');
const beanNewDeploymentResponse = require('./mock-responses/beanNewDeployment.json');
const beanOldVersionResponse = require('./mock-responses/beanOldVersion.json');
const RateLimitError = require('../src/error/rate-limit-error');
const EnvUtil = require('../src/utils/env');
const SubgraphStatusService = require('../src/services/subgraph-status-service');
const FatalEndpointError = require('../src/error/fatal-endpoint-error');
const responseBlock = beanResponse._meta.block.number;
const responseBehindBlock = beanBehindResponse._meta.block.number;
const newDeploymentBlock = beanNewDeploymentResponse._meta.block.number;

// For capturing arguments to EndpointBalanceUtil.chooseEndpoint
let endpointArgCapture;
const _getQueryResult = (minBlock = Number.MAX_SAFE_INTEGER) =>
  SubgraphProxyService._getQueryResult('bean', 'graphql query', undefined, minBlock);

describe('Subgraph Proxy - Core', () => {
  beforeEach(() => {
    // Clears call history (NOT implementations)
    jest.clearAllMocks();
    jest.spyOn(SubgraphClients, 'makeCallableClient').mockReset();
    // Reset static members between test
    for (const property of Object.keys(SubgraphState)) {
      SubgraphState[property] = {};
    }
  });

  beforeAll(() => {
    jest.spyOn(ChainState, 'getChainHead').mockResolvedValue(responseBlock);
    jest.spyOn(EnvUtil, 'endpointsForSubgraph').mockReturnValue([0, 1]);
  });

  test('Can successfully update the global state', async () => {
    SubgraphState.updateStatesWithResult(0, 'bean', beanResponse, []);
    expect(SubgraphState.getEndpointBlock(0, 'bean')).toEqual(responseBlock);
    expect(SubgraphState.getEndpointChain(0, 'bean')).toEqual('ethereum');
    expect(SubgraphState.getEndpointVersion(0, 'bean')).toEqual('2.3.1');
    expect(SubgraphState.getEndpointDeployment(0, 'bean')).toEqual('QmXXZrhjqb4ygSWVgkPYBWJ7AzY4nKEUqiN5jnDopWBSCD');

    // Subgraph is behind, should not affect endpoint 0
    SubgraphState.updateStatesWithResult(0, 'bean', beanBehindResponse, []);
    expect(SubgraphState.getEndpointBlock(0, 'bean')).toEqual(responseBlock);
    SubgraphState.updateStatesWithResult(1, 'bean', beanBehindResponse, []);
    expect(SubgraphState.getEndpointBlock(1, 'bean')).toEqual(responseBehindBlock);

    SubgraphState.updateStatesWithResult(0, 'bean', beanNewDeploymentResponse, []);
    expect(SubgraphState.getEndpointBlock(0, 'bean')).toEqual(newDeploymentBlock);
    expect(SubgraphState.getEndpointVersion(0, 'bean')).toEqual('2.3.2');
  });

  describe('Core retry logic', () => {
    let originalSetTimeout;

    beforeEach(() => {
      endpointArgCapture = [];
      // Mock setTimeout to execute immediately
      originalSetTimeout = global.setTimeout;
      global.setTimeout = jest.fn((fn, delay) => {
        // Execute the callback immediately
        if (typeof fn === 'function') {
          fn();
        }
        return 1; // Return a mock timer ID
      });
      jest
        .spyOn(EndpointBalanceUtil, 'chooseEndpoint')
        .mockReset()
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 1, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, -1, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args));
      jest.spyOn(SubgraphState, 'getLatestSubgraphErrorCheck').mockReturnValue(undefined);
      jest.spyOn(SubgraphState, 'getEndpointChain').mockReturnValue('ethereum');
    });

    afterEach(() => {
      // Restore setTimeout
      global.setTimeout = originalSetTimeout;
    });

    test('Initial endpoint succeeds', async () => {
      jest.spyOn(SubgraphClients, 'makeCallableClient').mockResolvedValueOnce(async () => beanResponse);
      await expect(_getQueryResult()).resolves.not.toThrow();

      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(1);
      expect(endpointArgCapture[0]).toEqual(['bean', [], [], null]);
    });
    test('Second endpoint succeeds', async () => {
      jest
        .spyOn(SubgraphClients, 'makeCallableClient')
        .mockImplementationOnce(async () => async () => {
          throw new Error('Generic failure reason');
        })
        .mockResolvedValueOnce(async () => beanResponse);

      await expect(_getQueryResult()).resolves.not.toThrow();

      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(2);
      expect(endpointArgCapture[0]).toEqual(['bean', [], [], null]);
      expect(endpointArgCapture[1]).toEqual(['bean', [0], [0], null]);
    });
    test('Both endpoints fail - user error', async () => {
      jest
        .spyOn(SubgraphClients, 'makeCallableClient')
        .mockImplementationOnce(async () => async () => {
          throw new Error('Generic failure reason');
        })
        .mockImplementationOnce(async () => async () => {
          throw new Error('Generic failure reason');
        });
      jest.spyOn(SubgraphStatusService, 'checkFatalError').mockResolvedValue(undefined);

      await expect(_getQueryResult()).rejects.toThrow(RequestError);
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(4);
      expect(endpointArgCapture[0]).toEqual(['bean', [], [], null]);
      expect(endpointArgCapture[1]).toEqual(['bean', [0], [0], null]);
      expect(endpointArgCapture[2]).toEqual(['bean', [0, 1], [0, 1], null]);
      expect(endpointArgCapture[3]).toEqual(['bean']);
    });
    test('Both endpoints fail - endpoint error', async () => {
      jest.spyOn(SubgraphClients, 'makeCallableClient').mockImplementation(async () => async () => {
        throw new Error('Generic failure reason');
      });
      jest.spyOn(SubgraphStatusService, 'checkFatalError').mockResolvedValue('Fatal error string');

      await expect(SubgraphProxyService._getQueryResult('beanstalk', 'graphql query')).rejects.toThrow(
        FatalEndpointError
      );
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(4);
      expect(endpointArgCapture[0]).toEqual(['beanstalk', [], [], null]);
      expect(endpointArgCapture[1]).toEqual(['beanstalk', [0], [0], null]);
      expect(endpointArgCapture[2]).toEqual(['beanstalk', [0, 1], [0, 1], null]);
      expect(endpointArgCapture[3]).toEqual(['beanstalk']);
    });
    test('Second endpoint succeeds after the first timed out', async () => {
      jest
        .spyOn(SubgraphClients, 'makeCallableClient')
        .mockImplementationOnce(async () => async () => {
          throw new EndpointTimeoutError();
        })
        .mockResolvedValueOnce(async () => beanResponse);

      await expect(_getQueryResult()).resolves.not.toThrow();

      expect(endpointArgCapture[1]).toEqual(['bean', [0], [0], null]);
      // Avoided by the next requests
      expect(SubgraphState.isRecentlyHavingError(0, 'bean')).toBe(true);
    });
    test('Both endpoints time out', async () => {
      jest.spyOn(SubgraphClients, 'makeCallableClient').mockImplementation(async () => async () => {
        throw new EndpointTimeoutError();
      });
      const checkFatalError = jest.spyOn(SubgraphStatusService, 'checkFatalError').mockResolvedValue(undefined);

      await expect(_getQueryResult()).rejects.toMatchObject({ statusCode: 504 });
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(3);
      expect(checkFatalError).not.toHaveBeenCalled();
    });
    test('One endpoint times out - user error on the other', async () => {
      jest
        .spyOn(SubgraphClients, 'makeCallableClient')
        .mockImplementationOnce(async () => async () => {
          throw new EndpointTimeoutError();
        })
        .mockImplementationOnce(async () => async () => {
          throw new Error('Generic failure reason');
        });
      jest.spyOn(SubgraphStatusService, 'checkFatalError').mockResolvedValue(undefined);

      const error = await _getQueryResult().catch((e) => e);
      expect(error).toBeInstanceOf(RequestError);
      expect(error.message).toEqual('Generic failure reason');
    });
    test('One endpoint is out of sync', async () => {
      jest
        .spyOn(SubgraphClients, 'makeCallableClient')
        .mockResolvedValueOnce(async () => beanNewDeploymentResponse)
        .mockResolvedValueOnce(async () => beanResponse);

      await expect(_getQueryResult()).resolves.not.toThrow();

      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(2);
      expect(endpointArgCapture[1]).toEqual(['bean', [0], [0], null]);
    });
    describe('Both endpoints are out of sync', () => {
      beforeEach(() => {
        jest.spyOn(SubgraphClients, 'makeCallableClient').mockResolvedValue(async () => beanNewDeploymentResponse);
      });
      afterEach(() => {
        jest.spyOn(EnvUtil, 'allowUnsyncd').mockReturnValue(false);
      });
      test('Rejects', async () => {
        await expect(_getQueryResult()).rejects.toThrow(EndpointError);

        expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(3);
        expect(endpointArgCapture[1]).toEqual(['bean', [0], [0], null]);
        expect(endpointArgCapture[2]).toEqual(['bean', [0, 1], [0, 1], null]);
      });
      test('Resolves on env bypass', async () => {
        jest.spyOn(EnvUtil, 'allowUnsyncd').mockReturnValue(true);
        await expect(_getQueryResult()).resolves.not.toThrow();

        expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(1);
        expect(endpointArgCapture[0]).toEqual(['bean', [], [], null]);
      });
      test('Resolves on lower minimum indexed block', async () => {
        await expect(_getQueryResult(newDeploymentBlock)).resolves.not.toThrow();

        expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(1);
        expect(endpointArgCapture[0]).toEqual(['bean', [], [], newDeploymentBlock]);
      });
    });
    describe('Old subgraph version is not accepted', () => {
      beforeEach(() => {
        jest
          .spyOn(EndpointBalanceUtil, 'chooseEndpoint')
          .mockReset()
          .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args))
          .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 1, ...args))
          .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args));
        // Old version will be served on endpoint 0 as 2.3.0
        SubgraphState.setEndpointBlock(1, 'bean', responseBlock);
        SubgraphState.setEndpointVersion(1, 'bean', '2.3.1');
      });
      test('Unless newer fails', async () => {
        jest
          .spyOn(SubgraphClients, 'makeCallableClient')
          .mockResolvedValueOnce(async () => beanOldVersionResponse)
          .mockImplementationOnce(async () => async () => {
            throw new Error('Generic failure reason');
          })
          .mockResolvedValueOnce(async () => beanOldVersionResponse);

        await expect(_getQueryResult()).resolves.not.toThrow();
        expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(3);
        expect(endpointArgCapture[1]).toEqual(['bean', [0], [0], null]);
        expect(endpointArgCapture[2]).toEqual(['bean', [1], [0, 1], null]);
      });
      test('Unless newer becomes out of sync', async () => {
        jest
          .spyOn(SubgraphClients, 'makeCallableClient')
          .mockResolvedValueOnce(async () => beanOldVersionResponse)
          .mockResolvedValueOnce(async () => beanFarBehindResponse)
          .mockResolvedValueOnce(async () => beanOldVersionResponse);

        await expect(_getQueryResult()).resolves.not.toThrow();
        expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(3);
        expect(endpointArgCapture[1]).toEqual(['bean', [0], [0], null]);
        expect(endpointArgCapture[2]).toEqual(['bean', [1], [0, 1], null]);
      });
    });
    test('User explicitly queries far past block', async () => {
      jest.spyOn(SubgraphClients, 'makeCallableClient').mockImplementationOnce(async () => async () => {
        throw new Error(
          `only has data starting at block number 500 and data for block number ${responseBlock + 1000} is therefore not yet available`
        );
      });

      await expect(_getQueryResult()).rejects.toThrow(RequestError);
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(1);
    });
    test('User explicitly queries far future block', async () => {
      jest.spyOn(SubgraphClients, 'makeCallableClient').mockImplementationOnce(async () => async () => {
        throw new Error(
          `has only indexed up to block number 1 and data for block number ${responseBlock + 1000} is therefore not yet available`
        );
      });

      await expect(_getQueryResult()).rejects.toThrow(RequestError);
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(1);
    });
    test('User explicitly queries current block that is indexed but temporarily unavailable', async () => {
      // Request fails the first 2 times, and succeeds on the third
      jest
        .spyOn(SubgraphClients, 'makeCallableClient')
        .mockImplementationOnce(async () => async () => {
          throw new Error(
            `has only indexed up to block number 20581042 and data for block number ${responseBlock} is therefore not yet available`
          );
        })
        .mockImplementationOnce(async () => async () => {
          throw new Error(
            `has only indexed up to block number 20581042 and data for block number ${responseBlock} is therefore not yet available`
          );
        })
        .mockResolvedValueOnce(async () => beanResponse);

      // Different logic here to prevent returning -1 on third invocation
      jest
        .spyOn(EndpointBalanceUtil, 'chooseEndpoint')
        .mockReset()
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 1, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args));

      await expect(_getQueryResult()).resolves.not.toThrow();
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(3);
      expect(endpointArgCapture[1]).toEqual(['bean', [], [0], null]);
      expect(endpointArgCapture[2]).toEqual(['bean', [], [0, 1], null]);
    });
    test('Latest known indexed block is temporarily unavailable', async () => {
      jest
        .spyOn(EndpointBalanceUtil, 'chooseEndpoint')
        .mockReset()
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 1, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args));

      jest
        .spyOn(SubgraphClients, 'makeCallableClient')
        .mockResolvedValueOnce(async () => beanResponse)
        .mockResolvedValueOnce(async () => beanBehindResponse)
        .mockResolvedValueOnce(async () => beanBehindResponse)
        .mockResolvedValueOnce(async () => beanResponse);
      // Initial query that gets the latest block successfully
      await expect(_getQueryResult()).resolves.not.toThrow();
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(1);

      // Second query that fails to get the latest block on first 2 attempts
      await expect(_getQueryResult()).resolves.not.toThrow();
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(4);
      expect(endpointArgCapture[2]).toEqual(['bean', [], [0], null]);
      expect(endpointArgCapture[3]).toEqual(['bean', [], [0, 1], null]);
    });
    test('Does not retry endpoints with block error if they are out of sync', async () => {
      jest
        .spyOn(EndpointBalanceUtil, 'chooseEndpoint')
        .mockReset()
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 0, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, 1, ...args))
        .mockImplementationOnce((...args) => captureAndReturn(endpointArgCapture, -1, ...args));

      const indexedBlock = 500;
      const minRequiredBlock = 1000;
      jest
        .spyOn(SubgraphClients, 'makeCallableClient')
        .mockImplementationOnce(async () => async () => {
          throw new Error(
            `has only indexed up to block number ${indexedBlock} and data for block number ${minRequiredBlock} is therefore not yet available`
          );
        })
        .mockImplementationOnce(async () => async () => {
          throw new Error(
            `has only indexed up to block number ${indexedBlock} and data for block number ${minRequiredBlock} is therefore not yet available`
          );
        });

      await expect(_getQueryResult(minRequiredBlock)).rejects.toThrow();
      expect(EndpointBalanceUtil.chooseEndpoint).toHaveBeenCalledTimes(3);
      expect(endpointArgCapture[1]).toEqual(['bean', [0], [0], minRequiredBlock]);
      expect(endpointArgCapture[2]).toEqual(['bean', [0, 1], [0, 1], minRequiredBlock]);
    });
  });

  test('Accepts a requested block which is up to 10 seconds ahead of the known chain head', async () => {
    jest.spyOn(SubgraphState, 'getEndpointChain').mockReturnValueOnce('base').mockReturnValueOnce('base');
    const failedBlock = (requested) =>
      SubgraphProxyService._failedBlockException(
        new Error(
          `has only indexed up to block number ${responseBlock - 30} and data for block number ${requested} is therefore not yet available`
        ),
        0,
        'bean'
      );
    await expect(failedBlock(responseBlock + 50)).resolves.toBe(responseBlock + 50);
    await expect(failedBlock(responseBlock + 51)).rejects.toThrow(RequestError);
  });

  describe('Retry limit', () => {
    let now;
    let pauses;

    beforeEach(() => {
      now = Date.now();
      pauses = [];
      jest.spyOn(Date, 'now').mockImplementation(() => now);
      jest.spyOn(global, 'setTimeout').mockImplementation((fn, delay) => {
        now += delay;
        pauses.push(delay);
        fn();
      });
      jest.spyOn(EnvUtil, 'endpointsForSubgraph').mockReturnValue([0]);
      jest.spyOn(EndpointBalanceUtil, 'chooseEndpoint').mockReset().mockResolvedValue(0);
      jest.spyOn(SubgraphState, 'getEndpointChain').mockReturnValue('ethereum');
    });
    afterEach(() => {
      Date.now.mockRestore();
      global.setTimeout.mockRestore();
      jest.spyOn(EnvUtil, 'endpointsForSubgraph').mockReturnValue([0, 1]);
    });

    test.each([
      [
        'the requested block does not get indexed',
        `has only indexed up to block number 20581042 and data for block number ${responseBlock} is therefore not yet available`,
        'Subgraph has not indexed up to the latest block (currently at 20581042).',
        [500, 4000, 500, 8000, 500, 16000, 500]
      ],
      [
        'the endpoint keeps failing',
        'Store error: database unavailable',
        'The subgraph is currently unable to process this request. Please try again later.',
        [4000, 8000, 16000]
      ]
    ])('Gives up if %s', async (_, reason, message, expectedPauses) => {
      jest.spyOn(SubgraphClients, 'makeCallableClient').mockResolvedValue(async () => {
        throw new Error(reason);
      });

      const error = await _getQueryResult(responseBlock).catch((e) => e);
      expect(error).toBeInstanceOf(EndpointError);
      expect(error).toMatchObject({ statusCode: 503, message });
      expect(pauses).toEqual(expectedPauses);
    });
  });

  test('No endpoints are available', async () => {
    // The initial request is rejected, no endpoints are available to service this request
    jest.spyOn(EndpointBalanceUtil, 'chooseEndpoint').mockReturnValueOnce(-1);

    await expect(_getQueryResult()).rejects.toThrow(RateLimitError);
  });
});
