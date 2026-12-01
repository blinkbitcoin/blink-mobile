import React from "react"
import { render } from "@testing-library/react-native"

import { loadLocale } from "@app/i18n/i18n-util.sync"
import { DestinationInformation } from "@app/screens/send-bitcoin-screen/destination-information"
import { InvalidDestinationReason } from "@app/screens/send-bitcoin-screen/payment-destination/index.types"
import {
  DestinationState,
  SendBitcoinDestinationState,
} from "@app/screens/send-bitcoin-screen/send-bitcoin-reducer"
import { PaymentType } from "@blinkbitcoin/blink-client"

import { flushEffects } from "../../../__tests__/helpers/flush-effects"
import { ContextForScreen } from "../../../__tests__/screens/helper"

beforeAll(() => {
  loadLocale("en")
})

const invalidState = (
  invalidReason: InvalidDestinationReason,
): SendBitcoinDestinationState => ({
  unparsedDestination: "https://za.wigroup.co/bill/172366037",
  destinationState: DestinationState.Invalid,
  invalidDestination: {
    valid: false,
    invalidReason,
    invalidPaymentDestination: {
      paymentType: PaymentType.Lnurl,
      valid: true,
      lnurl: "https%3A%2F%2Fza.wigroup.co%2Fbill%2F172366037@cryptoqr.net",
      isMerchant: false,
    },
  },
})

const renderState = async (destinationState: SendBitcoinDestinationState) => {
  const screen = render(
    <ContextForScreen>
      <DestinationInformation destinationState={destinationState} />
    </ContextForScreen>,
  )
  await flushEffects()
  return screen
}

const renderFor = (invalidReason: InvalidDestinationReason) =>
  renderState(invalidState(invalidReason))

const intraledgerInvalidState = (
  invalidReason: InvalidDestinationReason,
): SendBitcoinDestinationState => ({
  unparsedDestination: "bob",
  destinationState: DestinationState.Invalid,
  invalidDestination: {
    valid: false,
    invalidReason,
    invalidPaymentDestination: {
      paymentType: PaymentType.Intraledger,
      valid: true,
      handle: "bob",
    } as never,
  },
})

const simpleState = (
  destinationState: DestinationState,
  extra: Partial<SendBitcoinDestinationState> = {},
): SendBitcoinDestinationState => ({
  unparsedDestination: "something",
  destinationState,
  ...extra,
})

describe("DestinationInformation", () => {
  /**
   * A pasted merchant code takes the same path as a scanned one, so it earned the
   * same wrong message: the generic "enter a valid destination" advice, for a code
   * the app parsed correctly and a service that simply could not answer.
   */
  it("says the code could not be processed when the lnurl service failed", async () => {
    const { getByText } = await renderFor(InvalidDestinationReason.LnurlServiceError)

    expect(
      getByText(
        "We could not process this code. It may have expired, or the service may be temporarily unavailable.",
      ),
    ).toBeTruthy()
  })

  it("keeps the lightning address message for an unreachable address", async () => {
    const { getByText } = await renderFor(InvalidDestinationReason.LnurlError)

    expect(
      getByText(
        "We can't reach this Lightning address. If you are sure it exists, you can try again later.",
      ),
    ).toBeTruthy()
  })

  it("keeps the generic advice for a destination it cannot recognise", async () => {
    const { getByText } = await renderFor(InvalidDestinationReason.UnknownDestination)

    expect(getByText("Enter a valid destination")).toBeTruthy()
  })

  it("shows nothing while the destination is still being entered", async () => {
    const { toJSON, queryByText } = await renderState(
      simpleState(DestinationState.Entering),
    )

    expect(queryByText(/./)).toBeNull()
    expect(JSON.stringify(toJSON())).not.toContain("Enter a valid")
  })

  it("flags an invalid phone number", async () => {
    const { getByText } = await renderState(simpleState(DestinationState.PhoneInvalid))

    expect(getByText("Enter a valid mobile number")).toBeTruthy()
  })

  it("flags a phone number where none is accepted", async () => {
    const { getByText } = await renderState(simpleState(DestinationState.PhoneNotAllowed))

    expect(getByText("This field does not accept phone numbers")).toBeTruthy()
  })

  it.each([
    [
      InvalidDestinationReason.InvoiceExpired,
      "This invoice has expired. Please generate a new invoice.",
    ],
    [
      InvalidDestinationReason.WrongNetwork,
      "This invoice is for a different network. Please generate a new invoice.",
    ],
    [
      InvalidDestinationReason.InvalidAmount,
      "This contains an invalid amount. Please regenerate with a valid amount.",
    ],
    [
      InvalidDestinationReason.UnknownLightning,
      "We can't parse this Lightning address. Please try again.",
    ],
    [
      InvalidDestinationReason.UnknownOnchain,
      "We can't parse this Bitcoin address. Please try again.",
    ],
  ])("explains a %s destination", async (reason, message) => {
    const { getByText } = await renderFor(reason)

    expect(getByText(message)).toBeTruthy()
  })

  it("names the lightning address of a username that does not exist", async () => {
    const { getByText } = await renderState(
      intraledgerInvalidState(InvalidDestinationReason.UsernameDoesNotExist),
    )

    expect(
      getByText("bob@blink.sv doesn't seem to be a Blink address that exists."),
    ).toBeTruthy()
  })

  it("names the user's own lightning address on a self payment", async () => {
    const { getByText } = await renderState(
      intraledgerInvalidState(InvalidDestinationReason.SelfPayment),
    )

    expect(getByText("bob@blink.sv is your Blink address.")).toBeTruthy()
  })

  // Looks off: `case LnurlError || LnurlUnsupported` only matches LnurlError, so an
  // unsupported lnurl falls through to the generic advice.
  it("gives an unsupported lnurl the generic advice rather than the lightning address message", async () => {
    const { getByText, queryByText } = await renderFor(
      InvalidDestinationReason.LnurlUnsupported,
    )

    expect(getByText("Enter a valid destination")).toBeTruthy()
    expect(
      queryByText(
        "We can't reach this Lightning address. If you are sure it exists, you can try again later.",
      ),
    ).toBeNull()
  })

  it("warns about a valid username the user has never paid", async () => {
    const { getByText } = await renderState(
      simpleState(DestinationState.Valid, {
        confirmationUsernameType: { type: "new-username", username: "carol" },
      }),
    )

    expect(
      getByText(
        "carol@blink.sv exists as a Blink address, but you've never sent money to it.",
      ),
    ).toBeTruthy()
  })

  it("shows nothing for a valid destination that needs no confirmation", async () => {
    const { queryByText } = await renderState(simpleState(DestinationState.Valid))

    expect(queryByText(/./)).toBeNull()
  })

  it("shows nothing for a state it has no message for", async () => {
    const { queryByText } = await renderState(simpleState(DestinationState.Validating))

    expect(queryByText(/./)).toBeNull()
  })
})
