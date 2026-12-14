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

/**
 * True when a BIP-21 URI carries an `amount=` that blink-client could not read as
 * whole sats in range. The parser never rejects one: "abc", "-1" or "1e-4" come back
 * as NaN and anything under a sat as 0, which every caller reads as no amount, so the
 * payer would be left to type what the payee asked for. An explicit zero, or an
 * empty value, still means no amount.
 */
export const hasUnreadableAmount = (
  rawInput: string,
  amount: number | undefined,
): boolean => {
  const match = rawInput.match(/[?&]amount=([^&\s]*)/)
  if (!match || match[1] === "") return false
  if (amount === undefined || Number.isNaN(amount)) return true
  if (amount > MAX_BITCOIN_SATS) return true
  let value = match[1]
  try {
    value = decodeURIComponent(value)
  } catch {
    // keep the raw value on malformed percent-encoding
  }
  return amount === 0 && Number(value) !== 0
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
