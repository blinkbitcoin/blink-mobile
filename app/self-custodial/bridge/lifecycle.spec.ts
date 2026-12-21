/* eslint-disable camelcase */
const mockConfig: Record<string, string | undefined> = {
  SPARK_TOKEN_IDENTIFIER: 'test-token-id',
  BREEZ_API_KEY: 'test-api-key',
};
/** Read through a proxy: the module under test imports the config while this file's
 *  imports load, before `mockConfig` is initialised, so the factory must not touch it. */
jest.mock(
  'react-native-config',
  () =>
    new Proxy(
      {},
      { get: (_target, key) => (key === '__esModule' ? undefined : mockConfig[String(key)]) },
    ),
);

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/test/documents',
}));

const mockConnect = jest.fn();
/** A fresh object per call: the config is mutated, and a shared one would carry the last
 *  network's Stable Balance into the next test. */
const mockDefaultConfig = jest.fn().mockImplementation(() => ({}));
const mockUpdateUserSettings = jest.fn();
const mockDisconnect = jest.fn();
const mockAddEventListener = jest.fn();
const mockRemoveEventListener = jest.fn();

jest.mock('@breeztech/breez-sdk-spark-react-native', () => ({
  BitcoinNetwork: { Bitcoin: 0, Regtest: 4 },
  InputType_Tags: { SparkAddress: 'SparkAddress' },
  Network: { Mainnet: 0, Regtest: 1 },
  Seed: {
    Mnemonic: jest
      .fn()
      .mockImplementation((args: unknown) => ({ tag: 'Mnemonic', ...(args as object) })),
  },
  SdkError_Tags: {
    InsufficientFunds: 'InsufficientFunds',
    MaxDepositClaimFeeExceeded: 'MaxDepositClaimFeeExceeded',
    NetworkError: 'NetworkError',
    ChainServiceError: 'ChainServiceError',
    InvalidInput: 'InvalidInput',
    InvalidUuid: 'InvalidUuid',
    LnurlError: 'LnurlError',
    MissingUtxo: 'MissingUtxo',
    StorageError: 'StorageError',
    Signer: 'Signer',
    SparkError: 'SparkError',
    Generic: 'Generic',
  },
  StableBalanceActiveLabel: {
    Set: jest.fn().mockImplementation((args: unknown) => ({ tag: 'Set', inner: args })),
  },
  MaxFee: {
    create: (record: Record<string, unknown>) => ({ proportionalPpm: undefined, ...record }),
  },
  MaxOnchainFee: {
    NetworkRecommended: jest
      .fn()
      .mockImplementation((inner: unknown) => ({ tag: 'NetworkRecommended', inner })),
    Fixed: jest.fn().mockImplementation((inner: unknown) => ({ tag: 'Fixed', inner })),
  },
  connect: (...args: unknown[]) => mockConnect(...args),
  defaultConfig: (...args: unknown[]) => mockDefaultConfig(...args),
  initLogging: jest.fn(),
  PaymentType: { Send: 0, Receive: 1 },
  PaymentDetails: {
    Spark: { instanceOf: (obj: { tag?: string }) => obj?.tag === 'Spark' },
    Token: { instanceOf: (obj: { tag?: string }) => obj?.tag === 'Token' },
  },
  ConversionInfo: { Amm: { instanceOf: (obj: { tag?: string }) => obj?.tag === 'Amm' } },
  ConversionPurpose: {
    SelfTransfer: { instanceOf: (obj: { tag?: string }) => obj?.tag === 'SelfTransfer' },
  },
  ConversionStatus: { Pending: 0, Completed: 1, Failed: 2, RefundNeeded: 3, Refunded: 4 },
}));

const mockGenerateMnemonic = jest.fn().mockReturnValue('word1 word2 word3');
const mockValidateMnemonic = jest.fn().mockReturnValue(true);
jest.mock('bip39', () => ({
  generateMnemonic: (...args: unknown[]) => mockGenerateMnemonic(...args),
  validateMnemonic: (...args: unknown[]) => mockValidateMnemonic(...args),
}));

jest.mock('react-native-quick-crypto', () => ({
  randomBytes: (size: number) => Buffer.alloc(size),
}));

const mockSetMnemonic = jest.fn();
const mockSetMnemonicNetwork = jest.fn();
const mockDeleteMnemonic = jest.fn();
jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    setMnemonicForAccount: (_id: string, ...args: unknown[]) => mockSetMnemonic(...args),
    setMnemonicNetworkForAccount: (_id: string, ...args: unknown[]) =>
      mockSetMnemonicNetwork(...args),
    deleteMnemonicForAccount: (..._args: unknown[]) => mockDeleteMnemonic(),
  },
}));

jest.mock('@app/self-custodial/storage/account-index', () => ({
  addSelfCustodialAccountId: jest.fn().mockResolvedValue(undefined),
}));

const mockRecordError = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: unknown[]) => mockRecordError(...args),
    log: jest.fn(),
  })),
);

const mockMarkStorageForRemoval = jest.fn();
jest.mock('@app/self-custodial/storage/storage-removal', () => ({
  finishPendingStorageRemovals: () => Promise.resolve(),
  markStorageForRemoval: (...args: unknown[]) => mockMarkStorageForRemoval(...args),
}));

jest.mock('@app/self-custodial/logging', () => ({
  createSdkLogListener: jest.fn().mockReturnValue({ log: jest.fn() }),
}));

import {
  addSdkEventListener,
  disconnectSdk,
  initSdk,
  RestoreConnectTimeoutError,
  readmitSdkStorage,
  removeSdkEventListener,
  SdkStorageRetiredError,
  selfCustodialCreateWallet,
  selfCustodialRestoreWallet,
} from '@app/self-custodial/bridge';
import { RESTORE_CONNECT_TIMEOUT_MS } from '@app/self-custodial/bridge/lifecycle';
import { sparkTokenIdentifier } from '@app/self-custodial/config';
import { addSelfCustodialAccountId } from '@app/self-custodial/storage/account-index';
import { AccountMode } from '@app/types/account';
import { Network } from '@breeztech/breez-sdk-spark-react-native';
import { it } from '@jest/globals';

const mockedAddAccountId = jest.mocked(addSelfCustodialAccountId);

/** Threaded explicitly since the config functions stopped reading a global; the real
 *  value comes from `useLnurlServer()` at the calling hook. */
const TEST_LNURL_DOMAIN = 'staging.blink.sv';
const TEST_LNURL_SERVER = {
  serverUrl: `https://${TEST_LNURL_DOMAIN}`,
  domain: TEST_LNURL_DOMAIN,
};

const makeSdk = () => ({
  updateUserSettings: (...args: unknown[]) => mockUpdateUserSettings(...args),
  disconnect: (...args: unknown[]) => mockDisconnect(...args),
  addEventListener: (...args: unknown[]) => mockAddEventListener(...args),
  removeEventListener: (...args: unknown[]) => mockRemoveEventListener(...args),
});

describe('initSdk', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('connects with the seed/config produced by the wallet config', async () => {
    const sdk = makeSdk();
    mockConnect.mockResolvedValue(sdk);

    const result = await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    expect(mockDefaultConfig).toHaveBeenCalledWith(Network.Regtest);
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockConnect).toHaveBeenCalledWith(
      expect.objectContaining({
        seed: expect.objectContaining({ tag: 'Mnemonic', mnemonic: 'word1 word2 word3' }),
        config: expect.objectContaining({
          apiKey: 'test-api-key',
          lnurlDomain: 'staging.blink.sv',
        }),
      }),
    );
    expect(result).toBe(sdk);
  });

  /**
   * The field is the SDK's to default, and it is pinned here instead: the exit-chain pass
   * is what the recovery backup needs collected. The mock hands back the opposite so the
   * assertion fails if the pin is dropped rather than passing on an inherited value.
   */
  it('pins the exit-chain collection over the SDK default', async () => {
    mockDefaultConfig.mockReturnValueOnce({
      exitChainAutoFetchEnabled: false,
    });
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    const { config } = mockConnect.mock.calls[0][0];
    expect(config.exitChainAutoFetchEnabled).toBe(true);
  });

  it('caps the automatic deposit claim fee at the network-recommended rate plus leeway', async () => {
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    expect(mockConnect).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({
          maxDepositClaimFee: {
            onchain: {
              tag: 'NetworkRecommended',
              inner: { leewaySatPerVbyte: 1n },
            },
          },
        }),
      }),
    );
  });

  it('configures Stable Balance with the mainnet token on mainnet', async () => {
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Mainnet,
      leewaySatPerVbyte: 1,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    const { config } = mockConnect.mock.calls[0][0];
    expect(config.stableBalanceConfig).toEqual({
      tokens: [{ label: 'USDB', tokenIdentifier: 'test-token-id' }],
      defaultActiveLabel: undefined,
      thresholdSats: undefined,
      maxSlippageBps: 50,
    });
  });

  /** 0.27 rejects the mainnet USDB id on regtest, which is what kept Staging from starting. */
  it('leaves Stable Balance out on regtest when the build names no regtest token', async () => {
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    const { config } = mockConnect.mock.calls[0][0];
    expect(config).not.toHaveProperty('stableBalanceConfig');
  });

  /** 0.32 converts on mainnet only, so a regtest token would open a dollar wallet that
   *  cannot convert. */
  it('leaves Stable Balance out on regtest even when the build names a token', async () => {
    mockConfig.SPARK_REGTEST_TOKEN_IDENTIFIER = 'btknrt1-test';
    mockConnect.mockResolvedValue(makeSdk());

    try {
      await initSdk({
        mnemonic: 'word1 word2 word3',
        storageDir: '/test/storage',
        network: Network.Regtest,
        leewaySatPerVbyte: 1,
        lnurlDomain: TEST_LNURL_DOMAIN,
      });
    } finally {
      delete mockConfig.SPARK_REGTEST_TOKEN_IDENTIFIER;
    }

    const { config } = mockConnect.mock.calls[0][0];
    expect(config).not.toHaveProperty('stableBalanceConfig');
  });

  /** The bridge and mappers read the token without being handed the network. */
  it('points the token lookups at the network it connected to', async () => {
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });
    expect(sparkTokenIdentifier()).toBeNull();

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Mainnet,
      leewaySatPerVbyte: 1,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });
    expect(sparkTokenIdentifier()).toBe('test-token-id');
  });

  it('routes the SDK through no proxy, matching the status call', async () => {
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    const { config } = mockConnect.mock.calls[0][0];
    expect(config).toHaveProperty('proxy', undefined);
  });

  it('uses the provided leeway for the deposit claim fee cap', async () => {
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: 3,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    expect(mockConnect).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({
          maxDepositClaimFee: {
            onchain: {
              tag: 'NetworkRecommended',
              inner: { leewaySatPerVbyte: 3n },
            },
          },
        }),
      }),
    );
  });

  it('truncates a fractional leeway so BigInt does not throw on it', async () => {
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: 2.9,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    expect(mockConnect).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({
          maxDepositClaimFee: {
            onchain: {
              tag: 'NetworkRecommended',
              inner: { leewaySatPerVbyte: 2n },
            },
          },
        }),
      }),
    );
  });

  it('clamps a negative leeway to zero', async () => {
    mockConnect.mockResolvedValue(makeSdk());

    await initSdk({
      mnemonic: 'word1 word2 word3',
      storageDir: '/test/storage',
      network: Network.Regtest,
      leewaySatPerVbyte: -5,
      lnurlDomain: TEST_LNURL_DOMAIN,
    });

    expect(mockConnect).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({
          maxDepositClaimFee: {
            onchain: {
              tag: 'NetworkRecommended',
              inner: { leewaySatPerVbyte: 0n },
            },
          },
        }),
      }),
    );
  });

  it('propagates connection errors from the SDK', async () => {
    mockConnect.mockRejectedValue(new Error('connect refused'));

    await expect(
      initSdk({
        mnemonic: 'word1 word2 word3',
        storageDir: '/test/storage',
        network: Network.Regtest,
        leewaySatPerVbyte: 1,
        lnurlDomain: TEST_LNURL_DOMAIN,
      }),
    ).rejects.toThrow('connect refused');
  });
});

describe('disconnectSdk', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('delegates to sdk.disconnect()', async () => {
    const sdk = makeSdk();
    mockDisconnect.mockResolvedValue(undefined);

    await disconnectSdk(sdk as never);

    expect(mockDisconnect).toHaveBeenCalledTimes(1);
  });
});

describe('addSdkEventListener / removeSdkEventListener', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const RECEIVE = 1;
  const COMPLETED = 1;
  const PENDING = 0;

  /** A payment received as the leg of a conversion, with the purpose and status given. */
  const conversionReceive = (purpose: string, status: number) => ({
    id: 'rcv-conversion',
    paymentType: RECEIVE,
    details: {
      tag: 'Token',
      inner: {
        conversionInfo: { tag: 'Amm', inner: { status, purpose: { tag: purpose } } },
      },
    },
  });

  /** What the app's listener hears once an event went through the bridge's own. */
  const heardOf = async (event: unknown) => {
    const onEvent = jest.fn().mockResolvedValue(undefined);
    addSdkEventListener(makeSdk() as never, onEvent);
    const [{ onEvent: sdkListener }] = mockAddEventListener.mock.calls[0];
    await sdkListener(event);
    return onEvent;
  };

  it("addSdkEventListener passes the SDK's events on", async () => {
    const synced = { tag: 'Synced' };

    const onEvent = await heardOf(synced);

    expect(onEvent).toHaveBeenCalledWith(synced);
  });

  /** 0.32 lets these through where 0.31 kept every conversion leg's events back
   *  (`is_reported_self_transfer`); the app would take one for a payment received. */
  it.each(['PaymentSucceeded', 'PaymentPending', 'PaymentFailed', 'PaymentMetadataUpdated'])(
    "keeps back %s for the delivery of a completed transfer of the user's own",
    async (tag) => {
      const event = {
        tag,
        inner: { payment: conversionReceive('SelfTransfer', COMPLETED) },
      };

      const onEvent = await heardOf(event);

      expect(onEvent).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['a payment received from someone', { id: 'rcv', paymentType: RECEIVE }],
    ["a Stable Balance sweep's delivery", conversionReceive('AutoConversion', COMPLETED)],
    ["a transfer's delivery still settling", conversionReceive('SelfTransfer', PENDING)],
  ])('passes on the event of %s', async (_label, payment) => {
    const event = { tag: 'PaymentSucceeded', inner: { payment } };

    const onEvent = await heardOf(event);

    expect(onEvent).toHaveBeenCalledWith(event);
  });

  it('removeSdkEventListener forwards the listener id', () => {
    const sdk = makeSdk();

    removeSdkEventListener(sdk as never, 'listener-1');

    expect(mockRemoveEventListener).toHaveBeenCalledWith('listener-1');
  });
});

describe('selfCustodialCreateWallet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetMnemonic.mockResolvedValue(true);
    mockSetMnemonicNetwork.mockResolvedValue(true);
    mockGenerateMnemonic.mockReturnValue('alpha beta gamma');
  });

  it('stores the mnemonic and the active network label for the given account', async () => {
    await selfCustodialCreateWallet('test-account', Network.Regtest);

    expect(mockSetMnemonic).toHaveBeenCalledWith('alpha beta gamma');
    expect(mockSetMnemonicNetwork).toHaveBeenCalledTimes(1);
  });

  it('throws when mnemonic generation produces an empty string', async () => {
    mockGenerateMnemonic.mockReturnValue('');

    await expect(selfCustodialCreateWallet('test-account', Network.Regtest)).rejects.toThrow(
      'Failed to generate mnemonic',
    );
    expect(mockSetMnemonic).not.toHaveBeenCalled();
  });

  it('throws when secure storage refuses to persist the mnemonic', async () => {
    mockSetMnemonic.mockResolvedValueOnce(false);

    await expect(selfCustodialCreateWallet('test-account', Network.Regtest)).rejects.toThrow(
      'Failed to store mnemonic',
    );
    expect(mockSetMnemonicNetwork).not.toHaveBeenCalled();
  });

  it('deletes the stored phrase and rethrows when the network label write reports failure', async () => {
    mockSetMnemonicNetwork.mockResolvedValueOnce(false);
    mockDeleteMnemonic.mockResolvedValue(true);

    await expect(selfCustodialCreateWallet('test-account', Network.Regtest)).rejects.toThrow(
      'Failed to store mnemonic network',
    );
    expect(mockDeleteMnemonic).toHaveBeenCalledTimes(1);
    /** The hook owns the single crashlytics report now, so the bridge does not double-report. */
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it('deletes the stored phrase and rethrows when the account cannot be registered', async () => {
    mockedAddAccountId.mockRejectedValueOnce(new Error('Account index unreadable'));
    mockDeleteMnemonic.mockResolvedValue(true);

    await expect(selfCustodialCreateWallet('test-account', Network.Regtest)).rejects.toThrow(
      'Account index unreadable',
    );
    expect(mockDeleteMnemonic).toHaveBeenCalledTimes(1);
  });

  /**
   * A rollback that could not finish leaves key material under an account id
   * the app's index never learned about, so nothing in the UI can reach it.
   */
  it('reports a rollback that could not remove the phrase', async () => {
    mockSetMnemonicNetwork.mockResolvedValueOnce(false);
    mockDeleteMnemonic.mockResolvedValue(false);

    await expect(selfCustodialCreateWallet('test-account', Network.Regtest)).rejects.toThrow(
      'Failed to store mnemonic network',
    );
    expect(mockRecordError).toHaveBeenCalledTimes(1);
  });
});

describe('selfCustodialRestoreWallet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetMnemonic.mockResolvedValue(true);
    mockSetMnemonicNetwork.mockResolvedValue(true);
    mockDeleteMnemonic.mockResolvedValue(true);
    mockValidateMnemonic.mockReturnValue(true);
    const sdk = makeSdk();
    mockConnect.mockResolvedValue(sdk);
    mockDisconnect.mockResolvedValue(undefined);
  });

  it('trims/normalises whitespace before validating the mnemonic', async () => {
    await selfCustodialRestoreWallet({
      accountId: 'test-account',
      mnemonic: '  alpha   beta  gamma  ',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlServer: TEST_LNURL_SERVER,
    });

    expect(mockValidateMnemonic).toHaveBeenCalledWith('alpha beta gamma');
    expect(mockSetMnemonic).toHaveBeenCalledWith('alpha beta gamma');
  });

  it('normalises tabs and newlines before validating the mnemonic', async () => {
    await selfCustodialRestoreWallet({
      accountId: 'test-account',
      mnemonic: '\talpha\tbeta\ngamma\r\n',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlServer: TEST_LNURL_SERVER,
    });

    expect(mockValidateMnemonic).toHaveBeenCalledWith('alpha beta gamma');
    expect(mockSetMnemonic).toHaveBeenCalledWith('alpha beta gamma');
  });

  it('normalises mixed whitespace runs before validating the mnemonic', async () => {
    await selfCustodialRestoreWallet({
      accountId: 'test-account',
      mnemonic: '  alpha\t\tbeta \n gamma  ',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlServer: TEST_LNURL_SERVER,
    });

    expect(mockValidateMnemonic).toHaveBeenCalledWith('alpha beta gamma');
    expect(mockSetMnemonic).toHaveBeenCalledWith('alpha beta gamma');
  });

  it('throws and skips storage when BIP39 validation fails', async () => {
    mockValidateMnemonic.mockReturnValueOnce(false);

    await expect(
      selfCustodialRestoreWallet({
        accountId: 'test-account',
        mnemonic: 'totally invalid',
        network: Network.Regtest,
        leewaySatPerVbyte: 1,
        lnurlServer: TEST_LNURL_SERVER,
      }),
    ).rejects.toThrow('Invalid BIP39 mnemonic');

    expect(mockSetMnemonic).not.toHaveBeenCalled();
    expect(mockSetMnemonicNetwork).not.toHaveBeenCalled();
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it('stores the mnemonic and writes the active network label on success', async () => {
    await selfCustodialRestoreWallet({
      accountId: 'test-account',
      mnemonic: 'provided mnemonic words',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlServer: TEST_LNURL_SERVER,
    });

    expect(mockSetMnemonic).toHaveBeenCalledWith('provided mnemonic words');
    expect(mockSetMnemonicNetwork).toHaveBeenCalledTimes(1);
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
    expect(mockDeleteMnemonic).not.toHaveBeenCalled();
  });

  it('throws when secure storage refuses to persist the mnemonic', async () => {
    mockSetMnemonic.mockResolvedValueOnce(false);

    await expect(
      selfCustodialRestoreWallet({
        accountId: 'test-account',
        mnemonic: 'any words',
        network: Network.Regtest,
        leewaySatPerVbyte: 1,
        lnurlServer: TEST_LNURL_SERVER,
      }),
    ).rejects.toThrow('Failed to store mnemonic');
    expect(mockSetMnemonicNetwork).not.toHaveBeenCalled();
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it('deletes the stored phrase when the network label write reports failure', async () => {
    mockSetMnemonicNetwork.mockResolvedValueOnce(false);

    await expect(
      selfCustodialRestoreWallet({
        accountId: 'test-account',
        mnemonic: 'any valid words',
        network: Network.Regtest,
        leewaySatPerVbyte: 1,
        lnurlServer: TEST_LNURL_SERVER,
      }),
    ).rejects.toThrow('Failed to store mnemonic network');
    expect(mockDeleteMnemonic).toHaveBeenCalledTimes(1);
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it('rolls back the stored mnemonic and records the error when SDK init fails', async () => {
    mockConnect.mockRejectedValueOnce(new Error('SDK init refused'));

    await expect(
      selfCustodialRestoreWallet({
        accountId: 'test-account',
        mnemonic: 'any valid words',
        network: Network.Regtest,
        leewaySatPerVbyte: 1,
        lnurlServer: TEST_LNURL_SERVER,
      }),
    ).rejects.toThrow('SDK init refused');

    expect(mockSetMnemonic).toHaveBeenCalledTimes(1);
    expect(mockDeleteMnemonic).toHaveBeenCalledTimes(1);
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('SDK init refused') }),
    );
  });

  it('rolls back the stored mnemonic when the account cannot be registered', async () => {
    mockedAddAccountId.mockRejectedValueOnce(new Error('Account index unreadable'));

    await expect(
      selfCustodialRestoreWallet({
        accountId: 'test-account',
        mnemonic: 'any valid words',
        network: Network.Regtest,
        leewaySatPerVbyte: 1,
        lnurlServer: TEST_LNURL_SERVER,
      }),
    ).rejects.toThrow('Account index unreadable');

    expect(mockDeleteMnemonic).toHaveBeenCalledTimes(1);
  });
  /** The restore holds the app-wide restore lock while it waits, so a connect that hangs
   *  on the network is given up rather than holding it, and with it every later restore,
   *  for the rest of the session. */
  describe('when the SDK connect never answers', () => {
    const restoreParams = {
      accountId: 'test-account',
      mnemonic: 'any valid words',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlServer: TEST_LNURL_SERVER,
    };

    let resolveConnect: (sdk: unknown) => void = () => {};
    let rejectConnect: (err: unknown) => void = () => {};

    beforeEach(() => {
      jest.useFakeTimers();
      mockMarkStorageForRemoval.mockResolvedValue(undefined);
      mockConnect.mockImplementation(
        () =>
          new Promise((resolve, reject) => {
            resolveConnect = resolve;
            rejectConnect = reject;
          }),
      );
    });

    /** Retiring is the process's, so a directory a test gave up on is let back in for
     *  the tests after it. */
    afterEach(() => {
      for (const [storageDir] of mockMarkStorageForRemoval.mock.calls)
        readmitSdkStorage(storageDir);
      jest.useRealTimers();
    });

    /** Starts a restore and lets its connect hang past the limit. */
    const restorePastTheLimit = async () => {
      const settled = selfCustodialRestoreWallet(restoreParams).catch((err: unknown) => err);
      await jest.advanceTimersByTimeAsync(RESTORE_CONNECT_TIMEOUT_MS);
      return settled;
    };

    it('gives the restore up as an outage', async () => {
      expect(await restorePastTheLimit()).toBeInstanceOf(RestoreConnectTimeoutError);
    });

    it('waits the full limit before giving up', async () => {
      let isSettled = false;
      selfCustodialRestoreWallet(restoreParams)
        .catch(() => undefined)
        .finally(() => {
          isSettled = true;
        });

      await jest.advanceTimersByTimeAsync(RESTORE_CONNECT_TIMEOUT_MS - 1);
      expect(isSettled).toBe(false);

      await jest.advanceTimersByTimeAsync(1);
      expect(isSettled).toBe(true);
    });

    it('rolls back the stored phrase and never registers the account', async () => {
      await restorePastTheLimit();

      expect(mockDeleteMnemonic).toHaveBeenCalledTimes(1);
      expect(mockedAddAccountId).not.toHaveBeenCalled();
    });

    it("marks the given-up wallet's storage for removal", async () => {
      await restorePastTheLimit();

      expect(mockMarkStorageForRemoval).toHaveBeenCalledWith(
        expect.stringContaining('test-account'),
      );
    });

    it('still gives up when the storage cannot be marked', async () => {
      mockMarkStorageForRemoval.mockRejectedValueOnce(new Error('disk full'));

      expect(await restorePastTheLimit()).toBeInstanceOf(RestoreConnectTimeoutError);
      expect(mockDeleteMnemonic).toHaveBeenCalledTimes(1);
    });

    /** The native connect cannot be cancelled, so one that answers after the restore
     *  gave up on it must not stay connected to a wallet nothing will ever open. */
    it('disconnects a connect that answers late', async () => {
      await restorePastTheLimit();
      expect(mockDisconnect).not.toHaveBeenCalled();

      resolveConnect(makeSdk());
      await jest.advanceTimersByTimeAsync(0);

      expect(mockDisconnect).toHaveBeenCalledTimes(1);
    });

    it('lets a connect that fails late fail quietly', async () => {
      await restorePastTheLimit();
      const reportsSoFar = mockRecordError.mock.calls.length;

      rejectConnect(new Error('late failure'));
      await jest.advanceTimersByTimeAsync(0);

      expect(mockRecordError).toHaveBeenCalledTimes(reportsSoFar);
    });

    /** A connect still short of its point of no return is refused outright, so nothing
     *  is written for a wallet the restore already gave up on. */
    it("refuses the given-up wallet's storage to any later connect", async () => {
      await restorePastTheLimit();
      mockConnect.mockResolvedValue(makeSdk());

      await expect(
        initSdk({
          mnemonic: 'any valid words',
          storageDir: mockMarkStorageForRemoval.mock.calls[0][0],
          network: Network.Regtest,
          leewaySatPerVbyte: 1,
          lnurlDomain: TEST_LNURL_DOMAIN,
        }),
      ).rejects.toBeInstanceOf(SdkStorageRetiredError);
    });

    it('leaves a connect that answers in time alone', async () => {
      const restoring = selfCustodialRestoreWallet(restoreParams);
      await jest.advanceTimersByTimeAsync(0);
      resolveConnect(makeSdk());
      await restoring;

      await jest.advanceTimersByTimeAsync(RESTORE_CONNECT_TIMEOUT_MS);

      expect(mockMarkStorageForRemoval).not.toHaveBeenCalled();
      expect(mockDeleteMnemonic).not.toHaveBeenCalled();
      expect(mockedAddAccountId).toHaveBeenCalledTimes(1);
    });
  });
});

describe('selfCustodialCreateWallet — entropy source', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetMnemonic.mockResolvedValue(true);
    mockSetMnemonicNetwork.mockResolvedValue(true);
  });

  it('asks bip39 for 128 bits of entropy drawn from quick-crypto randomBytes', async () => {
    let entropy: unknown;
    mockGenerateMnemonic.mockImplementationOnce((_bits: number, rng: (size: number) => Buffer) => {
      entropy = rng(16);
      return 'alpha beta gamma';
    });

    await selfCustodialCreateWallet('test-account', Network.Regtest);

    expect(mockGenerateMnemonic).toHaveBeenCalledWith(128, expect.any(Function));
    expect(Buffer.isBuffer(entropy)).toBe(true);
    expect(entropy as Buffer).toHaveLength(16);
    expect(mockSetMnemonic).toHaveBeenCalledWith('alpha beta gamma');
  });
});

describe('selfCustodialRestoreWallet — server mode recovery', () => {
  const originalFetch = global.fetch;
  const mockFetch = jest.fn();

  const makeSigningSdk = () => ({
    ...makeSdk(),
    getInfo: jest.fn().mockResolvedValue({ identityPubkey: 'pubkey-1' }),
    signMessage: jest.fn().mockResolvedValue({ signature: 'sig' }),
  });

  const restore = () =>
    selfCustodialRestoreWallet({
      accountId: 'test-account',
      mnemonic: 'alpha beta gamma',
      network: Network.Regtest,
      leewaySatPerVbyte: 1,
      lnurlServer: TEST_LNURL_SERVER,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    mockSetMnemonic.mockResolvedValue(true);
    mockSetMnemonicNetwork.mockResolvedValue(true);
    mockValidateMnemonic.mockReturnValue(true);
    mockDisconnect.mockResolvedValue(undefined);
    mockConnect.mockResolvedValue(makeSigningSdk());
    global.fetch = mockFetch as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('returns the mode the server holds as known', async () => {
    mockFetch.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ mode: AccountMode.Anon }),
    });

    await expect(restore()).resolves.toEqual({
      serverMode: AccountMode.Anon,
      isServerModeKnown: true,
    });
    expect(mockFetch).toHaveBeenCalledWith(
      `${TEST_LNURL_SERVER.serverUrl}/lnurlpay/pubkey-1/recover`,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
    expect(mockDeleteMnemonic).not.toHaveBeenCalled();
  });

  it('returns a known null mode when the server has never heard of the wallet', async () => {
    mockFetch.mockResolvedValue({ status: 404, ok: false });

    await expect(restore()).resolves.toEqual({
      serverMode: null,
      isServerModeKnown: true,
    });
  });

  it('reports the failure and returns an unknown mode when the server refuses', async () => {
    mockFetch.mockResolvedValue({ status: 500, ok: false });

    await expect(restore()).resolves.toEqual({
      serverMode: null,
      isServerModeKnown: false,
    });
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('LNURL server refused recover with 500'),
      }),
    );
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
    expect(mockDeleteMnemonic).not.toHaveBeenCalled();
  });
});
