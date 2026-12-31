import { CombinedGraphQLErrors, gql } from '@apollo/client';
import {
  CardDeliveryOption,
  CardReplacementReason,
  type ShippingAddressInput,
  useCardReplaceMutation,
} from '@app/graphql/generated';
import { getErrorMessages } from '@app/graphql/utils';
import { useIsMounted } from '@app/hooks/use-is-mounted';
import { useI18nContext } from '@app/i18n/i18n-react';
import { toastShow } from '@app/utils/toast';
import type { GraphQLFormattedError } from 'graphql';
import { useCallback } from 'react';

import { Issue, type IssueType } from '../steps/types';
import {
  CancelOpenReplacementOutcome,
  useCancelOpenReplacement,
} from './use-cancel-open-replacement';

gql`
  mutation cardReplace($input: CardReplaceInput!) {
    cardReplace(input: $input) {
      id
    }
  }
`;

const REPLACEMENT_ALREADY_REQUESTED = 'REPLACEMENT_ALREADY_REQUESTED';

const REPLACEMENT_REASONS: Record<IssueType, CardReplacementReason> = {
  [Issue.Lost]: CardReplacementReason.Lost,
  [Issue.Stolen]: CardReplacementReason.Stolen,
  [Issue.Damaged]: CardReplacementReason.Damaged,
};

export const ReplaceCardOutcome = {
  Requested: 'requested',
  AlreadyRequested: 'alreadyRequested',
  /** blink-card answered and refused the request, so it didn't go. */
  Failed: 'failed',
  /** Whether a request stands isn't known, as when the network lost the answer, or an
   *  open one couldn't be canceled: one may. */
  Unknown: 'unknown',
} as const;

/** A kept request carries its id, which the payment needs. */
export type ReplaceCardResult =
  | { outcome: typeof ReplaceCardOutcome.Requested; replacementId: string }
  | {
      outcome:
        | typeof ReplaceCardOutcome.AlreadyRequested
        | typeof ReplaceCardOutcome.Failed
        | typeof ReplaceCardOutcome.Unknown;
    };

const FAILED: ReplaceCardResult = { outcome: ReplaceCardOutcome.Failed };
const UNKNOWN: ReplaceCardResult = { outcome: ReplaceCardOutcome.Unknown };
const ALREADY_REQUESTED: ReplaceCardResult = {
  outcome: ReplaceCardOutcome.AlreadyRequested,
};

export type ReplaceCardRequest = {
  cardId: string;
  issue: IssueType;
  /** None for a virtual card, which has nothing to ship. */
  shippingAddress?: ShippingAddressInput;
};

/** The GraphQL errors of a refusal; none for a request that failed on the way. */
const graphQLErrorsOf = (error: unknown): readonly GraphQLFormattedError[] =>
  CombinedGraphQLErrors.is(error) ? error.errors : [];

const hasAlreadyRequestedCode = (errors: readonly GraphQLFormattedError[]): boolean =>
  errors.some(({ extensions }) => extensions?.code === REPLACEMENT_ALREADY_REQUESTED);

/** Only blink-card's own refusal says the request didn't go; one lost on the way may
 *  have reached it. */
const outcomeOfFailure = (error: unknown): ReplaceCardResult =>
  CombinedGraphQLErrors.is(error) ? FAILED : UNKNOWN;

/**
 * Asks blink-card to replace the card with the reason, the address and the delivery the
 * member chose. Courier is the one delivery the flow offers and blink-card takes, and a
 * virtual card goes with neither address nor delivery. A card has one open request:
 * sending the same one again gets it back, and a different one while it is open is
 * refused as already requested. One the member left unpaid is then canceled and the new
 * one asked for, once; one paid or being paid stays.
 */
export const useReplaceCard = () => {
  const [cardReplaceMutation, { loading: replaceLoading }] = useCardReplaceMutation();
  const { cancelOpenReplacement, loading: cancelLoading } = useCancelOpenReplacement();
  const isMounted = useIsMounted();
  const { LL } = useI18nContext();

  const refuseAsAlreadyRequested = useCallback(() => {
    toastShow({ message: LL.CardFlow.ReplaceCard.errors.alreadyRequested(), LL });
    return ALREADY_REQUESTED;
  }, [LL]);

  /** One cardReplace, with its refusals told; already requested is left to the caller. */
  const sendReplace = useCallback(
    async ({ cardId, issue, shippingAddress }: ReplaceCardRequest): Promise<ReplaceCardResult> => {
      const shipment = shippingAddress
        ? { shippingAddress, deliveryOption: CardDeliveryOption.Courier }
        : {};

      try {
        const { data, error } = await cardReplaceMutation({
          variables: {
            input: { cardId, reason: REPLACEMENT_REASONS[issue], ...shipment },
          },
        });

        if (hasAlreadyRequestedCode(graphQLErrorsOf(error))) return ALREADY_REQUESTED;

        if (error) {
          toastShow({ message: getErrorMessages(error), LL });
          return outcomeOfFailure(error);
        }

        /** An answer without the request says nothing of whether it went. */
        if (!data?.cardReplace) {
          toastShow({ message: LL.CardFlow.ReplaceCard.errors.replaceFailed(), LL });
          return UNKNOWN;
        }

        return {
          outcome: ReplaceCardOutcome.Requested,
          replacementId: data.cardReplace.id,
        };
      } catch (err) {
        if (hasAlreadyRequestedCode(graphQLErrorsOf(err))) return ALREADY_REQUESTED;

        if (err instanceof Error) {
          toastShow({ message: err.message, LL });
        }
        return outcomeOfFailure(err);
      }
    },
    [cardReplaceMutation, LL],
  );

  /** `isCurrent` says whether the visit that asked still stands: a screen or a
   *  confirmation left meanwhile cancels nothing and asks for nothing more, since the
   *  open request may be one a newer visit asked for. */
  const replaceCard = useCallback(
    async (
      request: ReplaceCardRequest,
      isCurrent: () => boolean = () => true,
    ): Promise<ReplaceCardResult> => {
      const isVisitCurrent = () => isMounted() && isCurrent();
      const result = await sendReplace(request);
      const isAlreadyRequested = result.outcome === ReplaceCardOutcome.AlreadyRequested;
      if (!isAlreadyRequested) return result;

      if (!isVisitCurrent()) return ALREADY_REQUESTED;

      const errorsLL = LL.CardFlow.ReplaceCard.errors;
      const cleared = await cancelOpenReplacement(request.cardId, isVisitCurrent);
      /** A visit left meanwhile is told nothing: the open request stays as it is. */
      if (!isVisitCurrent()) return ALREADY_REQUESTED;
      switch (cleared) {
        case CancelOpenReplacementOutcome.Cleared: {
          /** Asked once more only: a request opened again meanwhile stays. */
          const retried = await sendReplace(request);
          const isStillRequested = retried.outcome === ReplaceCardOutcome.AlreadyRequested;
          if (isStillRequested) return refuseAsAlreadyRequested();
          return retried;
        }
        case CancelOpenReplacementOutcome.Kept:
          return refuseAsAlreadyRequested();
        case CancelOpenReplacementOutcome.InProgress:
          toastShow({ message: errorsLL.paymentInProgress(), LL });
          return ALREADY_REQUESTED;
        /** The open request may still stand, so its lock stays with it. */
        case CancelOpenReplacementOutcome.Failed:
          toastShow({ message: errorsLL.replaceFailed(), LL });
          return UNKNOWN;
      }
    },
    [sendReplace, isMounted, cancelOpenReplacement, refuseAsAlreadyRequested, LL],
  );

  const loading = replaceLoading || cancelLoading;
  return { replaceCard, loading };
};
