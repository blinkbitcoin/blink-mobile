import {
  NOTES_SYNC_AFTER_SAVE_MS,
  resetNotesToSelfCloudSyncForTests,
  useNotesToSelfCloudSync,
} from '@app/self-custodial/hooks/use-notes-to-self-cloud-sync';
import { AccountType } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

let mockActiveAccount: { id: string; type: AccountType } | undefined;
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => 'regtest-network',
}));

let mockIsCloudBackedUp = true;
jest.mock('@app/self-custodial/providers/backup-state', () => ({
  useBackupState: () => ({ backupState: null }),
  isCloudSeedBackupCompleted: () => mockIsCloudBackedUp,
}));

const mockSync = jest.fn();
jest.mock('@app/self-custodial/notes-to-self-backup/sync', () => ({
  syncTransactionNotesToSelf: (...args: unknown[]) => mockSync(...args),
}));

let mockMnemonic: string | null = 'seed words';
const mockGetMnemonic = jest.fn(async () => mockMnemonic);
jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: { getMnemonicForAccount: () => mockGetMnemonic() },
}));

/** The phone's notes: cloudSyncedVersion absent means nothing was synced on this install. */
let mockLocalNotes: { version: number; cloudSyncedVersion?: number } | undefined;
let mockNoteSaved: (accountId: string) => void = () => {};
const mockStopSaved = jest.fn();
jest.mock('@app/self-custodial/storage/transaction-notes-to-self', () => ({
  readTransactionNotesToSelf: async () => mockLocalNotes,
  onTransactionNoteToSelfSaved: (listener: (accountId: string) => void) => {
    mockNoteSaved = listener;
    return mockStopSaved;
  },
}));

let mockWalletSyncedAlready = false;
let mockWalletSynced: (accountId: string) => void = () => {};
jest.mock('@app/self-custodial/providers/wallet-synced', () => ({
  hasWalletSynced: () => mockWalletSyncedAlready,
  onWalletSynced: (listener: (accountId: string) => void) => {
    mockWalletSynced = listener;
    return jest.fn();
  },
}));

let mockBundleSynced: (accountId: string) => void = () => {};
jest.mock('@app/self-custodial/recovery-bundle/refresh', () => ({
  onRecoveryBundleCloudSynced: (listener: (accountId: string) => void) => {
    mockBundleSynced = listener;
    return jest.fn();
  },
}));

jest.mock('@app/utils/error-reporting', () => ({
  errorKind: () => 'error',
  logBreadcrumb: jest.fn(),
}));

let changeApp: (state: AppStateStatus) => void = () => {};
const removeAppListener = jest.fn();

/** Lets the notes and mnemonic reads resolve and the sync start. */
const flush = () => act(async () => {});

const synced = (force: boolean) => ({
  accountId: 'account-1',
  network: 'regtest-network',
  mnemonic: 'seed words',
  force,
});

describe('useNotesToSelfCloudSync', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockSync.mockReset().mockResolvedValue('synced');
    mockActiveAccount = { id: 'account-1', type: AccountType.SelfCustodial };
    mockIsCloudBackedUp = true;
    mockMnemonic = 'seed words';
    mockGetMnemonic.mockClear();
    mockLocalNotes = { version: 3, cloudSyncedVersion: 3 };
    mockWalletSyncedAlready = false;
    mockStopSaved.mockClear();
    removeAppListener.mockClear();
    resetNotesToSelfCloudSyncForTests();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
      changeApp = handler as (state: AppStateStatus) => void;
      return { remove: removeAppListener } as ReturnType<typeof AppState.addEventListener>;
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('on start', () => {
    it("waits for the wallet's first sync, then downloads even with nothing owed", async () => {
      await renderHook(() => useNotesToSelfCloudSync());
      await flush();
      expect(mockSync).not.toHaveBeenCalled();

      await act(() => mockWalletSynced('account-1'));
      await flush();

      expect(mockSync).toHaveBeenCalledTimes(1);
      expect(mockSync).toHaveBeenCalledWith(synced(true));
    });

    it('downloads at once when the wallet had already synced', async () => {
      mockWalletSyncedAlready = true;
      await renderHook(() => useNotesToSelfCloudSync());
      await flush();

      expect(mockSync).toHaveBeenCalledWith(synced(true));
    });

    it('downloads once per app session, not on every remount', async () => {
      mockWalletSyncedAlready = true;
      const first = await renderHook(() => useNotesToSelfCloudSync());
      await flush();
      await first.unmount();
      await renderHook(() => useNotesToSelfCloudSync());
      await flush();

      expect(mockSync).toHaveBeenCalledTimes(1);
    });

    it("ignores another account's wallet sync", async () => {
      await renderHook(() => useNotesToSelfCloudSync());
      await act(() => mockWalletSynced('account-2'));
      await flush();

      expect(mockSync).not.toHaveBeenCalled();
    });

    it('syncs at once, before the wallet syncs, when nothing was synced on this install (a cloud restore)', async () => {
      mockLocalNotes = { version: 0 };
      await renderHook(() => useNotesToSelfCloudSync());
      await flush();

      expect(mockSync).toHaveBeenCalledTimes(1);
      expect(mockSync).toHaveBeenCalledWith(synced(true));

      await act(() => mockWalletSynced('account-1'));
      await flush();
      expect(mockSync).toHaveBeenCalledTimes(1);
    });
  });

  it('syncs once editing pauses, one upload for a run of saves', async () => {
    await renderHook(() => useNotesToSelfCloudSync());

    await act(() => mockNoteSaved('account-1'));
    await act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_SAVE_MS - 1));
    await act(() => mockNoteSaved('account-1'));
    await act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_SAVE_MS - 1));
    await flush();
    expect(mockSync).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(1));
    await flush();
    expect(mockSync).toHaveBeenCalledTimes(1);
    expect(mockSync).toHaveBeenCalledWith(synced(false));
  });

  it("ignores another account's saves", async () => {
    await renderHook(() => useNotesToSelfCloudSync());

    await act(() => mockNoteSaved('account-2'));
    await act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_SAVE_MS));
    await flush();

    expect(mockSync).not.toHaveBeenCalled();
  });

  it('syncs at once when the app goes to the background', async () => {
    await renderHook(() => useNotesToSelfCloudSync());

    await act(() => changeApp('inactive'));
    await flush();
    expect(mockSync).not.toHaveBeenCalled();

    await act(() => changeApp('background'));
    await flush();
    expect(mockSync).toHaveBeenCalledWith(synced(false));
  });

  it('syncs after a bundle upload shows the cloud is reachable again', async () => {
    await renderHook(() => useNotesToSelfCloudSync());

    await act(() => mockBundleSynced('account-1'));
    await flush();

    expect(mockSync).toHaveBeenCalledWith(synced(false));
  });

  it('starts syncing when a cloud seed backup completes', async () => {
    mockIsCloudBackedUp = false;
    mockLocalNotes = { version: 2 };
    const { rerender } = await renderHook(() => useNotesToSelfCloudSync());
    await flush();
    expect(mockSync).not.toHaveBeenCalled();

    mockIsCloudBackedUp = true;
    await rerender({});
    await flush();

    expect(mockSync).toHaveBeenCalledWith(synced(true));
  });

  it('does nothing without a cloud seed backup', async () => {
    mockIsCloudBackedUp = false;
    mockWalletSyncedAlready = true;
    await renderHook(() => useNotesToSelfCloudSync());

    await act(() => mockNoteSaved('account-1'));
    await act(() => changeApp('background'));
    await act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_SAVE_MS));
    await flush();

    expect(mockSync).not.toHaveBeenCalled();
  });

  it('does nothing on a custodial account', async () => {
    mockActiveAccount = { id: 'account-1', type: AccountType.Custodial };
    mockWalletSyncedAlready = true;
    await renderHook(() => useNotesToSelfCloudSync());
    await flush();

    expect(mockSync).not.toHaveBeenCalled();
  });

  it("does nothing without the account's seed", async () => {
    mockMnemonic = null;
    await renderHook(() => useNotesToSelfCloudSync());

    await act(() => changeApp('background'));
    await flush();

    expect(mockSync).not.toHaveBeenCalled();
  });

  it('stops its timer and listeners when unmounted', async () => {
    const { unmount } = await renderHook(() => useNotesToSelfCloudSync());
    await act(() => mockNoteSaved('account-1'));

    await unmount();
    await act(() => jest.advanceTimersByTime(NOTES_SYNC_AFTER_SAVE_MS));
    await flush();

    // The timer never fires: not even the seed is read
    expect(mockGetMnemonic).not.toHaveBeenCalled();
    expect(mockSync).not.toHaveBeenCalled();
    expect(mockStopSaved).toHaveBeenCalledTimes(1);
    expect(removeAppListener).toHaveBeenCalledTimes(1);
  });
});
