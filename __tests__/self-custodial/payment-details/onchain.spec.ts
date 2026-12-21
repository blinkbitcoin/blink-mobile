import { WalletCurrency } from "@app/graphql/generated"
import { ConvertDirection } from "@app/types/payment"
import { PaymentType } from "@blinkbitcoin/blink-client"

import { FeePolicy } from "@breeztech/breez-sdk-spark-react-native"

import type { PaymentDetail } from "@app/screens/send-bitcoin-screen/payment-details/index.types"
import { DollarQuoteUnavailableError } from "@app/self-custodial/payment-details/dollar-quote"
import { createSelfCustodialOnchainPaymentDetails } from "@app/self-custodial/payment-details/onchain"
import {
  createGetFeeOnchain,
  createSendMutationOnchain,
  sendAllFeePolicy,
} from "@app/self-custodial/payment-details/send-helpers"
import {
  createPriceConverters,
  satsOnlyPriceOfCurrencyInCurrency,
} from "@app/utils/price-conversion"

jest.mock("@app/self-custodial/payment-details/send-helpers", () => ({
  sendAllFeePolicy: jest.requireActual("@app/self-custodial/payment-details/send-helpers")
    .sendAllFeePolicy,
  createGetFee: jest.fn().mockReturnValue(jest.fn()),
  createGetFeeOnchain: jest.fn().mockReturnValue(jest.fn()),
  createSendMutation: jest.fn().mockReturnValue(jest.fn()),
  createSendMutationOnchain: jest.fn().mockReturnValue(jest.fn()),
  requestedAsOf: (
    entered: { currencyCode: string; amount: number },
    settlement: { currency: string; amount: number },
  ) => ({
    entered: `${entered.currencyCode}:${entered.amount}`,
    settlement: `${settlement.currency}:${settlement.amount}`,
  }),
}))

jest.mock("@app/self-custodial/bridge", () => ({
  usdToBtcSendConversion: () => ({
    conversionType: {
      tag: "ToBitcoin",
      direction: jest.requireActual("@app/types/payment").ConvertDirection.UsdToBtc,
    },
    maxSlippageBps: undefined,
    completionTimeoutSecs: undefined,
  }),
}))

jest.mock("@app/self-custodial/config", () => ({
  SparkToken: { DefaultDecimals: 6 },
}))

jest.mock("@app/screens/send-bitcoin-screen/fee-tier-selector", () => ({
  FeeTierOption: { Fast: "fast", Medium: "medium", Slow: "slow" },
}))

const createParams = (overrides = {}) => ({
  sdk: {} as never,
  address: "bc1q...",
  unitOfAccountAmount: {
    amount: 1000,
    currency: WalletCurrency.Btc,
    currencyCode: WalletCurrency.Btc,
  },
  convertMoneyAmount: jest.fn().mockReturnValue({
    amount: 1000,
    currency: WalletCurrency.Btc,
    currencyCode: WalletCurrency.Btc,
  }),
  sendingWalletDescriptor: { id: "w1", currency: WalletCurrency.Btc },
  ...overrides,
})

describe("createSelfCustodialOnchainPaymentDetails", () => {
  it("hands the send what the sender asked for, as they entered it", () => {
    const { createSendMutationOnchain } = jest.requireMock(
      "@app/self-custodial/payment-details/send-helpers",
    )
    createSelfCustodialOnchainPaymentDetails(createParams())

    expect(createSendMutationOnchain).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        requestedAs: { entered: "BTC:1000", settlement: "BTC:1000" },
      }),
    )
  })

  /** blink-wip#2048 step-down: the send reads how review's quote stood on the clock. */
  it("hands review's quote and the send the same clock record", () => {
    createSelfCustodialOnchainPaymentDetails(createParams())

    const reviewParams = jest.mocked(createGetFeeOnchain).mock.lastCall?.[0]
    const sendParams = jest.mocked(createSendMutationOnchain).mock.lastCall?.[0]
    expect(reviewParams?.quoteClockRef).toEqual({})
    expect(sendParams?.quoteClockRef).toBe(reviewParams?.quoteClockRef)
  })

  it("returns Onchain payment type", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    expect(detail.paymentType).toBe(PaymentType.Onchain)
  })

  it("sets destination to address", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    expect(detail.destination).toBe("bc1q...")
  })

  it("always allows setting amount", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    expect(detail.canSetAmount).toBe(true)
  })

  it("can send and get fee when amount > 0", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    expect(detail.canSendPayment).toBe(true)
    expect(detail.canGetFee).toBe(true)
  })

  it("cannot send or get fee when amount is 0", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(
      createParams({
        convertMoneyAmount: jest.fn().mockReturnValue({
          amount: 0,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        }),
      }),
    )
    expect(detail.canSendPayment).toBe(false)
    expect(detail.canGetFee).toBe(false)
  })

  it("cannot set memo when destinationSpecifiedMemo exists", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(
      createParams({ destinationSpecifiedMemo: "locked" }),
    )
    expect(detail.canSetMemo).toBe(false)
  })

  it("can set memo when no destinationSpecifiedMemo", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    expect(detail.canSetMemo).toBe(true)
  })

  it("setMemo returns new detail with updated memo", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    if (detail.canSetMemo && detail.setMemo) {
      const updated = detail.setMemo("new memo")
      expect(updated.memo).toBe("new memo")
    }
  })

  it("setAmount returns new detail", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    const newAmount = {
      amount: 2000,
      currency: WalletCurrency.Btc,
      currencyCode: WalletCurrency.Btc,
    }
    if (detail.setAmount) {
      const updated = detail.setAmount(newAmount)
      expect(updated.unitOfAccountAmount).toEqual(newAmount)
    }
  })

  it("setSendingWalletDescriptor returns new detail", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    const newDesc = { id: "w2", currency: WalletCurrency.Btc }
    const updated = detail.setSendingWalletDescriptor(newDesc)
    expect(updated.sendingWalletDescriptor).toEqual(newDesc)
  })

  it("setConvertMoneyAmount returns new detail", () => {
    const newConvert = jest.fn().mockReturnValue({
      amount: 500,
      currency: WalletCurrency.Btc,
      currencyCode: WalletCurrency.Btc,
    })
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    const updated = detail.setConvertMoneyAmount(newConvert)
    expect(updated.convertMoneyAmount).toBe(newConvert)
  })

  describe("feeTier", () => {
    it("exposes the Medium default the SDK wrapper sends on", () => {
      const detail = createSelfCustodialOnchainPaymentDetails(createParams())
      expect(detail.feeTier).toBe("medium")
    })

    it("exposes the tier it was built for, so review can show it", () => {
      const detail = createSelfCustodialOnchainPaymentDetails(
        createParams({ feeTier: "slow" }),
      )
      expect(detail.feeTier).toBe("slow")
    })

    it("keeps the tier through setAmount", () => {
      const detail = createSelfCustodialOnchainPaymentDetails(
        createParams({ feeTier: "fast" }),
      )
      const updated = detail.setAmount?.({
        amount: 2000,
        currency: WalletCurrency.Btc,
        currencyCode: WalletCurrency.Btc,
      })
      expect(updated?.feeTier).toBe("fast")
    })
  })
})

describe("sendAllFeePolicy", () => {
  it("takes the fee out of a Bitcoin send-all", () => {
    expect(sendAllFeePolicy(true, WalletCurrency.Btc)).toBe(FeePolicy.FeesIncluded)
  })

  it("leaves a plain amount's fee on top", () => {
    expect(sendAllFeePolicy(false, WalletCurrency.Btc)).toBeUndefined()
    expect(sendAllFeePolicy(undefined, WalletCurrency.Btc)).toBeUndefined()
  })

  it("leaves the Dollar wallet alone until #2048 SA5 lands", () => {
    expect(sendAllFeePolicy(true, WalletCurrency.Usd)).toBeUndefined()
  })
})

describe("createSelfCustodialOnchainPaymentDetails send-all", () => {
  const balance = {
    amount: 100_000,
    currency: WalletCurrency.Btc,
    currencyCode: WalletCurrency.Btc,
  }
  const lastPrepareParams = (mock: unknown) => {
    const { calls } = (mock as jest.Mock).mock
    return calls[calls.length - 1][0]
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("offers a send-all on the Bitcoin wallet", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())

    expect(detail.canSendMax).toBe(true)
    expect(detail.isSendingMax).toBe(false)
    expect(detail.isFeeIncluded).toBe(false)
  })

  it("offers none on the Dollar wallet", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(
      createParams({
        sendingWalletDescriptor: { id: "w2", currency: WalletCurrency.Usd },
      }),
    )

    expect(detail.canSendMax).toBe(false)
  })

  it("quotes and sends a send-all with the fee taken out of the balance", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    const sendAll = detail.setAmount!(balance, true)

    expect(sendAll.isSendingMax).toBe(true)
    expect(sendAll.isFeeIncluded).toBe(true)
    expect(lastPrepareParams(createGetFeeOnchain).feePolicy).toBe(FeePolicy.FeesIncluded)
    expect(lastPrepareParams(createSendMutationOnchain).feePolicy).toBe(
      FeePolicy.FeesIncluded,
    )
  })

  it("puts the fee back on top once an amount is typed", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    const typed = detail.setAmount!(balance, true).setAmount!(balance)

    expect(typed.isSendingMax).toBe(false)
    expect(lastPrepareParams(createGetFeeOnchain).feePolicy).toBeUndefined()
  })

  it("drops the send-all on a wallet switch", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(createParams())
    const switched = detail.setAmount!(balance, true).setSendingWalletDescriptor({
      id: "w3",
      currency: WalletCurrency.Btc,
    })

    expect(switched.isSendingMax).toBe(false)
  })
})

/** blink-wip#1602: $50 from the Dollar wallet went to the SDK as 5,000 sats, the cents. */
describe("createSelfCustodialOnchainPaymentDetails from the Dollar wallet", () => {
  const fiftyDollars = {
    amount: 5_000,
    currency: WalletCurrency.Usd,
    currencyCode: WalletCurrency.Usd,
  }
  /** $50 is 5,000 cents and 50,000 sats. */
  const convertMoneyAmount = jest.fn((_amount: unknown, currency: WalletCurrency) => ({
    amount: currency === WalletCurrency.Usd ? 5_000 : 50_000,
    currency,
    currencyCode: currency,
  }))
  const usdParams = () =>
    createParams({
      unitOfAccountAmount: fiftyDollars,
      convertMoneyAmount,
      sendingWalletDescriptor: { id: "w-usd", currency: WalletCurrency.Usd },
    })
  const lastPrepareParams = (mock: unknown) => {
    const { calls } = (mock as jest.Mock).mock
    return calls[calls.length - 1][0]
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("asks the SDK for the amount in sats, never the cents", async () => {
    const detail = createSelfCustodialOnchainPaymentDetails(usdParams())

    expect(detail.settlementAmount.amount).toBe(5_000)
    expect(await lastPrepareParams(createGetFeeOnchain).readAmount()).toBe(BigInt(50_000))
    expect(await lastPrepareParams(createSendMutationOnchain).readAmount()).toBe(
      BigInt(50_000),
    )
  })

  /** With no display price (sats-only mode) the sats are not finite: the quote fails,
   *  never the detail the send screen builds. */
  it("builds the detail and quotes nothing without a display price", async () => {
    const satsOnly = createPriceConverters(satsOnlyPriceOfCurrencyInCurrency, "SAT")
    const detail = createSelfCustodialOnchainPaymentDetails(
      createParams({
        unitOfAccountAmount: fiftyDollars,
        convertMoneyAmount: satsOnly.convertMoneyAmount,
        sendingWalletDescriptor: { id: "w-usd", currency: WalletCurrency.Usd },
      }),
    )

    expect(detail.canGetFee).toBe(true)
    await expect(lastPrepareParams(createGetFeeOnchain).readAmount()).rejects.toThrow(
      DollarQuoteUnavailableError,
    )
  })

  it("converts USDB to sats on the way out, for review's quote and the send alike", () => {
    createSelfCustodialOnchainPaymentDetails(usdParams())

    const conversion = {
      conversionType: { tag: "ToBitcoin", direction: ConvertDirection.UsdToBtc },
    }
    expect(lastPrepareParams(createGetFeeOnchain).conversionOptions).toEqual(
      expect.objectContaining(conversion),
    )
    expect(lastPrepareParams(createSendMutationOnchain).conversionOptions).toEqual(
      expect.objectContaining(conversion),
    )
  })

  it("quotes review's fee by what the conversion spends, in sats at the display price", () => {
    createSelfCustodialOnchainPaymentDetails(usdParams())

    const { dollar } = lastPrepareParams(createGetFeeOnchain)
    expect(dollar.kind).toBe("fixedAmount")
    // The send is held to the quote review records, by a cent.
    expect(dollar.quoteRef).toEqual({ movedSats: expect.any(Number) })
    expect(lastPrepareParams(createSendMutationOnchain).dollar).toBe(dollar)
    // USDB has 6 decimals: 50,000,000 base units are $50, 5,000 cents.
    expect(dollar.usdbToSats(BigInt(50_000_000))).toBe(50_000)
    expect(convertMoneyAmount).toHaveBeenLastCalledWith(
      expect.objectContaining({ amount: 5_000, currency: WalletCurrency.Usd }),
      WalletCurrency.Btc,
    )
  })

  it("keeps the dollars the sender entered as what they asked for", () => {
    createSelfCustodialOnchainPaymentDetails(usdParams())

    expect(jest.mocked(createSendMutationOnchain).mock.lastCall?.[2]).toEqual(
      expect.objectContaining({
        requestedAs: { entered: "USD:5000", settlement: "USD:5000" },
      }),
    )
  })

  it("leaves a Bitcoin wallet send unconverted", () => {
    createSelfCustodialOnchainPaymentDetails(createParams())

    expect(lastPrepareParams(createSendMutationOnchain).amount).toBe(BigInt(1_000))
    expect(lastPrepareParams(createSendMutationOnchain).conversionOptions).toBeUndefined()
    expect(lastPrepareParams(createGetFeeOnchain).dollar).toBeUndefined()
  })
})

describe("createSelfCustodialOnchainPaymentDetails with a BIP-21 amount (#4504)", () => {
  const fixed = { amount: 50000, currency: WalletCurrency.Btc, currencyCode: "BTC" }
  const fixedParams = (overrides = {}) =>
    createParams({
      unitOfAccountAmount: fixed,
      destinationSpecifiedAmount: fixed,
      convertMoneyAmount: jest.fn().mockReturnValue(fixed),
      ...overrides,
    })

  it("locks the amount the URI asked for", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(fixedParams())

    expect(detail.canSetAmount).toBe(false)
    expect(detail.setAmount).toBeUndefined()
    expect(detail.destinationSpecifiedAmount).toEqual(fixed)
    expect(detail.settlementAmount.amount).toBe(50000)
  })

  it("quotes and sends exactly that amount, fee on top", () => {
    createSelfCustodialOnchainPaymentDetails(fixedParams({ sendMax: true }))

    const sendParams = jest.mocked(createSendMutationOnchain).mock.lastCall?.[0]
    expect(sendParams?.amount).toBe(BigInt(50000))
    expect(sendParams?.feePolicy).toBeUndefined()
  })

  it("offers no send-all", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(fixedParams())
    expect(detail.canSendMax).toBe(false)
  })

  it("starts at the fixed amount whatever amount it is handed", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(
      fixedParams({
        unitOfAccountAmount: {
          amount: 0,
          currency: WalletCurrency.Btc,
          currencyCode: "BTC",
        },
      }),
    )

    expect(detail.unitOfAccountAmount).toEqual(fixed)
    expect(detail.canSendPayment).toBe(true)
  })

  /** An address takes any amount: the request is all a lost send to it is told by. */
  it("records the fixed amount as the request, as an address does not bind it", () => {
    createSelfCustodialOnchainPaymentDetails(fixedParams())

    expect(jest.mocked(createSendMutationOnchain).mock.lastCall?.[2]).toEqual(
      expect.objectContaining({
        requestedAs: { entered: "BTC:50000", settlement: "BTC:50000" },
      }),
    )
  })

  it("keeps the amount, memo and request through a fee tier change", () => {
    const rebuilt = createSelfCustodialOnchainPaymentDetails(
      fixedParams({ feeTier: "slow", destinationSpecifiedMemo: "invoice 42" }),
    )

    expect(rebuilt.unitOfAccountAmount).toEqual(fixed)
    expect(rebuilt.canSetAmount).toBe(false)
    expect(rebuilt.memo).toBe("invoice 42")
    expect(rebuilt.canSetMemo).toBe(false)
    const [sendParams, feeTier, options] =
      jest.mocked(createSendMutationOnchain).mock.lastCall ?? []
    expect(sendParams?.amount).toBe(BigInt(50000))
    expect(feeTier).toBe("slow")
    expect(options?.requestedAs).toEqual({
      entered: "BTC:50000",
      settlement: "BTC:50000",
    })
  })

  it("keeps the amount through a wallet switch", () => {
    const detail = createSelfCustodialOnchainPaymentDetails(fixedParams())
    const switched = detail.setSendingWalletDescriptor({
      id: "w2",
      currency: WalletCurrency.Usd,
    } as never)

    expect(switched.canSetAmount).toBe(false)
    expect(switched.destinationSpecifiedAmount).toEqual(fixed)
  })

  describe("on a wallet switch", () => {
    const cents = { amount: 4500, currency: WalletCurrency.Usd, currencyCode: "USD" }
    /** Sats stay sats on Bitcoin; on Dollar they leave the wallet as their value in cents. */
    const convertMoneyAmount = jest.fn(
      (amount: typeof fixed, toCurrency: WalletCurrency) =>
        toCurrency === WalletCurrency.Usd ? cents : amount,
    )
    const toDollar = <T extends WalletCurrency>(detail: PaymentDetail<T>) =>
      detail.setSendingWalletDescriptor({
        id: "usd",
        currency: WalletCurrency.Usd,
      } as never)
    const toBitcoin = <T extends WalletCurrency>(detail: PaymentDetail<T>) =>
      detail.setSendingWalletDescriptor({
        id: "btc",
        currency: WalletCurrency.Btc,
      } as never)
    const lastRequest = () =>
      jest.mocked(createSendMutationOnchain).mock.lastCall?.[2].requestedAs

    it("pays the same sats from Dollar, asked for as the QR's amount", async () => {
      const onDollar = toDollar(
        createSelfCustodialOnchainPaymentDetails(
          fixedParams({ convertMoneyAmount, destinationSpecifiedMemo: "invoice 42" }),
        ),
      )

      expect(onDollar.unitOfAccountAmount).toEqual(fixed)
      expect(onDollar.settlementAmount).toEqual(cents)
      expect(onDollar.canSetAmount).toBe(false)
      expect(onDollar.canSendMax).toBe(false)
      expect(onDollar.isSendingMax).toBe(false)
      expect(onDollar.memo).toBe("invoice 42")
      expect(lastRequest()).toEqual({ entered: "BTC:50000", settlement: "USD:4500" })
      /** The SDK is asked for the QR's sats, never the cents (#1602). */
      const sendParams = jest.mocked(createSendMutationOnchain).mock.lastCall?.[0]
      expect(sendParams?.amount).toBeUndefined()
      expect(await sendParams?.readAmount?.()).toBe(BigInt(50000))
    })

    it("pays the same sats from Bitcoin again after a round trip", () => {
      const back = toBitcoin(
        toDollar(
          createSelfCustodialOnchainPaymentDetails(fixedParams({ convertMoneyAmount })),
        ),
      )

      expect(back.settlementAmount).toEqual(fixed)
      expect(jest.mocked(createSendMutationOnchain).mock.lastCall?.[0].amount).toBe(
        BigInt(50000),
      )
      expect(lastRequest()).toEqual({ entered: "BTC:50000", settlement: "BTC:50000" })
    })

    /** A send from another wallet is another payment: a retry under the old key would be
     *  refused by the SDK as a duplicate of a payment it never made. */
    it("starts the payment's key over", () => {
      const onBitcoin = createSelfCustodialOnchainPaymentDetails(fixedParams())
      onBitcoin.idempotencyKeyRef!.current = "key-on-bitcoin"

      const onDollar = toDollar(onBitcoin)

      expect(onDollar.idempotencyKeyRef).not.toBe(onBitcoin.idempotencyKeyRef)
      expect(onDollar.idempotencyKeyRef?.current).toBeUndefined()
    })

    it("tells a send of the same QR apart from neither wallet", () => {
      createSelfCustodialOnchainPaymentDetails(fixedParams({ convertMoneyAmount }))
      const fromBitcoin = lastRequest()
      toDollar(
        createSelfCustodialOnchainPaymentDetails(fixedParams({ convertMoneyAmount })),
      )
      const fromDollar = lastRequest()

      expect(fromDollar?.entered).toBe(fromBitcoin?.entered)
    })
  })
})
