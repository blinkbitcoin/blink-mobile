// sort-imports-ignore

import { WalletCurrency } from "@app/graphql/generated"
import {
  PaymentDetail,
  CreateAmountLightningPaymentDetailsParams,
  CreateNoAmountLightningPaymentDetailsParams,
} from "@app/screens/send-bitcoin-screen/payment-details"

const mockCreateAmountLightningPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateAmountLightningPaymentDetailsParams<WalletCurrency>]
>()
const mockCreateNoAmountLightningPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateNoAmountLightningPaymentDetailsParams<WalletCurrency>]
>()

jest.mock("@app/screens/send-bitcoin-screen/payment-details", () => {
  return {
    get createAmountLightningPaymentDetails() {
      return mockCreateAmountLightningPaymentDetail
    },
    get createNoAmountLightningPaymentDetails() {
      return mockCreateNoAmountLightningPaymentDetail
    },
  }
})
import {
  createLightningDestination,
  resolveLightningDestination,
} from "@app/screens/send-bitcoin-screen/payment-destination"
import {
  DestinationDirection,
  InvalidDestinationReason,
} from "@app/screens/send-bitcoin-screen/payment-destination/index.types"
import { InvalidLightningDestinationReason } from "@blinkbitcoin/blink-client"
import { defaultPaymentDetailParams } from "../../../../__tests__/payment-destination/helpers"
import { ZeroBtcMoneyAmount, toBtcMoneyAmount } from "@app/types/amounts"

describe("create lightning destination", () => {
  const baseParsedLightningDestination = {
    paymentType: "lightning",
    valid: true,
    paymentRequest: "testinvoice",
    memo: "testmemo",
  } as const

  describe("with amount", () => {
    const parsedLightningDestinationWithAmount = {
      ...baseParsedLightningDestination,
      amount: 1000,
    } as const
    it("correctly creates payment detail", () => {
      const amountLightningDestination = createLightningDestination(
        parsedLightningDestinationWithAmount,
      )

      amountLightningDestination.createPaymentDetail(defaultPaymentDetailParams)

      expect(mockCreateAmountLightningPaymentDetail).toHaveBeenCalledWith({
        paymentRequest: parsedLightningDestinationWithAmount.paymentRequest,
        paymentRequestAmount: toBtcMoneyAmount(
          parsedLightningDestinationWithAmount.amount,
        ),
        convertMoneyAmount: defaultPaymentDetailParams.convertMoneyAmount,
        destinationSpecifiedMemo: parsedLightningDestinationWithAmount.memo,
        sendingWalletDescriptor: defaultPaymentDetailParams.sendingWalletDescriptor,
      })
    })
  })

  describe("without amount", () => {
    const parsedLightningDestinationWithoutAmount = {
      ...baseParsedLightningDestination,
    } as const
    it("correctly creates payment detail", () => {
      const noAmountLightningDestination = createLightningDestination(
        parsedLightningDestinationWithoutAmount,
      )
      noAmountLightningDestination.createPaymentDetail(defaultPaymentDetailParams)
      expect(mockCreateNoAmountLightningPaymentDetail).toHaveBeenCalledWith({
        paymentRequest: parsedLightningDestinationWithoutAmount.paymentRequest,
        unitOfAccountAmount: ZeroBtcMoneyAmount,
        convertMoneyAmount: defaultPaymentDetailParams.convertMoneyAmount,
        destinationSpecifiedMemo: parsedLightningDestinationWithoutAmount.memo,
        sendingWalletDescriptor: defaultPaymentDetailParams.sendingWalletDescriptor,
      })
    })
  })
})

describe("resolve lightning destination", () => {
  it("builds a send destination from a valid invoice", () => {
    const parsed = {
      paymentType: "lightning",
      valid: true,
      paymentRequest: "lnbc1invoice",
      amount: 2500,
    } as const

    const destination = resolveLightningDestination(parsed)

    expect(destination).toEqual({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: parsed,
      createPaymentDetail: expect.any(Function),
    })
  })

  it.each([
    [
      InvalidLightningDestinationReason.InvoiceExpired,
      InvalidDestinationReason.InvoiceExpired,
    ],
    [
      InvalidLightningDestinationReason.WrongNetwork,
      InvalidDestinationReason.WrongNetwork,
    ],
    [
      InvalidLightningDestinationReason.Unknown,
      InvalidDestinationReason.UnknownLightning,
    ],
  ])("maps the parser reason %s to %s", (parserReason, expectedReason) => {
    const parsed = {
      paymentType: "lightning",
      valid: false,
      invalidReason: parserReason,
    } as const

    expect(resolveLightningDestination(parsed)).toEqual({
      valid: false,
      invalidPaymentDestination: parsed,
      invalidReason: expectedReason,
    })
  })

  it("leaves the reason undefined for a reason it does not know", () => {
    const parsed = {
      paymentType: "lightning",
      valid: false,
      invalidReason: "SomethingNew" as never,
    } as const

    const destination = resolveLightningDestination(parsed)

    expect(destination).toEqual({
      valid: false,
      invalidPaymentDestination: parsed,
      invalidReason: undefined,
    })
  })

  it("treats a zero amount invoice as having no amount", () => {
    const destination = createLightningDestination({
      paymentType: "lightning",
      valid: true,
      paymentRequest: "lnbc0",
      amount: 0,
    })

    mockCreateNoAmountLightningPaymentDetail.mockClear()
    mockCreateAmountLightningPaymentDetail.mockClear()
    destination.createPaymentDetail(defaultPaymentDetailParams)

    expect(mockCreateNoAmountLightningPaymentDetail).toHaveBeenCalledTimes(1)
    expect(mockCreateAmountLightningPaymentDetail).not.toHaveBeenCalled()
  })
})
