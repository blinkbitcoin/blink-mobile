import { ApolloLink, gql, HttpLink } from '@apollo/client';
import { createPersistedQueryLink } from '@apollo/client/link/persisted-queries';
import { requestSignalContext, requestSignalLink } from '@app/graphql/request-signal-link';
import { waitFor } from '@testing-library/react-native';
import jsSha256 from 'js-sha256';
import { firstValueFrom, Observable } from 'rxjs';

import { linkContext } from '../../__tests__/helpers/apollo-link';

const MUTATION = gql`
  mutation cardCollateralWithdraw {
    __typename
  }
`;

const answer = (body: object) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );

/** The app's last links, in its order: persisted queries, the signal, then HTTP. */
const chainWith = (fetch: jest.Mock) =>
  ApolloLink.from([
    createPersistedQueryLink({ sha256: jsSha256 as unknown as (q: string) => string }),
    requestSignalLink,
    new HttpLink({ uri: 'https://api.test/graphql', fetch }),
  ]);

const toObservable = (result: ApolloLink.Result) =>
  new Observable<ApolloLink.Result>((observer) => {
    observer.next(result);
    observer.complete();
  });

const signalsSent = (fetch: jest.Mock) =>
  fetch.mock.calls.map(([, init]: [string, RequestInit]) => init.signal);

describe('requestSignalLink', () => {
  it("gives the full query's resend up too once the request's own signal aborts", async () => {
    const fetch = jest
      .fn()
      .mockImplementationOnce(() => answer({ errors: [{ message: 'PersistedQueryNotFound' }] }))
      .mockImplementationOnce(
        (_uri: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
          }),
      );
    const controller = new AbortController();

    const sent = firstValueFrom(
      ApolloLink.execute(
        chainWith(fetch),
        {
          query: MUTATION,
          context: requestSignalContext(controller.signal),
        },
        linkContext,
      ),
    );
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    controller.abort();

    await expect(sent).rejects.toThrow('Aborted');
    const [, resentSignal] = signalsSent(fetch);
    expect(resentSignal?.aborted).toBe(true);
  });

  it('keeps what else the request fetches with', async () => {
    const terminal = jest.fn(() => toObservable({ data: {} }));
    const { signal } = new AbortController();

    await firstValueFrom(
      ApolloLink.execute(
        ApolloLink.from([requestSignalLink, new ApolloLink(terminal)]),
        {
          query: MUTATION,
          context: { ...requestSignalContext(signal), fetchOptions: { method: 'POST' } },
        },
        linkContext,
      ),
    );

    const [[operation]] = terminal.mock.calls as unknown as [[{ getContext: () => object }]];
    expect(operation.getContext()).toMatchObject({
      fetchOptions: { method: 'POST', signal },
    });
  });

  it('leaves a request without a signal of its own as it was', async () => {
    const terminal = jest.fn(() => toObservable({ data: {} }));

    await firstValueFrom(
      ApolloLink.execute(
        ApolloLink.from([requestSignalLink, new ApolloLink(terminal)]),
        {
          query: MUTATION,
        },
        linkContext,
      ),
    );

    const [[operation]] = terminal.mock.calls as unknown as [
      [{ getContext: () => { fetchOptions?: object } }],
    ];
    expect(operation.getContext().fetchOptions).toBeUndefined();
  });
});
