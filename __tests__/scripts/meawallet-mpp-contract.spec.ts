import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const CONTRACT_CONFIG = path.join(ROOT, 'scripts/tsconfig.meawallet-mpp-contract.json');
const SDK_TYPES = path.join(ROOT, 'vendor/meawallet/react-native-mpp/lib/typescript/index.d.ts');
const TSC = path.join(ROOT, 'node_modules/@typescript/native/bin/tsc');

/** The type errors compiling the contract reports, as readable lines. TypeScript 7 ships no
 *  JavaScript API, so the compiler runs as the type check does, on its own config. */
const contractErrors = (): string[] => {
  const { stdout, stderr } = spawnSync(process.execPath, [TSC, '--noEmit', '-p', CONTRACT_CONFIG], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return `${stdout}${stderr}`.split('\n').filter((line) => line.includes('error TS'));
};

/** Only where the SDK is vendored: elsewhere there are no types to check against, and
 *  the build goes without the SDK anyway. */
const describeWithSdk = existsSync(SDK_TYPES) ? describe : describe.skip;

describeWithSdk('the SDK slice the app types by hand', () => {
  it("still matches the vendored package's own types", () => {
    expect(contractErrors()).toEqual([]);
  });
});
