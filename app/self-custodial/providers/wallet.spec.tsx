import { AccountRegistryProvider } from '@app/hooks/use-account-registry';
import { WALLET_SNAPSHOT_TIMEOUT_MS } from '@app/self-custodial/hooks/use-sdk-lifecycle';
import {
  SelfCustodialWalletProvider,
  useSelfCustodialWallet,
} from '@app/self-custodial/providers/wallet';
import { AccountType, ActiveWalletStatus } from '@app/types/wallet';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import { act, render, renderHook, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { AppState, Text } from 'react-native';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';

import {
  getWalletSnapshotMocks,
  setupConnectedWallet,
} from '../../../__tests__/self-custodial/providers/wallet.fixtures';

jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: {
    currentState: 'active',
    addEventListener: () => ({ remove: () => {} }),
    removeEventListener: () => {},
  },
}));

jest.mock('@breeztech/breez-sdk-spark-react-native', () => ({
  Network: { Mainnet: 0, Regtest: 1 },
  SdkError: {
    instanceOf: (obj: unknown) => typeof obj === 'object' && obj !== null && 'tag' in obj,
  },
  // eslint-disable-next-line camelcase
  SdkError_Tags: {
    SparkError: 'SparkError',
    InsufficientFunds: 'InsufficientFunds',
    InvalidUuid: 'InvalidUuid',
    InvalidInput: 'InvalidInput',
    NetworkError: 'NetworkError',
    StorageError: 'StorageError',
    ChainServiceError: 'ChainServiceError',
    MaxDepositClaimFeeExceeded: 'MaxDepositClaimFeeExceeded',
    MissingUtxo: 'MissingUtxo',
    LnurlError: 'LnurlError',
    Signer: 'Signer',
    Generic: 'Generic',
  },
  // eslint-disable-next-line camelcase
  SdkEvent_Tags: {
    Synced: 'Synced',
    PaymentSucceeded: 'PaymentSucceeded',
    PaymentPending: 'PaymentPending',
    ClaimedDeposits: 'ClaimedDeposits',
    UnclaimedDeposits: 'UnclaimedDeposits',
    PaymentFailed: 'PaymentFailed',
    AutoOptimization: 'AutoOptimization',
    LightningAddressChanged: 'LightningAddressChanged',
    NewDeposits: 'NewDeposits',
  },
  ServiceStatus: {
    Operational: 0,
    Degraded: 1,
    Partial: 2,
    Unknown: 3,
    Major: 4,
  },
  initLogging: jest.fn(),
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockSparkNetwork.Regtest,
}));

const mockGetMnemonicForAccount = jest.fn();
const mockGetMnemonicNetworkForAccount = jest.fn();
const mockInitSdk = jest.fn();
const mockDisconnectSdk = jest.fn();
const mockAddSdkEventListener = jest.fn();
const mockRemoveSdkEventListener = jest.fn();
const mockGetUserSettings = jest.fn();

let mockStableBalanceEnabled = true;
jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    getMnemonicForAccount: (id: string) => mockGetMnemonicForAccount(id),
    // Derived from the plain read so the fixtures below keep working; a spec
    // that cares about failed-vs-absent overrides this directly.
    readMnemonicWithStatus: async (id: string) => {
      const mnemonic = await mockGetMnemonicForAccount(id);
      return mnemonic ? { status: 'found', value: mnemonic } : { status: 'absent' };
    },
    getMnemonicNetworkForAccount: (id: string) => mockGetMnemonicNetworkForAccount(id),
    getSessionProfiles: jest.fn().mockResolvedValue([]),
  },
}));

const mockGetLightningAddress = jest.fn().mockResolvedValue(null);

jest.mock('@app/self-custodial/bridge', () => ({
  initSdk: (...args: unknown[]) => mockInitSdk(...args),
  disconnectSdk: (...args: unknown[]) => mockDisconnectSdk(...args),
  addSdkEventListener: (...args: unknown[]) => mockAddSdkEventListener(...args),
  removeSdkEventListener: (...args: unknown[]) => mockRemoveSdkEventListener(...args),
  getUserSettings: (...args: unknown[]) => mockGetUserSettings(...args),
  SdkStorageRetiredError: class SdkStorageRetiredError extends Error {},
  getLightningAddress: (...args: unknown[]) => mockGetLightningAddress(...args),
}));

const mockListSelfCustodialAccounts = jest.fn().mockResolvedValue({ status: 'ok', entries: [] });
const mockSetSelfCustodialLightningAddress = jest.fn().mockResolvedValue(undefined);
jest.mock('@app/self-custodial/storage/account-index', () => ({
  listSelfCustodialAccounts: () => mockListSelfCustodialAccounts(),
  setSelfCustodialLightningAddress: (...args: unknown[]) =>
    mockSetSelfCustodialLightningAddress(...args),
  getSelfCustodialLightningAddress: (id: string) => mockGetSelfCustodialLightningAddress(id),
  StorageReadStatus: { Ok: 'ok', ReadFailed: 'read-failed' },
}));

/** The provider seeds the address from what this device recorded, before asking the
 *  SDK. Defaults to "nothing recorded", which is what a fresh account has. */
const mockGetSelfCustodialLightningAddress = jest.fn(
  async (_id: string): Promise<string | null> => null,
);

const mockUseIsAuthed = jest.fn().mockReturnValue(false);
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useFeatureFlags: () => ({
    nonCustodialEnabled: true,
    stableBalanceEnabled: mockStableBalanceEnabled,
  }),
  useRemoteConfig: () => ({ selfCustodialDepositClaimLeewayVbyte: 1 }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AccountTypeSelectionScreen: {
        custodialLabel: () => 'Blink',
        selfCustodialLabel: () => 'Spark',
      },
    },
  }),
}));

const mockUpdateState = jest.fn();
const mockSaveToken = jest.fn();
const mockState = { activeAccountId: undefined as string | undefined };

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: {
      activeAccountId: mockState.activeAccountId,
      blinkAuthToken: '',
      blinkInstance: { id: 'Main' },
      schemaVersion: 9,
    },
    updateState: mockUpdateState,
  }),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    saveToken: mockSaveToken,
    appConfig: { token: '', blinkInstance: { id: 'Main' } },
  }),
}));

jest.mock('@app/self-custodial/logging', () => ({
  logSdkEvent: jest.fn(),
  SdkLogLevel: { Error: 'error' },
}));

const mockCrashlyticsRecordError = jest.fn();
const mockCrashlyticsLog = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: unknown[]) => mockCrashlyticsRecordError(...args),
    log: (...args: unknown[]) => mockCrashlyticsLog(...args),
  })),
);

jest.mock('@app/self-custodial/config', () => ({
  SparkConfig: { network: 1 },
  SparkNetworkLabel: 'regtest',
  storageDirFor: (id: string) => `/tmp/${id}`,
  /** Read by `useLnurlServer`, which the SDK lifecycle below calls. */
  resolveLnurlServer: () => ({ serverUrl: 'https://blink.sv', domain: 'blink.sv' }),
}));

jest.mock('@app/self-custodial/providers/validate-network', () => ({
  validateStoredNetwork: jest.fn().mockResolvedValue(true),
}));

jest.mock('@app/self-custodial/providers/is-online', () => {
  // Mirror ServiceStatus enum ordinals from the SDK mock.
  const Operational = 0;
  const Degraded = 1;
  return {
    OnlineState: {
      Online: 'online',
      Offline: 'offline',
      Unknown: 'unknown',
    },
    getOnlineState: jest.fn().mockResolvedValue('online'),
    getServiceStatus: jest.fn().mockResolvedValue(Operational),
    isOnlineStatus: (s: number) => s === Operational || s === Degraded,
    isDegradedStatus: (s: number) => s === Degraded,
    isOnline: jest.fn().mockResolvedValue(true),
  };
});

jest.mock('@app/self-custodial/providers/wallet-snapshot', () => ({
  getSelfCustodialWalletSnapshot: jest.fn().mockResolvedValue([]),
  loadMoreTransactions: jest.fn().mockResolvedValue({ transactions: [], hasMore: false }),
  appendTransactions: jest.fn().mockImplementation((wallets: unknown) => wallets),
  mergeOrderedTransactions: jest
    .fn()
    .mockImplementation((existing: unknown[] = [], incoming: unknown[] = []) => [
      ...existing,
      ...incoming,
    ]),
}));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AccountRegistryProvider>
    <SelfCustodialWalletProvider>{children}</SelfCustodialWalletProvider>
  </AccountRegistryProvider>
);

const fireInitialSynced = async (
  listener: Awaited<ReturnType<typeof setupConnectedWallet>>['listener'],
): Promise<void> => {
  await waitFor(() => expect(listener.current).not.toBeNull());
  await act(async () => {
    await listener.current?.({ tag: 'Synced' });
  });
};

/** One self-custodial account, nothing connected: the state both describes start from. */
const resetToDisconnectedWallet = () => {
  jest.clearAllMocks();
  mockStableBalanceEnabled = true;
  mockGetMnemonicForAccount.mockResolvedValue(null);
  mockGetMnemonicNetworkForAccount.mockResolvedValue('regtest');
  mockInitSdk.mockRejectedValue(new Error('SDK not available in test'));
  mockDisconnectSdk.mockResolvedValue(undefined);
  mockAddSdkEventListener.mockResolvedValue('listener-id');
  mockRemoveSdkEventListener.mockResolvedValue(undefined);
  mockGetUserSettings.mockResolvedValue({
    stableBalanceActiveLabel: undefined,
    sparkPrivateModeEnabled: false,
  });
  mockState.activeAccountId = 'test-self-custodial-uuid';
  mockListSelfCustodialAccounts.mockResolvedValue([
    { id: 'test-self-custodial-uuid', lightningAddress: null },
  ]);
  mockGetLightningAddress.mockResolvedValue(null);
  mockSetSelfCustodialLightningAddress.mockResolvedValue(undefined);
};

describe('SelfCustodialWalletProvider', () => {
  beforeEach(resetToDisconnectedWallet);

  it('renders children', async () => {
    const { getByText } = await render(
      <AccountRegistryProvider>
        <SelfCustodialWalletProvider>
          <Text>child</Text>
        </SelfCustodialWalletProvider>
      </AccountRegistryProvider>,
    );

    expect(getByText('child')).toBeTruthy();
    await flushEffects();
  });

  it('returns unavailable when no mnemonic exists', async () => {
    mockGetMnemonicForAccount.mockResolvedValue(null);

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
    });
  });

  it('sets accountType to self-custodial', async () => {
    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    expect(result.current.accountType).toBe(AccountType.SelfCustodial);
    await flushEffects();
  });

  it('provides retry function', async () => {
    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    expect(typeof result.current.retry).toBe('function');
    await flushEffects();
  });

  it('default state has empty wallets', async () => {
    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    expect(result.current.wallets).toEqual([]);
    await flushEffects();
  });

  it('sets error status on network mismatch', async () => {
    const mockValidate = jest.requireMock(
      '@app/self-custodial/providers/validate-network',
    ).validateStoredNetwork;
    mockValidate.mockResolvedValueOnce(false);
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Error);
    });

    expect(mockInitSdk).not.toHaveBeenCalled();
  });

  it('initializes SDK when network validation passes', async () => {
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockRejectedValue(new Error('SDK not available'));

    await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockInitSdk).toHaveBeenCalled();
    });
  });

  it('sets error status when SDK init fails', async () => {
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockRejectedValue(new Error('init failed'));

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Error);
    });
  });

  it('does not call initSdk when mnemonic is null', async () => {
    mockGetMnemonicForAccount.mockResolvedValue(null);

    await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockInitSdk).not.toHaveBeenCalled();
    });
  });

  it('sets Loading then Ready on successful init', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });
  });

  it('initializes SDK regardless of feature flag state (rollback-safe)', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    expect(mockInitSdk).toHaveBeenCalledWith({
      mnemonic: 'word1 word2 word3',
      storageDir: '/tmp/test-self-custodial-uuid',
      network: mockSparkNetwork.Regtest,
      leewaySatPerVbyte: 1,
      lnurlDomain: 'blink.sv',
    });
  });

  it('handles refresh error gracefully', async () => {
    setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });
    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();
    getSelfCustodialWalletSnapshot.mockReset();
    getSelfCustodialWalletSnapshot.mockRejectedValueOnce(new Error('refresh failed'));
    getSelfCustodialWalletSnapshot.mockResolvedValue({ wallets: [], hasMore: false });

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(getSelfCustodialWalletSnapshot).toHaveBeenCalled();
    });

    expect(result.current.wallets).toEqual([]);
  });

  it('triggers refresh on SDK events', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });
    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    getSelfCustodialWalletSnapshot.mockClear();
    await listener.current?.({ tag: 'Synced' });

    expect(getSelfCustodialWalletSnapshot).toHaveBeenCalledTimes(1);
  });

  it('does not refresh on non-refresh events', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });
    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    getSelfCustodialWalletSnapshot.mockClear();
    await listener.current?.({ tag: 'PaymentFailed' });

    expect(getSelfCustodialWalletSnapshot).not.toHaveBeenCalled();
  });

  it('coalesces rapid refresh calls', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });
    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();

    let resolveFirst: (() => void) | undefined;
    getSelfCustodialWalletSnapshot.mockReset();
    getSelfCustodialWalletSnapshot.mockImplementationOnce(
      () =>
        new Promise<{ wallets: unknown[]; hasMore: boolean }>((resolve) => {
          resolveFirst = () => resolve({ wallets: [], hasMore: false });
        }),
    );
    getSelfCustodialWalletSnapshot.mockResolvedValue({ wallets: [], hasMore: false });

    await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockAddSdkEventListener).toHaveBeenCalled();
    });

    // Fire event while first refresh is in-flight
    listener.current?.({ tag: 'Synced' });

    // Resolve first refresh
    if (!resolveFirst) throw new Error('first refresh was never started');
    resolveFirst();

    await waitFor(() => {
      // Initial refresh + event-triggered coalesced refresh. The lifecycle hook
      // may also schedule a backoff/poll-driven refresh, so assert >= 2 rather
      // than exact 2 to keep the coalescing contract decoupled from retry plumbing.
      expect(getSelfCustodialWalletSnapshot.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('removes the SDK event listener and disconnects on unmount', async () => {
    const mockSdk = {
      addEventListener: jest.fn().mockResolvedValue('listener-id'),
      disconnect: jest.fn(),
    };
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockResolvedValue(mockSdk);

    const { unmount } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockAddSdkEventListener).toHaveBeenCalled();
    });

    await unmount();

    await waitFor(() => {
      expect(mockRemoveSdkEventListener).toHaveBeenCalledWith(mockSdk, 'listener-id');
      expect(mockDisconnectSdk).toHaveBeenCalledWith(mockSdk);
    });
  });

  it('aborts a late-resolving initSdk if unmount happens before it lands', async () => {
    const mockSdk = {
      addEventListener: jest.fn().mockResolvedValue('listener-id'),
      disconnect: jest.fn(),
    };
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');

    let resolveInit: ((sdk: typeof mockSdk) => void) | undefined;
    mockInitSdk.mockImplementationOnce(
      () =>
        new Promise<typeof mockSdk>((resolve) => {
          resolveInit = resolve;
        }),
    );

    const { unmount } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockInitSdk).toHaveBeenCalled();
    });

    await unmount();
    resolveInit?.(mockSdk);

    await waitFor(() => {
      expect(mockDisconnectSdk).toHaveBeenCalledWith(mockSdk);
    });
    // The late-resolved SDK never registered a listener — abort kicked in
    // before addSdkEventListener was called against the stale account.
    expect(mockAddSdkEventListener).not.toHaveBeenCalled();
  });

  it('removes the listener and disconnects when abort fires after listener registration but before refs land', async () => {
    const mockSdk = {
      addEventListener: jest.fn(),
      disconnect: jest.fn(),
    };
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockResolvedValue(mockSdk);

    let resolveAddListener: ((id: string) => void) | undefined;
    mockAddSdkEventListener.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveAddListener = resolve;
        }),
    );

    const { unmount } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockAddSdkEventListener).toHaveBeenCalled();
    });

    await unmount();
    resolveAddListener?.('listener-id-late');

    await waitFor(() => {
      expect(mockRemoveSdkEventListener).toHaveBeenCalledWith(mockSdk, 'listener-id-late');
      expect(mockDisconnectSdk).toHaveBeenCalledWith(mockSdk);
    });
  });

  it('updates lastReceivedPaymentId when a PaymentSucceeded event carries a payment id', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockAddSdkEventListener).toHaveBeenCalled();
    });

    await act(async () => {
      await listener.current?.({
        tag: 'PaymentSucceeded',
        inner: { payment: { id: 'pay-new-42' } },
      });
    });

    expect(result.current.lastReceivedPaymentId).toBe('pay-new-42');
  });

  it('does not update lastReceivedPaymentId for non-payment refresh events', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockAddSdkEventListener).toHaveBeenCalled();
    });

    await act(async () => {
      await listener.current?.({ tag: 'Synced' });
    });

    expect(result.current.lastReceivedPaymentId).toBeNull();
  });

  it('transitions Ready→Offline when snapshot fails and service status reports offline', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });

    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('offline');

    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    getSelfCustodialWalletSnapshot.mockReset();
    getSelfCustodialWalletSnapshot.mockRejectedValue(new Error('snapshot failed'));

    await act(async () => {
      await listener.current?.({ tag: 'Synced' });
    });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Offline);
    });
  });

  it('logs to crashlytics and transitions to Error when initial refresh fails (regression)', async () => {
    setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });
    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();
    getSelfCustodialWalletSnapshot.mockReset();
    getSelfCustodialWalletSnapshot.mockRejectedValue(new Error('initial sync failed'));

    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('online');

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Error);
    });

    expect(mockCrashlyticsRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('initial sync failed'),
      }),
    );
  });

  it('transitions Ready→Offline on refresh failure and records error to crashlytics', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });
    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();
    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('online');

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    getSelfCustodialWalletSnapshot.mockRejectedValueOnce(new Error('transient sync fail'));
    getOnlineStateMock.mockResolvedValueOnce('online');

    await act(async () => {
      await listener.current?.({ tag: 'Synced' });
    });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Offline);
    });

    expect(mockCrashlyticsRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('transient sync fail'),
      }),
    );
  });

  it('reports a getUserSettings failure through the SDK log channel (no longer silent)', async () => {
    setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });
    mockGetUserSettings.mockRejectedValue(new Error('settings boom'));

    await renderHook(() => useSelfCustodialWallet(), { wrapper });

    // logSdkEvent at Error level owns recording (with session dedup) since the
    // boundary refactor; no separate direct recordError.
    const logging = jest.requireMock('@app/self-custodial/logging');
    await waitFor(() => {
      expect(logging.logSdkEvent).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('getUserSettings failed'),
      );
    });
  });

  it("preserves Ready status when connectivity is 'unknown' (regression)", async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });
    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();
    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    getSelfCustodialWalletSnapshot.mockRejectedValueOnce(new Error('transient'));
    getOnlineStateMock.mockResolvedValueOnce('unknown');

    await act(async () => {
      await listener.current?.({ tag: 'Synced' });
    });

    expect(result.current.status).toBe(ActiveWalletStatus.Ready);
  });

  it('transitions Offline→Ready when a subsequent snapshot succeeds', async () => {
    const { listener } = setupConnectedWallet({
      getMnemonicForAccount: mockGetMnemonicForAccount,
      listSelfCustodialAccounts: mockListSelfCustodialAccounts,
      setActiveAccountId: (id: string) => {
        mockState.activeAccountId = id;
      },
      initSdk: mockInitSdk,
      addSdkEventListener: mockAddSdkEventListener,
    });

    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('offline');

    const { getSelfCustodialWalletSnapshot } = getWalletSnapshotMocks();

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    getSelfCustodialWalletSnapshot.mockReset();
    getSelfCustodialWalletSnapshot.mockRejectedValueOnce(new Error('snapshot failed'));
    getSelfCustodialWalletSnapshot.mockResolvedValue({ wallets: [], hasMore: false });

    await act(async () => {
      await listener.current?.({ tag: 'Synced' });
    });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Offline);
    });

    await act(async () => {
      await result.current.refreshWallets();
    });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });
  });
});

describe('SelfCustodialWalletProvider — async ops, connectivity & polling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStableBalanceEnabled = true;
    mockGetMnemonicForAccount.mockResolvedValue(null);
    mockGetMnemonicNetworkForAccount.mockResolvedValue('regtest');
    mockInitSdk.mockRejectedValue(new Error('SDK not available in test'));
    mockDisconnectSdk.mockResolvedValue(undefined);
    mockAddSdkEventListener.mockResolvedValue('listener-id');
    mockRemoveSdkEventListener.mockResolvedValue(undefined);
    mockGetUserSettings.mockResolvedValue({
      stableBalanceActiveLabel: undefined,
      sparkPrivateModeEnabled: false,
    });
  });

  it('recovers from a snapshot that hangs past the timeout instead of staying in Loading', async () => {
    // keep setImmediate real so flushEffects settles while setTimeout stays faked for the advance
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    try {
      setupConnectedWallet(
        {
          getMnemonicForAccount: mockGetMnemonicForAccount,
          listSelfCustodialAccounts: mockListSelfCustodialAccounts,
          setActiveAccountId: (id: string) => {
            mockState.activeAccountId = id;
          },
          initSdk: mockInitSdk,
          addSdkEventListener: mockAddSdkEventListener,
        },
        { wallets: [], hasMore: false },
      );
      const snapshot = getWalletSnapshotMocks();
      snapshot.getSelfCustodialWalletSnapshot.mockImplementation(
        () =>
          new Promise(() => {
            // never resolves; aborted by the snapshot timeout race
          }),
      );

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      // settle the async init so refreshWallets runs and the hung snapshot arms withTimeout
      await flushEffects();

      // cross the snapshot timeout: withTimeout aborts the hung snapshot
      await act(async () => {
        jest.advanceTimersByTime(WALLET_SNAPSHOT_TIMEOUT_MS + 1);
      });

      // settle the catch so the status moves off Loading
      await flushEffects();

      expect(result.current.status).not.toBe(ActiveWalletStatus.Loading);
      // Timeouts are connectivity-class: breadcrumbed, not recorded as non-fatals.
      expect(mockCrashlyticsLog).toHaveBeenCalledWith(
        expect.stringContaining('wallet snapshot timed out'),
      );
      expect(mockCrashlyticsRecordError).not.toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('wallet snapshot timed out'),
        }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('lets a slow snapshot that resolves within the timeout finish successfully', async () => {
    // keep setImmediate real so flushEffects settles while setTimeout stays faked for the advance
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    try {
      setupConnectedWallet(
        {
          getMnemonicForAccount: mockGetMnemonicForAccount,
          listSelfCustodialAccounts: mockListSelfCustodialAccounts,
          setActiveAccountId: (id: string) => {
            mockState.activeAccountId = id;
          },
          initSdk: mockInitSdk,
          addSdkEventListener: mockAddSdkEventListener,
        },
        { wallets: [], hasMore: false },
      );
      const snapshot = getWalletSnapshotMocks();
      let resolveSnapshot: (value: unknown) => void = () => {};
      snapshot.getSelfCustodialWalletSnapshot.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveSnapshot = resolve;
          }),
      );

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      // settle the async init so refreshWallets runs and the slow snapshot arms withTimeout
      await flushEffects();

      // 6s elapse: past the old 5s budget but within the new 10s one, so withTimeout has not aborted
      await act(async () => {
        jest.advanceTimersByTime(6000);
      });

      // the slow snapshot now arrives and is accepted instead of aborted
      await act(async () => {
        resolveSnapshot({ wallets: [{ id: 'btc-1' }], hasMore: false });
      });
      await flushEffects();

      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
      expect(result.current.wallets).toHaveLength(1);
      expect(mockCrashlyticsRecordError).not.toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('wallet snapshot timed out'),
        }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('transitions out of Loading to Error when both snapshot and connectivity check fail', async () => {
    const isOnline = jest.requireMock('@app/self-custodial/providers/is-online');
    isOnline.getOnlineState.mockResolvedValueOnce('unknown');

    setupConnectedWallet(
      {
        getMnemonicForAccount: mockGetMnemonicForAccount,
        listSelfCustodialAccounts: mockListSelfCustodialAccounts,
        setActiveAccountId: (id: string) => {
          mockState.activeAccountId = id;
        },
        initSdk: mockInitSdk,
        addSdkEventListener: mockAddSdkEventListener,
      },
      { wallets: [], hasMore: false },
    );
    const snapshot = getWalletSnapshotMocks();
    // Keep all retries failing too so the backoff retry from rollout-and-hardening
    // doesn't flip status back to Ready before the assertion lands.
    snapshot.getSelfCustodialWalletSnapshot.mockRejectedValue(new Error('snapshot failed'));

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Error);
    });

    expect(result.current.status).not.toBe(ActiveWalletStatus.Loading);
  });

  it('loadMore calls loadMoreTransactions and appends via appendTransactions', async () => {
    setupConnectedWallet(
      {
        getMnemonicForAccount: mockGetMnemonicForAccount,
        listSelfCustodialAccounts: mockListSelfCustodialAccounts,
        setActiveAccountId: (id: string) => {
          mockState.activeAccountId = id;
        },
        initSdk: mockInitSdk,
        addSdkEventListener: mockAddSdkEventListener,
      },
      { wallets: [], hasMore: true },
    );
    const snapshot = getWalletSnapshotMocks();
    snapshot.loadMoreTransactions.mockResolvedValue({
      transactions: [{ id: 'tx-new' }],
      hasMore: false,
    });

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.hasMoreTransactions).toBe(true);
    });

    await act(async () => {
      await result.current.loadMore();
    });

    expect(snapshot.loadMoreTransactions).toHaveBeenCalled();
    expect(snapshot.appendTransactions).toHaveBeenCalled();
    expect(result.current.hasMoreTransactions).toBe(false);
  });

  it('disconnects the SDK and skips listener registration when the provider unmounts before initSdk resolves', async () => {
    let resolveInit: (sdk: unknown) => void = () => {};
    mockInitSdk.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveInit = resolve;
        }),
    );
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    const fakeSdk = { id: 'fake-sdk' };

    const { unmount } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(mockInitSdk).toHaveBeenCalled();
    });

    await unmount();

    await act(async () => {
      resolveInit(fakeSdk);
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    expect(mockDisconnectSdk).toHaveBeenCalledWith(fakeSdk);
    expect(mockAddSdkEventListener).not.toHaveBeenCalled();
  });

  it('preserves the loadMore cursor across refresh by passing the current raw offset to the snapshot', async () => {
    const { listener } = setupConnectedWallet(
      {
        getMnemonicForAccount: mockGetMnemonicForAccount,
        listSelfCustodialAccounts: mockListSelfCustodialAccounts,
        setActiveAccountId: (id: string) => {
          mockState.activeAccountId = id;
        },
        initSdk: mockInitSdk,
        addSdkEventListener: mockAddSdkEventListener,
      },
      { wallets: [], hasMore: true, rawTransactionCount: 20 },
    );
    const snapshot = getWalletSnapshotMocks();
    snapshot.loadMoreTransactions.mockResolvedValue({
      transactions: [{ id: 'tx-loadmore' }],
      rawCount: 20,
      hasMore: true,
    });

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await fireInitialSynced(listener);

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Ready);
    });

    await act(async () => {
      await result.current.loadMore();
    });

    snapshot.getSelfCustodialWalletSnapshot.mockClear();
    await act(async () => {
      await listener.current?.({ tag: 'Synced' });
    });

    expect(snapshot.getSelfCustodialWalletSnapshot).toHaveBeenCalledWith(expect.anything(), 40);
  });

  it('preserves Error status when isOnline=false (does not downgrade to Offline)', async () => {
    const snapshot = jest.requireMock('@app/self-custodial/providers/wallet-snapshot');
    snapshot.getSelfCustodialWalletSnapshot.mockResolvedValue({
      wallets: [],
      hasMore: false,
    });

    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('offline');

    const mockValidate = jest.requireMock(
      '@app/self-custodial/providers/validate-network',
    ).validateStoredNetwork;
    mockValidate.mockResolvedValueOnce(false);
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Error);
    });

    // Trigger a manual refresh while offline — Error must stay Error
    await act(async () => {
      await result.current.refreshWallets();
    });

    expect(result.current.status).toBe(ActiveWalletStatus.Error);
  });

  it('preserves Unavailable status when isOnline=false (no mnemonic case)', async () => {
    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('offline');

    mockGetMnemonicForAccount.mockResolvedValue(null);

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
    });

    // refreshWallets returns early when sdkRef.current is null, so status
    // never transitions here. This confirms the Unavailable path is untouched
    // by offline detection.
    await act(async () => {
      await result.current.refreshWallets();
    });

    expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
  });

  it('transitions Loading→Offline when initial snapshot fails and service status is offline', async () => {
    const snapshot = jest.requireMock('@app/self-custodial/providers/wallet-snapshot');
    snapshot.getSelfCustodialWalletSnapshot.mockReset();
    snapshot.getSelfCustodialWalletSnapshot.mockRejectedValue(new Error('offline'));

    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('offline');

    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockResolvedValue({});

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Offline);
    });

    expect(snapshot.getSelfCustodialWalletSnapshot).toHaveBeenCalled();
  });

  it('polls refreshWallets every 10s while mounted', async () => {
    jest.useFakeTimers();
    const snapshot = jest.requireMock('@app/self-custodial/providers/wallet-snapshot');
    snapshot.getSelfCustodialWalletSnapshot.mockResolvedValue({
      wallets: [],
      hasMore: false,
    });

    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('online');

    const { AppState } = jest.requireActual('react-native');
    const prevAppState = AppState.currentState;
    AppState.currentState = 'active';

    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockResolvedValue({});

    await renderHook(() => useSelfCustodialWallet(), { wrapper });

    // Flush pending async init
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const initialCalls = snapshot.getSelfCustodialWalletSnapshot.mock.calls.length;

    // Advance 10 seconds: one more poll tick
    await act(async () => {
      jest.advanceTimersByTime(10000);
      await Promise.resolve();
    });
    expect(snapshot.getSelfCustodialWalletSnapshot.mock.calls.length).toBeGreaterThan(initialCalls);

    // Advance another 10 seconds: another tick
    const afterFirstTick = snapshot.getSelfCustodialWalletSnapshot.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(10000);
      await Promise.resolve();
    });
    expect(snapshot.getSelfCustodialWalletSnapshot.mock.calls.length).toBeGreaterThan(
      afterFirstTick,
    );

    AppState.currentState = prevAppState;
    jest.useRealTimers();
  });

  it("skips the 10s poll tick when AppState is not 'active'", async () => {
    jest.useFakeTimers();
    const snapshot = jest.requireMock('@app/self-custodial/providers/wallet-snapshot');
    snapshot.getSelfCustodialWalletSnapshot.mockResolvedValue({
      wallets: [],
      hasMore: false,
    });
    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('online');

    const { AppState } = jest.requireActual('react-native');
    const prevAppState = AppState.currentState;
    AppState.currentState = 'background';

    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockResolvedValue({});

    await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const initialCalls = snapshot.getSelfCustodialWalletSnapshot.mock.calls.length;

    await act(async () => {
      jest.advanceTimersByTime(10000);
      await Promise.resolve();
    });

    expect(snapshot.getSelfCustodialWalletSnapshot.mock.calls).toHaveLength(initialCalls);

    AppState.currentState = prevAppState;
    jest.useRealTimers();
  });

  it('stops polling when the provider unmounts', async () => {
    jest.useFakeTimers();
    const snapshot = jest.requireMock('@app/self-custodial/providers/wallet-snapshot');
    snapshot.getSelfCustodialWalletSnapshot.mockResolvedValue({
      wallets: [],
      hasMore: false,
    });

    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('online');

    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockResolvedValue({});

    const { unmount } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    await unmount();
    const afterUnmount = snapshot.getSelfCustodialWalletSnapshot.mock.calls.length;

    // Advance several intervals after unmount — should not trigger more calls
    await act(async () => {
      jest.advanceTimersByTime(60000);
      await Promise.resolve();
    });

    expect(snapshot.getSelfCustodialWalletSnapshot.mock.calls).toHaveLength(afterUnmount);

    jest.useRealTimers();
  });

  it('refreshes on AppState active transition', async () => {
    const { AppState } = jest.requireActual('react-native');
    const snapshot = jest.requireMock('@app/self-custodial/providers/wallet-snapshot');
    snapshot.getSelfCustodialWalletSnapshot.mockResolvedValue({
      wallets: [],
      hasMore: false,
    });

    const getOnlineStateMock = jest.requireMock(
      '@app/self-custodial/providers/is-online',
    ).getOnlineState;
    getOnlineStateMock.mockResolvedValue('online');

    const listeners: ((state: string) => void)[] = [];
    const addEventListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((...args: unknown[]) => {
        listeners.push(args[1] as (state: string) => void);
        return { remove: jest.fn() };
      });

    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockResolvedValue({});

    await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => {
      expect(addEventListenerSpy).toHaveBeenCalled();
    });

    const callsBefore = snapshot.getSelfCustodialWalletSnapshot.mock.calls.length;

    await act(async () => {
      for (const fn of listeners) fn('active');
      await Promise.resolve();
    });

    expect(snapshot.getSelfCustodialWalletSnapshot.mock.calls.length).toBeGreaterThan(callsBefore);

    const callsAfterActive = snapshot.getSelfCustodialWalletSnapshot.mock.calls.length;
    await act(async () => {
      for (const fn of listeners) fn('background');
      await Promise.resolve();
    });

    // Background transition should NOT trigger a refresh
    expect(snapshot.getSelfCustodialWalletSnapshot.mock.calls).toHaveLength(callsAfterActive);

    addEventListenerSpy.mockRestore();
  });

  describe('isStableBalanceActive state and refreshStableBalanceActive()', () => {
    it('defaults to false when getUserSettings returns no active label', async () => {
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue({ id: 'sdk' });
      mockGetUserSettings.mockResolvedValue({
        stableBalanceActiveLabel: undefined,
        sparkPrivateModeEnabled: false,
      });

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(result.current.sdk).toBeTruthy());
      await waitFor(() => expect(mockGetUserSettings).toHaveBeenCalled());
      expect(result.current.isStableBalanceActive).toBe(false);
    });

    it('reports true when getUserSettings returns an active label', async () => {
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue({ id: 'sdk' });
      mockGetUserSettings.mockResolvedValue({
        stableBalanceActiveLabel: { label: 'USDB' },
        sparkPrivateModeEnabled: false,
      });

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(result.current.sdk).toBeTruthy());
      await waitFor(() => expect(result.current.isStableBalanceActive).toBe(true));
    });

    it('refreshStableBalanceActive() re-reads the SDK and flips the flag on change', async () => {
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue({ id: 'sdk' });
      mockGetUserSettings.mockResolvedValue({
        stableBalanceActiveLabel: undefined,
        sparkPrivateModeEnabled: false,
      });

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(result.current.sdk).toBeTruthy());
      await waitFor(() => expect(result.current.isStableBalanceActive).toBe(false));

      mockGetUserSettings.mockResolvedValue({
        stableBalanceActiveLabel: { label: 'USDB' },
        sparkPrivateModeEnabled: false,
      });

      await act(async () => {
        await result.current.refreshStableBalanceActive();
      });

      expect(result.current.isStableBalanceActive).toBe(true);
    });

    it('refreshStableBalanceActive() is a no-op when the SDK is not connected', async () => {
      mockGetMnemonicForAccount.mockResolvedValue(null);

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(result.current.status).toBe(ActiveWalletStatus.Unavailable));

      const callsBefore = mockGetUserSettings.mock.calls.length;

      await act(async () => {
        await result.current.refreshStableBalanceActive();
      });

      expect(mockGetUserSettings.mock.calls).toHaveLength(callsBefore);
    });

    it('refreshStableBalanceActive() swallows errors and keeps the flag stable', async () => {
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue({ id: 'sdk' });
      mockGetUserSettings.mockResolvedValue({
        stableBalanceActiveLabel: { label: 'USDB' },
        sparkPrivateModeEnabled: false,
      });

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(result.current.sdk).toBeTruthy());
      await waitFor(() => expect(result.current.isStableBalanceActive).toBe(true));

      mockGetUserSettings.mockRejectedValueOnce(new Error('boom'));

      await act(async () => {
        await result.current.refreshStableBalanceActive();
      });

      expect(result.current.isStableBalanceActive).toBe(true);
    });

    it('reports false when remote flag is off, even if the SDK reports active', async () => {
      mockStableBalanceEnabled = false;
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue({ id: 'sdk' });
      mockGetUserSettings.mockResolvedValue({
        stableBalanceActiveLabel: { label: 'USDB' },
        sparkPrivateModeEnabled: false,
      });

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(result.current.sdk).toBeTruthy());
      await waitFor(() => expect(mockGetUserSettings).toHaveBeenCalled());
      expect(result.current.isStableBalanceActive).toBe(false);
    });
  });
});

describe('SelfCustodialWalletProvider — stale-write safety', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetMnemonicForAccount.mockResolvedValue(null);
    mockGetMnemonicNetworkForAccount.mockResolvedValue('regtest');
    mockInitSdk.mockRejectedValue(new Error('SDK not available in test'));
    mockDisconnectSdk.mockResolvedValue(undefined);
    mockAddSdkEventListener.mockResolvedValue('listener-id');
    mockRemoveSdkEventListener.mockResolvedValue(undefined);
    mockGetUserSettings.mockResolvedValue({
      stableBalanceActiveLabel: undefined,
      sparkPrivateModeEnabled: false,
    });
  });

  it('ignores a stale snapshot that resolves after the SDK was replaced', async () => {
    setupConnectedWallet(
      {
        getMnemonicForAccount: mockGetMnemonicForAccount,
        listSelfCustodialAccounts: mockListSelfCustodialAccounts,
        setActiveAccountId: (id: string) => {
          mockState.activeAccountId = id;
        },
        initSdk: mockInitSdk,
        addSdkEventListener: mockAddSdkEventListener,
      },
      { wallets: [], hasMore: false },
    );
    const snapshot = getWalletSnapshotMocks();

    type StaleResolver = (value: {
      wallets: unknown[];
      hasMore: boolean;
      rawTransactionCount: number;
    }) => void;
    let resolveStale: StaleResolver | null = null;
    snapshot.getSelfCustodialWalletSnapshot.mockImplementationOnce(
      () =>
        new Promise<never>((resolve) => {
          resolveStale = resolve as unknown as StaleResolver;
        }),
    );

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

    await waitFor(() => expect(mockAddSdkEventListener).toHaveBeenCalled());

    await act(() => {
      result.current.retry();
    });

    await waitFor(() => expect(mockDisconnectSdk).toHaveBeenCalled());

    snapshot.getSelfCustodialWalletSnapshot.mockResolvedValue({
      wallets: [],
      hasMore: false,
      rawTransactionCount: 0,
    });

    await act(async () => {
      resolveStale?.({
        wallets: [{ id: 'stale' }],
        hasMore: true,
        rawTransactionCount: 99,
      });
    });

    expect(result.current.hasMoreTransactions).toBe(false);
  });

  describe('resolveAndPersist LN-address path', () => {
    beforeEach(() => {
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue({ id: 'sdk' });
    });

    it('persists the resolved LN address and reloads the registry on success', async () => {
      mockGetLightningAddress.mockResolvedValue({
        lightningAddress: 'alice@blink.sv',
      });

      await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => {
        expect(mockSetSelfCustodialLightningAddress).toHaveBeenCalledWith(
          'test-self-custodial-uuid',
          'alice@blink.sv',
        );
      });
      await waitFor(() => {
        expect(mockListSelfCustodialAccounts).toHaveBeenCalledTimes(2);
      });
    });

    it('records that the account has no address when getLightningAddress resolves to null', async () => {
      // The record is what the next launch seeds from, so an address the server no
      // longer holds must be cleared there too, not left to be offered again.
      mockGetLightningAddress.mockResolvedValue(null);

      await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => {
        expect(mockSetSelfCustodialLightningAddress).toHaveBeenCalledWith(
          'test-self-custodial-uuid',
          null,
        );
      });
      await waitFor(() => {
        expect(mockListSelfCustodialAccounts).toHaveBeenCalledTimes(2);
      });
    });

    it('swallows getLightningAddress rejection without persisting or reloading', async () => {
      mockGetLightningAddress.mockRejectedValue(new Error('LN lookup down'));

      await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => {
        expect(mockGetLightningAddress).toHaveBeenCalled();
      });
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });

      expect(mockSetSelfCustodialLightningAddress).not.toHaveBeenCalled();
      expect(mockListSelfCustodialAccounts).toHaveBeenCalledTimes(1);
    });

    it('reports the resolve-side rejection to crashlytics with operation context', async () => {
      mockGetLightningAddress.mockRejectedValue(new Error('LN lookup down'));

      await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => {
        expect(mockCrashlyticsRecordError).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining('Lightning address resolve failed'),
          }),
        );
      });
    });

    it('downgrades offline resolve failures (SdkError.NetworkError) to a breadcrumb', async () => {
      mockGetLightningAddress.mockRejectedValue({
        tag: 'NetworkError',
        inner: ['dns error'],
      });

      await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => {
        expect(mockGetLightningAddress).toHaveBeenCalled();
      });
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });

      const lightningRecordCalls = mockCrashlyticsRecordError.mock.calls.filter((args) =>
        String((args[0] as Error | undefined)?.message).includes('Lightning address'),
      );
      expect(lightningRecordCalls).toHaveLength(0);
      expect(mockCrashlyticsLog).toHaveBeenCalledWith(
        expect.stringContaining('Lightning address resolve failed'),
      );
    });

    it('still reloads the registry when setSelfCustodialLightningAddress rejects (current swallow-and-chain behaviour)', async () => {
      mockGetLightningAddress.mockResolvedValue({
        lightningAddress: 'alice@blink.sv',
      });
      mockSetSelfCustodialLightningAddress.mockRejectedValue(new Error('storage write-locked'));

      await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => {
        expect(mockSetSelfCustodialLightningAddress).toHaveBeenCalledWith(
          'test-self-custodial-uuid',
          'alice@blink.sv',
        );
      });
      await waitFor(() => {
        expect(mockListSelfCustodialAccounts).toHaveBeenCalledTimes(2);
      });
    });

    it('reports the persist-side rejection to crashlytics with operation context', async () => {
      mockGetLightningAddress.mockResolvedValue({
        lightningAddress: 'alice@blink.sv',
      });
      mockSetSelfCustodialLightningAddress.mockRejectedValue(new Error('storage write-locked'));

      await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => {
        expect(mockCrashlyticsRecordError).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining('Lightning address persist failed'),
          }),
        );
      });
    });

    it('reports the refresh-side rejection to crashlytics when updateCurrentSelfCustodialAccount fails', async () => {
      mockGetLightningAddress.mockResolvedValueOnce({ lightningAddress: null });

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => {
        expect(mockGetLightningAddress).toHaveBeenCalled();
      });

      mockGetLightningAddress.mockRejectedValueOnce(new Error('refresh failed'));

      await act(async () => {
        await result.current.updateCurrentSelfCustodialAccount();
      });

      expect(mockCrashlyticsRecordError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('Lightning address refresh failed'),
        }),
      );
    });
  });

  describe('the Lightning Address when its server cannot be reached', () => {
    /** Enough of an SDK for the resolve effect to run against. */
    const fakeSdkForAddressTests = {} as never;

    /** Set here rather than inherited from whichever test ran before, so each of these
     *  holds when run alone. */
    beforeEach(() => {
      mockState.activeAccountId = 'test-self-custodial-uuid';
      mockListSelfCustodialAccounts.mockResolvedValue({
        status: 'ok',
        entries: [{ id: 'test-self-custodial-uuid', lightningAddress: null }],
      });
    });

    it('offers the address this device recorded', async () => {
      // An address is a name the LNURL server answers for, not device state: it keeps
      // working for whoever pays it whether or not this device can ask about it.
      mockGetSelfCustodialLightningAddress.mockResolvedValue('alice@blink.sv');
      mockGetLightningAddress.mockRejectedValue(new Error('lnurl server down'));

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(result.current.lightningAddress).toBe('alice@blink.sv'));
    });

    it("lets the server's answer win over the recorded one", async () => {
      // A name changed on another device is the truth; the seed only fills a gap.
      mockGetSelfCustodialLightningAddress.mockResolvedValue('old@blink.sv');
      mockGetLightningAddress.mockResolvedValue({ lightningAddress: 'new@blink.sv' });

      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue(fakeSdkForAddressTests);

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(result.current.lightningAddress).toBe('new@blink.sv'));
    });

    it('does not put back a recorded address once the server said there is none', async () => {
      // The seed read can land after the answer. Taking it then would offer an address
      // the server has just said the account does not have.
      let releaseSeed: (address: string | null) => void = () => {};
      mockGetSelfCustodialLightningAddress.mockImplementation(
        () =>
          new Promise<string | null>((resolve) => {
            releaseSeed = resolve;
          }),
      );
      mockGetLightningAddress.mockResolvedValue({ lightningAddress: null });
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue(fakeSdkForAddressTests);

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() => expect(mockGetLightningAddress).toHaveBeenCalled());
      await act(async () => {
        releaseSeed('old@blink.sv');
      });

      expect(result.current.lightningAddress).toBeNull();
    });

    it('does not let a late seed undo the answer a refresh brought', async () => {
      // The first ask failed, then the address was registered and refreshed. The
      // record read at launch is older than that answer and must not replace it.
      let releaseSeed: (address: string | null) => void = () => {};
      mockGetSelfCustodialLightningAddress.mockImplementation(
        () =>
          new Promise<string | null>((resolve) => {
            releaseSeed = resolve;
          }),
      );
      mockGetLightningAddress.mockRejectedValueOnce(new Error('lnurl server down'));
      mockGetLightningAddress.mockResolvedValue({ lightningAddress: 'new@blink.sv' });
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue(fakeSdkForAddressTests);

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
      await waitFor(() => expect(mockGetLightningAddress).toHaveBeenCalled());
      await act(async () => {
        await result.current.updateCurrentSelfCustodialAccount();
      });
      await act(async () => {
        releaseSeed('old@blink.sv');
      });

      expect(result.current.lightningAddress).toBe('new@blink.sv');
    });

    it('seeds again on returning to an account the SDK answered for before', async () => {
      // An answer is about the session it came in. Back on the account with its
      // server unreachable, the recorded address is all there is to offer.
      mockListSelfCustodialAccounts.mockResolvedValue({
        status: 'ok',
        entries: [
          { id: 'test-self-custodial-uuid', lightningAddress: 'alice@blink.sv' },
          { id: 'other-account', lightningAddress: null },
        ],
      });
      mockGetSelfCustodialLightningAddress.mockImplementation(async (id: string) =>
        id === 'test-self-custodial-uuid' ? 'alice@blink.sv' : null,
      );
      mockGetLightningAddress.mockResolvedValueOnce({
        lightningAddress: 'alice@blink.sv',
      });
      mockGetLightningAddress.mockRejectedValue(new Error('lnurl server down'));
      mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
      mockInitSdk.mockResolvedValue(fakeSdkForAddressTests);

      const { result, rerender } = await renderHook(() => useSelfCustodialWallet(), {
        wrapper,
      });
      await waitFor(() => expect(mockGetLightningAddress).toHaveBeenCalled());

      mockState.activeAccountId = 'other-account';
      await rerender(undefined);
      await waitFor(() => expect(result.current.lightningAddress).toBeNull());
      mockState.activeAccountId = 'test-self-custodial-uuid';
      await rerender(undefined);

      await waitFor(() => expect(result.current.lightningAddress).toBe('alice@blink.sv'));
    });

    it('reports a recorded address it could not read, and stays empty', async () => {
      mockGetSelfCustodialLightningAddress.mockRejectedValue(new Error('index unreadable'));
      mockGetLightningAddress.mockRejectedValue(new Error('lnurl server down'));

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      await waitFor(() =>
        expect(mockCrashlyticsRecordError).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Lightning address resolve failed: index unreadable',
          }),
        ),
      );
      expect(result.current.lightningAddress).toBeNull();
    });

    it('stays empty for an account that never had one', async () => {
      mockGetSelfCustodialLightningAddress.mockResolvedValue(null);
      mockGetLightningAddress.mockRejectedValue(new Error('lnurl server down'));

      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });

      // Anchored on the lookup having happened, so a seed that never ran would fail
      // here rather than pass by doing nothing.
      await waitFor(() => expect(mockGetSelfCustodialLightningAddress).toHaveBeenCalled());
      expect(result.current.lightningAddress).toBeNull();
    });
  });
});

describe('SelfCustodialWalletProvider — lightning address refresh and teardown', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStableBalanceEnabled = true;
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockGetMnemonicNetworkForAccount.mockResolvedValue('regtest');
    mockInitSdk.mockResolvedValue({ id: 'sdk' });
    mockDisconnectSdk.mockResolvedValue(undefined);
    mockAddSdkEventListener.mockResolvedValue('listener-id');
    mockRemoveSdkEventListener.mockResolvedValue(undefined);
    mockGetUserSettings.mockResolvedValue({
      stableBalanceActiveLabel: undefined,
      sparkPrivateModeEnabled: false,
    });
    mockState.activeAccountId = 'test-self-custodial-uuid';
    mockListSelfCustodialAccounts.mockResolvedValue([
      { id: 'test-self-custodial-uuid', lightningAddress: null },
    ]);
    mockGetLightningAddress.mockResolvedValue(null);
    mockSetSelfCustodialLightningAddress.mockResolvedValue(undefined);
  });

  it('updateCurrentSelfCustodialAccount stores, persists and reloads a newly resolved address', async () => {
    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => expect(result.current.connectedAccountId).not.toBeNull());
    await waitFor(() => expect(mockGetLightningAddress).toHaveBeenCalledTimes(1));
    const reloadsBefore = mockListSelfCustodialAccounts.mock.calls.length;

    mockGetLightningAddress.mockResolvedValueOnce({ lightningAddress: 'bob@blink.sv' });
    await act(async () => {
      await result.current.updateCurrentSelfCustodialAccount();
    });

    expect(result.current.lightningAddress).toBe('bob@blink.sv');
    expect(mockSetSelfCustodialLightningAddress).toHaveBeenCalledWith(
      'test-self-custodial-uuid',
      'bob@blink.sv',
    );
    expect(mockListSelfCustodialAccounts.mock.calls).toHaveLength(reloadsBefore + 1);
  });

  it('updateCurrentSelfCustodialAccount clears and persists a null address when the SDK has none', async () => {
    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => expect(result.current.connectedAccountId).not.toBeNull());
    await waitFor(() => expect(mockGetLightningAddress).toHaveBeenCalledTimes(1));

    mockGetLightningAddress.mockResolvedValueOnce(null);
    await act(async () => {
      await result.current.updateCurrentSelfCustodialAccount();
    });

    expect(result.current.lightningAddress).toBeNull();
    expect(mockSetSelfCustodialLightningAddress).toHaveBeenCalledWith(
      'test-self-custodial-uuid',
      null,
    );
  });

  it('updateCurrentSelfCustodialAccount does nothing while no SDK is connected', async () => {
    mockGetMnemonicForAccount.mockResolvedValue(null);
    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe(ActiveWalletStatus.Unavailable));

    await act(async () => {
      await result.current.updateCurrentSelfCustodialAccount();
    });

    expect(mockGetLightningAddress).not.toHaveBeenCalled();
    expect(mockSetSelfCustodialLightningAddress).not.toHaveBeenCalled();
  });

  it('stringifies a non-Error rejection in the refresh failure report', async () => {
    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => expect(result.current.connectedAccountId).not.toBeNull());
    await waitFor(() => expect(mockGetLightningAddress).toHaveBeenCalledTimes(1));

    mockGetLightningAddress.mockRejectedValueOnce('plain failure');
    await act(async () => {
      await result.current.updateCurrentSelfCustodialAccount();
    });

    expect(mockCrashlyticsRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Lightning address refresh failed: plain failure',
      }),
    );
  });

  it("clears the previous account's lightning address as soon as the active account switches", async () => {
    mockListSelfCustodialAccounts.mockResolvedValue({
      status: 'ok',
      entries: [
        { id: 'test-self-custodial-uuid', lightningAddress: null },
        { id: 'other-self-custodial-uuid', lightningAddress: null },
      ],
    });
    mockGetLightningAddress.mockResolvedValueOnce({ lightningAddress: 'alice@blink.sv' });

    const { result, rerender } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => expect(result.current.lightningAddress).toBe('alice@blink.sv'));

    // The second account's address never resolves, so whatever shows after the switch can only
    // be a leftover from the first account.
    mockGetLightningAddress.mockImplementation(() => new Promise(() => {}));
    mockState.activeAccountId = 'other-self-custodial-uuid';
    await rerender({});

    await waitFor(() =>
      expect(result.current.connectedAccountId).not.toBe('test-self-custodial-uuid'),
    );
    expect(result.current.lightningAddress).toBeNull();
  });

  it('drops a lightning address that resolves after the provider unmounted', async () => {
    let resolveAddress: (value: { lightningAddress: string }) => void = () => {};
    mockGetLightningAddress.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAddress = resolve;
        }),
    );

    const { unmount } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => expect(mockGetLightningAddress).toHaveBeenCalledTimes(1));

    await unmount();
    await act(async () => {
      resolveAddress({ lightningAddress: 'late@blink.sv' });
    });
    await flushEffects();

    expect(mockSetSelfCustodialLightningAddress).not.toHaveBeenCalled();
    expect(mockListSelfCustodialAccounts).toHaveBeenCalledTimes(1);
  });

  it('skips the registry reload when the provider unmounts while the address is being persisted', async () => {
    mockGetLightningAddress.mockResolvedValue({ lightningAddress: 'alice@blink.sv' });
    let finishPersist: () => void = () => {};
    mockSetSelfCustodialLightningAddress.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishPersist = resolve;
        }),
    );

    const { unmount } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => expect(mockSetSelfCustodialLightningAddress).toHaveBeenCalled());

    await unmount();
    await act(async () => {
      finishPersist();
    });
    await flushEffects();

    expect(mockListSelfCustodialAccounts).toHaveBeenCalledTimes(1);
  });

  it('never connects an SDK while the active account is custodial', async () => {
    mockUseIsAuthed.mockReturnValue(true);
    mockState.activeAccountId = 'custodial-default';
    try {
      const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
      await flushEffects();

      expect(mockGetMnemonicForAccount).not.toHaveBeenCalled();
      expect(mockInitSdk).not.toHaveBeenCalled();
      expect(result.current.connectedAccountId).toBeNull();
      expect(result.current.sdk).toBeNull();
      expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
    } finally {
      mockUseIsAuthed.mockReturnValue(false);
    }
  });
});

describe('useSelfCustodialWallet outside a provider', () => {
  it('returns the unavailable default state whose actions are inert', async () => {
    const { result } = await renderHook(() => useSelfCustodialWallet());

    expect(result.current).toEqual(
      expect.objectContaining({
        wallets: [],
        allTransactions: [],
        status: ActiveWalletStatus.Unavailable,
        accountType: AccountType.SelfCustodial,
        sdk: null,
        connectedAccountId: null,
        lightningAddress: null,
        lastReceivedPaymentId: null,
        hasMoreTransactions: false,
        loadingMore: false,
      }),
    );
    expect(result.current.retry()).toBeUndefined();
    await expect(result.current.loadMore()).resolves.toBeUndefined();
    await expect(result.current.refreshWallets()).resolves.toBeUndefined();
    await expect(result.current.refreshStableBalanceActive()).resolves.toBeUndefined();
    await expect(result.current.updateCurrentSelfCustodialAccount()).resolves.toBeUndefined();
  });
});

describe('SelfCustodialWalletProvider — foreground recovery', () => {
  /**
   * Both the provider and the lifecycle listen for "active"; this drives every
   * listener that is still subscribed, which is what the OS does. Removal is
   * tracked rather than ignored: both re-subscribe when their dependencies
   * change, and calling a handler they already removed would run it with a stale
   * closure production never sees — a wallet that has since connected still
   * looking unconnected.
   */
  const liveForegroundListeners = new Set<(state: string) => void>();

  // Re-armed per test rather than once for the describe: other describes in
  // this file spy on the same method from inside their tests, and a spy
  // installed at collection time is whichever of them ran last.
  beforeEach(() => {
    resetToDisconnectedWallet();
    liveForegroundListeners.clear();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      event: string,
      handler: (state: string) => void,
    ) => {
      if (event === 'change') liveForegroundListeners.add(handler);
      return {
        remove: () => {
          liveForegroundListeners.delete(handler);
        },
      };
    }) as unknown as typeof AppState.addEventListener);
  });

  const foreground = () => {
    for (const handler of liveForegroundListeners) handler('active');
  };

  /**
   * Foregrounding is the first thing anyone tries, and it used to do nothing for
   * a wallet that never started: the lifecycle's own handler refreshes, and a
   * refresh returns immediately without an SDK.
   */
  it('re-runs the lifecycle when the app returns to the foreground with no wallet', async () => {
    // A wallet that never started: the network marker could not be confirmed,
    // so there is no SDK for the lifecycle's own refresh to work with.
    // Once per run, twice, rather than for the file — an implementation set
    // here outlives clearAllMocks and would fail every later test.
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    const mockValidate = jest.requireMock(
      '@app/self-custodial/providers/validate-network',
    ).validateStoredNetwork;
    mockValidate.mockResolvedValueOnce(false).mockResolvedValueOnce(false);

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Error);
    });

    const readsBefore = mockGetMnemonicForAccount.mock.calls.length;
    await act(async () => {
      foreground();
    });
    await flushEffects();

    expect(result.current.sdk).toBeNull();
    // The retry bumps the count the lifecycle effect depends on, so it starts
    // over — which is the whole point, since refreshing cannot.
    expect(mockGetMnemonicForAccount.mock.calls.length).toBeGreaterThan(readsBefore);
  });

  /**
   * Unavailable is where every custodial-only user rests: the provider mounts
   * for them too, finds no self-custodial account, and stops. Retrying that
   * would re-run the whole lifecycle on each foreground for people this feature
   * never touches, and it could not connect anything if it did.
   */
  it('leaves a device with no self-custodial account alone on every foreground', async () => {
    mockState.activeAccountId = 'custodial-account';
    mockListSelfCustodialAccounts.mockResolvedValue([]);

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
    });

    const readsBefore = mockGetMnemonicForAccount.mock.calls.length;
    await act(async () => {
      foreground();
    });
    await flushEffects();

    expect(mockGetMnemonicForAccount.mock.calls).toHaveLength(readsBefore);
  });

  /**
   * The other Unavailable: an account whose mnemonic is gone. The lifecycle
   * treats that as terminal, so re-reading the keystore would return the same
   * answer however many times the user foregrounds the app.
   */
  it('leaves an account with no mnemonic alone, since a retry reads the same answer', async () => {
    mockGetMnemonicForAccount.mockResolvedValue(null);

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => {
      expect(result.current.status).toBe(ActiveWalletStatus.Unavailable);
    });

    const readsBefore = mockGetMnemonicForAccount.mock.calls.length;
    await act(async () => {
      foreground();
    });
    await flushEffects();

    expect(mockGetMnemonicForAccount.mock.calls).toHaveLength(readsBefore);
  });

  it('leaves a connected wallet to the refresh it already has', async () => {
    mockGetMnemonicForAccount.mockResolvedValue('word1 word2 word3');
    mockInitSdk.mockResolvedValue({
      addEventListener: jest.fn().mockResolvedValue('listener-id'),
      disconnect: jest.fn(),
    });

    const { result } = await renderHook(() => useSelfCustodialWallet(), { wrapper });
    await waitFor(() => {
      expect(result.current.sdk).not.toBeNull();
    });

    const initsBefore = mockInitSdk.mock.calls.length;
    await act(async () => {
      foreground();
    });
    await flushEffects();

    // No re-initialisation: with an SDK the lifecycle's refresh is the right
    // answer and this path stays out of the way.
    expect(mockInitSdk.mock.calls).toHaveLength(initsBefore);
  });
});
