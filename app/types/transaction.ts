import { WalletCurrency } from "@app/graphql/generated"

import { MoneyAmount } from "./amounts"
import { AccountType } from "./wallet"

export const PaymentType = {
  Lightning: "lightning",
  Onchain: "onchain",
  Spark: "spark",
  Conversion: "conversion",
} as const

export type PaymentType = (typeof PaymentType)[keyof typeof PaymentType]

export const TransactionDirection = {
  Send: "send",
  Receive: "receive",
} as const

export type TransactionDirection =
  (typeof TransactionDirection)[keyof typeof TransactionDirection]

export const TransactionStatus = {
  Pending: "pending",
  Completed: "completed",
  Failed: "failed",
} as const

export type TransactionStatus = (typeof TransactionStatus)[keyof typeof TransactionStatus]

export type NormalizedTransaction = {
  id: string
  amount: MoneyAmount<WalletCurrency>
  direction: TransactionDirection
  status: TransactionStatus
  timestamp: number
  paymentType: PaymentType
  memo?: string
  lnAddress?: string
  tokenTicker?: string
  isConversion?: boolean
  fee?: MoneyAmount<WalletCurrency>
  sourceAccountType?: AccountType
}

/**
 * Shared empty list for the screens that only hold self-custodial transactions when a
 * self-custodial account is active. A fresh literal there would change identity on every
 * custodial render and re-run the hooks that map and cache those transactions.
 */
export const NO_TRANSACTIONS: readonly NormalizedTransaction[] = []

/**
 * Whether a transaction is what a transfer of the user's own sent while its conversion
 * settles. It is listed only until then, when the wallet files it under what the transfer
 * delivered, so it is neither announced nor marked seen: the transaction before it would
 * read as unseen again, and be announced again, once it left the list.
 */
export const isSettlingOwnTransfer = (transaction: NormalizedTransaction): boolean =>
  Boolean(transaction.isConversion) &&
  transaction.direction === TransactionDirection.Send &&
  transaction.status === TransactionStatus.Pending

/** Of `items`, those that are no transfer of the user's own still settling in
 *  `transactions`: what the unseen badge and the seen state read. */
export const withoutSettlingOwnTransfers = <T extends { id: string }>(
  items: readonly T[],
  transactions: readonly NormalizedTransaction[],
): T[] => {
  const settlingIds = new Set(
    transactions.filter(isSettlingOwnTransfer).map(({ id }) => id),
  )
  return items.filter(({ id }) => !settlingIds.has(id))
}
