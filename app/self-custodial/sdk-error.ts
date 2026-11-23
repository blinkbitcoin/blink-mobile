import { SdkError, SdkError_Tags as SdkErrorTags } from '@breeztech/breez-sdk-spark-react-native';

export const SelfCustodialErrorCode = {
  InsufficientFunds: 'sc_insufficient_funds',
  BelowMinimum: 'sc_below_minimum',
  NetworkError: 'sc_network_error',
  InvalidInput: 'sc_invalid_input',
  Generic: 'sc_generic',
  /** Not from the SDK: a send threw after dispatch and nothing can tell whether it paid,
   *  so the app refuses to send it again until the sender has checked their history. */
  OutcomeUnknown: 'sc_outcome_unknown',
  /** Not from the SDK: an earlier attempt to the destination turned out to have paid,
   *  for another amount, so nothing was sent this time and the sender is shown it. */
  EarlierPaymentFound: 'sc_earlier_payment_found',
} as const;

export type SelfCustodialErrorCode =
  (typeof SelfCustodialErrorCode)[keyof typeof SelfCustodialErrorCode];

const ERROR_CODES: ReadonlySet<string> = new Set(Object.values(SelfCustodialErrorCode));

/** Lets shared screens tell a classified self-custodial code apart from a custodial GraphQL message. */
export const isSelfCustodialErrorCode = (
  value: string | undefined,
): value is SelfCustodialErrorCode => value !== undefined && ERROR_CODES.has(value);

const TAG_TO_CODE: Record<SdkErrorTags, SelfCustodialErrorCode> = {
  [SdkErrorTags.InsufficientFunds]: SelfCustodialErrorCode.InsufficientFunds,
  [SdkErrorTags.MaxDepositClaimFeeExceeded]: SelfCustodialErrorCode.InsufficientFunds,
  [SdkErrorTags.NetworkError]: SelfCustodialErrorCode.NetworkError,
  [SdkErrorTags.ChainServiceError]: SelfCustodialErrorCode.NetworkError,
  [SdkErrorTags.InvalidInput]: SelfCustodialErrorCode.InvalidInput,
  [SdkErrorTags.InvalidUuid]: SelfCustodialErrorCode.InvalidInput,
  [SdkErrorTags.LnurlError]: SelfCustodialErrorCode.InvalidInput,
  [SdkErrorTags.MissingUtxo]: SelfCustodialErrorCode.InvalidInput,
  [SdkErrorTags.StorageError]: SelfCustodialErrorCode.Generic,
  [SdkErrorTags.Signer]: SelfCustodialErrorCode.Generic,
  [SdkErrorTags.SparkError]: SelfCustodialErrorCode.Generic,
  /** Optimization / unilateral-exit state conflicts (0.22): flows the app never starts,
   *  so no user-facing refinement exists for them. */
  [SdkErrorTags.OptimizationAlreadyRunning]: SelfCustodialErrorCode.Generic,
  [SdkErrorTags.OptimizationCancelled]: SelfCustodialErrorCode.Generic,
  /** A claim the sync loop is already running on the same deposit (0.26). It settles on
   *  its own, so there is nothing for the user to change. */
  [SdkErrorTags.DepositClaimInProgress]: SelfCustodialErrorCode.Generic,
  /** A refund replacing one still in the mempool must outbid it (0.26): the fee rate is
   *  what the user picked, so it reads as their input. */
  [SdkErrorTags.RefundReplacementFeeTooLow]: SelfCustodialErrorCode.InvalidInput,
  /** Cross-chain sends and receives (0.26, 0.27): flows the app never starts. */
  [SdkErrorTags.CrossChainAmountOutOfRange]: SelfCustodialErrorCode.Generic,
  [SdkErrorTags.CrossChainRouteUnavailable]: SelfCustodialErrorCode.Generic,
  [SdkErrorTags.CrossChainDisabled]: SelfCustodialErrorCode.Generic,
  /** Token allowances (0.27): a flow the app never starts. */
  [SdkErrorTags.TokenAllowance]: SelfCustodialErrorCode.Generic,
  /** A deposit whose claim fee would leave it at or under the dust limit (0.27). */
  [SdkErrorTags.DepositTooSmall]: SelfCustodialErrorCode.BelowMinimum,
  /** Raised when the CPFP funding of a unilateral exit cannot cover its on-chain fees.
   *  InsufficientFunds would read as an empty wallet, which is a different problem from
   *  a fee reserve the user never chose. */
  [SdkErrorTags.InsufficientCpfpFunds]: SelfCustodialErrorCode.Generic,
  [SdkErrorTags.Generic]: SelfCustodialErrorCode.Generic,
};

const INNER_REFINEMENT_TAGS: ReadonlySet<SdkErrorTags> = new Set([
  SdkErrorTags.SparkError,
  SdkErrorTags.Generic,
  SdkErrorTags.InvalidInput,
  SdkErrorTags.InsufficientFunds,
]);

const INNER_HINTS: [string, SelfCustodialErrorCode][] = [
  ['minimum', SelfCustodialErrorCode.BelowMinimum],
  ['insufficient', SelfCustodialErrorCode.InsufficientFunds],
  ['timeout', SelfCustodialErrorCode.NetworkError],
  ['network', SelfCustodialErrorCode.NetworkError],
];

const readStringInner = (err: unknown): string | undefined => {
  if (typeof err !== 'object' || err === null || !('inner' in err)) return undefined;
  const inner = (err as { inner: unknown }).inner;
  if (Array.isArray(inner) && typeof inner[0] === 'string') return inner[0];
  return undefined;
};

export const classifySdkError = (err: unknown): SelfCustodialErrorCode => {
  if (!SdkError.instanceOf(err)) return SelfCustodialErrorCode.Generic;
  if (INNER_REFINEMENT_TAGS.has(err.tag)) {
    const inner = readStringInner(err)?.toLowerCase();
    if (inner) {
      for (const [hint, code] of INNER_HINTS) {
        if (inner.includes(hint)) return code;
      }
    }
  }
  return TAG_TO_CODE[err.tag];
};

export const getSdkErrorReason = (err: unknown): string | undefined => {
  if (!SdkError.instanceOf(err) || err.tag !== SdkErrorTags.LnurlError) return undefined;
  return readStringInner(err);
};
