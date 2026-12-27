import { useCallback } from "react"

import { useTwoFactorEnforcement } from "@app/custodial/providers/two-factor-enforcement"
import { TwoFactorTier } from "@app/types/two-factor-enforcement"
import {
  logTwoFactorDisableAttempted,
  logTwoFactorDisableBlocked,
} from "@app/utils/analytics"

type TwoFactorTurnOff = {
  /** Whether the app refuses turning the authenticator off: the balance the account
   *  holds now is at the enforced tier, where it is mandatory. Only while the prompts
   *  apply. The tier reached before does not count here: it never lowers, and the
   *  server weighs the balance held now (`RemovalBalanceTooHigh`, once its step-up check
   *  is on, `twoFactor.stepUpEnabled`), so blocking on it refused a removal the server
   *  allows and left an account whose balance had dropped with no way to move its
   *  authenticator. The prompts still go by the tier reached. */
  isTurnOffBlocked: boolean
  /** Whether that is known yet: the record is read from the device after a launch or an
   *  account switch, and the balance from the network each session; until both are in,
   *  an account at the enforced tier would read as allowed. */
  isTurnOffDecided: boolean
  reportAttempt: () => void
  reportBlocked: () => void
}

/** Whether the authenticator may be turned off, and the events that say how asking for
 *  it went, under the tier the account reached. */
export const useTwoFactorTurnOff = (): TwoFactorTurnOff => {
  const { tier, balanceTier, isBalanceTierKnown, isEnforced, isPreparingSessionStart } =
    useTwoFactorEnforcement()
  const isEnforcedTierHeld = balanceTier >= TwoFactorTier.Enforced
  const isTurnOffBlocked = isEnforced && isEnforcedTierHeld
  const isTurnOffDecided = !isPreparingSessionStart && (!isEnforced || isBalanceTierKnown)

  const reportAttempt = useCallback(() => logTwoFactorDisableAttempted({ tier }), [tier])
  const reportBlocked = useCallback(() => logTwoFactorDisableBlocked({ tier }), [tier])

  return {
    isTurnOffBlocked,
    isTurnOffDecided,
    reportAttempt,
    reportBlocked,
  }
}
