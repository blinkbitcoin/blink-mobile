import { it } from "@jest/globals"

import { WalletCurrency } from "@app/graphql/generated"
import {
  PaymentType,
  TransactionDirection,
  TransactionStatus,
} from "@app/types/transaction"
import { AccountType } from "@app/types/wallet"

import {
  isCompletedOwnConversionDelivery,
  isPendingOwnConversionSend,
  mapCurrency,
  mapSelfCustodialTransaction,
  mapSelfCustodialTransactions,
  paymentsShownInHistory,
} from "@app/self-custodial/mappers/transaction"

const mockRecordError = jest.fn()
jest.mock("@react-native-firebase/crashlytics", () => () => ({
  recordError: (err: Error) => mockRecordError(err),
  log: jest.fn(),
}))

jest.mock("@breeztech/breez-sdk-spark-react-native", () => {
  const instanceOf = (tag: string) => ({
    instanceOf: (obj: { tag?: string }) => obj?.tag === tag,
  })
  return {
    PaymentMethod: {
      Lightning: 0,
      Spark: 1,
      Token: 2,
      Deposit: 3,
      Withdraw: 4,
      Unknown: 5,
    },
    PaymentStatus: { Completed: 0, Pending: 1, Failed: 2 },
    PaymentType: { Send: 0, Receive: 1 },
    // eslint-disable-next-line camelcase
    PaymentDetails_Tags: {
      Spark: "Spark",
      Token: "Token",
      Lightning: "Lightning",
      Withdraw: "Withdraw",
      Deposit: "Deposit",
    },
    PaymentDetails: {
      Lightning: instanceOf("Lightning"),
      Spark: instanceOf("Spark"),
      Token: instanceOf("Token"),
      Deposit: instanceOf("Deposit"),
      Withdraw: instanceOf("Withdraw"),
    },
    ConversionInfo: {
      Amm: instanceOf("Amm"),
      Orchestra: instanceOf("Orchestra"),
    },
    ConversionPurpose: {
      OngoingPayment: instanceOf("OngoingPayment"),
      SelfTransfer: instanceOf("SelfTransfer"),
      AutoConversion: instanceOf("AutoConversion"),
    },
    ConversionStatus: {
      Pending: 0,
      Completed: 1,
      Failed: 2,
      RefundNeeded: 3,
      Refunded: 4,
    },
  }
})

type TestPayment = Parameters<typeof mapSelfCustodialTransaction>[0]

const createPayment = (overrides: Record<string, unknown> = {}): TestPayment =>
  ({
    id: "pay-1",
    paymentType: 0,
    status: 0,
    amount: BigInt(500),
    fees: BigInt(10),
    timestamp: BigInt(1700000000),
    method: 0,
    details: { tag: "Lightning", inner: {} },
    ...overrides,
  }) as TestPayment

describe("mapSelfCustodialTransaction", () => {
  it("maps a Lightning send payment", () => {
    const result = mapSelfCustodialTransaction(createPayment())

    expect(result.id).toBe("pay-1")
    expect(result.direction).toBe(TransactionDirection.Send)
    expect(result.status).toBe(TransactionStatus.Completed)
    expect(result.paymentType).toBe(PaymentType.Lightning)
    expect(result.timestamp).toBe(1700000000)
    expect(result.amount.amount).toBe(500)
    expect(result.amount.currency).toBe(WalletCurrency.Btc)
    expect(result.fee?.amount).toBe(10)
    expect(result.sourceAccountType).toBe(AccountType.SelfCustodial)
  })

  it("maps Receive direction", () => {
    const result = mapSelfCustodialTransaction(createPayment({ paymentType: 1 }))

    expect(result.direction).toBe(TransactionDirection.Receive)
  })

  it("maps Pending status", () => {
    const result = mapSelfCustodialTransaction(createPayment({ status: 1 }))

    expect(result.status).toBe(TransactionStatus.Pending)
  })

  it("maps Failed status", () => {
    const result = mapSelfCustodialTransaction(createPayment({ status: 2 }))

    expect(result.status).toBe(TransactionStatus.Failed)
  })

  it("maps Spark method", () => {
    const result = mapSelfCustodialTransaction(createPayment({ method: 1 }))

    expect(result.paymentType).toBe(PaymentType.Spark)
  })

  it("maps Token details as conversion with USD currency", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 2,
        details: { tag: "Token", inner: { metadata: { ticker: "USDB" } } },
      }),
    )

    expect(result.paymentType).toBe(PaymentType.Conversion)
    expect(result.amount.currency).toBe(WalletCurrency.Usd)
  })

  it("uses absolute value for amounts", () => {
    const result = mapSelfCustodialTransaction(createPayment({ amount: BigInt(-1000) }))

    expect(result.amount.amount).toBe(1000)
  })

  it("handles string amounts", () => {
    const result = mapSelfCustodialTransaction(createPayment({ amount: "750" }))

    expect(result.amount.amount).toBe(750)
  })

  it("always sets sourceAccountType to self-custodial", () => {
    const result = mapSelfCustodialTransaction(createPayment())

    expect(result.sourceAccountType).toBe(AccountType.SelfCustodial)
  })

  it("prefers the LNURL comment over the invoice description for the memo", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        details: {
          tag: "Lightning",
          inner: {
            description: "Payment to esaudeveloper",
            lnurlPayInfo: { comment: "Dinner with Andrej" },
          },
        },
      }),
    )

    expect(result.memo).toBe("Dinner with Andrej")
  })

  it("shows the payer's comment on a payment received to a Lightning address", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        paymentType: 1,
        details: {
          tag: "Lightning",
          inner: {
            description: undefined,
            lnurlReceiveMetadata: { senderComment: "Dinner with Andrej" },
          },
        },
      }),
    )

    expect(result.memo).toBe("Dinner with Andrej")
  })

  it("falls back to the invoice description when there is no LNURL comment", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        details: {
          tag: "Lightning",
          inner: {
            description: "Payment to esaudeveloper",
            lnurlPayInfo: { comment: undefined },
          },
        },
      }),
    )

    expect(result.memo).toBe("Payment to esaudeveloper")
  })

  it("scales token payment fees from base units to USD cents and tags them as USD", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 2,
        fees: BigInt(1_500_000),
        details: {
          tag: "Token",
          inner: { metadata: { ticker: "USDB", decimals: 6, identifier: "test" } },
        },
      }),
    )

    expect(result.fee?.currency).toBe(WalletCurrency.Usd)
    expect(result.fee?.amount).toBe(150)
  })

  it("keeps BTC payment fees in sats and tags them as BTC", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 0,
        fees: BigInt(42),
        details: { tag: "Lightning", inner: {} },
      }),
    )

    expect(result.fee?.currency).toBe(WalletCurrency.Btc)
    expect(result.fee?.amount).toBe(42)
  })
})

describe("mapSelfCustodialTransactions", () => {
  it("maps array of payments", () => {
    const payments = [createPayment(), createPayment({ id: "pay-2" })]
    const result = mapSelfCustodialTransactions(payments)

    expect(result).toHaveLength(2)
    expect(result[0].id).toBe("pay-1")
    expect(result[1].id).toBe("pay-2")
  })

  it("returns empty array for empty input", () => {
    const result = mapSelfCustodialTransactions([])

    expect(result).toHaveLength(0)
  })
})

describe("mapCurrency", () => {
  it("maps Token payment details to USD", () => {
    expect(mapCurrency({ tag: "Token", inner: {} } as never)).toBe(WalletCurrency.Usd)
  })

  it("maps Lightning payment details to BTC", () => {
    expect(mapCurrency({ tag: "Lightning", inner: {} } as never)).toBe(WalletCurrency.Btc)
  })

  it("defaults to BTC when details are undefined", () => {
    expect(mapCurrency(undefined)).toBe(WalletCurrency.Btc)
  })
})

describe("mapper exhaustiveness", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("logs and falls back to Lightning when SDK returns PaymentMethod.Unknown", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 5, // PaymentMethod.Unknown
        details: { tag: "Spark", inner: {} },
      }),
    )

    expect(result.paymentType).toBe(PaymentType.Lightning)
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("mapPaymentMethod"),
      }),
    )
  })

  it("maps PaymentMethod.Token (without Token details) to Conversion", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({
        method: 2, // PaymentMethod.Token
        details: { tag: "Spark", inner: {} },
      }),
    )

    expect(result.paymentType).toBe(PaymentType.Conversion)
    expect(mockRecordError).not.toHaveBeenCalled()
  })

  it("logs and falls back to Receive when SDK returns an unhandled paymentType", () => {
    const result = mapSelfCustodialTransaction(
      createPayment({ paymentType: 99 } as never),
    )

    expect(result.direction).toBe(TransactionDirection.Receive)
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("mapDirection"),
      }),
    )
  })

  it("maps every known PaymentDetails tag to the right currency without logging", () => {
    expect(mapCurrency({ tag: "Spark", inner: {} } as never)).toBe(WalletCurrency.Btc)
    expect(mapCurrency({ tag: "Lightning", inner: {} } as never)).toBe(WalletCurrency.Btc)
    expect(mapCurrency({ tag: "Withdraw", inner: {} } as never)).toBe(WalletCurrency.Btc)
    expect(mapCurrency({ tag: "Deposit", inner: {} } as never)).toBe(WalletCurrency.Btc)
    expect(mapCurrency({ tag: "Token", inner: {} } as never)).toBe(WalletCurrency.Usd)
    expect(mockRecordError).not.toHaveBeenCalled()
  })

  it("logs and falls back to BTC for an unknown PaymentDetails tag", () => {
    const result = mapCurrency({ tag: "FutureTag", inner: {} } as never)

    expect(result).toBe(WalletCurrency.Btc)
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("mapCurrency"),
      }),
    )
  })
})

describe("edge cases", () => {
  it("handles zero-amount payment", () => {
    const payment = createPayment({ amount: BigInt(0) })
    const result = mapSelfCustodialTransaction(payment)

    expect(result.amount.amount).toBe(0)
  })

  it("handles zero-fee payment", () => {
    const payment = createPayment({ fees: BigInt(0) })
    const result = mapSelfCustodialTransaction(payment)

    expect(result.fee?.amount).toBe(0)
  })

  it("handles Deposit method as Onchain", () => {
    const payment = createPayment({
      method: 3,
      details: { tag: "Deposit", inner: {} },
    })
    const result = mapSelfCustodialTransaction(payment)

    expect(result.paymentType).toBe(PaymentType.Onchain)
  })

  it("handles Withdraw method as Onchain", () => {
    const payment = createPayment({
      method: 4,
      details: { tag: "Withdraw", inner: {} },
    })
    const result = mapSelfCustodialTransaction(payment)

    expect(result.paymentType).toBe(PaymentType.Onchain)
  })
})

const SEND = 0
const RECEIVE = 1
const CONVERSION = { Pending: 0, Completed: 1, Failed: 2, RefundNeeded: 3, Refunded: 4 }

/** A leg of a conversion as 0.32 lists it: sats sent into it, or what it delivered. */
const conversionLeg = ({
  paymentType = SEND,
  purpose = "SelfTransfer",
  status = CONVERSION.Pending,
  provider = "Amm",
  overallStatus,
  conversionId = "conversion",
  id,
}: {
  paymentType?: number
  purpose?: "SelfTransfer" | "AutoConversion" | "OngoingPayment"
  status?: number
  provider?: "Amm" | "Orchestra"
  overallStatus?: number
  conversionId?: string
  id?: string
} = {}): TestPayment =>
  createPayment({
    ...(id === undefined ? {} : { id }),
    paymentType,
    method: 1,
    details: {
      tag: "Spark",
      inner: {
        conversionInfo: {
          tag: provider,
          inner: {
            poolId: "orchestra:quote",
            conversionId,
            status,
            fee: undefined,
            purpose: { tag: purpose },
          },
        },
      },
    },
    conversionDetails:
      overallStatus === undefined
        ? undefined
        : { status: overallStatus, conversions: [] },
  })

describe("isPendingOwnConversionSend", () => {
  it.each([
    ["a transfer of the user's own still settling", conversionLeg(), true],
    [
      "one whose conversion settled since",
      conversionLeg({ overallStatus: CONVERSION.Completed }),
      false,
    ],
    ["one that settled", conversionLeg({ status: CONVERSION.Completed }), false],
    [
      "one marked for a refund",
      conversionLeg({ status: CONVERSION.RefundNeeded }),
      false,
    ],
    ["one refunded", conversionLeg({ status: CONVERSION.Refunded }), false],
    ["one that failed", conversionLeg({ status: CONVERSION.Failed }), false],
    [
      "a Stable Balance sweep still settling",
      conversionLeg({ purpose: "AutoConversion" }),
      false,
    ],
    [
      "a payment's conversion still settling",
      conversionLeg({ purpose: "OngoingPayment" }),
      false,
    ],
    ["a received payment", conversionLeg({ paymentType: RECEIVE }), false],
    ["a cross-chain transfer", conversionLeg({ provider: "Orchestra" }), false],
    ["a payment with no conversion", createPayment(), false],
  ])("is %s: %s", (_label, payment, expected) => {
    expect(isPendingOwnConversionSend(payment)).toBe(expected)
  })
})

describe("isCompletedOwnConversionDelivery", () => {
  it.each([
    [
      "a transfer of the user's own, delivered",
      conversionLeg({ paymentType: RECEIVE, status: CONVERSION.Completed }),
      true,
    ],
    [
      "one still settling",
      conversionLeg({ paymentType: RECEIVE, status: CONVERSION.Pending }),
      false,
    ],
    [
      "what a transfer sent",
      conversionLeg({ paymentType: SEND, status: CONVERSION.Completed }),
      false,
    ],
    [
      "a Stable Balance sweep, delivered",
      conversionLeg({
        paymentType: RECEIVE,
        purpose: "AutoConversion",
        status: CONVERSION.Completed,
      }),
      false,
    ],
    ["a payment received from someone", createPayment({ paymentType: RECEIVE }), false],
  ])("is %s: %s", (_label, payment, expected) => {
    expect(isCompletedOwnConversionDelivery(payment)).toBe(expected)
  })
})

/** 0.32 lists what a transfer of the user's own sent on its own until its conversion
 *  settles, and labels its delivery before it files that leg under it. */
describe("paymentsShownInHistory", () => {
  const idsOf = (payments: ReadonlyArray<{ id: string }>) => payments.map(({ id }) => id)

  it("shows what a transfer of the user's own sent while it settles", () => {
    const sent = conversionLeg({ id: "sent" })

    expect(idsOf(paymentsShownInHistory([sent]))).toEqual(["sent"])
  })

  it("shows it once when its delivery is in the wallet already: the delivery alone", () => {
    const sent = conversionLeg({ id: "sent" })
    const delivered = conversionLeg({
      id: "delivered",
      paymentType: RECEIVE,
      status: CONVERSION.Completed,
    })

    expect(idsOf(paymentsShownInHistory([delivered, sent]))).toEqual(["delivered"])
  })

  /** Labeled as it comes, by what the SDK cached for it, before the order settles. */
  it("shows it once when its delivery came in before the provider settled the order", () => {
    const sent = conversionLeg({ id: "sent" })
    const delivered = conversionLeg({ id: "delivered", paymentType: RECEIVE })

    expect(idsOf(paymentsShownInHistory([delivered, sent]))).toEqual(["delivered"])
  })

  it("keeps a settling transfer whose delivery is another transfer's", () => {
    const sent = conversionLeg({ id: "sent", conversionId: "this-one" })
    const otherDelivered = conversionLeg({
      id: "other-delivered",
      paymentType: RECEIVE,
      status: CONVERSION.Completed,
      conversionId: "another-one",
    })

    expect(idsOf(paymentsShownInHistory([otherDelivered, sent]))).toEqual([
      "other-delivered",
      "sent",
    ])
  })

  /** A delivery that failed delivered nothing: the transfer still shows as settling. */
  it("keeps a settling transfer whose delivery failed", () => {
    const sent = conversionLeg({ id: "sent" })
    const failedDelivery = {
      ...conversionLeg({ id: "failed-delivery", paymentType: RECEIVE }),
      status: 2,
    }

    expect(idsOf(paymentsShownInHistory([failedDelivery, sent]))).toEqual([
      "failed-delivery",
      "sent",
    ])
  })

  it("shows one that settled, and a payment with no conversion", () => {
    const settled = conversionLeg({ id: "settled", status: CONVERSION.Completed })
    const plain = createPayment({ id: "plain" })

    expect(idsOf(paymentsShownInHistory([settled, plain]))).toEqual(["settled", "plain"])
  })
})

describe("the status of what a transfer of the user's own sent", () => {
  /** The leg went out to the provider at once, and says so of itself: the transfer is
   *  still pending until the conversion settles. */
  it("is pending while its conversion settles, whatever the leg says of itself", () => {
    const sent = { ...conversionLeg(), status: 0 }

    expect(mapSelfCustodialTransaction(sent).status).toBe(TransactionStatus.Pending)
  })

  it("stays failed when the leg it sent failed", () => {
    const failedLeg = { ...conversionLeg(), status: 2 }

    expect(mapSelfCustodialTransaction(failedLeg).status).toBe(TransactionStatus.Failed)
  })

  it("is what the leg says once its conversion settled", () => {
    const settled = { ...conversionLeg({ status: CONVERSION.Completed }), status: 0 }

    expect(mapSelfCustodialTransaction(settled).status).toBe(TransactionStatus.Completed)
  })
})
