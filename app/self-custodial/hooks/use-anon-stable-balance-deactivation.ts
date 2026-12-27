import { useEffect } from "react"

import { useFeatureFlags } from "@app/config/feature-flags-context"
import { WalletCurrency } from "@app/graphql/generated"
import { useSelfCustodialAccountMode } from "@app/self-custodial/hooks/use-self-custodial-account-mode"
import { usePersistentStateContext } from "@app/store/persistent-state"
import { resolveActiveSelfCustodialId } from "@app/store/persistent-state/active-self-custodial-account"
import {
  isStableBalanceAnonPaused,
  withStableBalanceAnonPaused,
} from "@app/store/persistent-state/stable-balance-anon-pause"
import { ActiveWalletStatus } from "@app/types/wallet"
import { reportError } from "@app/utils/error-logging"

import { activateStableBalance, deactivateStableBalance } from "../bridge"
import { SparkToken } from "../config"
import { useSelfCustodialWallet } from "../providers/wallet"

/**
 * Anon Mode must not auto-convert incoming payments, and the SDK's stable-balance
 * setting is what drives those conversions, so it is dropped while the mode is on.
 * Dropping it is only free while the dollar balance is known and empty; a remaining
 * balance is left alone, because deactivating would itself convert it unasked.
 *
 * The drop is recorded against the account so leaving Anon puts it back. The SDK is the
 * only record of that setting, so switching it off would otherwise erase an opt-in the
 * user never withdrew.
 */
export const useAnonStableBalanceDeactivation = (): void => {
  const { isAnonMode } = useSelfCustodialAccountMode()
  const { stableBalanceEnabled } = useFeatureFlags()
  const { persistentState, updateState } = usePersistentStateContext()
  const {
    sdk,
    connectedAccountId,
    isStableBalanceActive,
    status,
    wallets,
    refreshStableBalanceActive,
  } = useSelfCustodialWallet()

  const activeAccountId = resolveActiveSelfCustodialId(persistentState)
  /**
   * The setting, the balance and the status all come from the connected SDK, while the
   * marker is filed under the account read from persistent state. Those two disagree for a
   * commit on every account switch, since the provider's teardown runs after this hook's
   * effects: acting then would switch the previous account's setting and file the marker
   * under the new one. Neither effect is due until they are the same account.
   */
  const isSdkOnActiveAccount =
    Boolean(activeAccountId) && connectedAccountId === activeAccountId
  const usdBalance =
    wallets.find((wallet) => wallet.walletCurrency === WalletCurrency.Usd)?.balance
      .amount ?? 0
  const isBalanceSettled =
    status === ActiveWalletStatus.Ready || status === ActiveWalletStatus.Degraded
  const isDeactivationDue =
    isSdkOnActiveAccount &&
    isAnonMode &&
    Boolean(isStableBalanceActive) &&
    isBalanceSettled &&
    usdBalance === 0

  /** Only what Anon switched off comes back, and only once the mode is gone. A user who
   *  turned it off themselves left no marker, so nothing reactivates behind them. */
  const wasPausedByAnon = Boolean(
    activeAccountId && isStableBalanceAnonPaused(persistentState, activeAccountId),
  )
  /** `isStableBalanceActive` folds the remote flag into the SDK's own setting, so a flag
   *  switched off while the user sat in Anon reads exactly like a user who turned the
   *  feature off. Reactivating on that would switch a disabled feature back on behind the
   *  flag, so the flag is read on its own rather than through the combined value. */
  const isReactivationDue =
    isSdkOnActiveAccount &&
    !isAnonMode &&
    wasPausedByAnon &&
    isBalanceSettled &&
    stableBalanceEnabled &&
    isStableBalanceActive === false

  useEffect(() => {
    if (!sdk || !isDeactivationDue || !activeAccountId) return
    deactivateStableBalance(sdk)
      .then(() => {
        updateState(
          (prev) => prev && withStableBalanceAnonPaused(prev, activeAccountId, true),
        )
        return refreshStableBalanceActive()
      })
      .catch((err) => reportError("anon stable balance deactivation", err))
  }, [sdk, isDeactivationDue, activeAccountId, updateState, refreshStableBalanceActive])

  useEffect(() => {
    if (!sdk || !isReactivationDue || !activeAccountId) return
    activateStableBalance(sdk, SparkToken.Label)
      .then(() => {
        updateState(
          (prev) => prev && withStableBalanceAnonPaused(prev, activeAccountId, false),
        )
        return refreshStableBalanceActive()
      })
      .catch((err) => reportError("anon stable balance reactivation", err))
  }, [sdk, isReactivationDue, activeAccountId, updateState, refreshStableBalanceActive])
}
