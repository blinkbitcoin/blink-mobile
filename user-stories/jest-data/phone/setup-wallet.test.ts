/*
 * With the wallet library switched on (STORY_BREEZ_NODE names Breez's build of it for this
 * computer), setup.ts gives the app that library and the key it asks for. The build here is
 * an empty one: what the library itself does is wallet.ts's to hold.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'wallet-build-'));
writeFileSync(
  join(folder, 'build.js'),
  "module.exports = { defaultConfig: () => 'of the build' };",
);
writeFileSync(join(folder, 'breez_sdk_spark_wasm.d.ts'), '');

const { STORY_BREEZ_NODE, BREEZ_API_KEY } = process.env;
process.env.STORY_BREEZ_NODE = join(folder, 'build.js');
process.env.BREEZ_API_KEY = 'a key of this test';
// Set up once more, as a run with the library on is from the start. The listeners for a promise
// nobody handles are the computer's own and in place already: a second set would outlive this file.
jest.resetModules();
jest.doMock('./system', () => ({
  ...jest.requireActual('./system'),
  installRejections: () => () => {},
}));
jest.requireActual('./setup');

const restore = (name: string, value: string | undefined) => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};
afterAll(() => {
  restore('STORY_BREEZ_NODE', STORY_BREEZ_NODE);
  restore('BREEZ_API_KEY', BREEZ_API_KEY);
  rmSync(folder, { recursive: true });
});

it('gives the app the build the run names', () => {
  const wallet = jest.requireMock('@breeztech/breez-sdk-spark-react-native');
  expect(wallet.defaultConfig()).toBe('of the build');
});

it('gives the app the key the run has, and leaves its other settings as they were', () => {
  const config = jest.requireMock('react-native-config');
  expect(config.BREEZ_API_KEY).toBe('a key of this test');
  expect(config.default).toMatchObject({
    BREEZ_API_KEY: 'a key of this test',
    SPARK_TOKEN_IDENTIFIER: 'test-token-id',
  });
});
