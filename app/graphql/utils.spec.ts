import { CombinedGraphQLErrors, type ErrorLike } from '@apollo/client';
import type { GraphQlApplicationError } from '@app/graphql/generated';
import { getErrorMessages } from '@app/graphql/utils';
import { GraphQLError } from 'graphql';

import { graphQLErrors, networkFailure } from '../../__tests__/helpers/apollo-errors';

describe('getErrorMessages', () => {
  it('joins an array of GraphQL errors with a comma', () => {
    expect(getErrorMessages([new GraphQLError('first'), new GraphQLError('second')])).toBe(
      'first, second',
    );
  });

  it('joins the payload errors a mutation returns with a comma', () => {
    const errors = [
      { __typename: 'GraphQLApplicationError', message: 'Insufficient balance' },
      { __typename: 'GraphQLApplicationError', message: 'Limit exceeded' },
    ] as unknown as GraphQlApplicationError[];
    expect(getErrorMessages(errors)).toBe('Insufficient balance, Limit exceeded');
  });

  it('is an empty string for an empty array', () => {
    expect(getErrorMessages([])).toBe('');
  });

  it("joins the server's GraphQL errors with a newline and a space", () => {
    expect(getErrorMessages(graphQLErrors('first', 'second'))).toBe('first\n second');
  });

  it("falls back to the combined error's own message when it holds no errors", () => {
    const error = new CombinedGraphQLErrors({ errors: [] });
    expect(getErrorMessages(error)).toBe(error.message);
  });

  it('uses the message of a network failure', () => {
    expect(getErrorMessages(networkFailure())).toBe('Network request failed');
  });

  it('uses the message of any error-like object', () => {
    expect(getErrorMessages({ message: 'plain object' } as ErrorLike)).toBe('plain object');
  });

  it('falls back to a generic message when the message is not a string', () => {
    expect(getErrorMessages({ message: 42 } as unknown as ErrorLike)).toBe('Something went wrong');
  });

  it('falls back to a generic message for an object without a message', () => {
    expect(getErrorMessages({} as unknown as ErrorLike)).toBe('Something went wrong');
  });

  it('falls back to a generic message for a nullish error', () => {
    expect(getErrorMessages(null as unknown as ErrorLike)).toBe('Something went wrong');
  });

  it('falls back to a generic message for a non-object error', () => {
    expect(getErrorMessages('oops' as unknown as ErrorLike)).toBe('Something went wrong');
  });
});
