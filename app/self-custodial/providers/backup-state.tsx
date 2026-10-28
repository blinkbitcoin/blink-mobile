import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { AccountType } from '@app/types/wallet';
import { reportError } from '@app/utils/error-logging';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type React from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const BACKUP_STATE_KEY_PREFIX = 'backupState';

const backupStateKeyFor = (accountId: string): string => `${BACKUP_STATE_KEY_PREFIX}:${accountId}`;

const BackupStatus = {
  None: 'none',
  Pending: 'pending',
  Completed: 'completed',
} as const;

type BackupStatus = (typeof BackupStatus)[keyof typeof BackupStatus];

const BackupMethod = {
  Cloud: 'cloud',
  Keychain: 'keychain',
  Manual: 'manual',
} as const;

type BackupMethod = (typeof BackupMethod)[keyof typeof BackupMethod];

type BackupState = {
  status: BackupStatus;
  /** Most recent completed method (last-wins); use completedMethods to know
   *  everything the user has done. */
  method: BackupMethod | null;
  completedMethods?: BackupMethod[];
  /**
   * True when the cloud seed backup was encrypted with an extra user password.
   * Absent for pre-existing states and non-cloud methods; treated as false, so
   * bundle cloud sync stays unavailable until the user re-runs the cloud
   * backup with a password.
   */
  cloudPasswordProtected?: boolean;
};

export type BackupCompletedOptions = {
  cloudPasswordProtected?: boolean;
};

/** The fallback branch doubles as the migration for records persisted before
 *  completedMethods existed. */
export const completedMethodsOf = (state: BackupState | null): BackupMethod[] =>
  state?.completedMethods ??
  (state?.status === BackupStatus.Completed && state.method ? [state.method] : []);

/** Spreads prev so fields this module doesn't know about survive the write. Note
 *  the two writers hand it different prevs: markBackupCompletedFor re-reads
 *  storage, while the provider merges against its in-memory state.
 *  A cloud completion replaces the cloud seed, so it records its own
 *  cloudPasswordProtected and counts a missing one as no password: keeping the
 *  previous backup's would leave the bundle gate open beside a seed saved
 *  without one. A manual or keychain completion leaves the cloud seed alone,
 *  so it keeps what an earlier cloud backup recorded. */
const withCompletedMethod = (
  prev: BackupState | null,
  method: BackupMethod,
  options?: BackupCompletedOptions,
): BackupState => {
  const methods = completedMethodsOf(prev);
  const isCloudCompletion = method === BackupMethod.Cloud;
  return {
    ...prev,
    status: BackupStatus.Completed,
    method,
    completedMethods: methods.includes(method) ? methods : [...methods, method],
    cloudPasswordProtected: isCloudCompletion
      ? options?.cloudPasswordProtected === true
      : prev?.cloudPasswordProtected,
  };
};

type BackupStateContextValue = {
  backupState: BackupState;
  setBackupCompleted: (method: BackupMethod, options?: BackupCompletedOptions) => void;
  resetBackupState: () => void;
};

const defaultState: BackupState = {
  status: BackupStatus.None,
  method: null,
};

const defaultContextValue: BackupStateContextValue = {
  backupState: defaultState,
  setBackupCompleted: () => {},
  resetBackupState: () => {},
};

const BackupStateContext = createContext<BackupStateContextValue>(defaultContextValue);

const readBackupState = async (key: string): Promise<BackupState | null> => {
  /** The provider mounts above the app ErrorBoundary, so a rejection from this read has
   *  no net at all; a failed read reports and falls back to the default state. */
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(key);
  } catch (err) {
    reportError('Backup state read', err);
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.status && Object.values(BackupStatus).includes(parsed.status)) {
      return parsed as BackupState;
    }
  } catch {
    // corrupted data; ignore silently
  }
  return null;
};

export const removeBackupStateFor = async (accountId: string): Promise<void> => {
  await AsyncStorage.removeItem(backupStateKeyFor(accountId));
};

/** Non-hook read for code that runs outside the provider (e.g. bundle sync). */
export const readBackupStateFor = async (accountId: string): Promise<BackupState | null> =>
  readBackupState(backupStateKeyFor(accountId));

/**
 * Single definition of "the seed is backed up to the cloud" - the gate the
 * recovery-bundle cloud sync follows. Screen, refresh hook, and refresh core
 * all use this so they cannot diverge on it.
 *
 * Reads completedMethods rather than method: method is last-wins, so a manual
 * or keychain backup run after a cloud one would otherwise read as "never
 * backed up to the cloud" and close the gate on a cloud seed that is still
 * sitting there, silently stopping the bundle sync the user opted into.
 */
export const isCloudSeedBackupCompleted = (state: BackupState | null): boolean => {
  /** completedMethods is returned as stored, so status is checked here rather
   *  than relying on it: readBackupState does not validate the persisted shape,
   *  and this gate must fail closed on anything it did not write itself. */
  const isBackupCompleted = state?.status === BackupStatus.Completed;
  return isBackupCompleted && completedMethodsOf(state).includes(BackupMethod.Cloud);
};

/**
 * The gate for storing the seed-encrypted bundle in the cloud: the bundle must
 * never sit next to an unencrypted seed (the co-located seed would decrypt it
 * on the spot), so the cloud seed backup must carry an extra password. See the
 * spark-unilateral-exit PRD in blink-specs (rule D9).
 */
export const isPasswordProtectedCloudSeedBackup = (state: BackupState | null): boolean =>
  isCloudSeedBackupCompleted(state) && state?.cloudPasswordProtected === true;

export const markBackupCompletedFor = async (
  accountId: string,
  method: BackupMethod,
  options?: BackupCompletedOptions,
): Promise<void> => {
  const key = backupStateKeyFor(accountId);
  const prev = await readBackupState(key);
  await AsyncStorage.setItem(key, JSON.stringify(withCompletedMethod(prev, method, options)));
};

export const BackupStateProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { activeAccount } = useAccountRegistry();
  const activeSelfCustodialAccountId =
    activeAccount?.type === AccountType.SelfCustodial ? activeAccount.id : null;

  const [backupState, setBackupState] = useState<BackupState>(defaultState);
  const [prevAccountId, setPrevAccountId] = useState(activeSelfCustodialAccountId);

  /** Leaving the self-custodial account resets to the default state; done during render
   *  (comparing to the previous account id) rather than in the load effect. */
  if (prevAccountId !== activeSelfCustodialAccountId) {
    setPrevAccountId(activeSelfCustodialAccountId);
    if (!activeSelfCustodialAccountId) setBackupState(defaultState);
  }

  useEffect(() => {
    if (!activeSelfCustodialAccountId) return;

    let mounted = true;
    const accountId = activeSelfCustodialAccountId;
    const load = async () => {
      const fresh = await readBackupState(backupStateKeyFor(accountId));
      if (!mounted) return;
      setBackupState(fresh ?? defaultState);
    };
    /* istanbul ignore next -- readBackupState catches everything today, so this net is
     * unreachable; it stays because the provider mounts above the app ErrorBoundary and
     * a future refactor that lets load() reject must not become an unhandled rejection */
    load().catch((err) => {
      reportError('Backup state load', err);
    });
    return () => {
      mounted = false;
    };
  }, [activeSelfCustodialAccountId]);

  const persist = useCallback(
    (state: BackupState) => {
      if (!activeSelfCustodialAccountId) return;
      setBackupState(state);
      AsyncStorage.setItem(
        backupStateKeyFor(activeSelfCustodialAccountId),
        JSON.stringify(state),
      ).catch((err) => {
        reportError('Backup state persist', err);
      });
    },
    [activeSelfCustodialAccountId],
  );

  const setBackupCompleted = useCallback(
    (method: BackupMethod, options?: BackupCompletedOptions) => {
      persist(withCompletedMethod(backupState, method, options));
    },
    [persist, backupState],
  );

  const resetBackupState = useCallback(() => {
    persist(defaultState);
  }, [persist]);

  const value = useMemo(
    (): BackupStateContextValue => ({
      backupState,
      setBackupCompleted,
      resetBackupState,
    }),
    [backupState, setBackupCompleted, resetBackupState],
  );

  return <BackupStateContext.Provider value={value}>{children}</BackupStateContext.Provider>;
};

export const useBackupState = (): BackupStateContextValue => useContext(BackupStateContext);

export type { BackupState };
export { BackupMethod, BackupStatus };
