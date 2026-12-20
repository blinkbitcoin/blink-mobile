import { PersistentState } from "./state-migrations"

/** Whether an account was opened on this device and its app lock is still owed. Kept on the
 *  device rather than per account: the lock guards the whole app. */
export const isAppLockSetupPending = (state: PersistentState): boolean =>
  state.isAppLockSetupPending ?? false

export const withAppLockSetupPending = (
  state: PersistentState,
  isPending: boolean,
): PersistentState => {
  if (isAppLockSetupPending(state) === isPending) return state
  return { ...state, isAppLockSetupPending: isPending || undefined }
}
