import { utils } from "lnurl-pay"

import { OnchainPaymentDestination } from "@blinkbitcoin/blink-client"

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

/**
 * The `amount=` of a BIP-21 URI, read as blink-client reads it. Its name is read in any
 * case too: a QR uppercased for its alphanumeric mode carries `AMOUNT=`, which
 * blink-client misses. A lowercase one, the one blink-client reads, comes first.
 */
const amountParamOf = (rawInput: string): string | null => {
  const withoutProtocol = rawInput.replace(/^bitcoin:/iu, "")
  try {
    const params = new URL(`bitcoin:${withoutProtocol}`).searchParams
    const lowercase = params.get("amount")
    if (lowercase !== null) return lowercase
    const anyCase = [...params].find(([name]) => name.toLowerCase() === "amount")
    return anyCase ? anyCase[1] : null
  } catch {
    return null
  }
}

/** The sats a decimal bitcoin amount comes to, counted exactly. */
const satsOfBitcoin = (value: string): number => {
  const [whole, fraction = ""] = value.split(".")
  return Number(whole || "0") * 100_000_000 + Number(fraction.padEnd(8, "0"))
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
  return satsOfBitcoin(value) > MAX_BITCOIN_SATS
}

/**
 * The on-chain destination with the amount its URI asked for. blink-client reads only a
 * lowercase `amount=`, so an uppercase one it missed is read here, once
 * `hasUnreadableAmount` has passed it.
 */
export const withAmountParam = (
  parsed: OnchainPaymentDestination,
  rawInput: string,
): OnchainPaymentDestination => {
  if (!parsed.valid || parsed.amount) return parsed
  const value = amountParamOf(rawInput)
  const sats = value ? satsOfBitcoin(value) : 0
  return sats ? { ...parsed, amount: sats } : parsed
}

/**
 * Starts a lightning detail at the sats the URI asked for. The amount stays editable,
 * since the lightning option of a unified URI is payer-set.
 */
const startAtRequestedAmount = <T extends WalletCurrency>(
  detail: PaymentDetail<T>,
  destination: ParseDestinationResult,
): PaymentDetail<T> => {
  if (!isSendDestination(destination)) return detail
  const { requestedAmount } = destination
  if (!requestedAmount || !detail.canSetAmount) return detail
  return detail.setAmount(toBtcMoneyAmount(requestedAmount))
}

/** Whether a lightning destination takes the amount: an LNURL service refuses one
 *  outside its `min`–`max`. */
export const isWithinLnurlRange = (
  destination: ParseDestinationResult,
  requestedAmount: number,
): boolean => {
  if (!isSendDestination(destination)) return false
  const { validDestination } = destination
  if (!("lnurlParams" in validDestination) || !validDestination.lnurlParams) return true
  const { min, max } = validDestination.lnurlParams
  return requestedAmount >= min && requestedAmount <= max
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
  if (!isWithinLnurlRange(destination, requestedAmount)) return destination
  const withAmount = { ...destination, requestedAmount }
  return {
    ...withAmount,
    createPaymentDetail: (params) =>
      startAtRequestedAmount(destination.createPaymentDetail(params), withAmount),
  }
}
