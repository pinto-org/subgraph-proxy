const http = require('http');
const zlib = require('zlib');
const SubgraphClients = require('../src/datasources/subgraph-clients');
const BottleneckLimiters = require('../src/utils/load/bottleneck-limiters');
const EnvUtil = require('../src/utils/env');
const EndpointTimeoutError = require('../src/error/endpoint-timeout-error');
const EndpointConnectionError = require('../src/error/endpoint-connection-error');
const RequestError = require('../src/error/request-error');
const SubgraphProxyService = require('../src/services/subgraph-proxy-service');
const SubgraphState = require('../src/utils/state/subgraph');

describe('Endpoint timeout', () => {
  let server;
  let respond;

  beforeAll(async () => {
    server = http.createServer((req, res) => respond(req, res));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    BottleneckLimiters.wrap = async (_endpointIndex, _subgraphName, fn) => fn;
    EnvUtil.underlyingUrl.mockReturnValue(`http://127.0.0.1:${server.address().port}/subgraph-path`);
    EnvUtil.getEndpointTimeout.mockReturnValue(100);
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const request = async (query = '{ beans { id } }') => (await SubgraphClients.makeCallableClient(0, 'bean'))(query);
  const sendJson = (res, value) => {
    const body = JSON.stringify(value);
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': body.length });
    res.end(body);
  };

  test('Returns a response which arrives in time', async () => {
    respond = (_, res) => sendJson(res, { data: { beans: [] } });
    await expect(request()).resolves.toEqual({ beans: [] });
  });

  test('Keeps the reason when the endpoint responds with an error', async () => {
    respond = (_, res) => sendJson(res, { errors: [{ message: 'Unexpected end of input' }] });
    await expect(request()).rejects.toThrow('Unexpected end of input');
    await expect(request('')).rejects.toThrow('Unexpected end of input');
  });

  test.each([
    ['does not respond', () => {}],
    [
      'stops in the middle of the response',
      (_, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.write('{"data":');
      }
    ],
    ['responds too late', (_, res) => setTimeout(() => sendJson(res, { data: {} }), 300).unref()]
  ])('Gives up if the endpoint %s', async (_, handler) => {
    let closed;
    respond = (req, res) => {
      closed = new Promise((resolve) => res.on('close', resolve));
      handler(req, res);
    };
    const error = await request().catch((e) => e);
    expect(error).toBeInstanceOf(EndpointTimeoutError);
    expect(error).toMatchObject({ statusCode: 504, showMessage: true });
    expect(error.message).not.toContain('subgraph-path');
    // The connection does not remain open
    await closed;
  });

  test('Accepts a compressed response of unknown length', async () => {
    const beans = Array.from({ length: 20000 }, (_, i) => ({ id: `${i}` }));
    respond = (_, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' });
      const gzip = zlib.createGzip();
      gzip.pipe(res);
      gzip.end(JSON.stringify({ data: { beans } }));
    };
    await expect(request()).resolves.toEqual({ beans });
  });

  test.each([
    ['closes the connection', (req) => req.socket.destroy()],
    [
      'closes the connection during the response',
      (req, res) => {
        res.writeHead(200, { 'content-type': 'application/json', 'content-length': 1000 });
        res.write('{"data":', () => req.socket.destroy());
      }
    ]
  ])('Reports an endpoint which %s', async (_, handler) => {
    jest.spyOn(console, 'log').mockImplementationOnce(() => {});
    respond = handler;
    const error = await request().catch((e) => e);
    expect(error).toBeInstanceOf(EndpointConnectionError);
    expect(error).toMatchObject({
      statusCode: 502,
      showMessage: true,
      message: 'The subgraph could not be reached. Please try again later.'
    });
  });

  test('Prefers the reason from an endpoint which did respond', async () => {
    jest.spyOn(EnvUtil, 'endpointsForSubgraph').mockReturnValue([0, 1]);
    jest.spyOn(SubgraphState, 'getLatestSubgraphErrorCheck').mockReturnValue(new Date());
    jest.spyOn(SubgraphState, 'allHaveErrors').mockReturnValue(false);
    const fail = (...errors) =>
      SubgraphProxyService._throwFailureReason('bean', errors, {
        getFailedEndpoints: () => [0, 1],
        getUnsyncdEndpoints: () => [],
        getStaleEndpoints: () => []
      });
    await expect(fail(new EndpointConnectionError(), new Error('bad query'))).rejects.toEqual(
      new RequestError('bad query')
    );
    await expect(fail(new EndpointTimeoutError(), new EndpointConnectionError())).rejects.toBeInstanceOf(
      EndpointConnectionError
    );
    await expect(fail(new EndpointTimeoutError(), new EndpointTimeoutError())).rejects.toBeInstanceOf(
      EndpointTimeoutError
    );
  });

  describe('Configuration', () => {
    const originalEnv = process.env;
    const loadTimeout = (value) => {
      process.env = {
        ...originalEnv,
        ENDPOINTS: 'https://example.com/<sg-id>',
        ENDPOINT_RATE_LIMITS: '1,1000,1',
        ENDPOINT_UTILIZATION_PREFERENCE: '1',
        ENABLED_SUBGRAPHS: 'bean',
        ENDPOINT_SG_IDS: 'bean',
        CACHE_GQL_URL: 'https://example.com',
        ENDPOINT_TIMEOUT_MS: value
      };
      let timeout;
      jest.isolateModules(() => {
        timeout = jest.requireActual('../src/utils/env').getEndpointTimeout();
      });
      return timeout;
    };

    afterEach(() => {
      process.env = originalEnv;
    });

    test('Is optional', () => {
      expect(loadTimeout('')).toEqual(25000);
      expect(loadTimeout('40000')).toEqual(40000);
    });
    test.each(['0', '-1', '30s'])('Rejects %s', (value) => {
      expect(() => loadTimeout(value)).toThrow('ENDPOINT_TIMEOUT_MS');
    });
  });
});
