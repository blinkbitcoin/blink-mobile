/*
 * With a key for the wallet library (BREEZ_API_KEY), setup.ts gives the app Breez's build of it
 * for a computer, and the key it asks for. Nothing here connects a wallet: what the library does
 * for the app is wallet.ts's to hold.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const versionOf = (name: string): string =>
  JSON.parse(readFileSync(join('node_modules/@breeztech', name, 'package.json'), 'utf8')).version;

const { BREEZ_API_KEY } = process.env;
process.env.BREEZ_API_KEY = 'a key of this test';
// Set up once more, as a run with a key is from the start.
jest.resetModules();
jest.requireActual('./setup');

afterAll(() => {
  if (BREEZ_API_KEY === undefined) delete process.env.BREEZ_API_KEY;
  else process.env.BREEZ_API_KEY = BREEZ_API_KEY;
});

it('gives the app the build for a computer, in the shapes of the phone package', () => {
  const library = jest.requireMock('@breeztech/breez-sdk-spark-react-native');
  expect(library.defaultConfig(library.Network.Regtest)).toMatchObject({
    network: library.Network.Regtest,
  });
});

it('has the two builds of one version, so a story plays the library the app ships', () => {
  expect(versionOf('breez-sdk-spark')).toBe(versionOf('breez-sdk-spark-react-native'));
});

it('gives the app the key the run has, and leaves its other settings as they were', () => {
  const config = jest.requireMock('react-native-config');
  expect(config.BREEZ_API_KEY).toBe('a key of this test');
  expect(config.default).toMatchObject({
    BREEZ_API_KEY: 'a key of this test',
    SPARK_TOKEN_IDENTIFIER: 'test-token-id',
  });
});
