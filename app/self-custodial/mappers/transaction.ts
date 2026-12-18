import { recordAppError } from "@app/utils/error-reporting"
import {
  ConversionInfo,
  ConversionPurpose,
  ConversionStatus,
  PaymentDetails,
  PaymentDetails_Tags as PaymentDetailsTags,
  PaymentMethod,
  PaymentStatus,
  PaymentType as SdkPaymentType,
  type Payment,
} from "@breeztech/breez-sdk-spark-react-native"

import { WalletCurrency } from "@app/graphql/generated"
import { tokenBaseUnitsToCents } from "@app/utils/amounts"
import { toWalletMoneyAmount } from "@app/types/amounts"
import {
  PaymentType,
  TransactionDirection,
  TransactionStatus,
  type NormalizedTransaction,
} from "@app/types/transaction"
import { AccountType } from "@app/types/wallet"
import { toNumber } from "@app/utils/helper"

import { sparkTokenIdentifier } from "../config"
import { recordErrorOnce } from "../logging"

const reportUnhandledEnum = <T>(scope: string, unhandled: unknown, fallback: T): T => {
  recordAppError(
    new Error(`transaction-mapper.${scope}: unhandled SDK value ${String(unhandled)}`),
  )
  return fallback
}

const mapPaymentMethod = (
  method: PaymentMethod,
  details?: Payment["details"],
): PaymentType => {
  if (details?.tag === PaymentDetailsTags.Token) return PaymentType.Conversion
  switch (method) {
    case PaymentMethod.Lightning:
      return PaymentType.Lightning
    case PaymentMethod.Spark:
      return PaymentType.Spark
    case PaymentMethod.Token:
      return PaymentType.Conversion
    case PaymentMethod.Deposit:
    case PaymentMethod.Withdraw:
      return PaymentType.Onchain
    case PaymentMethod.Unknown:
      return reportUnhandledEnum("mapPaymentMethod", "Unknown", PaymentType.Lightning)
    default:
      return reportUnhandledEnum(
        "mapPaymentMethod",
        method satisfies never,
        PaymentType.Lightning,
      )
  }
}

const mapDirection = (paymentType: SdkPaymentType): TransactionDirection => {
  switch (paymentType) {
    case SdkPaymentType.Send:
      return TransactionDirection.Send
    case SdkPaymentType.Receive:
      return TransactionDirection.Receive
    default:
      return reportUnhandledEnum(
        "mapDirection",
        paymentType satisfies never,
        TransactionDirection.Receive,
      )
  }
}

const mapStatus = (status: PaymentStatus): TransactionStatus => {
  if (status === PaymentStatus.Completed) return TransactionStatus.Completed
  if (status === PaymentStatus.Pending) return TransactionStatus.Pending
  return TransactionStatus.Failed
}

export const mapCurrency = (details?: Payment["details"]): WalletCurrency => {
  if (!details) return WalletCurrency.Btc
  switch (details.tag) {
    case PaymentDetailsTags.Token:
      return WalletCurrency.Usd
    case PaymentDetailsTags.Spark:
    case PaymentDetailsTags.Lightning:
    case PaymentDetailsTags.Withdraw:
    case PaymentDetailsTags.Deposit:
      return WalletCurrency.Btc
    default:
      return reportUnhandledEnum(
        "mapCurrency",
        (details as { tag: never }).tag,
        WalletCurrency.Btc,
      )
  }
}

const getTokenDecimals = (details?: Payment["details"]): number => {
  if (!details || !PaymentDetails.Token.instanceOf(details)) return 0
  return details.inner.metadata.decimals
}

const toDisplayAmount = (
  rawAmount: number,
  currency: WalletCurrency,
  tokenDecimals: number,
): number =>
  currency === WalletCurrency.Btc
    ? rawAmount
    : tokenBaseUnitsToCents(rawAmount, tokenDecimals)

export const extractMemo = (payment: Payment): string | undefined => {
  if (!payment.details) return undefined

  if (PaymentDetails.Lightning.instanceOf(payment.details)) {
    /**
     * For an LNURL/Lightning-address send the invoice description carries the destination's
     * own advertised text, while the sender's note travels as the LUD-12 comment and is what
     * the SDK stores in lnurlPayInfo.comment. The comment is the user's own note, so it wins
     * over the destination description for history display, matching custodial behaviour.
     * On the receiving side the LNURL server signs the invoice with a description hash, so
     * the payer's comment only arrives as lnurlReceiveMetadata.senderComment.
     */
    const { lnurlPayInfo, lnurlReceiveMetadata, description } = payment.details.inner
    return (
      lnurlPayInfo?.comment ??
      lnurlReceiveMetadata?.senderComment ??
      description ??
      undefined
    )
  }

  if (PaymentDetails.Spark.instanceOf(payment.details)) {
    return payment.details.inner.invoiceDetails?.description ?? undefined
  }

  if (PaymentDetails.Token.instanceOf(payment.details)) {
    return payment.details.inner.invoiceDetails?.description ?? undefined
  }

  return undefined
}

const extractLnAddress = (payment: Payment): string | undefined => {
  if (!payment.details || !PaymentDetails.Lightning.instanceOf(payment.details)) {
    return undefined
  }
  return payment.details.inner.lnurlPayInfo?.lnAddress ?? undefined
}

const extractTokenTicker = (payment: Payment): string | undefined => {
  if (!payment.details || !PaymentDetails.Token.instanceOf(payment.details)) {
    return undefined
  }
  return payment.details.inner.metadata.ticker
}

/** The conversion a payment in the wallet's history is a leg of, if any. */
export const conversionInfoOf = (payment: Payment) => {
  if (!payment.details) return undefined
  if (PaymentDetails.Spark.instanceOf(payment.details)) {
    return payment.details.inner.conversionInfo
  }
  if (PaymentDetails.Token.instanceOf(payment.details)) {
    return payment.details.inner.conversionInfo
  }
  return undefined
}

/** The conversion a payment is a leg of when it is a transfer of the user's own
 *  (`SelfTransfer`): which one, and in which state it stands. */
const ownConversionOf = (payment: Payment) => {
  const info = conversionInfoOf(payment)
  if (!info || !ConversionInfo.Amm.instanceOf(info)) return undefined
  const { purpose } = info.inner
  const isOwn =
    purpose !== undefined && ConversionPurpose.SelfTransfer.instanceOf(purpose)
  return isOwn ? info.inner : undefined
}

const ownConversionStatusOf = (payment: Payment): ConversionStatus | undefined =>
  ownConversionOf(payment)?.status

/**
 * Whether a payment is what a transfer of the user's own sent into a conversion that has
 * not settled yet. Up to 0.31 the SDK filed that leg under its conversion as soon as the
 * swap answered (`pre_link_conversion_children`); from 0.32 it lists it on its own until
 * the conversion settles in the background, or a day later as needing a refund.
 */
export const isPendingOwnConversionSend = (payment: Payment): boolean => {
  if (payment.paymentType !== SdkPaymentType.Send) return false
  const ownStatus = ownConversionStatusOf(payment)
  if (ownStatus === undefined) return false
  const status = payment.conversionDetails?.status ?? ownStatus
  return status === ConversionStatus.Pending
}

/**
 * Whether a payment is the completed delivery of a transfer of the user's own. Up to 0.31
 * the SDK kept every event about a conversion's legs from the app; from 0.32 it lets
 * through the events of this one (`is_reported_self_transfer`,
 * `token_conversion/middleware.rs`).
 */
export const isCompletedOwnConversionDelivery = (payment: Payment): boolean =>
  payment.paymentType === SdkPaymentType.Receive &&
  ownConversionStatusOf(payment) === ConversionStatus.Completed

export const hasConversion = (payment: Payment): boolean =>
  Boolean(payment.conversionDetails) || Boolean(conversionInfoOf(payment))

/**
 * A token payment for anything other than the configured USDB token (any token at all on
 * a network with none configured) has no wallet in this app; every surface (history,
 * balances, CSV export) drops it rather than guessing at units, with a deduped breadcrumb
 * so the gap is visible in crash reporting.
 */
export const isKnownPayment = (payment: Payment): boolean => {
  if (payment.method !== PaymentMethod.Token) return true
  if (!payment.details || !PaymentDetails.Token.instanceOf(payment.details)) return false
  const expectedIdentifier = sparkTokenIdentifier()
  const observedIdentifier = payment.details.inner.metadata.identifier
  if (observedIdentifier === expectedIdentifier) return true
  recordErrorOnce(
    `spark-unknown-token-payment:${observedIdentifier}`,
    new Error(
      `Unknown token payment dropped: id=${observedIdentifier} expected=${expectedIdentifier ?? "none"}`,
    ),
  )
  return false
}

/**
 * Which of a wallet's payments show in its history and its export. A transfer of the
 * user's own shows as one row: while it settles, the leg it sent, as pending; once what it
 * delivered is in the wallet, that delivery alone, as up to 0.31. Once the conversion
 * settles the SDK files the sent leg under its delivery (`link_self_transfer`), but it
 * labels the delivery first, and one that comes in before the provider settles the order
 * is labeled as it comes: both are listed until then, and the sent leg is left out.
 */
export const paymentsShownInHistory = (payments: ReadonlyArray<Payment>): Payment[] => {
  const isDelivery = (payment: Payment) =>
    payment.paymentType === SdkPaymentType.Receive &&
    payment.status !== PaymentStatus.Failed
  const deliveredConversionIds = new Set(
    payments.filter(isDelivery).map((payment) => ownConversionOf(payment)?.conversionId),
  )
  const isDeliveredAlready = (payment: Payment) => {
    const conversionId = ownConversionOf(payment)?.conversionId
    return conversionId !== undefined && deliveredConversionIds.has(conversionId)
  }
  return payments.filter(
    (payment) =>
      isKnownPayment(payment) &&
      !(isPendingOwnConversionSend(payment) && isDeliveredAlready(payment)),
  )
}

/** A transfer of the user's own is pending until its conversion settles, though the leg it
 *  sent says it completed: that leg went out to the provider as soon as it was sent. A leg
 *  that failed stays failed. */
export const transactionStatusOf = (payment: Payment): TransactionStatus => {
  const isSettling =
    isPendingOwnConversionSend(payment) && payment.status !== PaymentStatus.Failed
  return isSettling ? TransactionStatus.Pending : mapStatus(payment.status)
}

export const mapSelfCustodialTransaction = (payment: Payment): NormalizedTransaction => {
  const currency = mapCurrency(payment.details)
  const tokenDecimals = getTokenDecimals(payment.details)
  const rawAmount = Math.abs(toNumber(payment.amount))
  return {
    id: payment.id,
    amount: toWalletMoneyAmount(
      toDisplayAmount(rawAmount, currency, tokenDecimals),
      currency,
    ),
    direction: mapDirection(payment.paymentType),
    memo: extractMemo(payment),
    lnAddress: extractLnAddress(payment),
    tokenTicker: extractTokenTicker(payment),
    isConversion: hasConversion(payment),
    status: transactionStatusOf(payment),
    timestamp: toNumber(payment.timestamp),
    paymentType: mapPaymentMethod(payment.method, payment.details),
    fee: toWalletMoneyAmount(
      toDisplayAmount(Math.abs(toNumber(payment.fees)), currency, tokenDecimals),
      currency,
    ),
    sourceAccountType: AccountType.SelfCustodial,
  }
}

export const mapSelfCustodialTransactions = (
  payments: ReadonlyArray<Payment>,
): NormalizedTransaction[] => payments.map(mapSelfCustodialTransaction)
