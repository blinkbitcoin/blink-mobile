import { type TranslationFunctions } from "@app/i18n/i18n-types"
import {
  PaymentType,
  TransactionDirection,
  type NormalizedTransaction,
} from "@app/types/transaction"

const DOLLAR_TICKER = "USDB"

/** The stablecoin behind the Dollar Balance is shown under the balance's own name. */
const displayTicker = (ticker: string, LL: TranslationFunctions): string =>
  ticker === DOLLAR_TICKER ? LL.common.dollar() : ticker

export const getTransactionDescription = (
  tx: NormalizedTransaction,
  LL: TranslationFunctions,
): string => {
  if (tx.memo?.trim()) return tx.memo

  if (tx.lnAddress) {
    const isSend = tx.direction === TransactionDirection.Send
    if (isSend) return LL.TransactionDescription.payTo({ address: tx.lnAddress })
    return tx.lnAddress
  }

  if (tx.isConversion) {
    const isSend = tx.direction === TransactionDirection.Send
    if (tx.tokenTicker) {
      const token = displayTicker(tx.tokenTicker, LL)
      return isSend
        ? LL.TransactionDescription.transferFromTokenBalance({ token })
        : LL.TransactionDescription.transferToTokenBalance({ token })
    }
    return isSend
      ? LL.TransactionDescription.transferFromBitcoinBalance()
      : LL.TransactionDescription.transferToBitcoinBalance()
  }

  if (tx.tokenTicker) {
    return LL.TransactionDescription.tokenTransfer({
      token: displayTicker(tx.tokenTicker, LL),
    })
  }

  if (tx.paymentType === PaymentType.Lightning) {
    return LL.TransactionDescription.lightningPayment()
  }

  if (tx.paymentType === PaymentType.Spark) {
    return LL.TransactionDescription.sparkTransfer()
  }

  if (tx.paymentType === PaymentType.Onchain) {
    const isSend = tx.direction === TransactionDirection.Send
    return isSend
      ? LL.TransactionDescription.onchainWithdrawal()
      : LL.TransactionDescription.onchainDeposit()
  }

  return LL.TransactionDescription.payment()
}
