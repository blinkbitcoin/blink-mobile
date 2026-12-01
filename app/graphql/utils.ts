import { CombinedGraphQLErrors, type ErrorLike } from '@apollo/client';
import type { GraphQLError } from 'graphql';

import type { GraphQlApplicationError } from './generated';

type ErrorInput = readonly GraphQLError[] | readonly GraphQlApplicationError[] | ErrorLike;

/** One message for a set of GraphQL errors, the payload errors a mutation returns, or an
 *  Apollo error: the server's own messages when it answered with GraphQL errors, otherwise
 *  the error's message (a network failure). */
export const getErrorMessages = (error: ErrorInput): string => {
  if (Array.isArray(error)) {
    return error.map((err) => err.message).join(', ');
  }
  if (CombinedGraphQLErrors.is(error)) {
    if (error.errors.length > 0) {
      return error.errors.map(({ message }) => message).join('\n ');
    }
    return error.message;
  }
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return 'Something went wrong';
};
