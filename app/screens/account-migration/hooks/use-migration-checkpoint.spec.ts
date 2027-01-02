import { MigrationCheckpoint, useMigrationCheckpoint } from '@app/screens/account-migration/hooks';
import {
  type CheckpointUpdate,
  mergeCheckpoint,
} from '@app/screens/account-migration/utils/migration-checkpoint-storage';
import { StorageFailure, type StorageWriteResult } from '@app/utils/storage/storage-failure';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { EffectCallback } from 'react';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockLoadCheckpoint = jest.fn();
const mockSaveCheckpointToStorage = jest.fn();
const mockClearCheckpointFromStorage = jest.fn();
const mockReportError = jest.fn();
const mockRefetchOwnerId = jest.fn();
let mockActiveAccount: { id: string; type: string } | undefined;
let mockOwnerId: string | null = 'custodial-1';
let mockFocusCallback: EffectCallback | null = null;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace }),
  useFocusEffect: (callback: EffectCallback) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(() => {
      mockFocusCallback = callback;
      return callback();
    }, [callback]);
  },
}));

jest.mock('@app/screens/account-migration/utils/migration-checkpoint-storage', () => ({
  ...jest.requireActual('@app/screens/account-migration/utils/migration-checkpoint-storage'),
  loadCheckpoint: (...args: readonly unknown[]) => mockLoadCheckpoint(...args),
  saveCheckpointToStorage: (...args: readonly unknown[]) => mockSaveCheckpointToStorage(...args),
  clearCheckpointFromStorage: (...args: readonly unknown[]) =>
    mockClearCheckpointFromStorage(...args),
}));

jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: readonly unknown[]) => mockReportError(...args),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

jest.mock('@app/screens/account-migration/hooks/use-custodial-owner-id', () => ({
  useCustodialOwnerId: () => ({
    ownerId: mockOwnerId,
    loading: false,
    refetch: mockRefetchOwnerId,
  }),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { name: 'Main' } },
  }),
}));

const resetCheckpointMocks = async () => {
  jest.clearAllMocks();
  mockActiveAccount = { id: 'custodial-1', type: 'custodial' };
  mockOwnerId = 'custodial-1';
  mockRefetchOwnerId.mockResolvedValue(undefined);
  mockFocusCallback = null;
  mockLoadCheckpoint.mockResolvedValue(null);
  /** Answers with the record a real save writes: the update merged onto what the store
   *  holds, which is what the hook now mirrors. */
  mockSaveCheckpointToStorage.mockImplementation(async (_key: string, update: CheckpointUpdate) => {
    const existing = await Promise.resolve(mockLoadCheckpoint()).catch(() => null);
    return mergeCheckpoint(existing ?? null, update);
  });
  mockClearCheckpointFromStorage.mockResolvedValue(undefined);
};

describe('useMigrationCheckpoint', () => {
  beforeEach(resetCheckpointMocks);

  it('starts with null checkpoint and loading true', async () => {
    // The storage read is held open: the awaited render flushes a read that has
    // already resolved, which would skip the loading state entirely.
    let resolveLoad: (value: null) => void = () => {};
    mockLoadCheckpoint.mockReturnValue(
      new Promise<null>((resolve) => {
        resolveLoad = resolve;
      }),
    );
    const { result } = await renderHook(() => useMigrationCheckpoint());

    expect(result.current.loading).toBe(true);
    expect(result.current.checkpoint).toBeNull();

    await act(async () => {
      resolveLoad(null);
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
  });

  it('loads existing checkpoint from storage', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupAlerts,
      savedAt: Date.now(),
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BackupAlerts);
  });

  it('sets loading false when no checkpoint found', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.checkpoint).toBeNull();
  });

  it('saves checkpoint to storage', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    /** Awaited, because the hook now applies the step only once the write has landed. */
    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod);
    });

    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BackupMethod);
    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith('migrationCheckpoint_main', {
      step: MigrationCheckpoint.BackupMethod,
      accountId: undefined,
      custodialAccountId: 'custodial-1',
    });
  });

  it('persists and exposes the provisioned account id', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod, {
        provisionedAccountId: 'sc-account-1',
      });
    });

    expect(result.current.accountId).toBe('sc-account-1');
    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith('migrationCheckpoint_main', {
      step: MigrationCheckpoint.BackupMethod,
      accountId: 'sc-account-1',
      custodialAccountId: 'custodial-1',
    });
  });

  it('loads the provisioned account id from storage', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupAlerts,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.accountId).toBe('sc-account-2');
  });

  it('persists and exposes the expected receive figure', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview, {
        provisionedAccountId: 'sc-1',
        expectedReceiveSats: 21000,
      });
    });

    expect(result.current.expectedReceiveSats).toBe(21000);
    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith('migrationCheckpoint_main', {
      step: MigrationCheckpoint.BalancesOverview,
      accountId: 'sc-1',
      custodialAccountId: 'custodial-1',
      expectedReceiveSats: 21000,
    });
  });

  it('loads the expected receive figure from storage', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
      expectedReceiveSats: 500,
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.expectedReceiveSats).toBe(500);
  });

  /** A zero must survive the save: the receive gate reads absent as "unknown" and would
   *  wait on a receive that a zero-figure migration will never get. */
  it('re-sends a known zero expected figure on step saves', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
      custodialAccountId: 'custodial-1',
      expectedReceiveSats: 0,
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview);
    });

    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith('migrationCheckpoint_main', {
      step: MigrationCheckpoint.BalancesOverview,
      accountId: 'sc-account-2',
      custodialAccountId: 'custodial-1',
      expectedReceiveSats: 0,
    });
  });

  it('reports the error and finishes loading when loadCheckpoint rejects', async () => {
    mockLoadCheckpoint.mockRejectedValue(new Error('corrupt'));

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockReportError).toHaveBeenCalledWith('Checkpoint load', expect.any(Error));
    expect(result.current.checkpoint).toBeNull();
    /** Surfaced, not swallowed: an unreadable store must stay distinguishable from an
     *  empty one, or the gate reads a transient failure as a wiped device. */
    expect(result.current.hasError).toBe(true);
  });

  /** The gate words a full disk apart from an unreadable store, and that wording comes
   *  from the kind this read names. */
  it('names a full disk as the reason the read failed', async () => {
    mockLoadCheckpoint.mockRejectedValue(
      new Error('database or disk is full (code 13 SQLITE_FULL)'),
    );

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.storageFailure).toBe(StorageFailure.OutOfSpace);
  });

  it('names any other read failure as unknown', async () => {
    mockLoadCheckpoint.mockRejectedValue(new Error('Database Error'));

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.storageFailure).toBe(StorageFailure.Unknown);
  });

  it('recovers through refetch after a failed load', async () => {
    mockLoadCheckpoint.mockRejectedValueOnce(new Error('corrupt'));
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupAlerts,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.hasError).toBe(true));

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.hasError).toBe(false);
    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BackupAlerts);
    expect(result.current.hasResumableCheckpoint).toBe(true);
  });

  /** The error may only clear once the retry has SUCCEEDED: clearing it when the retry
   *  starts would present the still-empty state as settled data for the length of the
   *  read, and the gate would hand the user to support on it. */
  it('keeps hasError raised while a refetch is still in flight', async () => {
    mockLoadCheckpoint.mockRejectedValueOnce(new Error('corrupt'));

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.hasError).toBe(true));

    let resolveReload: (stored: unknown) => void = () => {};
    mockLoadCheckpoint.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveReload = resolve;
        }),
    );

    let refetchDone: Promise<void> | undefined;
    await act(() => {
      refetchDone = result.current.refetch();
    });
    expect(result.current.hasError).toBe(true);

    await act(async () => {
      resolveReload(null);
      await refetchDone;
    });
    expect(result.current.hasError).toBe(false);
  });

  it('resolves instead of rejecting when the refetched load fails again', async () => {
    mockLoadCheckpoint.mockRejectedValue(new Error('corrupt'));

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.hasError).toBe(true));

    /** The gate's retry runs Promise.all over every refetch; a rejection there would double-report
     *  a failure that already traveled through reportError and hasError. */
    await act(async () => {
      await expect(result.current.refetch()).resolves.toBeUndefined();
    });
    expect(result.current.hasError).toBe(true);
  });

  it('resolves saved when the storage write succeeds', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let saveResult: StorageWriteResult | undefined;
    await act(async () => {
      saveResult = await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod);
    });

    expect(saveResult).toEqual({ isSaved: true, failure: null });
  });

  it('reports the error and resolves not-saved when saveCheckpointToStorage rejects', async () => {
    mockSaveCheckpointToStorage.mockRejectedValue(new Error('disk full'));

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let saveResult: StorageWriteResult | undefined;
    await act(async () => {
      saveResult = await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod);
    });

    expect(saveResult?.isSaved).toBe(false);
    expect(mockReportError).toHaveBeenCalledWith('Checkpoint save', expect.any(Error));
  });

  it('refuses to save (resolves not-saved) when the owner id has not resolved', async () => {
    mockOwnerId = null;

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let saveResult: StorageWriteResult | undefined;
    await act(async () => {
      saveResult = await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod);
    });

    /** A null-owner save would erase the stored owner + account id via mergeCheckpoint,
     *  wiping real progress; it must refuse instead of writing. */
    expect(saveResult).toEqual({ isSaved: false, failure: null });
    expect(mockSaveCheckpointToStorage).not.toHaveBeenCalled();
  });

  it('re-sends the known account id on step saves so a failed write can heal', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
      custodialAccountId: 'custodial-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BackupAlerts);
    });

    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith('migrationCheckpoint_main', {
      step: MigrationCheckpoint.BackupAlerts,
      accountId: 'sc-account-1',
      custodialAccountId: 'custodial-1',
    });
  });

  it('clears checkpoint from storage', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => {
      result.current.clearCheckpoint();
    });

    expect(result.current.checkpoint).toBeNull();
    expect(mockClearCheckpointFromStorage).toHaveBeenCalledWith('migrationCheckpoint_main');
  });

  it('clears the local state and reports when the storage removal fails', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
    });
    mockClearCheckpointFromStorage.mockRejectedValue(new Error('remove failed'));

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.clearCheckpoint();
    });

    expect(result.current.checkpoint).toBeNull();
    expect(mockReportError).toHaveBeenCalledWith('Checkpoint clear', expect.any(Error));
  });

  it('navigates to the explainer when no checkpoint exists', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => {
      result.current.navigateToCheckpoint();
    });

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationExplainer');
  });

  it('restarts at the explainer for a provisioned checkpoint before the commit point', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => {
      result.current.navigateToCheckpoint();
    });

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationExplainer');
  });

  it('resumes at the balances overview after reaching the commit point', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => {
      result.current.navigateToCheckpoint();
    });

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationBalancesOverview');
  });

  it('replaces the current screen when resuming through replaceToCheckpoint', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => {
      result.current.replaceToCheckpoint();
    });

    expect(mockReplace).toHaveBeenCalledWith('accountMigrationBalancesOverview');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('replaces to the explainer when the checkpoint is before the commit point', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => {
      result.current.replaceToCheckpoint();
    });

    expect(mockReplace).toHaveBeenCalledWith('accountMigrationExplainer');
  });

  it('resumes from the explainer when the checkpoint has no provisioned account', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => {
      result.current.navigateToCheckpoint();
    });

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationExplainer');
  });

  it('reports a resumable checkpoint only when a provisioned account exists', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.hasResumableCheckpoint).toBe(true);
  });

  it('has no resumable checkpoint when none is stored', async () => {
    mockLoadCheckpoint.mockResolvedValue(null);

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.hasResumableCheckpoint).toBe(false);
  });

  it('has no resumable checkpoint when the stored checkpoint has no account', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.hasResumableCheckpoint).toBe(false);
  });

  it('reports the commit point once the balances overview is stored', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.isAtCommitPoint).toBe(true);
  });

  /** The distinction the restart rests on: a resumable checkpoint is not a committed one,
   *  so an abandoned backup step reopens the flow from scratch (#4109). */
  it('is not at the commit point for a resumable checkpoint before it', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupAlerts,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.hasResumableCheckpoint).toBe(true);
    expect(result.current.isAtCommitPoint).toBe(false);
  });

  it('is not at the commit point when the balances step has no provisioned account', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.isAtCommitPoint).toBe(false);
  });

  it('hides a checkpoint owned by a different custodial account', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
      custodialAccountId: 'custodial-2',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.checkpoint).toBeNull();
    expect(result.current.accountId).toBeNull();
    expect(result.current.hasResumableCheckpoint).toBe(false);

    await act(() => {
      result.current.navigateToCheckpoint();
    });

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationExplainer');
  });

  it('keeps resuming a checkpoint owned by the active custodial account', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
      custodialAccountId: 'custodial-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.hasResumableCheckpoint).toBe(true);
  });

  /** The ownership flag above hides another profile's checkpoint, but claims an owner-less
   *  one for whoever is active. Consumers that spend something irreversible read the stored
   *  owner itself, so it has to be surfaced unfiltered. */
  it('surfaces the owner the checkpoint was actually saved under', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
      custodialAccountId: 'custodial-2',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.checkpointOwnerId).toBe('custodial-2');
  });

  it('reports no owner for a checkpoint saved before owners existed', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.accountId).toBe('sc-account-1');
    expect(result.current.checkpointOwnerId).toBeNull();
  });

  it('keeps resuming a checkpoint saved before owners existed', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.hasResumableCheckpoint).toBe(true);
  });

  it('picks up a checkpoint saved elsewhere when the screen regains focus', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.hasResumableCheckpoint).toBe(false);

    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
      custodialAccountId: 'custodial-1',
    });

    await act(async () => {
      mockFocusCallback?.();
    });

    await waitFor(() => expect(result.current.hasResumableCheckpoint).toBe(true));
    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BackupMethod);
  });

  it('drops a checkpoint cleared elsewhere when the screen regains focus', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupMethod,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
      custodialAccountId: 'custodial-1',
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.hasResumableCheckpoint).toBe(true));

    mockLoadCheckpoint.mockResolvedValue(null);

    await act(async () => {
      mockFocusCallback?.();
    });

    await waitFor(() => expect(result.current.hasResumableCheckpoint).toBe(false));
    expect(result.current.checkpoint).toBeNull();
  });

  it('resumes from checkpoint after unmount and remount', async () => {
    mockLoadCheckpoint.mockResolvedValue(null);

    const { result, unmount } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BackupAlerts);
    });

    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BackupAlerts);
    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith('migrationCheckpoint_main', {
      step: MigrationCheckpoint.BackupAlerts,
      accountId: undefined,
      custodialAccountId: 'custodial-1',
    });

    await unmount();

    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BackupAlerts,
      savedAt: Date.now(),
      accountId: 'sc-account-1',
    });

    const { result: result2 } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result2.current.loading).toBe(false));

    expect(result2.current.checkpoint).toBe(MigrationCheckpoint.BackupAlerts);

    await act(() => {
      result2.current.navigateToCheckpoint();
    });

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationExplainer');
  });

  it('does not update state when the load fails after unmount', async () => {
    let rejectLoad: (reason: Error) => void = () => {};
    mockLoadCheckpoint.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLoad = reject;
      }),
    );

    const { unmount } = await renderHook(() => useMigrationCheckpoint());
    await unmount();

    await act(async () => {
      rejectLoad(new Error('load failed'));
    });

    expect(mockReportError).toHaveBeenCalled();
  });

  it('does not update state after unmount', async () => {
    let resolveLoad: (value: null) => void = () => {};
    mockLoadCheckpoint.mockReturnValue(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );

    const { result, unmount } = await renderHook(() => useMigrationCheckpoint());

    expect(result.current.loading).toBe(true);
    await unmount();

    await act(async () => {
      resolveLoad(null);
    });
  });
});

describe('useMigrationCheckpoint owner recovery', () => {
  beforeEach(resetCheckpointMocks);

  /** The ids are keyed by an owner this hook resolves on its OWN uncached query, which can
   *  fail while a caller's separate instance is healthy. A retry that only reloaded storage
   *  would leave that lookup failed and the ids null for good, since nothing else re-runs
   *  it short of remounting the screen. */
  it('reruns the owner query on refetch, not only the storage read', async () => {
    mockOwnerId = null;
    /** A fresh object per read, the way parsing storage gives one: the same reference back
     *  would let React skip the render that picks the recovered owner up. */
    mockLoadCheckpoint.mockImplementation(() =>
      Promise.resolve({
        step: MigrationCheckpoint.BackupAlerts,
        savedAt: Date.now(),
        accountId: 'sc-account-2',
        custodialAccountId: 'custodial-1',
      }),
    );

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.accountId).toBeNull();

    mockRefetchOwnerId.mockImplementation(() => {
      mockOwnerId = 'custodial-1';
      return Promise.resolve();
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(mockRefetchOwnerId).toHaveBeenCalled();
    expect(result.current.accountId).toBe('sc-account-2');
  });

  /** The retry stays one promise that resolves whatever failed: the gate passes it to Promise.all,
   *  and an owner query rejecting there would double-report a failure hasError already
   *  carries. */
  it('resolves instead of rejecting when the refetched owner query fails again', async () => {
    mockOwnerId = null;
    mockRefetchOwnerId.mockRejectedValue(new Error('offline'));

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(result.current.refetch()).resolves.toBeUndefined();
    });
  });
});

/** What the hook admits to having stored. The optimistic update used to run before the
 *  write, so a refused write left it reporting a step the disk never took. */
describe('useMigrationCheckpoint read failures', () => {
  beforeEach(resetCheckpointMocks);

  /** The kind travels with the flag, read off the store's own message, so the screens
   *  above can tell a full device from one that would not answer. */
  it('names a read that failed for want of space', async () => {
    mockLoadCheckpoint.mockRejectedValue(new Error('database or disk is full (code 13)'));

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(result.current.storageFailure).toBe(StorageFailure.OutOfSpace);
  });

  it('leaves a read failure unnamed when the message says nothing', async () => {
    mockLoadCheckpoint.mockRejectedValue(new Error('Database Error'));

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(result.current.storageFailure).toBe(StorageFailure.Unknown);
  });

  it('clears the named failure once a refetch reads the store', async () => {
    mockLoadCheckpoint.mockRejectedValueOnce(new Error('database or disk is full'));
    mockLoadCheckpoint.mockResolvedValue(null);

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.storageFailure).toBe(StorageFailure.OutOfSpace));

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.hasError).toBe(false);
    expect(result.current.storageFailure).toBeNull();
  });
});

describe('useMigrationCheckpoint write ordering', () => {
  beforeEach(resetCheckpointMocks);

  /** The kind travels with the refusal so the toast can name a full disk. */
  it('names an out-of-space write so the caller can say so', async () => {
    mockSaveCheckpointToStorage.mockRejectedValue(
      new Error('database or disk is full (code 13 SQLITE_FULL)'),
    );

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let saveResult: StorageWriteResult | undefined;
    await act(async () => {
      saveResult = await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod);
    });

    expect(saveResult).toEqual({ isSaved: false, failure: StorageFailure.OutOfSpace });
  });

  it('leaves the failure unnamed when the message says nothing', async () => {
    mockSaveCheckpointToStorage.mockRejectedValue(new Error('Database Error'));

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let saveResult: StorageWriteResult | undefined;
    await act(async () => {
      saveResult = await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod);
    });

    expect(saveResult).toEqual({ isSaved: false, failure: StorageFailure.Unknown });
  });

  it('does not report a step the store refused to take', async () => {
    mockSaveCheckpointToStorage.mockRejectedValue(new Error('disk full'));

    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));
    const checkpointBefore = result.current.checkpoint;

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview);
    });

    expect(result.current.checkpoint).toBe(checkpointBefore);
    expect(result.current.checkpoint).not.toBe(MigrationCheckpoint.BalancesOverview);
  });

  it('reports the step once the store has taken it', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview);
    });

    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BalancesOverview);
  });
});

describe('useMigrationCheckpoint a start the server accepted', () => {
  beforeEach(resetCheckpointMocks);

  it("exposes the confirmation stored for this account's flow", async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
      custodialAccountId: 'custodial-1',
      isStartConfirmed: true,
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isStartConfirmed).toBe(true);
  });

  /** Another profile's confirmed start says nothing about this account's flow. */
  it('ignores a confirmation stored for another account', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
      custodialAccountId: 'custodial-other',
      isStartConfirmed: true,
    });

    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isStartConfirmed).toBe(false);
  });

  it('reads unconfirmed when nothing is stored', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isStartConfirmed).toBe(false);
  });

  it('persists a confirmation the caller saw and exposes it', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview, {
        provisionedAccountId: 'sc-1',
        expectedReceiveSats: 21000,
        isStartConfirmed: true,
      });
    });

    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith(
      'migrationCheckpoint_main',
      expect.objectContaining({ isStartConfirmed: true }),
    );
    expect(result.current.isStartConfirmed).toBe(true);
  });

  /** Another instance on the same key can have written since this one last read it: the
   *  store merges against the disk, so the hook takes what the store wrote rather than a
   *  merge of its own older copy. */
  it('holds the record the store wrote, not its own merge', async () => {
    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.accountId).toBeNull();

    mockSaveCheckpointToStorage.mockResolvedValueOnce({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-written-elsewhere',
      custodialAccountId: 'custodial-1',
      expectedReceiveSats: 990,
    });
    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview, {
        expectedReceiveSats: 990,
      });
    });

    expect(result.current.accountId).toBe('sc-written-elsewhere');
  });

  /** The receive gate reads the figure this hook holds, so the renewal the store applies
   *  has to land here too, not only on disk. */
  it('renews the figure of a run the server has not started, in the store and here', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
      custodialAccountId: 'custodial-1',
      expectedReceiveSats: 0,
    });
    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview, {
        expectedReceiveSats: 5000,
        isServerFlowUnstarted: true,
      });
    });

    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith(
      'migrationCheckpoint_main',
      expect.objectContaining({ expectedReceiveSats: 5000, isServerFlowUnstarted: true }),
    );
    expect(result.current.expectedReceiveSats).toBe(5000);
  });

  it('renews the figure a deposit changed after the start bound it, in the store and here', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
      custodialAccountId: 'custodial-1',
      expectedReceiveSats: 0,
      isStartConfirmed: true,
    });
    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview, {
        expectedReceiveSats: 5000,
        isReceiveFigureRefreshed: true,
      });
    });

    expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith(
      'migrationCheckpoint_main',
      expect.objectContaining({
        expectedReceiveSats: 5000,
        isReceiveFigureRefreshed: true,
      }),
    );
    expect(result.current.expectedReceiveSats).toBe(5000);
  });

  /** The record keeps it for the run; re-sending it from memory would carry it into a
   *  run that restarted, where it no longer holds. */
  it('never re-sends a stored confirmation on a later save', async () => {
    mockLoadCheckpoint.mockResolvedValue({
      step: MigrationCheckpoint.BalancesOverview,
      savedAt: Date.now(),
      accountId: 'sc-account-2',
      custodialAccountId: 'custodial-1',
      isStartConfirmed: true,
    });
    const { result } = await renderHook(() => useMigrationCheckpoint());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveCheckpoint(MigrationCheckpoint.TermsAndConditions);
    });

    const [, update] = mockSaveCheckpointToStorage.mock.calls[0];
    expect(update.isStartConfirmed).toBeUndefined();
  });
});
