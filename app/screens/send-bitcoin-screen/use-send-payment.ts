import { gql } from '@apollo/client';
import { getDevScenario } from '@app/config/dev-scenario';
import {
  HomeAuthedDocument,
  PaymentSendResult,
  type Transaction,
  useIntraLedgerPaymentSendMutation,
  useIntraLedgerUsdPaymentSendMutation,
  useLnInvoicePaymentSendAllMutation,
  useLnInvoicePaymentSendMutation,
  useLnNoAmountInvoicePaymentSendMutation,
  useLnNoAmountUsdInvoicePaymentSendMutation,
  useOnChainPaymentSendAllMutation,
  useOnChainPaymentSendMutation,
  useOnChainUsdPaymentSendAsBtcDenominatedMutation,
  useOnChainUsdPaymentSendMutation,
} from '@app/graphql/generated';
import { getErrorMessages } from '@app/graphql/utils';
import { useSendAttemptGuard } from '@app/hooks/use-send-attempt-guard';
import { SelfCustodialErrorCode } from '@app/types/sdk-error-code';
import {
  type FoundPayment,
  type GuardedSend,
  SendAnswer,
  type SendAttemptGuard,
} from '@app/types/send-attempt';
import { reportError } from '@app/utils/error-logging';
import { useCallback, useMemo, useRef, useState } from 'react';
import Crypto from 'react-native-quick-crypto';

import type {
  IdempotencyKeyRef,
  PaymentSendExtraInfo,
  SendPaymentMutation,
} from './payment-details/index.types';
import { SendAllErrorCode } from './send-all-error';
import { type SendAttemptDraft, SendAttemptRefusal } from './send-attempt';

export type PaymentSendCompletedStatus = 'SUCCESS' | 'PENDING';

type SendPaymentOutcome = {
  status: PaymentSendResult | null | undefined;
  transaction?: Partial<Transaction> | null;
  errorsMessage?: string;
  extraInfo?: PaymentSendExtraInfo;
};

type UseSendPaymentResult = {
  loading: boolean;
  sendPayment: (() => Promise<SendPaymentOutcome>) | undefined | null;
  /**
   * A send attempt went out to the network, so money may already have moved: not one the
   * guard held back over an earlier attempt. Sticky for the life of the mount, short of
   * `forgetAttempt`: it stays true even after a failure,
   * because the caller uses it to stop validating against a balance the backend may
   * already have debited. It does NOT
   * mean "the send is spent" — whether another attempt is allowed is expressed by
   * sendPayment being defined.
   */
  hasAttemptedSend: boolean;
  /**
   * Clears `hasAttemptedSend` after a send the mutation itself says went nowhere: it was
   * refused before anything reached the network, so the balance and back behave as before
   * the slide. Only for that case; any other failure may have moved money. The key stays
   * on the payment's ref, since nothing went out under it.
   */
  forgetAttempt: () => void;
};

/**
 * Thrown when the platform CSPRNG cannot mint an idempotency key. Nothing is sent: there
 * is deliberately no fallback, because a predictable or absent key is exactly the
 * weakness this header exists to close.
 */
export const IDEMPOTENCY_KEY_UNAVAILABLE = 'idempotency-key-unavailable';

gql`
  mutation intraLedgerPaymentSend($input: IntraLedgerPaymentSendInput!) {
    intraLedgerPaymentSend(input: $input) {
      errors {
        message
      }
      status
      transaction {
        createdAt
      }
    }
  }

  mutation intraLedgerUsdPaymentSend($input: IntraLedgerUsdPaymentSendInput!) {
    intraLedgerUsdPaymentSend(input: $input) {
      errors {
        message
      }
      status
      transaction {
        createdAt
      }
    }
  }

  mutation lnNoAmountInvoicePaymentSend($input: LnNoAmountInvoicePaymentInput!) {
    lnNoAmountInvoicePaymentSend(input: $input) {
      errors {
        message
      }
      status
      transaction {
        createdAt
      }
    }
  }

  mutation lnInvoicePaymentSend($input: LnInvoicePaymentInput!) {
    lnInvoicePaymentSend(input: $input) {
      errors {
        message
      }
      status
      transaction {
        createdAt
        settlementVia {
          ... on SettlementViaLn {
            preImage
          }
          ... on SettlementViaIntraLedger {
            preImage
          }
        }
      }
    }
  }

  mutation lnInvoicePaymentSendAll($input: LnInvoicePaymentSendAllInput!) {
    lnInvoicePaymentSendAll(input: $input) {
      errors {
        message
        code
      }
      status
      transaction {
        createdAt
        settlementVia {
          ... on SettlementViaLn {
            preImage
          }
          ... on SettlementViaIntraLedger {
            preImage
          }
        }
      }
    }
  }

  mutation lnNoAmountUsdInvoicePaymentSend($input: LnNoAmountUsdInvoicePaymentInput!) {
    lnNoAmountUsdInvoicePaymentSend(input: $input) {
      errors {
        message
      }
      status
      transaction {
        createdAt
      }
    }
  }

  mutation onChainPaymentSend($input: OnChainPaymentSendInput!) {
    onChainPaymentSend(input: $input) {
      transaction {
        createdAt
        settlementVia {
          ... on SettlementViaOnChain {
            arrivalInMempoolEstimatedAt
          }
        }
      }
      errors {
        message
      }
      status
    }
  }

  mutation onChainPaymentSendAll($input: OnChainPaymentSendAllInput!) {
    onChainPaymentSendAll(input: $input) {
      errors {
        message
      }
      status
      transaction {
        createdAt
      }
    }
  }

  mutation onChainUsdPaymentSend($input: OnChainUsdPaymentSendInput!) {
    onChainUsdPaymentSend(input: $input) {
      errors {
        message
      }
      status
      transaction {
        createdAt
      }
    }
  }

  mutation onChainUsdPaymentSendAsBtcDenominated(
    $input: OnChainUsdPaymentSendAsBtcDenominatedInput!
  ) {
    onChainUsdPaymentSendAsBtcDenominated(input: $input) {
      errors {
        message
      }
      status
      transaction {
        createdAt
      }
    }
  }
`;

/**
 * Stamps the payment's idempotency key on a mutation. Applied to every mutate function at
 * the single point where they are handed to the payment detail, rather than inside each
 * of the eleven call sites in the factories, so a mutation added later cannot ship
 * without replay protection. The key deliberately overrides any context a factory might
 * supply: this hook owns the header.
 */
const withIdempotencyKey = <TMutate extends (options: never) => unknown>(
  mutate: TMutate,
  idempotencyKey: string,
): TMutate => {
  // Generic over the mutate function itself: Apollo Client 4 types its options as required
  // whenever the mutation has required variables, so the wrapper keeps that signature.
  const call = mutate as unknown as (options: object) => ReturnType<TMutate>;
  return ((options?: object) =>
    call({
      ...(options ?? {}),
      context: { headers: { 'X-Idempotency-Key': idempotencyKey } },
    })) as unknown as TMutate;
};

type SendResult = Awaited<ReturnType<SendPaymentMutation>>;

/** What a custodial send's own answer says of its money: a payment that went out or is
 *  on its way, one the backend refused, or no answer it gave. */
const answerOfSend = ({ status }: SendResult): SendAnswer => {
  switch (status) {
    case PaymentSendResult.Success:
    case PaymentSendResult.Pending:
      return SendAnswer.WentOut;
    case PaymentSendResult.Failure:
    case PaymentSendResult.AlreadyPaid:
      return SendAnswer.DidNotGoOut;
    default:
      return SendAnswer.Unknown;
  }
};

const NOT_STARTED: GuardedSend<never> = { kind: 'notStarted' };

/**
 * Sends through the guard when the payment says what finds it. A detail that names
 * nothing to find it by (a self-custodial send, which guards itself) sends as it is; one
 * that can't name it this time is not sent, since its outcome could never be looked for.
 */
const sendGuarded = async ({
  guardSend,
  draftAttempt,
  idempotencyKey,
  dispatch,
}: {
  guardSend: SendAttemptGuard;
  draftAttempt: (() => SendAttemptDraft | undefined) | undefined;
  idempotencyKey: string;
  dispatch: () => Promise<SendResult>;
}): Promise<GuardedSend<SendResult>> => {
  if (!draftAttempt) return { kind: 'sent', result: await dispatch() };
  const draft = draftAttempt();
  if (!draft) return NOT_STARTED;
  return guardSend({
    attempt: { ...draft, idempotencyKey },
    send: dispatch,
    answerOf: answerOfSend,
  });
};

const statusOf = ({ status }: FoundPayment): PaymentSendResult => {
  const hasSettled = status === 'SUCCESS';
  return hasSettled ? PaymentSendResult.Success : PaymentSendResult.Pending;
};

const refused = (
  code: SendAttemptRefusal,
  extraInfo?: PaymentSendExtraInfo,
): SendPaymentOutcome => ({
  status: PaymentSendResult.Failure,
  errorsMessage: code,
  extraInfo,
});

/** A guarded send as review reads it: its own answer, the earlier payment of the same
 *  send found in its place, or a failure that says why nothing went out. */
const outcomeOf = (guarded: GuardedSend<SendResult>): SendPaymentOutcome => {
  switch (guarded.kind) {
    case 'sent': {
      const { status, errors, extraInfo, transaction } = guarded.result;
      const errorsMessage = errors ? getErrorMessages(errors) : undefined;
      return { status, errorsMessage, extraInfo, transaction };
    }
    case 'foundThisSend':
      return {
        status: statusOf(guarded.payment),
        transaction: { createdAt: guarded.payment.createdAt },
      };
    case 'foundEarlierPayment':
      return refused(SendAttemptRefusal.EarlierPaymentFound, {
        earlierPaymentId: guarded.payment.transactionId,
      });
    case 'mayStillLand':
      return refused(SendAttemptRefusal.MayStillLand);
    case 'historyUnreadable':
      return refused(SendAttemptRefusal.HistoryUnreadable, { checkHistory: true });
    case 'notStarted':
      return refused(SendAttemptRefusal.NotStarted);
  }
};

export const useSendPayment = (
  sendPaymentMutation?: SendPaymentMutation | null,
  idempotencyKeyRef?: IdempotencyKeyRef,
  /** Reads the send on review for the guard, as it goes out. */
  draftAttempt?: () => SendAttemptDraft | undefined,
): UseSendPaymentResult => {
  const guardSend = useSendAttemptGuard();
  const options = {
    refetchQueries: [HomeAuthedDocument],
  };

  const [intraLedgerPaymentSend, { loading: intraLedgerPaymentSendLoading }] =
    useIntraLedgerPaymentSendMutation(options);

  const [intraLedgerUsdPaymentSend, { loading: intraLedgerUsdPaymentSendLoading }] =
    useIntraLedgerUsdPaymentSendMutation(options);

  const [lnInvoicePaymentSend, { loading: lnInvoicePaymentSendLoading }] =
    useLnInvoicePaymentSendMutation(options);

  const [lnInvoicePaymentSendAll, { loading: lnInvoicePaymentSendAllLoading }] =
    useLnInvoicePaymentSendAllMutation(options);

  const [lnNoAmountInvoicePaymentSend, { loading: lnNoAmountInvoicePaymentSendLoading }] =
    useLnNoAmountInvoicePaymentSendMutation(options);

  const [lnNoAmountUsdInvoicePaymentSend, { loading: lnNoAmountUsdInvoicePaymentSendLoading }] =
    useLnNoAmountUsdInvoicePaymentSendMutation(options);

  const [onChainPaymentSend, { loading: onChainPaymentSendLoading }] =
    useOnChainPaymentSendMutation(options);

  const [onChainPaymentSendAll, { loading: onChainPaymentSendAllLoading }] =
    useOnChainPaymentSendAllMutation(options);

  const [onChainUsdPaymentSend, { loading: onChainUsdPaymentSendLoading }] =
    useOnChainUsdPaymentSendMutation(options);

  const [
    onChainUsdPaymentSendAsBtcDenominated,
    { loading: onChainUsdPaymentSendAsBtcDenominatedLoading },
  ] = useOnChainUsdPaymentSendAsBtcDenominatedMutation(options);

  // Sticky: money may have moved, so the caller must stop trusting its balance snapshot.
  const [hasAttemptedSend, setHasAttemptedSend] = useState(false);
  const devUnknownAttemptedRef = useRef(false);
  /**
   * Whether a further attempt is barred. Kept apart from hasAttemptedSend because the two
   * answer different questions: a send that failed or threw must be retryable (same key,
   * so the backend refuses a true duplicate), while the balance check must stay off for
   * the rest of the mount regardless.
   */
  const [sendLocked, setSendLocked] = useState(false);
  // Tracks loading for mutations that bypass Apollo (e.g. self-custodial SDK calls)
  // so the UI still gets a loading signal while the mutation is in-flight.
  const [localLoading, setLocalLoading] = useState(false);

  const loading =
    localLoading ||
    intraLedgerPaymentSendLoading ||
    intraLedgerUsdPaymentSendLoading ||
    lnInvoicePaymentSendLoading ||
    lnInvoicePaymentSendAllLoading ||
    lnNoAmountInvoicePaymentSendLoading ||
    lnNoAmountUsdInvoicePaymentSendLoading ||
    onChainPaymentSendLoading ||
    onChainPaymentSendAllLoading ||
    onChainUsdPaymentSendLoading ||
    onChainUsdPaymentSendAsBtcDenominatedLoading;

  const sendPayment = useMemo(() => {
    return sendPaymentMutation && !sendLocked
      ? async () => {
          setSendLocked(true);
          setLocalLoading(true);

          /**
           * Minted here rather than during render for two reasons. It is the first
           * synchronous native (Nitro JSI) call on the custodial send path, and a throw
           * during render is uncatchable — it reaches the app-wide ErrorBoundary and
           * unmounts the whole tree. And the key belongs to the payment intent, which
           * outlives this screen's mount: it is stored on the ref carried by the payment
           * detail, so backing out of the confirmation screen and re-entering retries
           * under the original key and the backend can refuse the duplicate.
           */
          let idempotencyKey: string;
          try {
            idempotencyKey = idempotencyKeyRef?.current ?? Crypto.randomUUID();
          } catch (err) {
            reportError('use-send-payment:idempotency-key', err);
            setSendLocked(false);
            setLocalLoading(false);
            throw new Error(IDEMPOTENCY_KEY_UNAVAILABLE);
          }
          if (idempotencyKeyRef) {
            idempotencyKeyRef.current = idempotencyKey;
          }

          const dispatch = () => {
            // Set only once the mutation is about to fire: before this point nothing has
            // reached the network, so neither a CSPRNG failure nor a send the guard held
            // back may suppress the balance check for the rest of the mount.
            setHasAttemptedSend(true);
            return sendPaymentMutation({
              intraLedgerPaymentSend: withIdempotencyKey(intraLedgerPaymentSend, idempotencyKey),
              intraLedgerUsdPaymentSend: withIdempotencyKey(
                intraLedgerUsdPaymentSend,
                idempotencyKey,
              ),
              lnInvoicePaymentSend: withIdempotencyKey(lnInvoicePaymentSend, idempotencyKey),
              lnInvoicePaymentSendAll: withIdempotencyKey(lnInvoicePaymentSendAll, idempotencyKey),
              lnNoAmountInvoicePaymentSend: withIdempotencyKey(
                lnNoAmountInvoicePaymentSend,
                idempotencyKey,
              ),
              lnNoAmountUsdInvoicePaymentSend: withIdempotencyKey(
                lnNoAmountUsdInvoicePaymentSend,
                idempotencyKey,
              ),
              onChainPaymentSend: withIdempotencyKey(onChainPaymentSend, idempotencyKey),
              onChainPaymentSendAll: withIdempotencyKey(onChainPaymentSendAll, idempotencyKey),
              onChainUsdPaymentSend: withIdempotencyKey(onChainUsdPaymentSend, idempotencyKey),
              onChainUsdPaymentSendAsBtcDenominated: withIdempotencyKey(
                onChainUsdPaymentSendAsBtcDenominated,
                idempotencyKey,
              ),
            });
          };

          try {
            if (__DEV__) {
              const scenario = getDevScenario();
              if (scenario === 'send:outcome:already-paid') {
                return { status: PaymentSendResult.AlreadyPaid };
              }
              if (scenario === 'send:outcome:fail') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SelfCustodialErrorCode.NetworkError,
                };
              }
              if (scenario === 'send:outcome:insufficient-funds') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SelfCustodialErrorCode.InsufficientFunds,
                };
              }
              if (scenario === 'send:outcome:unknown') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SelfCustodialErrorCode.OutcomeUnknown,
                  extraInfo: { checkHistory: true, sendAnyway: () => {} },
                };
              }
              if (scenario === 'send:outcome:earlier-found') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SendAttemptRefusal.EarlierPaymentFound,
                  extraInfo: { earlierPaymentId: 'tx-earlier-1' },
                };
              }
              if (scenario === 'send:outcome:requote-balance') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SendAllErrorCode.RequoteRequired,
                };
              }
              if (scenario === 'send:outcome:requote-fee') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SendAllErrorCode.InvalidFee,
                };
              }
              if (scenario === 'send:outcome:send-all-disabled') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SendAllErrorCode.Disabled,
                };
              }
              if (scenario === 'send:outcome:payee-cap') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SendAllErrorCode.InvoiceAmountTooLow,
                };
              }
              if (scenario === 'send:outcome:too-small') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SendAllErrorCode.InsufficientBalance,
                };
              }
              if (scenario === 'send:outcome:quote-moved') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SelfCustodialErrorCode.QuoteMoved,
                };
              }
              if (scenario === 'send:outcome:converted-not-sent') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SelfCustodialErrorCode.ConvertedNotSent,
                };
              }
              if (scenario === 'send:outcome:converted-reverting') {
                setSendLocked(false);
                return {
                  status: PaymentSendResult.Failure,
                  errorsMessage: SelfCustodialErrorCode.ConvertedNotSentConvertingBack,
                };
              }
              if (scenario === 'send:outcome:success-note') {
                return {
                  status: PaymentSendResult.Success,
                  transaction: {
                    id: 'fixture-tx-note',
                    memo: 'Thanks, order 42',
                  } as Partial<Transaction>,
                };
              }
              if (scenario === 'send:outcome:success') {
                return {
                  status: PaymentSendResult.Success,
                  transaction: {
                    createdAt: Math.floor(Date.now() / 1000),
                  } as Partial<Transaction>,
                };
              }
              if (scenario === 'send:outcome:queued') {
                return {
                  status: PaymentSendResult.Pending,
                  extraInfo: {
                    arrivalAtMempoolEstimate: Math.floor(Date.now() / 1000) + 600,
                  },
                };
              }
              if (scenario === 'send:payment-status-pending') {
                return { status: PaymentSendResult.Pending };
              }
              if (scenario === 'send:payment-pending') {
                return await new Promise<SendPaymentOutcome>(() => {});
              }
              if (scenario === 'send:outcome:unknown-then-sent') {
                if (!devUnknownAttemptedRef.current) {
                  devUnknownAttemptedRef.current = true;
                  setSendLocked(false);
                  return {
                    status: PaymentSendResult.Failure,
                    errorsMessage: SelfCustodialErrorCode.OutcomeUnknown,
                    extraInfo: { checkHistory: true, sendAnyway: () => {} },
                  };
                }
                return { status: PaymentSendResult.Success };
              }
            }
            const outcome = outcomeOf(
              await sendGuarded({ guardSend, draftAttempt, idempotencyKey, dispatch }),
            );
            if (outcome.status === PaymentSendResult.Failure) {
              setSendLocked(false);
            }
            return outcome;
          } catch (err) {
            // A throw is precisely the ambiguous case — the request may have landed. Let
            // the user attempt again under the same key, so a true duplicate comes back
            // as a 409 the screen can resolve, instead of dead-ending on a live payment.
            setSendLocked(false);
            throw err;
          } finally {
            setLocalLoading(false);
          }
        }
      : undefined;
  }, [
    sendLocked,
    idempotencyKeyRef,
    sendPaymentMutation,
    guardSend,
    draftAttempt,
    intraLedgerPaymentSend,
    intraLedgerUsdPaymentSend,
    lnInvoicePaymentSend,
    lnInvoicePaymentSendAll,
    lnNoAmountInvoicePaymentSend,
    lnNoAmountUsdInvoicePaymentSend,
    onChainPaymentSend,
    onChainPaymentSendAll,
    onChainUsdPaymentSend,
    onChainUsdPaymentSendAsBtcDenominated,
  ]);

  const forgetAttempt = useCallback(() => setHasAttemptedSend(false), []);

  return {
    hasAttemptedSend,
    forgetAttempt,
    loading,
    sendPayment,
  };
};
