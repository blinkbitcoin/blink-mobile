import { useDeleteAccount } from '@app/self-custodial/hooks/use-delete-account';
import { AccountStatus, AccountType, DefaultAccountId } from '@app/types/wallet';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const TEST_SC_ACCOUNT_ID = 'test-self-custodial-uuid';

const mockDisconnectSdk = jest.fn();
const mockDeleteMnemonicForAccount = jest.fn();
const mockUnlink = jest.fn();
const mockRemoveSelfCustodialAccountId = jest.fn();
const mockRemoveBackupStateFor = jest.fn();
const mockDeleteRecoveryBundleFile = jest.fn();
const mockRemoveRecoveryBundleState = jest.fn();
const mockRemoveRecoveryBundleSettings = jest.fn();
const mockMarkAccountDeletedForRefresh = jest.fn();
const mockUnmarkAccountDeletedForRefresh = jest.fn();
const mockWaitForRefreshesToSettle = jest.fn();
const mockReloadSelfCustodialAccounts = jest.fn();
const mockSetActiveAccountId = jest.fn();
const mockUpdateState = jest.fn();
const mockUseSelfCustodialWallet = jest.fn();
const mockUseHasCustodialAccount = jest.fn();
const mockUseAccountRegistry = jest.fn();
const mockCrashlyticsLog = jest.fn();
const mockReportError = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: mockCrashlyticsLog,
    recordError: jest.fn(),
  })),
);

jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

let mockNetwork = mockSparkNetwork.Regtest;
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockNetwork,
}));

jest.mock('@app/self-custodial/bridge', () => ({
  disconnectSdk: (...args: unknown[]) => mockDisconnectSdk(...args),
}));

const mockStorageDirFor = jest.fn((id: string, _network: unknown) => `/tmp/${id}`);
jest.mock('@app/self-custodial/config', () => ({
  storageDirFor: (id: string, network: unknown) => mockStorageDirFor(id, network),
}));

jest.mock('@app/self-custodial/providers/backup-state', () => ({
  removeBackupStateFor: (...args: unknown[]) => mockRemoveBackupStateFor(...args),
}));

jest.mock('@app/self-custodial/recovery-bundle/storage', () => ({
  deleteRecoveryBundleFile: (...args: unknown[]) => mockDeleteRecoveryBundleFile(...args),
  removeRecoveryBundleState: (...args: unknown[]) => mockRemoveRecoveryBundleState(...args),
}));

jest.mock('@app/self-custodial/recovery-bundle/settings', () => ({
  removeRecoveryBundleSettings: (...args: unknown[]) => mockRemoveRecoveryBundleSettings(...args),
}));

jest.mock('@app/self-custodial/recovery-bundle/refresh', () => ({
  markAccountDeletedForRefresh: (...args: unknown[]) => mockMarkAccountDeletedForRefresh(...args),
  unmarkAccountDeletedForRefresh: (...args: unknown[]) =>
    mockUnmarkAccountDeletedForRefresh(...args),
  waitForRefreshesToSettle: (...args: unknown[]) => mockWaitForRefreshesToSettle(...args),
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

jest.mock('@app/self-custodial/storage/account-index', () => ({
  removeSelfCustodialAccountId: (...args: unknown[]) => mockRemoveSelfCustodialAccountId(...args),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({ updateState: mockUpdateState }),
}));

jest.mock('@app/hooks/use-has-custodial-account', () => ({
  useHasCustodialAccount: () => mockUseHasCustodialAccount(),
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    deleteMnemonicForAccount: (...args: unknown[]) => mockDeleteMnemonicForAccount(...args),
  },
}));

jest.mock('react-native-fs', () => ({
  unlink: (...args: unknown[]) => mockUnlink(...args),
}));

const mockSdk = { id: 'sdk' };

const activeSelfCustodialAccount = {
  id: TEST_SC_ACCOUNT_ID,
  type: AccountType.SelfCustodial,
  label: 'Spark',
  selected: true,
  status: AccountStatus.RequiresRestore,
};

describe('useDeleteAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNetwork = mockSparkNetwork.Regtest;
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: mockSdk });
    mockUseHasCustodialAccount.mockReturnValue(false);
    mockUseAccountRegistry.mockReturnValue({
      accounts: [activeSelfCustodialAccount],
      activeAccount: activeSelfCustodialAccount,
      setActiveAccountId: mockSetActiveAccountId,
      reloadSelfCustodialAccounts: mockReloadSelfCustodialAccounts,
    });
    mockDisconnectSdk.mockResolvedValue(undefined);
    mockDeleteMnemonicForAccount.mockResolvedValue(undefined);
    mockUnlink.mockResolvedValue(undefined);
    mockRemoveSelfCustodialAccountId.mockResolvedValue(undefined);
    mockRemoveBackupStateFor.mockResolvedValue(undefined);
    mockDeleteRecoveryBundleFile.mockResolvedValue(undefined);
    mockRemoveRecoveryBundleState.mockResolvedValue(undefined);
    mockRemoveRecoveryBundleSettings.mockResolvedValue(undefined);
    mockWaitForRefreshesToSettle.mockResolvedValue(undefined);
    mockReloadSelfCustodialAccounts.mockResolvedValue(undefined);
  });

  it('starts in idle state with no error', async () => {
    const { result } = await renderHook(() => useDeleteAccount());

    expect(result.current.state).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it("disconnects SDK, wipes mnemonic, and returns 'logged-out' when no fallback account exists", async () => {
    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockDisconnectSdk).toHaveBeenCalledWith(mockSdk);
    expect(mockDeleteMnemonicForAccount).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    expect(mockRemoveSelfCustodialAccountId).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    expect(mockRemoveBackupStateFor).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    // Both networks are swept: the account may have been used on the other
    // network under a different blink instance.
    for (const bundleNetwork of [mockSparkNetwork.Mainnet, mockSparkNetwork.Regtest]) {
      expect(mockDeleteRecoveryBundleFile).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID, bundleNetwork);
      expect(mockRemoveRecoveryBundleState).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID, bundleNetwork);
    }
    expect(mockRemoveRecoveryBundleSettings).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    expect(mockUpdateState).toHaveBeenCalled();
    expect(outcome).toBe('logged-out');
    expect(result.current.state).toBe('idle');
  });

  it('marks the account deleted for in-flight refreshes before sweeping the bundle files', async () => {
    const { result } = await renderHook(() => useDeleteAccount());

    await act(async () => {
      await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockMarkAccountDeletedForRefresh).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    // Marked before the sweep: a refresh persisting between the sweep and the
    // marker would recreate the files it just removed.
    const markOrder = mockMarkAccountDeletedForRefresh.mock.invocationCallOrder[0];
    const sweepOrder = mockDeleteRecoveryBundleFile.mock.invocationCallOrder[0];
    expect(markOrder).toBeLessThan(sweepOrder);
  });

  it('re-sweeps the bundle files after in-flight refreshes settle, without blocking the delete', async () => {
    let settle: () => void = () => {};
    mockWaitForRefreshesToSettle.mockReturnValue(
      new Promise<void>((resolve) => {
        settle = resolve;
      }),
    );
    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    // The delete completed while the in-flight refresh was still running:
    // only the initial both-networks sweep has happened so far.
    expect(outcome).toBe('logged-out');
    expect(mockDeleteRecoveryBundleFile).toHaveBeenCalledTimes(2);

    await act(async () => {
      settle();
      // Macrotask flush: the re-sweep awaits a promise chain per network.
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });

    // A refresh that slipped past the marker check may have re-written the
    // files after the first sweep; the post-settle re-sweep removes them.
    expect(mockDeleteRecoveryBundleFile).toHaveBeenCalledTimes(4);
    for (const bundleNetwork of [mockSparkNetwork.Mainnet, mockSparkNetwork.Regtest]) {
      expect(mockRemoveRecoveryBundleState).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID, bundleNetwork);
    }
    // The deletion mark is dropped only after the re-sweep, keeping the
    // module-level set bounded without reopening the persist window.
    expect(mockUnmarkAccountDeletedForRefresh).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    const resweepOrder = mockDeleteRecoveryBundleFile.mock.invocationCallOrder[3];
    const unmarkOrder = mockUnmarkAccountDeletedForRefresh.mock.invocationCallOrder[0];
    expect(unmarkOrder).toBeGreaterThan(resweepOrder);
  });

  it("wipes the active network's storage directory, not a hardcoded one, when deleting on mainnet", async () => {
    mockNetwork = mockSparkNetwork.Mainnet;
    const { result } = await renderHook(() => useDeleteAccount());

    await act(async () => {
      await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockStorageDirFor).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID, mockSparkNetwork.Mainnet);
  });

  it("switches to the custodial account and returns 'switched-to-custodial' when a custodial account exists", async () => {
    mockUseHasCustodialAccount.mockReturnValue(true);
    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockSetActiveAccountId).toHaveBeenCalledWith(DefaultAccountId.Custodial);
    expect(outcome).toBe('switched-to-custodial');
  });

  it("switches to a remaining self-custodial account and returns 'switched-to-self-custodial'", async () => {
    const remaining = {
      ...activeSelfCustodialAccount,
      id: 'other-self-custodial-id',
      selected: false,
    };
    mockUseAccountRegistry.mockReturnValue({
      accounts: [activeSelfCustodialAccount, remaining],
      activeAccount: activeSelfCustodialAccount,
      setActiveAccountId: mockSetActiveAccountId,
      reloadSelfCustodialAccounts: mockReloadSelfCustodialAccounts,
    });

    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockSetActiveAccountId).toHaveBeenCalledWith('other-self-custodial-id');
    expect(outcome).toBe('switched-to-self-custodial');
  });

  it("returns 'remained' when deleting a non-active self-custodial account", async () => {
    const otherAccount = {
      ...activeSelfCustodialAccount,
      id: 'other-id',
    };
    mockUseAccountRegistry.mockReturnValue({
      accounts: [activeSelfCustodialAccount, otherAccount],
      activeAccount: activeSelfCustodialAccount,
      setActiveAccountId: mockSetActiveAccountId,
      reloadSelfCustodialAccounts: mockReloadSelfCustodialAccounts,
    });

    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet('other-id');
    });

    expect(mockDisconnectSdk).not.toHaveBeenCalled();
    expect(mockDeleteMnemonicForAccount).toHaveBeenCalledWith('other-id');
    expect(outcome).toBe('remained');
  });

  it('skips disconnect when sdk is null but still wipes the mnemonic and returns an outcome', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: null });
    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockDisconnectSdk).not.toHaveBeenCalled();
    expect(mockDeleteMnemonicForAccount).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    expect(outcome).toBe('logged-out');
  });

  it('does not abort the flow when disconnectSdk rejects (logs and continues)', async () => {
    mockDisconnectSdk.mockRejectedValue(new Error('disconnect failed'));
    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockCrashlyticsLog).toHaveBeenCalled();
    expect(mockDeleteMnemonicForAccount).toHaveBeenCalled();
    expect(outcome).toBe('logged-out');
    expect(result.current.state).toBe('idle');
  });

  it('does not fail the delete when recovery-bundle cleanup rejects (best-effort, logged)', async () => {
    mockDeleteRecoveryBundleFile.mockRejectedValue(new Error('bundle unlink failed'));
    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockCrashlyticsLog).toHaveBeenCalledWith(
      expect.stringContaining('recovery bundle cleanup failed'),
    );
    expect(outcome).toBe('logged-out');
    expect(result.current.state).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(mockRemoveSelfCustodialAccountId).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
  });

  it('captures the error and returns undefined when deleteMnemonicForAccount fails', async () => {
    mockDeleteMnemonicForAccount.mockRejectedValue(new Error('storage error'));
    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    await waitFor(() => expect(result.current.state).toBe('error'));
    expect(result.current.error?.message).toBe('storage error');
    expect(mockReportError).toHaveBeenCalled();
    expect(outcome).toBeUndefined();
  });

  it('wraps a non-Error rejection before reporting it', async () => {
    mockRemoveSelfCustodialAccountId.mockRejectedValue('index unavailable');
    const { result } = await renderHook(() => useDeleteAccount());

    await act(async () => {
      await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(result.current.error?.message).toBe('index unavailable');
  });

  it('logs the best-effort cleanup steps that fail and still completes the delete', async () => {
    mockUnlink.mockRejectedValue(new Error('dir busy'));
    mockRemoveRecoveryBundleSettings.mockRejectedValue(new Error('settings busy'));
    mockWaitForRefreshesToSettle.mockRejectedValue(new Error('registry gone'));
    const { result } = await renderHook(() => useDeleteAccount());

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(outcome).toBe('logged-out');
    for (const failure of [
      'storage dir unlink failed',
      'recovery bundle settings cleanup failed',
      'post-refresh bundle re-sweep failed',
    ]) {
      expect(mockCrashlyticsLog).toHaveBeenCalledWith(expect.stringContaining(failure));
    }
    // A failed re-sweep still drops the deletion mark.
    expect(mockUnmarkAccountDeletedForRefresh).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
  });

  it('drops the deletion mark when the delete fails before its re-sweep is scheduled', async () => {
    mockStorageDirFor.mockImplementationOnce(() => {
      throw new Error('no storage dir for this network');
    });
    const { result } = await renderHook(() => useDeleteAccount());

    await act(async () => {
      await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockUnmarkAccountDeletedForRefresh).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    const markOrder = mockMarkAccountDeletedForRefresh.mock.invocationCallOrder[0];
    const unmarkOrder = mockUnmarkAccountDeletedForRefresh.mock.invocationCallOrder[0];
    expect(unmarkOrder).toBeGreaterThan(markOrder);
    expect(mockDeleteRecoveryBundleFile).not.toHaveBeenCalled();
    expect(mockWaitForRefreshesToSettle).not.toHaveBeenCalled();
    expect(result.current.state).toBe('error');
  });

  it('keeps the deletion mark until the background re-sweep when a later step fails', async () => {
    let settle: () => void = () => {};
    mockWaitForRefreshesToSettle.mockReturnValue(
      new Promise<void>((resolve) => {
        settle = resolve;
      }),
    );
    mockRemoveSelfCustodialAccountId.mockRejectedValue(new Error('index write failed'));
    const { result } = await renderHook(() => useDeleteAccount());

    await act(async () => {
      await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(result.current.state).toBe('error');
    expect(mockUnmarkAccountDeletedForRefresh).not.toHaveBeenCalled();

    await act(async () => {
      settle();
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });

    expect(mockDeleteRecoveryBundleFile).toHaveBeenCalledTimes(4);
    expect(mockUnmarkAccountDeletedForRefresh).toHaveBeenCalledTimes(1);
    expect(mockUnmarkAccountDeletedForRefresh).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
  });

  it('switches the active account BEFORE disconnecting the SDK so useSdkLifecycle does not poll a stale ref', async () => {
    const remaining = {
      ...activeSelfCustodialAccount,
      id: 'other-self-custodial-id',
      selected: false,
    };
    mockUseAccountRegistry.mockReturnValue({
      accounts: [activeSelfCustodialAccount, remaining],
      activeAccount: activeSelfCustodialAccount,
      setActiveAccountId: mockSetActiveAccountId,
      reloadSelfCustodialAccounts: mockReloadSelfCustodialAccounts,
    });

    const { result } = await renderHook(() => useDeleteAccount());

    await act(async () => {
      await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockSetActiveAccountId).toHaveBeenCalledWith('other-self-custodial-id');
    expect(mockDisconnectSdk).toHaveBeenCalledWith(mockSdk);

    const setActiveOrder = mockSetActiveAccountId.mock.invocationCallOrder[0];
    const disconnectOrder = mockDisconnectSdk.mock.invocationCallOrder[0];
    const deleteOrder = mockDeleteMnemonicForAccount.mock.invocationCallOrder[0];

    expect(setActiveOrder).toBeLessThan(disconnectOrder);
    expect(disconnectOrder).toBeLessThan(deleteOrder);
  });

  it('clears activeAccountId BEFORE disconnecting when no fallback exists (logged-out path)', async () => {
    const { result } = await renderHook(() => useDeleteAccount());

    await act(async () => {
      await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockUpdateState).toHaveBeenCalled();
    expect(mockDisconnectSdk).toHaveBeenCalledWith(mockSdk);

    const updateOrder = mockUpdateState.mock.invocationCallOrder[0];
    const disconnectOrder = mockDisconnectSdk.mock.invocationCallOrder[0];

    expect(updateOrder).toBeLessThan(disconnectOrder);

    // The updater passed to updateState must clear ONLY activeAccountId and
    // carry every other persistent-state field through untouched.
    const updater = mockUpdateState.mock.calls[0][0];
    const previousState = {
      schemaVersion: 7,
      activeAccountId: TEST_SC_ACCOUNT_ID,
      blinkInstance: { id: 'Main' },
      isAnalyticsEnabled: true,
    };
    expect(updater(previousState)).toEqual({
      schemaVersion: 7,
      activeAccountId: undefined,
      blinkInstance: { id: 'Main' },
      isAnalyticsEnabled: true,
    });
    // Undefined persistent state passes through unchanged (no crash, no write).
    expect(updater(undefined)).toBeUndefined();
  });

  it('switches to the custodial account BEFORE disconnecting (custodial-fallback path)', async () => {
    mockUseHasCustodialAccount.mockReturnValue(true);
    const { result } = await renderHook(() => useDeleteAccount());

    await act(async () => {
      await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });

    expect(mockSetActiveAccountId).toHaveBeenCalledWith(DefaultAccountId.Custodial);
    expect(mockDisconnectSdk).toHaveBeenCalledWith(mockSdk);

    const setActiveOrder = mockSetActiveAccountId.mock.invocationCallOrder[0];
    const disconnectOrder = mockDisconnectSdk.mock.invocationCallOrder[0];

    expect(setActiveOrder).toBeLessThan(disconnectOrder);
  });
});

describe('useDeleteAccount — persistent state, storage and odd errors', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNetwork = mockSparkNetwork.Regtest;
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: mockSdk });
    mockUseHasCustodialAccount.mockReturnValue(false);
    mockUseAccountRegistry.mockReturnValue({
      accounts: [activeSelfCustodialAccount],
      activeAccount: activeSelfCustodialAccount,
      setActiveAccountId: mockSetActiveAccountId,
      reloadSelfCustodialAccounts: mockReloadSelfCustodialAccounts,
    });
    mockDisconnectSdk.mockResolvedValue(undefined);
    mockDeleteMnemonicForAccount.mockResolvedValue(undefined);
    mockUnlink.mockResolvedValue(undefined);
    mockRemoveSelfCustodialAccountId.mockResolvedValue(undefined);
    mockRemoveBackupStateFor.mockResolvedValue(undefined);
    mockReloadSelfCustodialAccounts.mockResolvedValue(undefined);
  });

  const deleteActive = async () => {
    const { result } = await renderHook(() => useDeleteAccount());
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.deleteWallet(TEST_SC_ACCOUNT_ID);
    });
    return { result, outcome };
  };

  it('clears activeAccountId and keeps the rest of the persistent state on the logged-out path', async () => {
    await deleteActive();

    const updater = mockUpdateState.mock.calls[0][0];
    expect(updater({ schemaVersion: 9, activeAccountId: TEST_SC_ACCOUNT_ID })).toEqual({
      schemaVersion: 9,
      activeAccountId: undefined,
    });
  });

  it('leaves a missing persistent state untouched on the logged-out path', async () => {
    await deleteActive();

    const updater = mockUpdateState.mock.calls[0][0];
    expect(updater(undefined)).toBeUndefined();
  });

  it("unlinks the account's storage dir and logs, without aborting, when unlink fails", async () => {
    mockUnlink.mockRejectedValue(new Error('ENOENT'));

    const { result, outcome } = await deleteActive();

    expect(mockUnlink).toHaveBeenCalledWith(`/tmp/${TEST_SC_ACCOUNT_ID}`);
    expect(mockCrashlyticsLog).toHaveBeenCalledWith(
      '[self-custodial delete] storage dir unlink failed: Error: ENOENT',
    );
    expect(mockRemoveSelfCustodialAccountId).toHaveBeenCalledWith(TEST_SC_ACCOUNT_ID);
    expect(mockReloadSelfCustodialAccounts).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('logged-out');
    expect(result.current.state).toBe('idle');
  });

  it('wraps a non-Error failure into an Error and enters the error state', async () => {
    mockRemoveBackupStateFor.mockRejectedValue('backup store locked');

    const { result, outcome } = await deleteActive();

    expect(outcome).toBeUndefined();
    expect(result.current.state).toBe('error');
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe('backup store locked');
    expect(mockReportError).toHaveBeenCalledWith(
      'Self-custodial wallet delete',
      result.current.error,
    );
  });
});
