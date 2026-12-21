import { existsSync } from 'node:fs';
import path from 'node:path';

const PACKAGE = '@meawallet/react-native-mpp';

/** Where scripts/install-meawallet-mpp.sh vendors the MeaWallet push provisioning SDK, on
 *  machines that can reach MeaWallet's registry. The script leaves a copy there only once
 *  it is verified, so the Metro and React Native configs link it whenever it is there, and
 *  read both from here so they never disagree. */
export const root = path.resolve(import.meta.dirname, '../vendor/meawallet/react-native-mpp');

export const isInstalled = (dir: string = root): boolean =>
  existsSync(path.join(dir, 'package.json'));

/** Metro's extraNodeModules entry for the vendored SDK, empty without it: the app's
 *  optional require of the package then fails and no wallet is offered. */
export const meawalletMppModules = (dir: string = root): Record<string, string> =>
  isInstalled(dir) ? { [PACKAGE]: dir } : {};

/** The React Native CLI's dependencies entry that links the vendored SDK's native code,
 *  empty without it. */
export const meawalletMppDependencies = (dir: string = root): Record<string, { root: string }> =>
  isInstalled(dir) ? { [PACKAGE]: { root: dir } } : {};
