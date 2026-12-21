import { useDevScenario } from '@app/config/dev-scenario';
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
};

/** The fallback branch doubles as the migration for records persisted before
 *  completedMethods existed. */
export const completedMethodsOf = (state: BackupState | null): BackupMethod[] =>
  state?.completedMethods ??
  (state?.status === BackupStatus.Completed && state.method ? [state.method] : []);

/** Spreads prev so fields this module doesn't know about survive the write. Note
 *  the two writers hand it different prevs: markBackupCompletedFor re-reads
 *  storage, while the provider merges against its in-memory state. */
const withCompletedMethod = (prev: BackupState | null, method: BackupMethod): BackupState => {
  const methods = completedMethodsOf(prev);
  return {
    ...prev,
    status: BackupStatus.Completed,
    method,
    completedMethods: methods.includes(method) ? methods : [...methods, method],
  };
};

type BackupStateContextValue = {
  backupState: BackupState;
  setBackupCompleted: (method: BackupMethod) => void;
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
 * recovery-bundle cloud sync follows, with or without a passphrase on the seed.
 * The refresh hook and the refresh core both use this so they cannot diverge
 * on it.
 *
 * Reads completedMethods rather than method: method is last-wins, so a manual
 * or keychain backup run after a cloud one would otherwise read as "never
 * backed up to the cloud" and close the gate on a cloud seed that is still
 * sitting there, silently stopping the automatic bundle sync.
 */
export const isCloudSeedBackupCompleted = (state: BackupState | null): boolean => {
  /** completedMethods is returned as stored, so status is checked here rather
   *  than relying on it: readBackupState does not validate the persisted shape,
   *  and this gate must fail closed on anything it did not write itself. */
  const isBackupCompleted = state?.status === BackupStatus.Completed;
  return isBackupCompleted && completedMethodsOf(state).includes(BackupMethod.Cloud);
};

export const markBackupCompletedFor = async (
  accountId: string,
  method: BackupMethod,
): Promise<void> => {
  const key = backupStateKeyFor(accountId);
  const prev = await readBackupState(key);
  await AsyncStorage.setItem(key, JSON.stringify(withCompletedMethod(prev, method)));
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
    (method: BackupMethod) => {
      persist(withCompletedMethod(backupState, method));
    },
    [persist, backupState],
  );

  const resetBackupState = useCallback(() => {
    persist(defaultState);
  }, [persist]);

  const devScenario = useDevScenario();
  /* istanbul ignore next -- __DEV__ E2E scenario hook */
  const isDevBackedUp =
    __DEV__ && (devScenario === 'account:backed-up' || devScenario === 'account:manual-backup-ok');

  const value = useMemo(
    (): BackupStateContextValue => ({
      backupState:
        /* istanbul ignore next -- __DEV__ E2E scenario hook */
        isDevBackedUp
          ? {
              status: BackupStatus.Completed,
              method: BackupMethod.Manual,
              completedMethods: [BackupMethod.Manual],
            }
          : backupState,
      setBackupCompleted,
      resetBackupState,
    }),
    [backupState, isDevBackedUp, setBackupCompleted, resetBackupState],
  );

  return <BackupStateContext.Provider value={value}>{children}</BackupStateContext.Provider>;
};

export const useBackupState = (): BackupStateContextValue => useContext(BackupStateContext);

export type { BackupState };
export { BackupMethod, BackupStatus };
