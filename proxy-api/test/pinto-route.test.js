const original = process.env;
const gateway = 'https://api.subgraph.ormilabs.com/api/public/project/subgraphs/';
function configure({ endpoint = gateway + '<sg-id>/gn', id = 'pinto/1.2.7', type = 'ormi' } = {}) {
  process.env = {
    ...original,
    ENABLED_SUBGRAPHS: 'exchange,pinto,pintostalk',
    ENDPOINT_TYPES: type,
    ENDPOINTS: endpoint,
    ENDPOINT_SG_IDS: 'exchange2/1.3.0,' + id + ',pintostalk/1.12.3',
    ENDPOINT_RATE_LIMITS: '10,1000,10',
    ENDPOINT_UTILIZATION_PREFERENCE: '0.8',
    CACHE_GQL_URL: 'http://localhost:3000'
  };
  jest.resetModules();
  return jest.requireActual('../src/utils/env');
}
afterEach(() => {
  process.env = original;
});

test('selects the verified price deployment for the legacy Pinto production path only', () => {
  const env = configure();
  expect(env.underlyingUrl(0, 'pinto')).toBe(gateway + 'pinto-fast/1.4.1/gn');
  expect(env.underlyingUrl(0, 'exchange')).toBe(gateway + 'exchange2-release/1.3.1/gn');
  expect(env.underlyingUrl(0, 'pintostalk')).toBe(gateway + 'pintostalk-release/1.13.4/gn');
});

test.each(['pinto-fast/1.4.1', 'pinto/1.4.0', 'pinto/1.2.70', 'pinto/1.5.0', 'pinto/latest', 'pinto-dev/1.2.7'])(
  'does not override other releases or tags (%s)',
  (id) => expect(configure({ id }).underlyingUrl(0, 'pinto')).toBe(gateway + id + '/gn')
);

test('preserves endpoint selection and other providers', () => {
  const other = 'https://other.example.com/subgraphs/<sg-id>/gn';
  expect(configure({ endpoint: other }).underlyingUrl(0, 'pinto')).toBe(other.replace('<sg-id>', 'pinto/1.2.7'));
  expect(configure({ type: 'graph' }).underlyingUrl(0, 'pinto')).toBe(gateway + 'pinto/1.2.7/gn');
  expect(configure({ id: '' }).endpointsForSubgraph('pinto')).toEqual([]);
});

const farm = 'https://api.subgraph.ormilabs.com/api/example/subgraphs/';
test('starts on the verified Farm Exchange and Pintostalk releases after each restart', () => {
  for (const suffix of ['/gn', '/gn/', '/gn?test=1']) {
    const env = configure({ endpoint: farm + '<sg-id>' + suffix });
    expect(env.underlyingUrl(0, 'exchange')).toBe(farm + 'exchange2-release/1.3.1' + suffix);
    expect(env.underlyingUrl(0, 'pintostalk')).toBe(farm + 'pintostalk-release/1.13.4' + suffix);
    expect(env.underlyingUrl(0, 'pinto')).toBe(farm + 'pinto-fast/1.4.1' + suffix);
  }
});

test.each([
  'exchange2/1.3.00',
  'exchange2/1.3.2',
  'exchange2-fast/1.4.1',
  'exchange2-release/1.3.1',
  'exchange2/latest'
])('preserves explicit Exchange selection %s', (id) => {
  const endpoint = farm + id + '/gn';
  expect(configure({ endpoint }).underlyingUrl(0, 'exchange')).toBe(endpoint);
});

test('leaves non-Ormi and non-Exchange routes alone', () => {
  const endpoint = farm + 'exchange2/1.3.0/gn';
  const other = 'https://other.example.com/subgraphs/exchange2/1.3.0/gn';
  expect(configure({ endpoint: other }).underlyingUrl(0, 'exchange')).toBe(other);
  expect(configure({ endpoint, type: 'graph' }).underlyingUrl(0, 'exchange')).toBe(endpoint);
  expect(configure({ endpoint }).underlyingUrl(0, 'pintostalk')).toBe(endpoint);
});

test.each([
  'pintostalk/1.12.30',
  'pintostalk/1.13.0',
  'pintostalk-fast/1.13.1',
  'pintostalk-release/1.13.3',
  'pintostalk-release/1.13.4',
  'pintostalk-release/1.13.5',
  'pintostalk/latest'
])('preserves explicit Pintostalk selection %s', (id) => {
  const endpoint = farm + id + '/gn';
  expect(configure({ endpoint }).underlyingUrl(0, 'pintostalk')).toBe(endpoint);
});

test('limits the replay pin to the legacy Ormi Pintostalk path', () => {
  const endpoint = farm + 'pintostalk/1.12.3/gn';
  const other = 'https://other.example.com/subgraphs/pintostalk/1.12.3/gn';
  const query = farm + 'other/1/gn?next=/subgraphs/pintostalk/1.12.3/gn';
  expect(configure({ endpoint: other }).underlyingUrl(0, 'pintostalk')).toBe(other);
  expect(configure({ endpoint: query }).underlyingUrl(0, 'pintostalk')).toBe(query);
  expect(configure({ endpoint, type: 'graph' }).underlyingUrl(0, 'pintostalk')).toBe(endpoint);
  expect(configure({ endpoint }).underlyingUrl(0, 'exchange')).toBe(endpoint);
  expect(configure({ endpoint }).underlyingUrl(0, 'pinto')).toBe(endpoint);
});
