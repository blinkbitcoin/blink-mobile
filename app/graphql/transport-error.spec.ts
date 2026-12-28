import { ApolloClient, ApolloLink, gql, InMemoryCache } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError, ServerParseError } from '@apollo/client/errors';
import {
  createNetworkFailureLink,
  graphQLErrorsInBody,
  isNetworkFailure,
  isRefusedRequest,
  isUnauthorizedError,
  markNetworkFailure,
  statusCodeOf,
} from '@app/graphql/transport-error';
import { lastValueFrom, of, throwError } from 'rxjs';

/** A real ServerError, as Apollo's HttpLink raises for a non-2xx response. */
const serverError = (statusCode: number) =>
  new ServerError(`Response not successful: Received status code ${statusCode}`, {
    response: new Response('{}', { status: statusCode }),
    bodyText: '{}',
  });

/** A non-2xx response with the given body, as HttpLink raises it. */
const serverErrorWith = (statusCode: number, bodyText: string) =>
  new ServerError(`Response not successful: Received status code ${statusCode}`, {
    response: new Response(bodyText, { status: statusCode }),
    bodyText,
  });

/** What the open-source backend's router answers a query naming a field it does not have. */
const UNKNOWN_FIELD = JSON.stringify({
  errors: [
    {
      message: "cannot query field 'welcomeProfile' on type 'ConsumerAccount'",
      extensions: { type: 'ConsumerAccount', field: 'welcomeProfile', code: 'INVALID_FIELD' },
    },
  ],
});

/** The server answering with a GraphQL error: a result, not a transport failure. */
const graphQLError = () => new CombinedGraphQLErrors({ errors: [{ message: 'Not Authorized' }] });

describe('isNetworkFailure', () => {
  it('matches an error the link chain marked', () => {
    const error = new TypeError('Network request failed');
    markNetworkFailure(error);
    expect(isNetworkFailure(error)).toBe(true);
  });

  it('matches a ServerError and a ServerParseError even unmarked', () => {
    expect(isNetworkFailure(serverError(500))).toBe(true);
    expect(
      isNetworkFailure(
        new ServerParseError(new SyntaxError('Unexpected token'), {
          response: new Response('<html>', { status: 200 }),
          bodyText: '<html>',
        }),
      ),
    ).toBe(true);
  });

  /** A GraphQL error is the server having answered, which is the line between offering a
   *  retry and handing over. */
  it('is false for an error the server answered with, even if marked', () => {
    const error = graphQLError();
    markNetworkFailure(error);
    expect(isNetworkFailure(error)).toBe(false);
  });

  /** Apollo Client 4 hands transport errors over unwrapped, so without the mark an error
   *  the app threw would look like one. */
  it('is false for an error the app threw itself', () => {
    expect(isNetworkFailure(new Error('Not Authorized'))).toBe(false);
    expect(isNetworkFailure(new TypeError('cannot read properties of undefined'))).toBe(false);
  });

  it('is false for non-objects', () => {
    expect(isNetworkFailure(undefined)).toBe(false);
    expect(isNetworkFailure('Network request failed')).toBe(false);
  });

  it('ignores what cannot carry a mark', () => {
    expect(() => markNetworkFailure(undefined)).not.toThrow();
    expect(() => markNetworkFailure('Network request failed')).not.toThrow();
  });

  /** An error can pass the link twice (a retry, a re-thrown error); the mark is set once. */
  it('leaves an already marked error marked', () => {
    const error = new TypeError('Network request failed');
    markNetworkFailure(error);
    expect(() => markNetworkFailure(error)).not.toThrow();
    expect(isNetworkFailure(error)).toBe(true);
  });

  /** Apollo Client 3 counted any error out of the link chain as a networkError, frozen
   *  or not. */
  it('marks a frozen error too', () => {
    const frozen = Object.freeze(new Error('frozen'));
    expect(() => markNetworkFailure(frozen)).not.toThrow();
    expect(isNetworkFailure(frozen)).toBe(true);
  });
});

describe('createNetworkFailureLink', () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.empty(),
  });
  const query = gql`
    query probe {
      __typename
    }
  `;

  it('marks what the rest of the chain fails with, and passes it on unchanged', async () => {
    const failure = new TypeError('Network request failed');
    const link = ApolloLink.from([
      createNetworkFailureLink(),
      new ApolloLink(() => throwError(() => failure)),
    ]);

    await expect(lastValueFrom(ApolloLink.execute(link, { query }, { client }))).rejects.toBe(
      failure,
    );
    expect(isNetworkFailure(failure)).toBe(true);
  });

  /** A field the cache cannot answer, so the client goes to the link. */
  const remoteQuery = gql`
    query remoteProbe {
      globals {
        network
      }
    }
  `;

  /** What a caller sees: Apollo Client 4 must hand over the error the link marked, not a
   *  copy or a wrapper. */
  it('reaches a caller of the client still marked', async () => {
    const failure = new TypeError('Network request failed');
    const marked = new ApolloClient({
      cache: new InMemoryCache(),
      link: ApolloLink.from([
        createNetworkFailureLink(),
        new ApolloLink(() => throwError(() => failure)),
      ]),
    });

    const error = await marked.query({ query: remoteQuery }).catch((caught: unknown) => caught);
    expect(error).toBe(failure);
    expect(isNetworkFailure(error)).toBe(true);
  });

  /** Apollo Client 4 wraps a thrown non-Error before handing it over; Apollo Client 3 still
   *  called it a networkError. */
  it('marks a link failing with something that is not an Error', async () => {
    const marked = new ApolloClient({
      cache: new InMemoryCache(),
      link: ApolloLink.from([
        createNetworkFailureLink(),
        new ApolloLink(() => throwError(() => 'socket closed')),
      ]),
    });

    const error = await marked.query({ query: remoteQuery }).catch((caught: unknown) => caught);
    expect(error).toEqual(expect.objectContaining({ message: 'socket closed' }));
    expect(isNetworkFailure(error)).toBe(true);
  });

  it('leaves a GraphQL error answered by the server unmarked', async () => {
    const answered = new ApolloClient({
      cache: new InMemoryCache(),
      link: ApolloLink.from([
        createNetworkFailureLink(),
        new ApolloLink(() => of({ errors: [{ message: 'Not Authorized' }] })),
      ]),
    });

    const error = await answered.query({ query: remoteQuery }).catch((caught: unknown) => caught);
    expect(CombinedGraphQLErrors.is(error)).toBe(true);
    expect(isNetworkFailure(error)).toBe(false);
  });
});

describe('statusCodeOf', () => {
  it('reads the status off a ServerError', () => {
    expect(statusCodeOf(serverError(409))).toBe(409);
  });

  it('has nothing to report for an error that carries no status', () => {
    expect(statusCodeOf(new Error('Network request failed'))).toBeUndefined();
    expect(statusCodeOf(graphQLError())).toBeUndefined();
    expect(statusCodeOf(null)).toBeUndefined();
  });

  /** A transport that surfaces the status as a string is the same rejection; returning it
   *  unparsed would fail every comparison in silence. */
  it('coerces a status the transport surfaced as a string', () => {
    expect(statusCodeOf(Object.assign(new Error('Unauthorized'), { statusCode: '401' }))).toBe(401);
  });

  it('has nothing to report for a status that is not a number at all', () => {
    expect(
      statusCodeOf(Object.assign(new Error('Odd'), { statusCode: 'not-a-status' })),
    ).toBeUndefined();
    expect(
      statusCodeOf(Object.assign(new Error('Odd'), { statusCode: { code: 401 } })),
    ).toBeUndefined();
  });
});

describe('isUnauthorizedError', () => {
  it('matches a ServerError with status 401', () => {
    expect(isUnauthorizedError(serverError(401))).toBe(true);
  });

  /** A second @apollo/client copy in the bundle fails an instance check, so nothing here
   *  may depend on one: a ServerError-shaped object with a 401 still counts. */
  it("matches a 401 on an error that is not this copy's ServerError", () => {
    expect(
      isUnauthorizedError(Object.assign(new Error('Response not successful'), { statusCode: 401 })),
    ).toBe(true);
  });

  it('is false for another status', () => {
    expect(isUnauthorizedError(serverError(500))).toBe(false);
  });
});

describe('graphQLErrorsInBody', () => {
  it('reads the errors of a GraphQL response body', () => {
    expect(graphQLErrorsInBody(JSON.stringify({ errors: [{ message: 'Internal' }] }))).toEqual([
      { message: 'Internal' },
    ]);
  });

  it.each([
    ['a body that is not JSON', '<html>'],
    ['a null body', 'null'],
    ['a body that is not an object', '42'],
    ['a body without errors', JSON.stringify({ data: null })],
    ['errors that are not a list', JSON.stringify({ errors: 'boom' })],
  ])('has none for %s', (_label, bodyText) => {
    expect(graphQLErrorsInBody(bodyText)).toEqual([]);
  });
});

describe('isRefusedRequest', () => {
  it('matches a 400 naming a field the server does not have', () => {
    expect(isRefusedRequest(serverErrorWith(400, UNKNOWN_FIELD))).toBe(true);
  });

  it('matches a 400 for a query that does not parse', () => {
    const body = JSON.stringify({
      errors: [{ message: 'parsing error', extensions: { code: 'PARSING_ERROR' } }],
    });
    expect(isRefusedRequest(serverErrorWith(400, body))).toBe(true);
  });

  /** As with a 401: nothing here may depend on this copy's ServerError. */
  it("matches one on an error that is not this copy's ServerError", () => {
    expect(
      isRefusedRequest(
        Object.assign(new Error('Response not successful'), {
          statusCode: 400,
          bodyText: UNKNOWN_FIELD,
        }),
      ),
    ).toBe(true);
  });

  it.each([
    ['a proxy page', '<html>'],
    ['no GraphQL errors', JSON.stringify({ message: 'Bad Request' })],
    ['an empty error list', JSON.stringify({ errors: [] })],
  ])(
    'is false for a 400 whose body is %s, which may not be the server speaking',
    (_label, bodyText) => {
      expect(isRefusedRequest(serverErrorWith(400, bodyText))).toBe(false);
    },
  );

  it('is false for a 400 that carries no body text', () => {
    expect(isRefusedRequest(Object.assign(new Error('Odd'), { statusCode: 400 }))).toBe(false);
    expect(
      isRefusedRequest(Object.assign(new Error('Odd'), { statusCode: 400, bodyText: 42 })),
    ).toBe(false);
  });

  /** A query the server has not seen by its hash is asked for in full, never given up on. */
  it('is false for a 400 asking for the full query', () => {
    const body = JSON.stringify({
      errors: [
        { message: 'PersistedQueryNotFound', extensions: { code: 'PERSISTED_QUERY_NOT_FOUND' } },
      ],
    });
    expect(isRefusedRequest(serverErrorWith(400, body))).toBe(false);
  });

  it.each([401, 408, 429, 500, 503])(
    'is false for a %d, even with GraphQL errors in its body',
    (statusCode) => {
      expect(isRefusedRequest(serverErrorWith(statusCode, UNKNOWN_FIELD))).toBe(false);
    },
  );

  it('is false for a request that got no response', () => {
    expect(isRefusedRequest(new TypeError('Network request failed'))).toBe(false);
  });

  it('is false for an error the server answered with', () => {
    expect(isRefusedRequest(graphQLError())).toBe(false);
  });
});
