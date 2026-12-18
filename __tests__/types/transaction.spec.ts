import { it } from "@jest/globals"

import { WalletCurrency } from "@app/graphql/generated"
import {
  isSettlingOwnTransfer,
  PaymentType,
  TransactionDirection,
  TransactionStatus,
  withoutSettlingOwnTransfers,
  type NormalizedTransaction,
} from "@app/types/transaction"

const transaction = (
  overrides: Partial<NormalizedTransaction> = {},
): NormalizedTransaction => ({
  id: "tx",
  amount: { amount: 1900, currency: WalletCurrency.Btc, currencyCode: "BTC" },
  direction: TransactionDirection.Send,
  status: TransactionStatus.Pending,
  timestamp: 1_766_000_000,
  paymentType: PaymentType.Spark,
  isConversion: true,
  ...overrides,
})

describe("isSettlingOwnTransfer", () => {
  it.each([
    ["what a transfer sent while it settles", transaction(), true],
    ["one that settled", transaction({ status: TransactionStatus.Completed }), false],
    [
      "what a transfer delivered",
      transaction({ direction: TransactionDirection.Receive }),
      false,
    ],
    ["a pending payment", transaction({ isConversion: false }), false],
  ])("is %s: %s", (_label, tx, expected) => {
    expect(isSettlingOwnTransfer(tx)).toBe(expected)
  })
})

describe("withoutSettlingOwnTransfers", () => {
  it("leaves out the items of the transfers still settling, by id", () => {
    const settling = transaction({ id: "settling" })
    const received = transaction({
      id: "received",
      direction: TransactionDirection.Receive,
      status: TransactionStatus.Completed,
    })
    const fragments = [{ id: "settling" }, { id: "received" }]

    expect(withoutSettlingOwnTransfers(fragments, [settling, received])).toEqual([
      { id: "received" },
    ])
  })
})
