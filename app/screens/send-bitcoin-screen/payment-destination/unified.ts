import { utils } from "lnurl-pay"

import { WalletCurrency } from "@app/graphql/generated"
import { toBtcMoneyAmount } from "@app/types/amounts"

import { PaymentDetail } from "../payment-details/index.types"
import { isSendDestination, ParseDestinationResult } from "./index.types"

const MAX_BITCOIN_SATS = 21_000_000 * 100_000_000

// Extracts an LNURL from the `lightning=` param of a BIP-21 unified URI.
// Returns undefined when there is no lightning param or it is not an LNURL
// (e.g. bolt11 invoices, which parsePaymentDestination already handles).
// Matching is case-insensitive: BTCPay QR codes are often fully uppercase,
// which parsePaymentDestination misses and classifies as plain onchain.
export const getLnurlFromUnifiedUri = (rawInput: string): string | undefined => {
  const match = rawInput.match(/[?&]lightning=([^&\s]+)/i)
  if (!match) {
    return undefined
  }

  let value = match[1]
  try {
    value = decodeURIComponent(value)
  } catch {
    // keep the raw value on malformed percent-encoding
  }

  return utils.parseLnUrl(value) ?? undefined
}

/** BIP-21's amount: decimal bitcoin, to the sat at most. */
const BIP21_AMOUNT = /^(\d+(\.\d{0,8})?|\.\d{1,8})$/u

/** The `amount=` of a BIP-21 URI, read as blink-client reads it. */
const amountParamOf = (rawInput: string): string | null => {
  const withoutProtocol = rawInput.replace(/^bitcoin:/iu, "")
  try {
    return new URL(`bitcoin:${withoutProtocol}`).searchParams.get("amount")
  } catch {
    return null
  }
}

/**
 * True when a BIP-21 URI carries an `amount=` that is not decimal bitcoin to the sat, in
 * range. blink-client never rejects one: it reads "abc" or " 0.0005" as NaN, also takes
 * Lightning's "1X6" and "x1", and rounds anything past the sat, so the payer would be
 * left to type, or sent, an amount the payee did not ask for. Checked on the URI's own
 * text, whatever the parser made of it. An explicit zero, or an empty value, still means
 * no amount.
 */
export const hasUnreadableAmount = (rawInput: string): boolean => {
  const value = amountParamOf(rawInput)
  if (!value) return false
  if (!BIP21_AMOUNT.test(value)) return true
  const [whole, fraction = ""] = value.split(".")
  const sats = Number(whole || "0") * 100_000_000 + Number(fraction.padEnd(8, "0"))
  return sats > MAX_BITCOIN_SATS
}

/**
 * Starts a lightning detail at the sats the URI asked for. The amount stays editable,
 * since the lightning option of a unified URI is payer-set.
 */
export const startAtRequestedAmount = <T extends WalletCurrency>(
  detail: PaymentDetail<T>,
  destination: ParseDestinationResult,
): PaymentDetail<T> => {
  if (!isSendDestination(destination)) return detail
  const { requestedAmount } = destination
  if (!requestedAmount || !detail.canSetAmount) return detail
  return detail.setAmount(toBtcMoneyAmount(requestedAmount))
}

/**
 * Keeps a BIP-21 amount on the lightning destination the URI resolved to. An amount the
 * LNURL service would refuse is dropped, so the send opens empty as it would without one.
 */
export const withRequestedAmount = (
  destination: ParseDestinationResult,
  requestedAmount: number | undefined,
): ParseDestinationResult => {
  if (!requestedAmount || !isSendDestination(destination)) return destination
  const { validDestination } = destination
  if ("lnurlParams" in validDestination && validDestination.lnurlParams) {
    const { min, max } = validDestination.lnurlParams
    if (requestedAmount < min || requestedAmount > max) return destination
  }
  const withAmount = { ...destination, requestedAmount }
  return {
    ...withAmount,
    createPaymentDetail: (params) =>
      startAtRequestedAmount(destination.createPaymentDetail(params), withAmount),
  }
}
