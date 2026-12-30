import { InFlightStatus } from '@app/hooks/use-in-flight-guard';
import {
  RestoreWalletStatus,
  useRestoreWallet,
} from '@app/screens/self-custodial/onboarding/restore/hooks/use-restore-wallet';
import {
  clearPendingRestore,
  readPendingRestore,
} from '@app/screens/self-custodial/onboarding/restore/pending-restore';
import { RestoreConnectTimeoutError } from '@app/self-custodial/bridge';
import { BackupMethod } from '@app/self-custodial/providers/backup-state';
import { getSelfCustodialAccountMode } from '@app/store/persistent-state/self-custodial-account-mode';
import { getSelfCustodialServerAccountMode } from '@app/store/persistent-state/self-custodial-server-account-mode';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { AccountMode } from '@app/types/account';
import {
  Network as mockSparkNetwork,
  SdkError_Tags as SdkErrorTags,
} from '@breeztech/breez-sdk-spark-react-native';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

const TEST_ACCOUNT_ID = 'test-account-id-123';

const mockRestore = jest.fn();
const mockUpdateState = jest.fn();
const mockNavigate = jest.fn();
const mockRecordError = jest.fn();
const mockToastShow = jest.fn();
const mockReinitSdk = jest.fn();
const mockMarkBackupCompletedFor = jest.fn();
const mockReloadSelfCustodialAccounts = jest.fn();
const mockFindSelfCustodialAccountByMnemonic = jest.fn();
const mockValidateMnemonic = jest.fn().mockReturnValue(true);
const mockMarkInfoBulletinDismissedFor = jest.fn();

jest.mock('bip39', () => ({
  validateMnemonic: (...args: string[]) => mockValidateMnemonic(...args),
}));

jest.mock('@app/utils/mnemonic', () => ({
  normalizeMnemonic: (m: string) => m.trim().toLowerCase().replace(/\s+/g, ' '),
}));

jest.mock('react-native-quick-crypto', () => ({
  randomUUID: () => 'test-account-id-123',
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockSparkNetwork.Regtest,
}));

jest.mock('@app/self-custodial/bridge', () => ({
  selfCustodialRestoreWallet: (...args: unknown[]) => mockRestore(...args),
  RestoreConnectTimeoutError: class RestoreConnectTimeoutError extends Error {},
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({ selfCustodialDepositClaimLeewayVbyte: 5 }),
}));

jest.mock('@app/self-custodial/storage/account-index', () => ({
  findSelfCustodialAccountByMnemonic: (...args: string[]) =>
    mockFindSelfCustodialAccountByMnemonic(...args),
  StorageReadStatus: { Ok: 'ok', ReadFailed: 'read-failed' },
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({
    reloadSelfCustodialAccounts: mockReloadSelfCustodialAccounts,
  }),
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({ updateState: mockUpdateState }),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: Error[]) => mockRecordError(...args),
    log: jest.fn(),
  })),
);

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ retry: mockReinitSdk }),
}));

jest.mock('@app/self-custodial/providers/backup-state', () => ({
  markBackupCompletedFor: (...args: unknown[]) => mockMarkBackupCompletedFor(...args),
  BackupMethod: { Manual: 'manual', Cloud: 'cloud', Recovery: 'recovery' },
}));

jest.mock('@app/hooks/use-self-custodial-info-bulletin-state', () => ({
  markSelfCustodialInfoBulletinDismissedFor: (...args: string[]) =>
    mockMarkInfoBulletinDismissedFor(...args),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      RestoreScreen: {
        restoreSuccess: () => 'Restored',
        restoreFailed: () => 'Failed',
        invalidMnemonic: () => 'Invalid recovery phrase',
      },
    },
  }),
}));

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
};

/** Lets every pending microtask run, so a restore that skipped an `await` has already
 *  moved on by the time the test looks. */
const flushRestore = () =>
  new Promise((settle) => {
    setTimeout(settle, 0);
  });

const resetMocks = () => {
  jest.clearAllMocks();
  mockRestore.mockResolvedValue({ serverMode: null, isServerModeKnown: true });
  mockReloadSelfCustodialAccounts.mockResolvedValue(undefined);
  mockFindSelfCustodialAccountByMnemonic.mockResolvedValue({
    status: 'ok',
    id: null,
  });
  mockValidateMnemonic.mockReturnValue(true);
  mockMarkInfoBulletinDismissedFor.mockResolvedValue(undefined);
};

describe('useRestoreWallet', () => {
  beforeEach(resetMocks);

  it('starts with idle status', async () => {
    const { result } = await renderHook(() => useRestoreWallet());

    expect(result.current.status).toBe(RestoreWalletStatus.Idle);
  });

  it('restores wallet with new account id and navigates on success', async () => {
    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('word1 word2 word3');
    });

    expect(mockRestore).toHaveBeenCalledWith({
      accountId: TEST_ACCOUNT_ID,
      mnemonic: 'word1 word2 word3',
      network: mockSparkNetwork.Regtest,
      leewaySatPerVbyte: 5,
      // The real resolver runs here, and this spec's network mock is regtest.
      lnurlServer: {
        serverUrl: 'https://staging.blink.sv',
        domain: 'staging.blink.sv',
      },
    });
    expect(mockReloadSelfCustodialAccounts).toHaveBeenCalledTimes(1);
    expect(mockUpdateState).toHaveBeenCalledTimes(2);
    expect(mockReinitSdk).toHaveBeenCalledTimes(1);
    expect(mockMarkBackupCompletedFor).toHaveBeenCalledWith(TEST_ACCOUNT_ID, 'manual');
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSuccess');
  });

  /** The seed of a cloud restore is already in the cloud, so the account is
   *  recorded as cloud-backed and its emergency bundle is uploaded beside it. */
  it('records a cloud restore as a cloud backup', async () => {
    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('word1 word2 word3', BackupMethod.Cloud);
    });

    expect(mockMarkBackupCompletedFor).toHaveBeenCalledWith(TEST_ACCOUNT_ID, 'cloud');
  });

  it('activates an existing account when the mnemonic is already imported', async () => {
    mockFindSelfCustodialAccountByMnemonic.mockResolvedValue({
      status: 'ok',
      id: 'existing-id',
    });

    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('word1 word2 word3');
    });

    expect(mockRestore).not.toHaveBeenCalled();
    expect(mockUpdateState).toHaveBeenCalledTimes(1);
    expect(mockReinitSdk).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSuccess');
    // Re-entering the phrase made no new backup, so nothing is recorded.
    expect(mockMarkBackupCompletedFor).not.toHaveBeenCalled();
  });

  it('records a cloud restore of an account already on this device as a cloud backup', async () => {
    mockFindSelfCustodialAccountByMnemonic.mockResolvedValue({
      status: 'ok',
      id: 'existing-id',
    });

    const write = deferred<void>();
    mockMarkBackupCompletedFor.mockReturnValueOnce(write.promise);
    const { result } = await renderHook(() => useRestoreWallet());

    let restoring: Promise<unknown> = Promise.resolve();
    await act(async () => {
      restoring = result.current.restore('word1 word2 word3', BackupMethod.Cloud);
      await flushRestore();
    });

    expect(mockRestore).not.toHaveBeenCalled();
    expect(mockMarkBackupCompletedFor).toHaveBeenCalledWith('existing-id', 'cloud');
    // The account stays inactive until the backup is on record.
    expect(mockUpdateState).not.toHaveBeenCalled();

    await act(async () => {
      write.resolve();
      await restoring;
    });

    expect(mockUpdateState).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSuccess');
  });

  /** A user who restores a wallet knows what kind of account it is, so the home
   *  "this is a non-custodial account" bulletin is marked seen before the account is
   *  active and never flashes on the first home render. */
  describe('the non-custodial account bulletin', () => {
    /** Holds the bulletin write open, so a restore that stops waiting for it shows up as
     *  the account going active, the SDK restarting or the screen moving on too early. */
    const expectActivationToWaitForTheWrite = async (method: BackupMethod, accountId: string) => {
      const write = deferred<void>();
      mockMarkInfoBulletinDismissedFor.mockReturnValue(write.promise);
      const { result } = await renderHook(() => useRestoreWallet());

      let restoring: Promise<unknown> = Promise.resolve();
      await act(async () => {
        restoring = result.current.restore('word1 word2 word3', method);
        await flushRestore();
      });

      expect(mockMarkInfoBulletinDismissedFor).toHaveBeenCalledWith(accountId);
      expect(mockUpdateState).not.toHaveBeenCalled();
      expect(mockReinitSdk).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();

      await act(async () => {
        write.resolve();
        await restoring;
      });

      expect(mockUpdateState).toHaveBeenCalled();
      expect(mockReinitSdk).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSuccess');
    };

    it.each([BackupMethod.Manual, BackupMethod.Cloud])(
      'is marked seen before a %s restore of a new wallet goes active',
      async (method) => {
        await expectActivationToWaitForTheWrite(method, TEST_ACCOUNT_ID);
      },
    );

    it.each([BackupMethod.Manual, BackupMethod.Cloud])(
      'is marked seen before a %s restore of an account already on this device goes active',
      async (method) => {
        mockFindSelfCustodialAccountByMnemonic.mockResolvedValue({
          status: 'ok',
          id: 'existing-id',
        });

        await expectActivationToWaitForTheWrite(method, 'existing-id');
      },
    );

    it('is not marked for a phrase that fails validation', async () => {
      mockValidateMnemonic.mockReturnValue(false);

      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('not a phrase');
      });

      expect(mockMarkInfoBulletinDismissedFor).not.toHaveBeenCalled();
    });
  });

  /**
   * A restored wallet gets its mode from the server, never from a fresh question: it was
   * chosen on a device this one may never have been, so asking again could only overwrite
   * a deliberate answer with a default.
   */
  describe('the mode a restored wallet comes back with', () => {
    const baseState: PersistentState = {
      schemaVersion: 24,
      blinkInstance: { id: 'Main' },
      blinkAuthToken: '',
      activeAccountId: TEST_ACCOUNT_ID,
    };

    const restoreAndReadState = async (serverMode: AccountMode | null) => {
      mockRestore.mockResolvedValue({ serverMode, isServerModeKnown: true });
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      /** Applied in the order the hook queued them, which is what the store does. */
      return mockUpdateState.mock.calls.reduce(
        (state, [updater]) => updater(state) as PersistentState,
        baseState,
      );
    };

    it('adopts the Anon the server holds instead of asking', async () => {
      const state = await restoreAndReadState(AccountMode.Anon);

      expect(getSelfCustodialAccountMode(state)).toBe(AccountMode.Anon);
      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSuccess');
    });

    it('adopts the Enhanced the server holds', async () => {
      const state = await restoreAndReadState(AccountMode.Enhanced);

      expect(getSelfCustodialAccountMode(state)).toBe(AccountMode.Enhanced);
    });

    /** Already on the server, so re-pushing it would spend a paid country lookup to say
     *  what it just told us. */
    it('records a recovered mode as already confirmed', async () => {
      const state = await restoreAndReadState(AccountMode.Anon);

      expect(getSelfCustodialServerAccountMode(state, TEST_ACCOUNT_ID)).toBe(AccountMode.Anon);
    });

    it('falls back to Enhanced when the server holds no mode', async () => {
      const state = await restoreAndReadState(null);

      expect(getSelfCustodialAccountMode(state)).toBe(AccountMode.Enhanced);
    });

    /** Left unconfirmed on purpose: the server never said Enhanced, so the sync still
     *  owes it that push. */
    it('leaves an assumed Enhanced unconfirmed so the sync pushes it', async () => {
      const state = await restoreAndReadState(null);

      expect(getSelfCustodialServerAccountMode(state, TEST_ACCOUNT_ID)).toBeNull();
    });

    /** The one case that still asks. Defaulting here would push Enhanced back and
     *  overwrite an Anon the server holds but could not report. */
    it('asks when the server could not be reached at all', async () => {
      mockRestore.mockResolvedValue({ serverMode: null, isServerModeKnown: false });
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialChooseExperience', {
        onContinue: {
          route: 'selfCustodialBackupSuccess',
          accountId: TEST_ACCOUNT_ID,
        },
      });
    });

    it('writes no mode at all when the server could not be reached', async () => {
      mockRestore.mockResolvedValue({ serverMode: null, isServerModeKnown: false });
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      /** Only the activation write; nothing claims a mode the server never reported. */
      expect(mockUpdateState).toHaveBeenCalledTimes(1);
    });

    it('never sends a restore to the mode picker', async () => {
      await restoreAndReadState(AccountMode.Anon);

      expect(mockNavigate).not.toHaveBeenCalledWith(
        'selfCustodialChooseExperience',
        expect.anything(),
      );
    });

    it('makes the restored account the active one', async () => {
      mockRestore.mockResolvedValue({ serverMode: null, isServerModeKnown: true });
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      const activate = mockUpdateState.mock.calls[0][0];
      expect(
        (activate({ ...baseState, activeAccountId: undefined }) as PersistentState).activeAccountId,
      ).toBe(TEST_ACCOUNT_ID);
      expect(activate(undefined)).toBeUndefined();
    });

    it('leaves the state alone when there is none to update', async () => {
      mockRestore.mockResolvedValue({
        serverMode: AccountMode.Anon,
        isServerModeKnown: true,
      });
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      expect(mockUpdateState.mock.calls[1][0](undefined)).toBeUndefined();
    });
  });

  /**
   * The index read failing is still terminal, above. This is the other half:
   * per-account reads that failed no longer end the lookup, so the restore runs
   * on "no match among the entries that answered". A duplicate account can be
   * removed later; a restore that cannot run has no way around it, and on
   * Android one lock-screen change fails every entry at once.
   */
  it('restores when some entries were unreadable and none of the readable ones matched', async () => {
    mockFindSelfCustodialAccountByMnemonic.mockResolvedValue({
      status: 'ok',
      id: null,
    });

    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('word1 word2 word3').catch(() => {});
    });

    expect(mockRestore).toHaveBeenCalled();
  });

  it('aborts restore when the index lookup fails — never duplicates an existing account', async () => {
    // Repro: a transient AsyncStorage failure during the dedup lookup used to
    // surface as `null`, causing the restore flow to create a fresh account
    // and orphan the existing one.
    mockFindSelfCustodialAccountByMnemonic.mockResolvedValue({
      status: 'read-failed',
      error: new Error('AsyncStorage unavailable'),
    });

    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('word1 word2 word3').catch(() => {});
    });

    expect(mockRestore).not.toHaveBeenCalled();
    expect(mockUpdateState).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(result.current.status).toBe(RestoreWalletStatus.Error);
    expect(mockRecordError).toHaveBeenCalled();
    expect(mockToastShow).toHaveBeenCalled();
  });

  it('shows the invalid-mnemonic toast (NOT generic restoreFailed) when validation fails', async () => {
    mockValidateMnemonic.mockReturnValue(false);

    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('not a real bip39 phrase');
    });

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Invalid recovery phrase' }),
    );
    expect(result.current.status).toBe(RestoreWalletStatus.Error);
    expect(mockRestore).not.toHaveBeenCalled();
    expect(mockFindSelfCustodialAccountByMnemonic).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("does NOT report invalid-mnemonic to crashlytics — it's a user input error", async () => {
    mockValidateMnemonic.mockReturnValue(false);

    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('not a real bip39 phrase');
    });

    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it("normalizes the mnemonic before validation so leading whitespace doesn't trip the check", async () => {
    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('  WORD1   WORD2 word3  ');
    });

    expect(mockValidateMnemonic).toHaveBeenCalledWith('word1 word2 word3');
  });

  it('sets error status and reports on failure', async () => {
    mockRestore.mockRejectedValue(new Error('restore failed'));

    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('bad mnemonic').catch(() => {});
    });

    expect(result.current.status).toBe(RestoreWalletStatus.Error);
    expect(mockRecordError).toHaveBeenCalled();
    expect(mockToastShow).toHaveBeenCalled();
  });

  it('wraps non-Error rejection for crashlytics', async () => {
    mockRestore.mockRejectedValue('string error');

    const { result } = await renderHook(() => useRestoreWallet());

    await act(async () => {
      await result.current.restore('mnemonic').catch(() => {});
    });

    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('string error') }),
    );
  });

  it('ignores reentrant restore while one is already in flight', async () => {
    let resolveFirst: () => void = () => {};
    mockRestore.mockImplementationOnce(
      () =>
        new Promise<{ serverMode: null; isServerModeKnown: boolean }>((resolve) => {
          resolveFirst = () => resolve({ serverMode: null, isServerModeKnown: true });
        }),
    );

    const { result } = await renderHook(() => useRestoreWallet());

    await act(() => {
      result.current.restore('mnemonic1');
    });

    expect(result.current.status).toBe(RestoreWalletStatus.Restoring);

    await act(async () => {
      await result.current.restore('mnemonic2');
    });

    expect(mockRestore).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirst();
    });
  });

  /** The lock is the app's, not the screen's: a terms screen left mid-restore and a new
   *  one opened must not start a second restore of the same phrase, which would miss the
   *  account index too and provision a second account. */
  it('runs one restore at a time across screens that come and go', async () => {
    const pending = deferred<{ serverMode: null; isServerModeKnown: boolean }>();
    mockRestore.mockReturnValueOnce(pending.promise);

    const first = await renderHook(() => useRestoreWallet());
    let firstRestore: Promise<unknown> = Promise.resolve();
    await act(() => {
      firstRestore = first.result.current.restore('word1 word2 word3');
    });
    await act(flushRestore);
    await first.unmount();

    const second = await renderHook(() => useRestoreWallet());
    await act(async () => {
      await second.result.current.restore('word1 word2 word3');
    });

    expect(mockRestore).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ serverMode: null, isServerModeKnown: true });
      await firstRestore;
    });

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSuccess');
  });

  it('sets restoring status during restore', async () => {
    let resolveRestore: () => void = () => {};
    mockRestore.mockReturnValue(
      new Promise<{ serverMode: null; isServerModeKnown: boolean }>((resolve) => {
        resolveRestore = () => resolve({ serverMode: null, isServerModeKnown: true });
      }),
    );

    const { result } = await renderHook(() => useRestoreWallet());

    await act(() => {
      result.current.restore('mnemonic');
    });

    expect(result.current.status).toBe(RestoreWalletStatus.Restoring);

    await act(async () => {
      resolveRestore();
    });
  });

  /** The terms come last, as on creation: a request checks the phrase, holds it and
   *  opens the terms, and only Accept there runs the restore. */
  describe('a restore request', () => {
    beforeEach(() => clearPendingRestore());

    it('holds the phrase and opens the terms without restoring', async () => {
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.requestRestore('  WORD1 word2  word3 ', BackupMethod.Cloud);
      });

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('acceptTermsAndConditions', {
        flow: 'selfCustodialRestore',
      });
      expect(readPendingRestore()).toEqual({
        mnemonic: 'word1 word2 word3',
        method: BackupMethod.Cloud,
      });
      expect(mockFindSelfCustodialAccountByMnemonic).not.toHaveBeenCalled();
      expect(mockRestore).not.toHaveBeenCalled();
      expect(mockUpdateState).not.toHaveBeenCalled();
    });

    it('records a typed phrase as a manual backup', async () => {
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.requestRestore('word1 word2 word3');
      });

      expect(readPendingRestore()?.method).toBe(BackupMethod.Manual);
    });

    it('keeps the phrase out of the navigation params', async () => {
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.requestRestore('word1 word2 word3');
      });

      const [, params] = mockNavigate.mock.calls[0];
      expect(JSON.stringify(params)).not.toContain('word1');
    });

    it('never shows the terms for a phrase that fails validation', async () => {
      mockValidateMnemonic.mockReturnValue(false);
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.requestRestore('not a phrase');
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Invalid recovery phrase' }),
      );
      expect(result.current.status).toBe(RestoreWalletStatus.Error);
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(readPendingRestore()).toBeNull();
    });
  });

  describe('when the operators are unreachable', () => {
    // The classifier decides on the SDK error's tag, so the shape has to carry
    // a real one; anything else is classified Generic and takes the old path.
    const networkError = () => ({
      tag: SdkErrorTags.NetworkError,
      inner: ['connection refused'],
    });

    it('says so instead of blaming the backup phrase', async () => {
      // An outage and a typo'd phrase are indistinguishable inside the catch;
      // the generic toast sends an outage victim hunting for their own mistake.
      mockRestore.mockRejectedValue(networkError());
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3').catch(() => {});
      });

      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialOperatorUnreachable');
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    /** Nothing past the outage screen needs the phrase, so none is held. */
    it('carries no phrase to the outage screen', async () => {
      mockRestore.mockRejectedValue(networkError());
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3').catch(() => {});
      });

      const [, params] = mockNavigate.mock.calls[0];
      expect(params).toBeUndefined();
    });

    it('still records the failure', async () => {
      mockRestore.mockRejectedValue(networkError());
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3').catch(() => {});
      });

      expect(mockRecordError).toHaveBeenCalled();
      expect(result.current.status).toBe(RestoreWalletStatus.Error);
    });

    /** A connect that never answered is the same outage, not a phrase to go and check. */
    it('treats a connect that never answered as one', async () => {
      mockRestore.mockRejectedValue(new RestoreConnectTimeoutError());
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3').catch(() => {});
      });

      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialOperatorUnreachable');
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it('keeps the generic toast for every other failure', async () => {
      mockRestore.mockRejectedValue(new Error('storage full'));
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3').catch(() => {});
      });

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockToastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Failed' }));
    });
  });

  describe('activating the restored account', () => {
    const runRestore = async () => {
      const { result } = await renderHook(() => useRestoreWallet());
      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });
      return mockUpdateState.mock.calls[0][0] as (
        prev: { activeAccountId?: string } | undefined,
      ) => { activeAccountId?: string } | undefined;
    };

    it('points the app at the restored account', async () => {
      const update = await runRestore();

      expect(update({ activeAccountId: 'old' })).toEqual({
        activeAccountId: TEST_ACCOUNT_ID,
      });
    });

    it('leaves an unloaded store alone', async () => {
      // Restore can finish before the persistent store has hydrated; writing
      // an account id into `undefined` would create a state with nothing else
      // in it.
      const update = await runRestore();

      expect(update(undefined)).toBeUndefined();
    });
  });
});

/** Restoring is the app's, and outlives the screen that started it. */
describe('useRestoreWallet across screens', () => {
  beforeEach(resetMocks);

  /** A screen the restore moved on from can come back into view, the success screen
   *  backed out of or the mode question left, and must not be busy for a restore that
   *  is over. */
  describe('once a restore lands', () => {
    it('is idle again for a new account', async () => {
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSuccess');
      expect(result.current.status).toBe(RestoreWalletStatus.Idle);
    });

    it('is idle again for an account already on the device', async () => {
      mockFindSelfCustodialAccountByMnemonic.mockResolvedValue({
        status: 'ok',
        id: 'existing-id',
      });
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupSuccess');
      expect(result.current.status).toBe(RestoreWalletStatus.Idle);
    });

    it('is idle again when the mode is still to be asked', async () => {
      mockRestore.mockResolvedValue({ serverMode: null, isServerModeKnown: false });
      const { result } = await renderHook(() => useRestoreWallet());

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialChooseExperience', expect.anything());
      expect(result.current.status).toBe(RestoreWalletStatus.Idle);
    });

    it('clears an earlier failure', async () => {
      mockRestore.mockRejectedValueOnce(new Error('storage full'));
      const { result } = await renderHook(() => useRestoreWallet());
      await act(async () => {
        await expect(result.current.restore('word1 word2 word3')).rejects.toThrow('storage full');
      });
      expect(result.current.status).toBe(RestoreWalletStatus.Error);

      await act(async () => {
        await result.current.restore('word1 word2 word3');
      });

      expect(result.current.status).toBe(RestoreWalletStatus.Idle);
    });
  });

  /** Restoring is the app's: the terms screen that started a restore can be left once
   *  its hold runs out and a new one opened while the restore still runs. That one shows
   *  the restore running, never an Accept that quietly does nothing. */
  describe('a restore still running from a screen that was left', () => {
    type Restored = { serverMode: null; isServerModeKnown: boolean };

    const startOnAScreenThatIsLeft = async () => {
      const pending = { resolve: (_restored: Restored) => {} };
      let rejectPending: (err: unknown) => void = () => {};
      mockRestore.mockReturnValueOnce(
        new Promise<Restored>((resolve, reject) => {
          pending.resolve = resolve;
          rejectPending = reject;
        }),
      );
      const first = await renderHook(() => useRestoreWallet());
      let firstRestore: Promise<unknown> = Promise.resolve();
      await act(() => {
        firstRestore = first.result.current.restore('word1 word2 word3').catch(() => {});
      });
      await act(flushRestore);
      await first.unmount();
      return { pending, rejectPending, firstRestore };
    };

    it('shows on a screen opened after it as running', async () => {
      const { pending, firstRestore } = await startOnAScreenThatIsLeft();

      const second = await renderHook(() => useRestoreWallet());

      expect(second.result.current.status).toBe(RestoreWalletStatus.Restoring);

      await act(async () => {
        pending.resolve({ serverMode: null, isServerModeKnown: true });
        await firstRestore;
      });
    });

    it('turns a second restore away, and says so', async () => {
      const { pending, firstRestore } = await startOnAScreenThatIsLeft();
      const second = await renderHook(() => useRestoreWallet());

      let attempt: unknown;
      await act(async () => {
        attempt = await second.result.current.restore('word4 word5 word6');
      });

      expect(attempt).toBe(InFlightStatus.AlreadyRunning);
      expect(mockRestore).toHaveBeenCalledTimes(1);

      await act(async () => {
        pending.resolve({ serverMode: null, isServerModeKnown: true });
        await firstRestore;
      });
    });

    it('frees the new screen once it settles', async () => {
      const { pending, firstRestore } = await startOnAScreenThatIsLeft();
      const second = await renderHook(() => useRestoreWallet());

      await act(async () => {
        pending.resolve({ serverMode: null, isServerModeKnown: true });
        await firstRestore;
      });

      expect(second.result.current.status).toBe(RestoreWalletStatus.Idle);
    });

    /** The whole of it, as the review laid it out: restore A on a screen left once its
     *  hold ran out, Accept B on the screen opened after it, then A failing late. */
    it('lets the new screen restore once a late outage has answered', async () => {
      const { rejectPending, firstRestore } = await startOnAScreenThatIsLeft();
      const second = await renderHook(() => useRestoreWallet());

      let turnedAway: unknown;
      await act(async () => {
        turnedAway = await second.result.current.restore('word4 word5 word6');
      });
      expect(turnedAway).toBe(InFlightStatus.AlreadyRunning);

      await act(async () => {
        rejectPending(new RestoreConnectTimeoutError());
        await firstRestore;
      });

      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialOperatorUnreachable');
      expect(second.result.current.status).toBe(RestoreWalletStatus.Idle);

      let retried: unknown;
      await act(async () => {
        retried = await second.result.current.restore('word4 word5 word6');
      });

      expect(retried).toBe(InFlightStatus.Ran);
      expect(mockRestore).toHaveBeenCalledTimes(2);
      expect(mockRestore).toHaveBeenLastCalledWith(
        expect.objectContaining({ mnemonic: 'word4 word5 word6' }),
      );
      expect(mockNavigate).toHaveBeenLastCalledWith('selfCustodialBackupSuccess');
    });
  });
});
