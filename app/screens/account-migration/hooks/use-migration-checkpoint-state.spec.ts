import { useMigrationCheckpointState } from '@app/screens/account-migration/hooks/use-migration-checkpoint-state';
import {
  MigrationCheckpoint,
  mergeCheckpoint,
} from '@app/screens/account-migration/utils/migration-checkpoint-storage';
import { StorageFailure, type StorageWriteResult } from '@app/utils/storage/storage-failure';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { EffectCallback } from 'react';

const mockLoadCheckpoint = jest.fn();
const mockSaveCheckpointToStorage = jest.fn();
const mockClearCheckpointFromStorage = jest.fn();
const mockReportError = jest.fn();
const mockRefetchOwnerId = jest.fn();
let mockOwnerId: string | null = 'custodial-1';
let mockOwnerLoading = false;
let mockFocusCleanup: (() => void) | undefined;
let mockFocusCallback: EffectCallback | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (callback: EffectCallback) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(() => {
      mockFocusCallback = callback;
      const cleanup = callback();
      mockFocusCleanup = cleanup || undefined;
      return cleanup;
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

jest.mock('@app/screens/account-migration/hooks/use-custodial-owner-id', () => ({
  useCustodialOwnerId: () => ({
    ownerId: mockOwnerId,
    loading: mockOwnerLoading,
    refetch: mockRefetchOwnerId,
  }),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { name: 'Staging' } },
  }),
}));

const STORAGE_KEY = 'migrationCheckpoint_staging';

const stored = (overrides: Record<string, unknown> = {}) => ({
  step: MigrationCheckpoint.BackupMethod,
  savedAt: 1,
  ...overrides,
});

const renderLoaded = async () => {
  const hook = await renderHook(() => useMigrationCheckpointState());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
};

describe('useMigrationCheckpointState', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOwnerId = 'custodial-1';
    mockOwnerLoading = false;
    mockFocusCleanup = undefined;
    mockFocusCallback = undefined;
    mockLoadCheckpoint.mockResolvedValue(null);
    /** The store answers with the record it wrote. The hook re-sends what it holds, so an
     *  empty prior record is enough for these specs. */
    mockSaveCheckpointToStorage.mockImplementation(
      async (_key: string, update: Parameters<typeof mergeCheckpoint>[1]) =>
        mergeCheckpoint(null, update),
    );
    mockClearCheckpointFromStorage.mockResolvedValue(undefined);
    mockRefetchOwnerId.mockResolvedValue(undefined);
  });

  it('starts loading with nothing stored, then settles empty', async () => {
    let settle: (value: null) => void = () => undefined;
    mockLoadCheckpoint.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    const { result } = await renderHook(() => useMigrationCheckpointState());

    expect(result.current.loading).toBe(true);
    expect(result.current.checkpoint).toBeNull();

    await act(async () => {
      settle(null);
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(mockLoadCheckpoint).toHaveBeenCalledWith(STORAGE_KEY);
    expect(result.current).toMatchObject({
      checkpoint: null,
      accountId: null,
      expectedReceiveSats: null,
      checkpointOwnerId: null,
      hasError: false,
      hasResumableCheckpoint: false,
      isAtCommitPoint: false,
    });
  });

  it('treats an undefined load result as nothing stored', async () => {
    mockLoadCheckpoint.mockResolvedValue(undefined);

    const { result } = await renderLoaded();

    expect(result.current.checkpoint).toBeNull();
  });

  it('stays loading while the owner query is still loading', async () => {
    mockOwnerLoading = true;

    const { result } = await renderHook(() => useMigrationCheckpointState());
    await waitFor(() => expect(mockLoadCheckpoint).toHaveBeenCalled());
    await act(async () => undefined);

    expect(result.current.loading).toBe(true);
  });

  it('exposes a record saved by the active custodial owner', async () => {
    mockLoadCheckpoint.mockResolvedValue(
      stored({
        step: MigrationCheckpoint.BalancesOverview,
        accountId: 'sc-1',
        custodialAccountId: 'custodial-1',
        expectedReceiveSats: 5000,
      }),
    );

    const { result } = await renderLoaded();

    expect(result.current).toMatchObject({
      checkpoint: MigrationCheckpoint.BalancesOverview,
      accountId: 'sc-1',
      expectedReceiveSats: 5000,
      checkpointOwnerId: 'custodial-1',
      hasResumableCheckpoint: true,
      isAtCommitPoint: true,
    });
  });

  it('claims an owner-less record for the active account but reports no owner', async () => {
    mockLoadCheckpoint.mockResolvedValue(stored({ accountId: 'sc-1' }));

    const { result } = await renderLoaded();

    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BackupMethod);
    expect(result.current.accountId).toBe('sc-1');
    expect(result.current.expectedReceiveSats).toBeNull();
    expect(result.current.checkpointOwnerId).toBeNull();
    expect(result.current.hasResumableCheckpoint).toBe(true);
    expect(result.current.isAtCommitPoint).toBe(false);
  });

  it('hides a record that another custodial account saved', async () => {
    mockLoadCheckpoint.mockResolvedValue(
      stored({
        step: MigrationCheckpoint.BalancesOverview,
        accountId: 'sc-1',
        custodialAccountId: 'custodial-2',
        expectedReceiveSats: 5000,
      }),
    );

    const { result } = await renderLoaded();

    expect(result.current).toMatchObject({
      checkpoint: null,
      accountId: null,
      expectedReceiveSats: null,
      checkpointOwnerId: 'custodial-2',
      hasResumableCheckpoint: false,
      isAtCommitPoint: false,
    });
  });

  it('is not at the commit point without a provisioned account', async () => {
    mockLoadCheckpoint.mockResolvedValue(
      stored({
        step: MigrationCheckpoint.BalancesOverview,
        custodialAccountId: 'custodial-1',
      }),
    );

    const { result } = await renderLoaded();

    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BalancesOverview);
    expect(result.current.isAtCommitPoint).toBe(false);
  });

  it('surfaces and reports a failed read, then clears the error on a good retry', async () => {
    const failure = new Error('disk');
    mockLoadCheckpoint.mockRejectedValueOnce(failure);

    const { result } = await renderLoaded();

    expect(result.current.hasError).toBe(true);
    expect(mockReportError).toHaveBeenCalledWith('Checkpoint load', failure);

    mockLoadCheckpoint.mockResolvedValue(stored({ custodialAccountId: 'custodial-1' }));
    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.hasError).toBe(false);
    expect(result.current.checkpoint).toBe(MigrationCheckpoint.BackupMethod);
    expect(mockRefetchOwnerId).toHaveBeenCalledTimes(1);
  });

  it('resolves a reload even when the owner refetch fails', async () => {
    mockRefetchOwnerId.mockRejectedValue(new Error('offline'));
    const { result } = await renderLoaded();

    await expect(
      act(async () => {
        await result.current.refetch();
      }),
    ).resolves.toBeUndefined();
    expect(mockLoadCheckpoint).toHaveBeenCalledTimes(2);
  });

  it('drops a successful read that lands after the screen lost focus', async () => {
    let settle: (value: unknown) => void = () => undefined;
    mockLoadCheckpoint.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );

    const { result } = await renderHook(() => useMigrationCheckpointState());
    await act(() => mockFocusCleanup?.());

    await act(async () => {
      settle(stored({ custodialAccountId: 'custodial-1' }));
    });

    expect(result.current.checkpoint).toBeNull();
    expect(result.current.loading).toBe(true);
  });

  it('reports but does not apply a failed read that lands after the screen lost focus', async () => {
    let fail: (reason: unknown) => void = () => undefined;
    mockLoadCheckpoint.mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );

    const { result } = await renderHook(() => useMigrationCheckpointState());
    await act(() => mockFocusCleanup?.());

    const failure = new Error('disk');
    await act(async () => {
      fail(failure);
    });

    expect(mockReportError).toHaveBeenCalledWith('Checkpoint load', failure);
    expect(result.current.hasError).toBe(false);
    expect(result.current.loading).toBe(true);
  });

  it('re-reads storage when the screen regains focus', async () => {
    await renderLoaded();
    expect(mockLoadCheckpoint).toHaveBeenCalledTimes(1);

    mockLoadCheckpoint.mockResolvedValue(stored({ custodialAccountId: 'custodial-1' }));
    await act(() => {
      mockFocusCleanup?.();
      mockFocusCallback?.();
    });

    await waitFor(() => expect(mockLoadCheckpoint).toHaveBeenCalledTimes(2));
  });

  describe('saveCheckpoint', () => {
    it('refuses to save without a resolved owner', async () => {
      mockOwnerId = null;
      const { result } = await renderLoaded();

      let saved: StorageWriteResult | undefined;
      await act(async () => {
        saved = await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod);
      });

      expect(saved).toEqual({ isSaved: false, failure: null });
      expect(mockSaveCheckpointToStorage).not.toHaveBeenCalled();
    });

    it('saves the step under the owner and exposes it', async () => {
      const { result } = await renderLoaded();

      let saved: StorageWriteResult | undefined;
      await act(async () => {
        saved = await result.current.saveCheckpoint(MigrationCheckpoint.CloudBackup);
      });

      expect(saved).toEqual({ isSaved: true, failure: null });
      expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith(STORAGE_KEY, {
        step: MigrationCheckpoint.CloudBackup,
        accountId: undefined,
        custodialAccountId: 'custodial-1',
        expectedReceiveSats: undefined,
      });
      expect(result.current.checkpoint).toBe(MigrationCheckpoint.CloudBackup);
      expect(result.current.checkpointOwnerId).toBe('custodial-1');
    });

    it('saves the provisioned account and expected receive amount it is given', async () => {
      const { result } = await renderLoaded();

      await act(async () => {
        await result.current.saveCheckpoint(MigrationCheckpoint.BalancesOverview, {
          provisionedAccountId: 'sc-9',
          expectedReceiveSats: 777,
        });
      });

      expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith(STORAGE_KEY, {
        step: MigrationCheckpoint.BalancesOverview,
        accountId: 'sc-9',
        custodialAccountId: 'custodial-1',
        expectedReceiveSats: 777,
      });
      expect(result.current.accountId).toBe('sc-9');
      expect(result.current.expectedReceiveSats).toBe(777);
      expect(result.current.isAtCommitPoint).toBe(true);
    });

    it('re-sends the account and expected amount it already holds', async () => {
      mockLoadCheckpoint.mockResolvedValue(
        stored({
          accountId: 'sc-1',
          custodialAccountId: 'custodial-1',
          expectedReceiveSats: 5000,
        }),
      );
      const { result } = await renderLoaded();

      await act(async () => {
        await result.current.saveCheckpoint(MigrationCheckpoint.BackupAlerts);
      });

      expect(mockSaveCheckpointToStorage).toHaveBeenCalledWith(STORAGE_KEY, {
        step: MigrationCheckpoint.BackupAlerts,
        accountId: 'sc-1',
        custodialAccountId: 'custodial-1',
        expectedReceiveSats: 5000,
      });
    });

    /** The step is applied only once the disk has it: a refused write leaves the hook on
     *  the step it had, not one the store never took. */
    it('reports a failed write as not saved, with its kind, and keeps the prior step', async () => {
      const failure = new Error('full');
      mockSaveCheckpointToStorage.mockRejectedValue(failure);
      const { result } = await renderLoaded();
      const before = result.current.checkpoint;

      let saved: StorageWriteResult | undefined;
      await act(async () => {
        saved = await result.current.saveCheckpoint(MigrationCheckpoint.BackupMethod);
      });

      expect(saved).toEqual({ isSaved: false, failure: StorageFailure.Unknown });
      expect(mockReportError).toHaveBeenCalledWith('Checkpoint save', failure);
      expect(result.current.checkpoint).toBe(before);
      expect(result.current.checkpoint).not.toBe(MigrationCheckpoint.BackupMethod);
    });
  });

  describe('clearCheckpoint', () => {
    it('forgets the record and removes it from storage', async () => {
      mockLoadCheckpoint.mockResolvedValue(
        stored({ accountId: 'sc-1', custodialAccountId: 'custodial-1' }),
      );
      const { result } = await renderLoaded();

      await act(async () => {
        await result.current.clearCheckpoint();
      });

      expect(mockClearCheckpointFromStorage).toHaveBeenCalledWith(STORAGE_KEY);
      expect(result.current.checkpoint).toBeNull();
      expect(result.current.accountId).toBeNull();
    });

    it('reports a failed removal without rejecting', async () => {
      const failure = new Error('locked');
      mockClearCheckpointFromStorage.mockRejectedValue(failure);
      const { result } = await renderLoaded();

      await act(async () => {
        await expect(result.current.clearCheckpoint()).resolves.toBeUndefined();
      });

      expect(mockReportError).toHaveBeenCalledWith('Checkpoint clear', failure);
    });
  });
});
