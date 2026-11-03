/**
 * Delete a wallet, restore or create another in the same process, export, relaunch.
 * The SDK's logger is process-global, keeps its file open and can't tell wallets apart,
 * so these are the sequences where deleting and logging have to agree (#4351 reviews).
 */
jest.mock(
  'react-native-fs',
  () =>
    jest.requireActual<typeof import('../../../__tests__/helpers/inode-fs')>(
      '../../../__tests__/helpers/inode-fs',
    ).rnfs,
);

jest.mock('react-native-config', () => ({
  SPARK_TOKEN_IDENTIFIER: 'test-token-id',
  BREEZ_API_KEY: 'test-api-key',
}));

/** Each connect yields a fresh instance whose disconnect succeeds; tests can hold one. */
const mockConnect = jest.fn(async () => ({ disconnect: async () => undefined }));

jest.mock('@breeztech/breez-sdk-spark-react-native', () => ({
  Network: { Mainnet: 0, Regtest: 1 },
  Seed: { Mnemonic: jest.fn().mockImplementation((args: object) => args) },
  MaxFee: { create: (fee: object) => fee },
  MaxOnchainFee: { NetworkRecommended: jest.fn().mockImplementation((inner) => inner) },
  defaultConfig: () => ({}),
  connect: () => mockConnect(),
  initLogging: (logDir: string | undefined) =>
    jest
      .requireActual<typeof import('../../../__tests__/helpers/inode-fs')>(
        '../../../__tests__/helpers/inode-fs',
      )
      .initLogging(logDir),
}));

jest.mock('@app/self-custodial/logging', () => ({
  createSdkLogListener: () => ({ log: () => undefined }),
  recordErrorOnce: jest.fn(),
}));
jest.mock('@app/utils/storage/secureStorage', () => ({ __esModule: true, default: {} }));
jest.mock('@app/self-custodial/storage/account-index', () => ({}));
jest.mock('react-native-quick-crypto', () => ({}));

import {
  endProcess,
  everythingOnDisk,
  hasPath,
  holdNext,
  loggerStarts,
  readText,
  resetDisk,
  sdkWrites,
} from '../../../__tests__/helpers/inode-fs';

const NOW = new Date('2026-10-28T09:05:00Z');
const WALLET_A = 'Synced payment: wallet A paid lnbc1aaaa to alice@blink.sv';
const WALLET_B = 'Synced payment: wallet B received 2000 sats';

/** Lets every queued microtask, and every async step that needs only those, run first. */
const nextMacrotask = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

/** One app process: the lifecycle, deletion and export modules sharing its state. */
const launch = () => {
  let lifecycle: typeof import('@app/self-custodial/bridge/lifecycle') | undefined;
  let logFiles: typeof import('@app/self-custodial/diagnostics/sdk-log-files') | undefined;
  let exporter: typeof import('@app/self-custodial/diagnostics/export-sdk-logs') | undefined;
  jest.isolateModules(() => {
    lifecycle = jest.requireActual<typeof import('@app/self-custodial/bridge/lifecycle')>(
      '@app/self-custodial/bridge/lifecycle',
    );
    logFiles = jest.requireActual<typeof import('@app/self-custodial/diagnostics/sdk-log-files')>(
      '@app/self-custodial/diagnostics/sdk-log-files',
    );
    exporter = jest.requireActual<typeof import('@app/self-custodial/diagnostics/export-sdk-logs')>(
      '@app/self-custodial/diagnostics/export-sdk-logs',
    );
  });
  if (!(lifecycle && logFiles && exporter)) throw new Error('the modules did not load');
  const { initSdk, disconnectSdk, waitForSdkIdle, retireSdkStorage } = lifecycle;
  const { resetSdkLogs, finishPendingSdkLogReset } = logFiles;
  const { exportSdkLogs } = exporter;
  return {
    connectWallet: (storageDir = '/s') =>
      initSdk({
        mnemonic: 'm',
        storageDir,
        network: 0,
        leewaySatPerVbyte: 1,
        lnurlDomain: 'staging.blink.sv',
      }),
    disconnect: disconnectSdk,
    deleteWallet: resetSdkLogs,
    /** What use-delete-account does: wait out the wallet's SDK, then reset. */
    deleteWalletAfterTeardown: async (storageDir: string) => {
      retireSdkStorage(storageDir);
      const isSdkIdle = await waitForSdkIdle(storageDir, 1000);
      await resetSdkLogs({ readNothingThisSession: !isSdkIdle });
    },
    /** What SdkLogResetMount runs at app start. */
    appStarts: finishPendingSdkLogReset,
    exportText: async () => {
      const path = await exportSdkLogs('header\n', NOW);
      return path === null ? null : (readText(path) ?? null);
    },
    exportPath: () => exportSdkLogs('header\n', NOW),
  };
};

describe('deleting a wallet while the SDK logger runs', () => {
  beforeEach(() => {
    resetDisk();
  });

  it("exports the next wallet's lines without a restart, and never the deleted one's", async () => {
    const app = launch();
    await app.connectWallet();
    sdkWrites(WALLET_A);
    await expect(app.exportText()).resolves.toContain(WALLET_A);

    await app.deleteWallet();
    await expect(app.exportText()).resolves.toBeNull();

    await app.connectWallet();
    sdkWrites(WALLET_B);
    const exported = await app.exportText();

    expect(loggerStarts()).toBe(1);
    expect(exported).toContain(WALLET_B);
    expect(exported).not.toContain(WALLET_A);
  });

  it("leaves none of the deleted wallet's lines on disk after the next launch", async () => {
    const first = launch();
    await first.connectWallet();
    sdkWrites(WALLET_A);
    await first.exportText();
    await first.deleteWallet();
    await first.connectWallet();
    sdkWrites(WALLET_B);
    endProcess();

    const second = launch();
    await second.appStarts();
    await second.connectWallet();
    sdkWrites('next session');

    await expect(second.exportText()).resolves.toBe('header\n\n--- sdk.log ---\nnext session\n');
    expect(everythingOnDisk()).not.toContain(WALLET_A);
  });

  it('removes them at the next launch even if no wallet connects again', async () => {
    const first = launch();
    await first.connectWallet();
    sdkWrites(WALLET_A);
    await first.exportText();
    await first.deleteWallet();
    endProcess();

    await launch().appStarts();

    expect(everythingOnDisk()).not.toContain(WALLET_A);
  });

  it('removes them when the process stops right after the reset, before the wallet is gone', async () => {
    const first = launch();
    await first.connectWallet();
    sdkWrites(WALLET_A);
    // use-delete-account resets the logs first; the process stops before the mnemonic goes
    await first.deleteWallet();
    endProcess();

    await launch().appStarts();

    expect(everythingOnDisk()).not.toContain(WALLET_A);
  });

  it('exports nothing from before the reset when exporting ahead of the next app start', async () => {
    const first = launch();
    await first.connectWallet();
    sdkWrites(WALLET_A);
    await first.deleteWallet();
    await first.connectWallet();
    sdkWrites(WALLET_B);
    endProcess();

    await expect(launch().exportText()).resolves.toBeNull();
  });

  it("doesn't let an export that read the logs before the deletion write them back after it", async () => {
    const app = launch();
    await app.connectWallet();
    sdkWrites(WALLET_A);

    // the export is part-way through reading sdk.log when the wallet is deleted
    const release = holdNext('read', '/caches/breez-sdk-logs/sdk.log');
    const exporting = app.exportPath();
    await nextMacrotask();
    const deleting = app.deleteWallet();
    // let the deletion get as far as it can before the export reads on
    await nextMacrotask();
    release();
    const [builtPath] = await Promise.all([exporting, deleting]);

    expect(builtPath).not.toBeNull();
    expect(builtPath !== null && hasPath(builtPath)).toBe(false);
    expect(hasPath('/caches/breez-sdk-log-exports')).toBe(false);
    await expect(app.exportText()).resolves.toBeNull();
  });

  it('keeps out what a connect still in flight when its wallet was deleted writes', async () => {
    const WALLET_A_DIR = '/documents/breez-sdk-spark-mainnet/wallet-a';
    const app = launch();
    await app.connectWallet();

    // wallet A is still on its loading spinner when the user deletes it (#4351 self-review, finding 1)
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockConnect.mockImplementationOnce(async () => {
      await released;
      sdkWrites(WALLET_A);
      return { disconnect: async () => undefined };
    });
    const connectsBefore = mockConnect.mock.calls.length;
    const connectingA = app.connectWallet(WALLET_A_DIR);
    // useSdkLifecycle tears an aborted connect down as soon as it resolves
    const tearingDownA = connectingA.then((sdk) => app.disconnect(sdk));
    // the deletion starts once A's connect is past the point of no return
    await nextMacrotask();
    expect(mockConnect.mock.calls).toHaveLength(connectsBefore + 1);
    const deleting = app.deleteWalletAfterTeardown(WALLET_A_DIR);
    await nextMacrotask();
    release();
    await Promise.all([tearingDownA, deleting]);

    sdkWrites(WALLET_B);
    const exported = await app.exportText();

    expect(exported).toContain(WALLET_B);
    expect(exported).not.toContain(WALLET_A);
  });

  it('refuses a connect a stale lifecycle starts after its wallet was deleted', async () => {
    const WALLET_A_DIR = '/documents/breez-sdk-spark-mainnet/wallet-a';
    const app = launch();
    await app.connectWallet();

    // the lifecycle read A's mnemonic before the deletion and is still validating (#4351 review 4, finding 1)
    await app.deleteWalletAfterTeardown(WALLET_A_DIR);
    mockConnect.mockImplementationOnce(async () => {
      sdkWrites(WALLET_A);
      return { disconnect: async () => undefined };
    });
    await expect(app.connectWallet(WALLET_A_DIR)).rejects.toThrow('being deleted');

    sdkWrites(WALLET_B);
    const exported = await app.exportText();

    expect(exported).toContain(WALLET_B);
    expect(exported).not.toContain(WALLET_A);
  });
});
