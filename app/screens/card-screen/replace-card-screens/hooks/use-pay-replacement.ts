import { CombinedGraphQLErrors, gql } from '@apollo/client';
import {
  CardCollateralBalanceDocument,
  CardDocument,
  CardReplacementStatus,
  useCardReplacementDispatchMutation,
} from '@app/graphql/generated';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import { toastShow } from '@app/utils/toast';
import type { GraphQLFormattedError } from 'graphql';
import { useCallback } from 'react';

gql`
  mutation cardReplacementDispatch($input: CardReplacementDispatchInput!) {
    cardReplacementDispatch(input: $input) {
      id
      status
    }
  }
`;

/** What blink-card charges for a replacement, shipping included. It's fixed in
 *  blink-card, and the payment sends only the request, so the app shows and checks the
 *  same amount rather than one a setting could change. */
export const REPLACEMENT_FEE_USD = 100;

export const PayReplacementOutcome = {
  /** Paid, with the new card ordered or on its way to being ordered. */
  Paid: 'paid',
  /** Rain refused the new card and the fee went back: the request is over. */
  Refunded: 'refunded',
  /** The Card Balance doesn't cover the fee; the request waits to be paid. */
  ShortOfBalance: 'shortOfBalance',
  /** blink-card has no such request open: it's unknown, or was canceled since. The next
   *  try asks for a new one. */
  NotFound: 'notFound',
  /** Not finished now, or not known to be: it may have been charged already. The request
   *  waits, and paying it again carries on without charging twice. */
  NotPaid: 'notPaid',
} as const;

export type PayReplacementOutcomeType =
  (typeof PayReplacementOutcome)[keyof typeof PayReplacementOutcome];

const ErrorCode = {
  InsufficientCardBalance: 'INSUFFICIENT_CARD_BALANCE',
  ReplacementNotFound: 'REPLACEMENT_NOT_FOUND',
  ServiceUnavailable: 'SERVICE_UNAVAILABLE',
  ReplacementInProgress: 'REPLACEMENT_IN_PROGRESS',
  CardBlocked: 'CARD_BLOCKED',
} as const;

const PAID_STATUSES: readonly CardReplacementStatus[] = [
  CardReplacementStatus.Completed,
  CardReplacementStatus.NewCardOrdered,
  CardReplacementStatus.Processing,
];

/** Answered statuses whose replacement isn't on its way: the member tries again. */
const UNFINISHED_OUTCOMES: readonly PayReplacementOutcomeType[] = [
  PayReplacementOutcome.NotPaid,
  PayReplacementOutcome.NotFound,
];

/** What a dispatch that answered means for the request. One left as requested wasn't
 *  paid, and blink-card does nothing for one canceled, here or on another device. */
export const outcomeOfStatus = (status: CardReplacementStatus): PayReplacementOutcomeType => {
  if (PAID_STATUSES.includes(status)) return PayReplacementOutcome.Paid;
  if (status === CardReplacementStatus.Refunded) return PayReplacementOutcome.Refunded;
  if (status === CardReplacementStatus.Canceled) return PayReplacementOutcome.NotFound;
  return PayReplacementOutcome.NotPaid;
};

/** What a refused dispatch means for the request, by blink-card's error code. */
export const outcomeOfErrorCode = (code: unknown): PayReplacementOutcomeType => {
  if (code === ErrorCode.InsufficientCardBalance) return PayReplacementOutcome.ShortOfBalance;
  if (code === ErrorCode.ReplacementNotFound) return PayReplacementOutcome.NotFound;
  return PayReplacementOutcome.NotPaid;
};

/** What the member reads for a refused dispatch. The short balance is shown on the
 *  step itself, with a way to add funds. */
const messageOfErrorCode = (code: unknown, LL: TranslationFunctions): string | undefined => {
  const errorsLL = LL.CardFlow.ReplaceCard.errors;
  switch (code) {
    case ErrorCode.InsufficientCardBalance:
      return undefined;
    case ErrorCode.ServiceUnavailable:
      return errorsLL.paymentUnavailable();
    case ErrorCode.ReplacementInProgress:
      return errorsLL.paymentInProgress();
    case ErrorCode.CardBlocked:
      return errorsLL.paymentCardBlocked();
    default:
      return errorsLL.paymentFailed();
  }
};

export const firstErrorCode = (errors: readonly GraphQLFormattedError[]): unknown =>
  errors.find(({ extensions }) => extensions?.code !== undefined)?.extensions?.code;

type UnpaidReplacement = { requestKey: string; replacementId: string };

/** Each card's request kept but not paid yet, for this app session. A payment that
 *  didn't go through is tried again on the same request, so a lost answer to a payment
 *  that landed reads it back instead of asking for another one. Kept only for the same
 *  choices: other ones go to blink-card, which refuses them while this one is open. */
const unpaidReplacements = new Map<string, UnpaidReplacement>();

export const keepUnpaidReplacement = (
  cardId: string,
  requestKey: string,
  replacementId: string,
) => {
  unpaidReplacements.set(cardId, { requestKey, replacementId });
};

export const readUnpaidReplacement = (cardId: string, requestKey: string): string | undefined => {
  const kept = unpaidReplacements.get(cardId);
  const isSameRequest = kept?.requestKey === requestKey;
  return isSameRequest ? kept?.replacementId : undefined;
};

/** The card's kept request, whatever choices it was kept for. */
export const readKeptReplacementId = (cardId: string): string | undefined =>
  unpaidReplacements.get(cardId)?.replacementId;

/** Forgets the card's kept request, or only the named one: a request kept since, by a
 *  newer attempt, stays. */
export const forgetUnpaidReplacement = (cardId: string, replacementId?: string) => {
  const kept = unpaidReplacements.get(cardId);
  const isAnotherRequest = replacementId !== undefined && kept?.replacementId !== replacementId;
  if (isAnotherRequest) return;
  unpaidReplacements.delete(cardId);
};

/**
 * Pays a kept replacement request from the Card Balance and sends it to Rain. blink-card
 * never charges or orders twice for one request, so a payment that didn't finish, or
 * whose answer was lost, is paid again on the same request.
 */
export const usePayReplacement = () => {
  const [dispatchMutation, { loading }] = useCardReplacementDispatchMutation();
  const { LL } = useI18nContext();

  const payReplacement = useCallback(
    async (replacementId: string): Promise<PayReplacementOutcomeType> => {
      const refuse = (code: unknown) => {
        const message = messageOfErrorCode(code, LL);
        if (message) toastShow({ message, LL });
        return outcomeOfErrorCode(code);
      };

      try {
        /** The fee leaves the Card Balance, and the old card may be canceled and the new
         *  one ordered. Apollo reads them again once the answer lands, even when this
         *  screen is gone by then. */
        const { data, error } = await dispatchMutation({
          variables: { input: { replacementId } },
          refetchQueries: [CardDocument, CardCollateralBalanceDocument],
        });
        if (error) throw error;

        const status = data?.cardReplacementDispatch.status;
        if (!status) return refuse(undefined);

        const outcome = outcomeOfStatus(status);
        const errorsLL = LL.CardFlow.ReplaceCard.errors;
        const isRefunded = outcome === PayReplacementOutcome.Refunded;
        const isNotFinished = UNFINISHED_OUTCOMES.includes(outcome);
        if (isRefunded) toastShow({ message: errorsLL.paymentRefunded(), LL });
        if (isNotFinished) toastShow({ message: errorsLL.paymentFailed(), LL });
        return outcome;
      } catch (err) {
        /** GraphQL errors are blink-card's answer: the payment was refused, not lost. */
        const graphQLErrors = CombinedGraphQLErrors.is(err) ? err.errors : [];
        const isRefused = graphQLErrors.length > 0;
        if (isRefused) return refuse(firstErrorCode(graphQLErrors));

        toastShow({ message: LL.CardFlow.ReplaceCard.errors.paymentUnconfirmed(), LL });
        return PayReplacementOutcome.NotPaid;
      }
    },
    [dispatchMutation, LL],
  );

  return { payReplacement, loading };
};
