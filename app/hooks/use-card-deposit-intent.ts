import { CombinedGraphQLErrors, type DefaultContext, gql } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import {
  CardCollateralDepositIntentDocument,
  type CardCollateralDepositIntentQuery,
  type CardCollateralDepositIntentQueryVariables,
  CardCollateralDepositIntentStatus,
  type CardCollateralDepositMethod,
  useCardCollateralDepositIntentCreateMutation,
  useCardCollateralDepositIntentQuery,
} from '@app/graphql/generated';
import { requestSignalContext } from '@app/graphql/request-signal-link';
import type { GraphQLFormattedError } from 'graphql';
import { useCallback, useEffect } from 'react';

gql`
  mutation cardCollateralDepositIntentCreate(
    $input: CardCollateralDepositIntentCreateInput!
  ) {
    cardCollateralDepositIntentCreate(input: $input) {
      intentId
      method
      destination
      expiresAt
    }
  }

  query cardCollateralDepositIntent($intentId: ID!) {
    cardCollateralDepositIntent(intentId: $intentId) {
      id
      status
      creditedSats
      lateCredits {
        status
      }
    }
  }
`;

export type CardDepositIntentError = {
  /** blink-card's code, such as RATE_LIMIT_EXCEEDED; none for a request that failed on
   *  the way. */
  code?: string;
  message: string;
  /** How long blink-card asks to wait before the next create, with RATE_LIMIT_EXCEEDED. */
  retryAfterSeconds?: number;
};

export type CardDepositIntent = {
  intentId: string;
  method: CardCollateralDepositMethod;
  /** The invoice to pay for a Lightning deposit, the address for an onchain one. */
  destination: string;
  expiresAt: string;
};

export type CardDepositIntentResult =
  | { intent: CardDepositIntent; error?: undefined }
  | { intent?: undefined; error: CardDepositIntentError };

const STATUS_POLL_INTERVAL_MS = 5000;

const FINAL_STATUSES: ReadonlySet<CardCollateralDepositIntentStatus> = new Set([
  CardCollateralDepositIntentStatus.Consumed,
  CardCollateralDepositIntentStatus.Expired,
  CardCollateralDepositIntentStatus.Failed,
]);

const errorOfGraphql = ({ message, extensions }: GraphQLFormattedError): CardDepositIntentError => {
  const code = typeof extensions?.code === 'string' ? extensions.code : undefined;
  const retryAfter = extensions?.retryAfterSeconds;
  const retryAfterSeconds = typeof retryAfter === 'number' ? retryAfter : undefined;
  return { code, message, retryAfterSeconds };
};

const errorOf = (err: unknown): CardDepositIntentError => {
  const graphqlError = CombinedGraphQLErrors.is(err) ? err.errors[0] : undefined;
  if (graphqlError) return errorOfGraphql(graphqlError);
  const message = err instanceof Error ? err.message : String(err);
  return { message };
};

/** Asks blink-card where to send a deposit into the Card Balance. It never throws: a
 *  refusal comes back as the error, with blink-card's code for the caller to act on. */
export const useCardDepositIntentCreate = () => {
  const [createIntent, { loading }] = useCardCollateralDepositIntentCreateMutation();

  const create = useCallback(
    async (
      amountSats: number,
      method: CardCollateralDepositMethod,
      /** The caller's request context, such as a deadline's signal. */
      context?: DefaultContext,
    ): Promise<CardDepositIntentResult> => {
      try {
        const { data, error } = await createIntent({
          variables: { input: { amountSats, method } },
          context,
        });
        if (error) return { error: errorOf(error) };
        const created = data?.cardCollateralDepositIntentCreate;
        if (!created) return { error: { message: 'No deposit intent was created' } };
        return {
          intent: {
            intentId: created.intentId,
            method: created.method,
            destination: created.destination,
            expiresAt: created.expiresAt,
          },
        };
      } catch (err) {
        return { error: errorOf(err) };
      }
    },
    [createIntent],
  );

  return { create, loading };
};

/** One read of a deposit's status: the deposit it is about, where it stands, and the
 *  sats blink-card credited. */
export type CardDepositIntentRead = {
  intentId: string;
  status: CardCollateralDepositIntentStatus;
  creditedSats?: number | null;
};

/** Follows a deposit until it is credited, expires or fails. An intent blink-card
 *  doesn't know yet reads as unknown and is asked again. `read` asks once more now,
 *  such as when the deposit's own time runs out, and answers with that read. */
export const useCardDepositIntentStatus = (intentId: string | undefined) => {
  const isFollowed = intentId !== undefined;
  const client = useApolloClient();
  const { data, startPolling, stopPolling } = useCardCollateralDepositIntentQuery({
    variables: { intentId: intentId ?? '' },
    skip: !isFollowed,
    fetchPolicy: 'network-only',
  });

  const intent = data?.cardCollateralDepositIntent;
  const status = intent?.status;
  const isFinal = status !== undefined && FINAL_STATUSES.has(status);
  const isWaiting = isFollowed && !isFinal;

  useEffect(() => {
    if (!isWaiting) return undefined;
    startPolling(STATUS_POLL_INTERVAL_MS);
    return () => stopPolling();
  }, [isWaiting, startPolling, stopPolling]);

  /** A read of its own, sent now: it never joins a regular look already out, which may
   *  have gone out before a moment the caller needs it to be read after. `signal`, when
   *  given, gives the request up. */
  const read = useCallback(
    async (signal?: AbortSignal): Promise<CardDepositIntentRead | undefined> => {
      if (!intentId) return undefined;
      try {
        const { data: fresh } = await client.query<
          CardCollateralDepositIntentQuery,
          CardCollateralDepositIntentQueryVariables
        >({
          query: CardCollateralDepositIntentDocument,
          variables: { intentId },
          fetchPolicy: 'network-only',
          context: {
            queryDeduplication: false,
            ...(signal ? requestSignalContext(signal) : {}),
          },
        });
        const freshIntent = fresh?.cardCollateralDepositIntent;
        if (!freshIntent) return undefined;
        return {
          intentId: freshIntent.id,
          status: freshIntent.status,
          creditedSats: freshIntent.creditedSats,
        };
      } catch {
        return undefined;
      }
    },
    [intentId, client],
  );

  return {
    status,
    creditedSats: intent?.creditedSats,
    isFinal,
    readIntentId: intent?.id,
    read,
  };
};
