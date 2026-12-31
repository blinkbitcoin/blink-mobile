import { ApolloError, gql } from '@apollo/client';
import {
  CardReplacementStatus,
  useCardOpenReplacementLazyQuery,
  useCardReplacementCancelMutation,
} from '@app/graphql/generated';
import { useCallback } from 'react';

import {
  firstErrorCode,
  forgetUnpaidReplacement,
  readKeptReplacementId,
} from './use-pay-replacement';

gql`
  query cardOpenReplacement {
    me {
      id
      defaultAccount {
        id
        ... on ConsumerAccount {
          cards {
            id
            openReplacement {
              id
              status
            }
          }
        }
      }
    }
  }
`;

gql`
  mutation cardReplacementCancel($input: CardReplacementCancelInput!) {
    cardReplacementCancel(input: $input) {
      id
      status
    }
  }
`;

export const CancelOpenReplacementOutcome = {
  /** The card has no open request now: the unpaid one was canceled, or none was left. */
  Cleared: 'cleared',
  /** The open request is paid, or its new card ordered: it can't be changed. */
  Kept: 'kept',
  /** The open request's fee is being charged right now. */
  InProgress: 'inProgress',
  /** The open request couldn't be read or canceled. */
  Failed: 'failed',
} as const;

export type CancelOpenReplacementOutcomeType =
  (typeof CancelOpenReplacementOutcome)[keyof typeof CancelOpenReplacementOutcome];

const ErrorCode = {
  ReplacementInProgress: 'REPLACEMENT_IN_PROGRESS',
  OperationNotPermitted: 'OPERATION_NOT_PERMITTED',
} as const;

/** What a refused cancel means, by blink-card's error code: a request being paid is in
 *  progress, and one paid or closed since it was read can't be changed. */
export const outcomeOfCancelErrorCode = (code: unknown): CancelOpenReplacementOutcomeType => {
  if (code === ErrorCode.ReplacementInProgress) return CancelOpenReplacementOutcome.InProgress;
  if (code === ErrorCode.OperationNotPermitted) return CancelOpenReplacementOutcome.Kept;
  return CancelOpenReplacementOutcome.Failed;
};

/**
 * Cancels the card's open replacement request while it isn't paid, so the member can ask
 * again with another reason, address or delivery. blink-card keeps one open request per
 * card and refuses other choices while it's open. It decides what can be canceled: one
 * whose fee is being charged is in progress, and one paid or closed is kept. Nothing is
 * charged for a canceled request, and canceling one already canceled returns it as it is.
 */
export const useCancelOpenReplacement = () => {
  /** Read fresh each time and kept out of the cache: the cached card would still point at
   *  a request canceled since. */
  const [readOpenReplacement, { loading: readLoading }] = useCardOpenReplacementLazyQuery({
    fetchPolicy: 'no-cache',
  });
  const [cancelMutation, { loading: cancelLoading }] = useCardReplacementCancelMutation();

  /** `isCurrent` says whether the visit that asked still stands: one left while the open
   *  request was read cancels nothing, since a newer visit may have asked for it. */
  const cancelOpenReplacement = useCallback(
    async (cardId: string, isCurrent: () => boolean): Promise<CancelOpenReplacementOutcomeType> => {
      /** Only what this cancel finds closed is forgotten: a request a newer visit keeps
       *  meanwhile, after the read went out, stays for its own payment to recover. */
      const keptAtStart = readKeptReplacementId(cardId);
      try {
        const { data, error } = await readOpenReplacement();
        if (error) return CancelOpenReplacementOutcome.Failed;

        const card = data?.me?.defaultAccount?.cards?.find(({ id }) => id === cardId);
        if (!card) return CancelOpenReplacementOutcome.Failed;

        const open = card.openReplacement;
        if (!open) {
          /** The request kept unpaid when this began is closed by now. */
          if (keptAtStart) forgetUnpaidReplacement(cardId, keptAtStart);
          return CancelOpenReplacementOutcome.Cleared;
        }

        if (!isCurrent()) return CancelOpenReplacementOutcome.Failed;

        const { data: canceledData, errors } = await cancelMutation({
          variables: { input: { replacementId: open.id } },
        });
        if (errors?.length) return outcomeOfCancelErrorCode(firstErrorCode(errors));

        const isCanceled =
          canceledData?.cardReplacementCancel.status === CardReplacementStatus.Canceled;
        if (!isCanceled) return CancelOpenReplacementOutcome.Failed;

        forgetUnpaidReplacement(cardId, open.id);
        return CancelOpenReplacementOutcome.Cleared;
      } catch (err) {
        const graphQLErrors = err instanceof ApolloError ? err.graphQLErrors : [];
        const isRefused = graphQLErrors.length > 0;
        if (isRefused) return outcomeOfCancelErrorCode(firstErrorCode(graphQLErrors));
        return CancelOpenReplacementOutcome.Failed;
      }
    },
    [readOpenReplacement, cancelMutation],
  );

  const loading = readLoading || cancelLoading;
  return { cancelOpenReplacement, loading };
};
