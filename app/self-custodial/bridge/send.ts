import { getDevScenario } from '@app/config/dev-scenario';
import { WalletCurrency } from '@app/graphql/generated';
import { centsToTokenBaseUnits } from '@app/utils/amounts';
import { toNumber } from '@app/utils/helper';
import {
  type BreezSdkInterface,
  type ConversionEstimate,
  type ConversionOptions,
  FeePolicy,
  LnurlPayRequest,
  type LnurlPayRequestDetails,
  type LnurlPayResponse,
  SendPaymentMethod_Tags as MethodTag,
  type OnchainConfirmationSpeed,
  PaymentRequest,
  PrepareLnurlPayRequest,
  type PrepareLnurlPayResponse,
  PrepareSendPaymentRequest,
  type PrepareSendPaymentResponse,
  SdkError,
  type SendOnchainSpeedFeeQuote,
  SendPaymentOptions,
  SendPaymentRequest,
} from '@breeztech/breez-sdk-spark-react-native';

import { requireSparkTokenIdentifier, SparkToken } from '../config';

const speedFeeTotal = (quote: SendOnchainSpeedFeeQuote): number =>
  toNumber(quote.userFeeSat) + toNumber(quote.l1BroadcastFeeSat);

export type OnchainFeeTiers = {
  fast: number;
  medium: number;
  slow: number;
};

export const extractOnchainFees = (
  prepared: PrepareSendPaymentResponse,
): OnchainFeeTiers | null => {
  /* istanbul ignore next -- __DEV__ E2E scenario hook */
  if (__DEV__) {
    const scenario = getDevScenario();
    if (
      scenario?.startsWith('send:onchain-fee:') ||
      scenario?.startsWith('send:outcome:') ||
      scenario?.startsWith('send:payment-') ||
      scenario === 'send:fee-max' ||
      scenario === 'send:fee-error' ||
      scenario === 'send:fee-insufficient' ||
      scenario === 'send:fee-confirm-pending' ||
      scenario === 'send:conversion-min-unknown'
    ) {
      const fee = scenario.startsWith('send:onchain-fee:')
        ? Number(scenario.slice('send:onchain-fee:'.length)) || 500
        : 10;
      return { fast: fee, medium: fee, slow: fee };
    }
  }
  if (prepared.paymentMethod?.tag !== MethodTag.BitcoinAddress) return null;

  const quote = prepared.paymentMethod.inner.feeQuote;
  return {
    fast: speedFeeTotal(quote.speedFast),
    medium: speedFeeTotal(quote.speedMedium),
    slow: speedFeeTotal(quote.speedSlow),
  };
};

/**
 * When the provider's quote a sats-funded on-chain send was prepared on expires, in Unix
 * seconds. None for an estimate, which the SDK always replaces at send, nor for a send a
 * conversion funds, which it prices after converting.
 */
export const onchainQuoteExpiresAt = (prepared: PrepareSendPaymentResponse): number | undefined => {
  if (prepared.paymentMethod?.tag !== MethodTag.BitcoinAddress) return undefined;
  if (prepared.conversionEstimate) return undefined;
  const { feeQuote } = prepared.paymentMethod.inner;
  if (feeQuote.isEstimate) return undefined;
  return toNumber(feeQuote.expiresAt);
};

/**
 * The fee in sats a prepared Lightning or Spark send quotes. SDK 0.27.1 quotes a Spark
 * transfer at 0, but it is read anyway so a send-all keeps to a later SDK that charges
 * one. A token transfer's fee is in the token's units, not sats, so it is left out.
 */
export const extractLightningFee = (prepared: PrepareSendPaymentResponse): number | null => {
  const method = prepared.paymentMethod;
  if (method?.tag === MethodTag.SparkAddress || method?.tag === MethodTag.SparkInvoice) {
    return method.inner.tokenIdentifier ? null : toNumber(method.inner.fee);
  }
  if (method?.tag !== MethodTag.Bolt11Invoice) return null;
  const { sparkTransferFeeSats, lightningFeeSats } = method.inner;
  if (sparkTransferFeeSats !== undefined) return toNumber(sparkTransferFeeSats);
  if (lightningFeeSats !== undefined) return toNumber(lightningFeeSats);
  return null;
};

/** What a dispatched send can be found by in the wallet's history. */
export type SendIdentity = { paymentHash?: string; sparkInvoice?: string };

/**
 * What a prepared send can be found by in the wallet's history once dispatched: the
 * invoice's payment hash for Lightning, the invoice itself for a Spark invoice. A send to
 * a bare Spark or bitcoin address carries nothing no other payment shares.
 */
export const identifyPreparedSend = (
  prepared: PrepareSendPaymentResponse,
): SendIdentity | undefined => {
  const method = prepared.paymentMethod;
  if (!method) return undefined;
  if (method.tag === MethodTag.Bolt11Invoice) {
    return { paymentHash: method.inner.invoiceDetails.paymentHash };
  }
  if (method.tag === MethodTag.SparkInvoice) {
    return { sparkInvoice: method.inner.sparkInvoiceDetails.invoice };
  }
  return undefined;
};

export type PrepareSendOptions = {
  paymentRequest: string;
  amount: bigint | undefined;
  tokenIdentifier?: string;
  conversionOptions?: ConversionOptions;
  /** `FeesIncluded` takes the fee out of `amount`: a send-all passes the balance. */
  feePolicy?: FeePolicy;
};

export const prepareSend = (
  sdk: BreezSdkInterface,
  options: PrepareSendOptions,
): Promise<PrepareSendPaymentResponse> => {
  /* istanbul ignore next -- __DEV__ E2E scenario hook */
  if (__DEV__) {
    const scenario = getDevScenario();
    if (scenario === 'send:fee-pending') {
      return new Promise(() => {});
    }
    if (scenario === 'send:fee-network-error') {
      return Promise.reject(new SdkError.NetworkError('Network error'));
    }
    if (scenario === 'send:fee-other-error') {
      return Promise.reject(new Error('Fee estimation failed'));
    }
    if (
      scenario?.startsWith('send:onchain-fee:') ||
      scenario?.startsWith('send:outcome:') ||
      scenario?.startsWith('send:payment-') ||
      scenario === 'send:fee-max' ||
      scenario === 'send:fee-error' ||
      scenario === 'send:fee-insufficient' ||
      scenario === 'send:fee-confirm-pending' ||
      scenario === 'send:conversion-min-unknown'
    ) {
      const fee = BigInt(
        scenario.startsWith('send:onchain-fee:')
          ? Number(scenario.slice('send:onchain-fee:'.length)) || 500
          : 10,
      );
      const speedQuote = { userFeeSat: fee, l1BroadcastFeeSat: BigInt(0) };
      return Promise.resolve({
        paymentMethod: {
          tag: MethodTag.BitcoinAddress,
          inner: {
            address: { address: options.paymentRequest },
            feeQuote: {
              speedFast: speedQuote,
              speedMedium: speedQuote,
              speedSlow: speedQuote,
              isEstimate: false,
              expiresAt: BigInt(Math.floor(Date.now() / 1000) + 300),
            },
          },
        },
        amount: options.amount ?? BigInt(1000),
        feePolicy: options.feePolicy ?? FeePolicy.FeesExcluded,
      } as unknown as PrepareSendPaymentResponse);
    }
  }
  return sdk.prepareSendPayment(
    PrepareSendPaymentRequest.create({
      /** Input is the parse-me variant of the 0.22 PaymentRequest enum; the CrossChain
       *  variant is deliberately unused (cross-chain sends stay disabled). */
      paymentRequest: new PaymentRequest.Input({ input: options.paymentRequest }),
      amount: options.amount,
      tokenIdentifier: options.tokenIdentifier,
      conversionOptions: options.conversionOptions,
      feePolicy: options.feePolicy,
    }),
  );
};

/**
 * Convert a wallet-native amount into the unit the Spark SDK expects for send
 * operations: sats for BTC, USDB base units for USD.
 */
export const toSdkSendAmount = (
  amount: number,
  currency: WalletCurrency,
  tokenDecimals: number = SparkToken.DefaultDecimals,
): bigint =>
  currency === WalletCurrency.Usd
    ? BigInt(centsToTokenBaseUnits(amount, tokenDecimals))
    : BigInt(amount);

/**
 * Resolve the token identifier to pass on send based on the sending wallet
 * currency. Returns the configured USDB token identifier for USD wallets and
 * `undefined` (i.e. native BTC) otherwise.
 */
export const resolveSendTokenIdentifier = (currency: WalletCurrency): string | undefined =>
  currency === WalletCurrency.Usd ? requireSparkTokenIdentifier() : undefined;

/** What a prepared send or LNURL pay says about the token legs it will move. */
export type PreparedTokenLegs = {
  tokenIdentifier?: string;
  conversionEstimate?: ConversionEstimate;
};

/**
 * Whether a prepared send moves a token on any leg: a USDB transfer, or a conversion in
 * or out of USDB on the way. The SDK has no idempotency hook for token transfers and
 * rejects a key on such a payment as invalid input before anything is sent.
 *
 * Read from the prepared payment, never from what was asked for: with stable balance
 * active and too few sats, the SDK adds a conversion to a plain bitcoin send on its own.
 */
export const hasTokenLeg = (prepared: PreparedTokenLegs): boolean =>
  prepared.tokenIdentifier !== undefined || prepared.conversionEstimate !== undefined;

export type ExecuteSendOptions = {
  confirmationSpeed?: OnchainConfirmationSpeed;
  /** Makes a retry of the same send come back as the payment already made instead of a
   *  second one. Dropped on a token leg, where the SDK refuses it. */
  idempotencyKey?: string;
};

export const executeSend = (
  sdk: BreezSdkInterface,
  prepareResponse: Awaited<ReturnType<typeof prepareSend>>,
  { confirmationSpeed, idempotencyKey }: ExecuteSendOptions = {},
) => {
  /* istanbul ignore next -- __DEV__ E2E scenario hook */
  if (__DEV__ && getDevScenario() === 'send:payment-pending') {
    return new Promise<Awaited<ReturnType<BreezSdkInterface['sendPayment']>>>(() => {});
  }
  return sdk.sendPayment(
    SendPaymentRequest.create({
      prepareResponse,
      options: buildSendOptions(prepareResponse, confirmationSpeed),
      idempotencyKey: hasTokenLeg(prepareResponse) ? undefined : idempotencyKey,
    }),
  );
};

const buildSendOptions = (
  prepared: PrepareSendPaymentResponse,
  confirmationSpeed: OnchainConfirmationSpeed | undefined,
): SendPaymentOptions | undefined => {
  const method = prepared.paymentMethod;
  if (!method) return undefined;
  if (method.tag === MethodTag.BitcoinAddress && confirmationSpeed !== undefined) {
    return new SendPaymentOptions.BitcoinAddress({ confirmationSpeed });
  }
  if (method.tag === MethodTag.Bolt11Invoice) {
    return new SendPaymentOptions.Bolt11Invoice({
      preferSpark: method.inner.sparkTransferFeeSats !== undefined,
      completionTimeoutSecs: undefined,
    });
  }
  return undefined;
};

export type PrepareLnurlOptions = {
  amount: bigint;
  payRequest: LnurlPayRequestDetails;
  comment?: string;
  tokenIdentifier?: string;
  conversionOptions?: ConversionOptions;
  feePolicy?: FeePolicy;
};

export const prepareLnurl = (sdk: BreezSdkInterface, options: PrepareLnurlOptions) => {
  /* istanbul ignore next -- __DEV__ E2E scenario hook */
  if (
    __DEV__ &&
    (getDevScenario()?.startsWith('sc:fund') ||
      getDevScenario()?.startsWith('sc:both') ||
      getDevScenario()?.startsWith('send:outcome:') ||
      getDevScenario()?.startsWith('send:payment-') ||
      getDevScenario() === 'send:lnurl:comment')
  ) {
    return Promise.resolve({
      amountSats: options.amount,
      feeSats: BigInt(1),
      comment: options.comment,
      payRequest: options.payRequest,
      feePolicy: options.feePolicy ?? FeePolicy.FeesExcluded,
    } as unknown as PrepareLnurlPayResponse);
  }
  return sdk.prepareLnurlPay(
    PrepareLnurlPayRequest.create({
      amount: options.amount,
      payRequest: options.payRequest,
      comment: options.comment,
      tokenIdentifier: options.tokenIdentifier,
      conversionOptions: options.conversionOptions,
      feePolicy: options.feePolicy,
    }),
  );
};

export const extractLnurlFee = (prepared: PrepareLnurlPayResponse): number =>
  toNumber(prepared.feeSats);

/**
 * The SDK reports the fee policy it applied, which may differ from the one asked for
 * (blink-wip#2048 SR3). A send-all that came back with the fee on top would show the
 * balance less the fee while spending the balance plus it, so its quote and its send
 * stop here, before anything goes out.
 */
export const assertFeePolicyApplied = (
  requested: FeePolicy | undefined,
  prepared: { feePolicy: FeePolicy },
) => {
  if (requested === FeePolicy.FeesIncluded && prepared.feePolicy !== FeePolicy.FeesIncluded) {
    throw new Error('The SDK did not take the fee out of the amount');
  }
};

/** The key is dropped on a token leg, as `executeSend` drops it, for the same reason. */
export const executeLnurl = (
  sdk: BreezSdkInterface,
  prepareResponse: PrepareLnurlPayResponse,
  idempotencyKey?: string,
): Promise<LnurlPayResponse> => {
  /* istanbul ignore next -- __DEV__ E2E scenario hook */
  if (
    __DEV__ &&
    (getDevScenario()?.startsWith('sc:fund') ||
      getDevScenario()?.startsWith('sc:both') ||
      getDevScenario()?.startsWith('send:outcome:') ||
      getDevScenario()?.startsWith('send:payment-') ||
      getDevScenario() === 'send:lnurl:comment')
  ) {
    const isPending = getDevScenario() === 'send:payment-status-pending';
    return Promise.resolve({
      payment: {
        id: `sc-dev-lnurl-${Date.now()}`,
        paymentType: 0,
        status: isPending ? 1 : 0,
        amount: prepareResponse.amountSats ?? BigInt(1000),
        fees: prepareResponse.feeSats ?? BigInt(1),
        timestamp: BigInt(Math.floor(Date.now() / 1000)),
      },
    } as unknown as LnurlPayResponse);
  }
  return sdk.lnurlPay(
    LnurlPayRequest.create({
      prepareResponse,
      idempotencyKey: hasTokenLeg(prepareResponse) ? undefined : idempotencyKey,
    }),
  );
};
