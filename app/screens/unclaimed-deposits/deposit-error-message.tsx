import React from "react"

import { GaloyErrorBox } from "@app/components/atomic/galoy-error-box"
import { useI18nContext } from "@app/i18n/i18n-react"
import { DepositErrorReason, type PendingDeposit } from "@app/types/payment"

type Props = {
  deposit: PendingDeposit
}

export const DepositErrorMessage: React.FC<Props> = ({ deposit }) => {
  const { LL } = useI18nContext()
  const { errorReason, requiredFeeSats, errorMessage } = deposit

  if (!errorReason) return null

  if (errorReason === DepositErrorReason.FeeExceeded) {
    return (
      <GaloyErrorBox
        errorMessage={LL.UnclaimedDeposit.feeExceeded({
          requiredFee: requiredFeeSats ?? 0,
        })}
        isWarning
      />
    )
  }

  if (errorReason === DepositErrorReason.BelowDust) {
    return <GaloyErrorBox errorMessage={LL.UnclaimedDeposit.belowDustLimit()} isWarning />
  }

  if (errorReason === DepositErrorReason.MissingUtxo) {
    return <GaloyErrorBox errorMessage={LL.UnclaimedDeposit.missingUtxo()} />
  }

  return (
    <GaloyErrorBox
      errorMessage={LL.UnclaimedDeposit.genericError({
        error: errorMessage ?? LL.UnclaimedDeposit.error(),
      })}
    />
  )
}
