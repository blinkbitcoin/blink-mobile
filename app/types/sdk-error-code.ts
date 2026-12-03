/** The classified self-custodial error codes, kept in app/types so shared screens can
 *  tell one from a custodial GraphQL message without importing the namespace. */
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
  /** Not from the SDK: a send-all quoted again at the slide moved what arrives by the
   *  ruled margin since review, so nothing was sent and review quotes it again
   *  (blink-wip#2048 E4). */
  QuoteMoved: 'sc_quote_moved',
  /** Not from the SDK: a dollar send-all would spend other USDB than review showed, as
   *  the balance moved since, so nothing was sent and review quotes it again
   *  (blink-wip#2426). */
  BalanceMoved: 'sc_balance_moved',
  /** Not from the SDK: a dollar send converted its dollars and then did not pay, and the
   *  sats stay in the Bitcoin wallet (blink-wip#2426 R6). */
  ConvertedNotSent: 'sc_converted_not_sent',
  /** As `ConvertedNotSent`, with stable balance on: the SDK turns the sats back into
   *  dollars, less the conversion's cost. */
  ConvertedNotSentConvertingBack: 'sc_converted_not_sent_converting_back',
} as const;

export type SelfCustodialErrorCode =
  (typeof SelfCustodialErrorCode)[keyof typeof SelfCustodialErrorCode];

const ERROR_CODES: ReadonlySet<string> = new Set(Object.values(SelfCustodialErrorCode));

/** Lets shared screens tell a classified self-custodial code apart from a custodial GraphQL message. */
export const isSelfCustodialErrorCode = (
  value: string | undefined,
): value is SelfCustodialErrorCode => value !== undefined && ERROR_CODES.has(value);
