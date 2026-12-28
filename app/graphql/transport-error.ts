import { ApolloLink } from '@apollo/client';
import {
  CombinedGraphQLErrors,
  ServerError,
  ServerParseError,
  toErrorLike,
} from '@apollo/client/errors';
import type { GraphQLFormattedError } from 'graphql';
import { catchError, throwError } from 'rxjs';

/**
 * Reading Apollo's errors. Each predicate here decides whether an irreversible operation
 * gets replayed or handed over, so a missed match is a payment or a deletion sent twice.
 * They never use `instanceof`: a second copy of @apollo/client in the bundle would fail
 * it for a real error. Apollo's own `.is()` checks read a `Symbol.for` brand instead,
 * which holds across copies.
 */

const UNAUTHORIZED_STATUS = 401;
const BAD_REQUEST_STATUS = 400;
const PERSISTED_QUERY_NOT_FOUND = 'PersistedQueryNotFound';

/** The mark the network-failure link puts on every error the link chain emits. A
 *  `Symbol.for` key, so a second copy of this module reads the same mark. */
const NETWORK_FAILURE = Symbol.for('blink.apollo.networkFailure');

const propertyOf = (candidate: unknown, property: string): unknown =>
  candidate && typeof candidate === 'object' && property in candidate
    ? (candidate as Record<string, unknown>)[property]
    : undefined;

/** Marked errors that could not take the property (frozen or otherwise non-extensible).
 *  Apollo Client 3 counted those as network errors too. */
const markedWithoutProperty = new WeakSet<object>();

/** Marks an error as having come out of the link chain. */
export const markNetworkFailure = (error: unknown): void => {
  if (!error || typeof error !== 'object' || NETWORK_FAILURE in error) return;
  try {
    Object.defineProperty(error, NETWORK_FAILURE, { value: true });
  } catch {
    markedWithoutProperty.add(error);
  }
};

const isMarked = (error: object): boolean =>
  (error as Record<symbol, unknown>)[NETWORK_FAILURE] === true || markedWithoutProperty.has(error);

/**
 * Marks every error the link chain emits as a network failure. In Apollo Client 4 a
 * GraphQL error is a result, not an error on the link's observable, so this channel only
 * carries transport failures: a dropped connection, a ServerError (non-2xx), a
 * ServerParseError, or an error thrown by a link. Apollo Client 3 called that set
 * `networkError`; Apollo Client 4 hands the error over unwrapped, and errors thrown by the
 * app itself look the same, so the mark is what tells them apart. Put it first in the
 * chain, so it sees what every other link emits.
 */
export const createNetworkFailureLink = (): ApolloLink =>
  new ApolloLink((operation, forward) =>
    forward(operation).pipe(
      catchError((error: unknown) => {
        // Apollo Client 4 wraps a thrown value that is not an Error-like before handing it
        // over, and the wrapper would not carry the mark. Wrap it here the same way, so
        // the error the caller gets is the one marked. An Error-like passes through as is.
        const errorLike = toErrorLike(error);
        markNetworkFailure(errorLike);
        return throwError(() => errorLike);
      }),
    ),
  );

/**
 * Whether a failed operation never became a normal GraphQL response. Usually a dropped
 * connection, but this also covers a ServerError (non-2xx) or ServerParseError, so it errs
 * toward retryable rather than claiming the server never settled. It is the line between
 * offering a retry and handing over: a GraphQL error is the server having answered, and an
 * error the app threw itself is not a network failure either.
 */
export const isNetworkFailure = (err: unknown): boolean => {
  if (!err || typeof err !== 'object' || CombinedGraphQLErrors.is(err)) return false;
  return isMarked(err) || ServerError.is(err) || ServerParseError.is(err);
};

/** The transport's HTTP status, read off the error (a ServerError carries it, both where
 *  a link hands it to the RetryLink and where Apollo hands it to a caller). Numeric strings
 *  are coerced: a transport surfacing "401" is the same rejection, and returning it
 *  unparsed would fail every comparison below in silence. */
export const statusCodeOf = (err: unknown): number | undefined => {
  const status = propertyOf(err, 'statusCode');

  if (typeof status === 'number') return status;
  if (typeof status !== 'string') return undefined;

  const parsed = Number(status);
  return Number.isInteger(parsed) ? parsed : undefined;
};

/** Whether the transport rejected the token. A 401 that slipped into the network branch
 *  would earn a retry that can only 401 again. */
export const isUnauthorizedError = (err: unknown): boolean =>
  statusCodeOf(err) === UNAUTHORIZED_STATUS;

/** The GraphQL errors in a response body, if it is a GraphQL response at all. */
export const graphQLErrorsInBody = (bodyText: string): GraphQLFormattedError[] => {
  try {
    const body: unknown = JSON.parse(bodyText);
    return body && typeof body === 'object' && 'errors' in body && Array.isArray(body.errors)
      ? body.errors
      : [];
  } catch {
    return [];
  }
};

/**
 * Whether the GraphQL server refused the request itself, before running any of it: a 400
 * whose body lists GraphQL errors, as for a query that does not parse or names a field the
 * server does not have (an app newer than its backend). The same request can only be
 * refused again, and the connection is fine, so it earns neither a resend nor the network
 * error banner: the caller gets the error. A 400 with any other body may be a proxy
 * speaking, and stays a transport failure. A server asking for the full query of a hash it
 * has not seen is no refusal either.
 */
export const isRefusedRequest = (err: unknown): boolean => {
  if (statusCodeOf(err) !== BAD_REQUEST_STATUS) return false;
  const bodyText = propertyOf(err, 'bodyText');
  if (typeof bodyText !== 'string') return false;
  const errors = graphQLErrorsInBody(bodyText);
  return errors.length > 0 && errors.every(({ message }) => message !== PERSISTED_QUERY_NOT_FOUND);
};
