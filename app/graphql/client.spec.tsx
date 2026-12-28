import { ApolloClient, type ErrorLike, gql, type Operation } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { CACHE_SCHEMA_VERSION, cacheOwnerTag } from '@app/graphql/cache-persistence';
import { BlinkClient } from '@app/graphql/client';
import { useRealtimePriceQuery } from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { useNetworkError } from '@app/graphql/network-error-context';
import { ensureLocaleLoaded } from '@app/i18n/lazy-locale-loader';
import { getAppCheckToken } from '@app/screens/get-started-screen/use-device-token';
import { loadString, saveString } from '@app/utils/storage';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { CachePersistor } from 'apollo3-cache-persist';
import { createClient } from 'graphql-ws';
import type React from 'react';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { graphQLErrors, serverError } from '../../__tests__/helpers/apollo-errors';

type ErrorHandler = (options: { error: ErrorLike; operation: Operation }) => void;
type RetryIf = (error: ErrorLike | undefined, operation: Operation) => boolean;
type PersistorOptions = { persistenceMapper: (data: string) => Promise<string> };
type WsClientOptions = {
  url: string;
  retryAttempts: number;
  connectionParams: () => Promise<Record<string, string>>;
  shouldRetry: (errOrCloseEvent: unknown) => boolean;
};

const mockAppConfig = {
  token: 'app-config-token',
  blinkInstance: {
    graphqlUri: 'https://api.test/graphql',
    graphqlWsUri: 'wss://ws.test/graphql',
  },
};
let mockToken = '';
let mockIsIos = true;
let mockLanguage = 'DEFAULT';
const mockSetLocale = jest.fn();
const mockRegisterActiveClient = jest.fn();
const mockErrorHandlers: ErrorHandler[] = [];
const mockRetryIfs: { max: number; retryIf: RetryIf }[] = [];
const mockWsSubscribe = jest.fn();

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: mockAppConfig }),
}));
jest.mock('@app/graphql/hooks/use-effective-auth-token', () => ({
  useEffectiveAuthToken: () => mockToken,
}));
jest.mock('@app/graphql/hooks/use-apollo-rebuild-lifecycle', () => ({
  useApolloRebuildLifecycle: () => ({ registerActiveClient: mockRegisterActiveClient }),
}));
jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  getAppCheckToken: jest.fn(),
}));
jest.mock('@app/utils/storage', () => ({
  loadString: jest.fn(),
  saveString: jest.fn(),
  removeOrThrow: jest.fn(() => Promise.resolve()),
}));
jest.mock('@app/utils/helper', () => ({
  get isIos() {
    return mockIsIos;
  },
}));
jest.mock('@app/graphql/generated', () => ({
  useRealtimePriceQuery: jest.fn(),
}));
jest.mock('@app/graphql/analytics', () => ({ AnalyticsContainer: () => null }));
jest.mock('@app/graphql/messaging', () => ({ MessagingContainer: () => null }));
jest.mock('@app/graphql/level-component', () => ({
  LevelContainer: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@app/graphql/hide-amount-component', () => ({
  HideAmountContainer: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@app/hooks/use-account-registry', () => ({
  AccountRegistryProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@app/hooks/use-effective-language', () => ({
  useEffectiveLanguage: () => ({ language: mockLanguage }),
}));
const mockUsePhoneLanguageSync = jest.fn();
jest.mock('@app/hooks/use-phone-language-sync', () => ({
  usePhoneLanguageSync: () => mockUsePhoneLanguageSync(),
}));
jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ locale: 'en', setLocale: mockSetLocale }),
}));
jest.mock('@app/i18n/lazy-locale-loader', () => ({
  ensureLocaleLoaded: jest.fn(() => Promise.resolve()),
}));
jest.mock('apollo3-cache-persist', () => ({
  AsyncStorageWrapper: jest.fn(),
  CachePersistor: jest.fn(() => ({
    restore: jest.fn(() => Promise.resolve()),
    purge: jest.fn(() => Promise.resolve()),
    pause: jest.fn(),
    resume: jest.fn(),
  })),
}));
jest.mock('graphql-ws', () => ({
  createClient: jest.fn(() => ({ subscribe: mockWsSubscribe })),
}));
// The real links, with their callbacks recorded so a spec can drive them directly.
jest.mock('@apollo/client/link/error', () => {
  const actual = jest.requireActual('@apollo/client/link/error');
  return {
    ...actual,
    ErrorLink: jest.fn((handler: ErrorHandler) => {
      mockErrorHandlers.push(handler);
      return new actual.ErrorLink(handler);
    }),
  };
});
jest.mock('@apollo/client/link/retry', () => {
  const actual = jest.requireActual('@apollo/client/link/retry');
  return {
    ...actual,
    RetryLink: jest.fn((options: { attempts: { max: number; retryIf: RetryIf } }) => {
      mockRetryIfs.push(options.attempts);
      return new actual.RetryLink(options);
    }),
  };
});

const mockGetAppCheckToken = getAppCheckToken as jest.Mock;
const mockLoadString = loadString as jest.Mock;
const mockSaveString = saveString as jest.Mock;
const mockCreateClient = createClient as jest.Mock;
const mockCachePersistor = CachePersistor as unknown as jest.Mock;
const mockUseRealtimePriceQuery = useRealtimePriceQuery as jest.Mock;
const mockEnsureLocaleLoaded = ensureLocaleLoaded as jest.Mock;

const GLOBALS_QUERY = gql`
  query testGlobals {
    globals {
      network
    }
  }
`;

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const probe: {
  client?: ApolloClient;
  clearNetworkError?: () => void;
} = {};

/** The client the probe last saw, failing the spec if it has not rendered yet. */
const probeClient = (): ApolloClient => {
  const { client } = probe;
  if (!client) throw new Error('the probe has not rendered inside a client yet');
  return client;
};

const Probe = () => {
  const client = useApolloClient();
  const isAuthed = useIsAuthed();
  const { networkError, clearNetworkError, token } = useNetworkError();
  useEffect(() => {
    probe.client = client;
    probe.clearNetworkError = clearNetworkError;
  });
  return (
    <>
      <Text>child rendered</Text>
      <Text>{`authed: ${isAuthed}`}</Text>
      <Text>{`network error: ${networkError?.message ?? 'none'}`}</Text>
      <Text>{`token: ${token}`}</Text>
    </>
  );
};

const renderClient = async () => {
  const utils = await render(
    <BlinkClient>
      <Probe />
    </BlinkClient>,
  );
  await screen.findByText('child rendered');
  return utils;
};

const lastPersistor = () => {
  const results = mockCachePersistor.mock.results;
  return results[results.length - 1].value as {
    restore: jest.Mock;
    purge: jest.Mock;
    resume: jest.Mock;
  };
};
const lastPersistorOptions = (): PersistorOptions => {
  const calls = mockCachePersistor.mock.calls;
  return calls[calls.length - 1][0];
};
const lastWsOptions = (): WsClientOptions => {
  const calls = mockCreateClient.mock.calls;
  return calls[calls.length - 1][0];
};
const reportToErrorLink = (error: ErrorLike) =>
  mockErrorHandlers[mockErrorHandlers.length - 1]({ error, operation: fakeOperation('me') });
const lastMainRetryIf = () => {
  const main = mockRetryIfs.filter(({ max }) => max === 5);
  return main[main.length - 1].retryIf;
};

const fakeOperation = (operationName: string | undefined, headers?: object) =>
  ({ operationName, getContext: () => ({ headers }) }) as unknown as Operation;

let fetchMock: jest.Mock;
let consoleLog: jest.SpyInstance;
let consoleWarn: jest.SpyInstance;
let consoleDebug: jest.SpyInstance;
const originalFetch = global.fetch;

beforeEach(() => {
  jest.clearAllMocks();
  mockErrorHandlers.length = 0;
  mockRetryIfs.length = 0;
  mockToken = '';
  mockIsIos = true;
  mockLanguage = 'DEFAULT';
  mockLoadString.mockResolvedValue('1');
  mockSaveString.mockResolvedValue(true);
  mockGetAppCheckToken.mockResolvedValue(undefined);
  fetchMock = jest.fn(() =>
    Promise.resolve(
      jsonResponse({ data: { globals: { __typename: 'Globals', network: 'mainnet' } } }),
    ),
  );
  global.fetch = fetchMock;
  consoleLog = jest.spyOn(console, 'log').mockImplementation(() => {});
  consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  consoleDebug = jest.spyOn(console, 'debug').mockImplementation(() => {});
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

const lastFetchInit = () => {
  const calls = fetchMock.mock.calls;
  return calls[calls.length - 1][1] as { headers: Record<string, string>; body: string };
};

describe('BlinkClient', () => {
  it('renders nothing until the client is built, then the children inside it', async () => {
    let resolveSchemaVersion: (value: string) => void = () => {};
    mockLoadString.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveSchemaVersion = resolve;
      }),
    );

    await render(
      <BlinkClient>
        <Probe />
      </BlinkClient>,
    );
    expect(screen.queryByText('child rendered')).toBeNull();

    await act(async () => resolveSchemaVersion('1'));

    expect(screen.getByText('child rendered')).toBeTruthy();
    expect(consoleLog).toHaveBeenCalledWith(
      'creating new apollo client, token: false, uri: https://api.test/graphql',
    );
    expect(mockRegisterActiveClient).toHaveBeenCalledTimes(1);
    expect(mockRegisterActiveClient).toHaveBeenCalledWith(probe.client);
    expect(probe.client).toBeInstanceOf(ApolloClient);
    expect(screen.getByText('token: undefined')).toBeTruthy();
    expect(screen.getByText('network error: none')).toBeTruthy();
  });

  it('is unauthed without a token and authed with one', async () => {
    await renderClient();
    expect(screen.getByText('authed: false')).toBeTruthy();

    mockToken = 'user-token';
    await renderClient();
    expect(screen.getByText('authed: true')).toBeTruthy();
    expect(consoleLog).toHaveBeenCalledWith(
      'creating new apollo client, token: true, uri: https://api.test/graphql',
    );
  });

  it('builds a new client when the token changes', async () => {
    const { rerender } = await renderClient();
    const firstClient = probe.client;

    mockToken = 'new-token';
    rerender(
      <BlinkClient>
        <Probe />
      </BlinkClient>,
    );

    await waitFor(() => expect(screen.getByText('authed: true')).toBeTruthy());
    expect(mockRegisterActiveClient).toHaveBeenCalledTimes(2);
    expect(probe.client).not.toBe(firstClient);
  });

  describe('cache persistence', () => {
    /** The markers an earlier session of `owner` left: the cache schema and its owner tag. */
    const storeMarkers = (schemaVersion: string | null, owner: string | null) =>
      mockLoadString.mockImplementation(async (key: string) =>
        key === 'schema_version_key' ? schemaVersion : owner,
      );

    it('restores the persisted cache only into the session that owns it', async () => {
      mockToken = 'user-token';
      storeMarkers(CACHE_SCHEMA_VERSION, cacheOwnerTag('user-token'));
      await renderClient();

      expect(mockLoadString).toHaveBeenCalledWith('schema_version_key');
      expect(mockLoadString).toHaveBeenCalledWith('apollo_cache_owner_key');
      expect(lastPersistor().restore).toHaveBeenCalledTimes(1);
      expect(lastPersistor().purge).not.toHaveBeenCalled();
      expect(lastPersistor().resume).toHaveBeenCalledTimes(1);
      expect(mockSaveString).not.toHaveBeenCalled();
    });

    it("purges another account's cache and names this session its owner", async () => {
      mockToken = 'user-token';
      storeMarkers(CACHE_SCHEMA_VERSION, cacheOwnerTag('other-token'));
      await renderClient();

      expect(lastPersistor().restore).not.toHaveBeenCalled();
      expect(lastPersistor().purge).toHaveBeenCalledTimes(1);
      expect(mockSaveString).toHaveBeenCalledWith('schema_version_key', CACHE_SCHEMA_VERSION);
      expect(mockSaveString).toHaveBeenCalledWith(
        'apollo_cache_owner_key',
        cacheOwnerTag('user-token'),
      );
      expect(lastPersistor().resume).toHaveBeenCalledTimes(1);
    });

    it('purges the cache and saves the markers when the stored schema differs', async () => {
      mockToken = 'user-token';
      storeMarkers(null, cacheOwnerTag('user-token'));
      await renderClient();

      expect(lastPersistor().restore).not.toHaveBeenCalled();
      expect(lastPersistor().purge).toHaveBeenCalledTimes(1);
      expect(mockSaveString).toHaveBeenCalledWith('schema_version_key', CACHE_SCHEMA_VERSION);
    });

    it("keeps an account's cache without restoring or persisting when there is no token", async () => {
      storeMarkers(CACHE_SCHEMA_VERSION, cacheOwnerTag('user-token'));
      await renderClient();

      expect(lastPersistor().restore).not.toHaveBeenCalled();
      expect(lastPersistor().purge).not.toHaveBeenCalled();
      expect(lastPersistor().resume).not.toHaveBeenCalled();
      expect(mockSaveString).not.toHaveBeenCalled();
    });

    it("purges the persisted cache when an authed client's store is cleared", async () => {
      mockToken = 'user-token';
      storeMarkers(CACHE_SCHEMA_VERSION, cacheOwnerTag('user-token'));
      await renderClient();
      expect(lastPersistor().purge).not.toHaveBeenCalled();

      await act(async () => {
        await probe.client?.clearStore();
      });

      expect(lastPersistor().purge).toHaveBeenCalledTimes(1);
    });

    it("leaves the persisted cache alone when an unauthed client's store is cleared", async () => {
      storeMarkers(CACHE_SCHEMA_VERSION, cacheOwnerTag('user-token'));
      await renderClient();

      await act(async () => {
        await probe.client?.clearStore();
      });

      expect(lastPersistor().purge).not.toHaveBeenCalled();
    });

    it('persists the cache without its mutation results', async () => {
      await renderClient();

      await expect(
        lastPersistorOptions().persistenceMapper(
          JSON.stringify({ ROOT_QUERY: { me: null }, ROOT_MUTATION: { secret: 's' } }),
        ),
      ).resolves.toBe(JSON.stringify({ ROOT_QUERY: { me: null } }));
    });
  });

  describe('HTTP requests', () => {
    it('sends the request to the configured URI with an empty authorization when unauthed', async () => {
      await renderClient();

      const result = await act(() =>
        probeClient().query({ query: GLOBALS_QUERY, fetchPolicy: 'network-only' }),
      );

      expect(result.data).toEqual({
        globals: { __typename: 'Globals', network: 'mainnet' },
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/graphql');
      const { headers } = lastFetchInit();
      expect(headers.authorization).toBe('');
      expect(headers.Appcheck).toBeUndefined();
    });

    it('sends the bearer token and the App Check token when both exist', async () => {
      mockToken = 'user-token';
      mockGetAppCheckToken.mockResolvedValue('app-check-token');
      await renderClient();

      await act(() => probeClient().query({ query: GLOBALS_QUERY, fetchPolicy: 'network-only' }));

      const { headers } = lastFetchInit();
      expect(headers.authorization).toBe('Bearer user-token');
      expect(headers.appcheck ?? headers.Appcheck).toBe('app-check-token');
    });

    it("lets a request's own authorization header win over the token", async () => {
      mockToken = 'user-token';
      await renderClient();

      await act(() =>
        probeClient().query({
          query: GLOBALS_QUERY,
          fetchPolicy: 'network-only',
          context: { headers: { authorization: 'Bearer override' } },
        }),
      );

      expect(lastFetchInit().headers.authorization).toBe('Bearer override');
    });

    it('sends a persisted-query hash instead of the query text', async () => {
      await renderClient();

      await act(() => probeClient().query({ query: GLOBALS_QUERY, fetchPolicy: 'network-only' }));

      const body = JSON.parse(lastFetchInit().body);
      expect(body.query).toBeUndefined();
      expect(body.extensions.persistedQuery).toEqual({
        version: 1,
        // The hash of the query as sent, after the cache adds __typename.
        sha256Hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      });
    });

    it.each([
      [true, 'iOS'],
      [false, 'Android'],
    ])('names the client by platform (iOS: %s → %s) with the app version', async (ios, name) => {
      mockIsIos = ios;
      await renderClient();

      await act(() => probeClient().query({ query: GLOBALS_QUERY, fetchPolicy: 'network-only' }));

      const { headers } = lastFetchInit();
      expect(headers['apollographql-client-name']).toBe(name);
      expect(headers['apollographql-client-version']).toBe('1.0.0');
    });

    it('surfaces a server failure as the network error', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({}, 503)));
      await renderClient();

      await act(async () => {
        await expect(
          // A no-retry operation, so the RetryLink does not resend it with backoff.
          probeClient().query({
            query: gql`
              query onChainTxFee {
                globals {
                  network
                }
              }
            `,
            fetchPolicy: 'network-only',
          }),
        ).rejects.toThrow('Response not successful: Received status code 503');
      });

      expect(
        screen.getByText('network error: Response not successful: Received status code 503'),
      ).toBeTruthy();
    });
  });

  describe('subscriptions', () => {
    it('sends subscriptions over the websocket, not HTTP', async () => {
      mockWsSubscribe.mockImplementation((_payload, sink) => {
        sink.next({ data: { price: { __typename: 'Price', id: 'p', value: 42 } } });
        sink.complete();
        return () => {};
      });
      await renderClient();

      const received = await act(
        () =>
          new Promise<unknown>((resolve, reject) => {
            probeClient()
              .subscribe({
                query: gql`
                  subscription priceUpdates {
                    price {
                      id
                      value
                    }
                  }
                `,
              })
              .subscribe({ next: resolve, error: reject });
          }),
      );

      expect(received).toEqual(
        expect.objectContaining({
          data: { price: { __typename: 'Price', id: 'p', value: 42 } },
        }),
      );
      expect(mockWsSubscribe).toHaveBeenCalledWith(
        expect.objectContaining({ operationName: 'priceUpdates' }),
        expect.anything(),
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('connects the websocket to the configured URI, retrying up to 12 times', async () => {
      await renderClient();

      const options = lastWsOptions();
      expect(options.url).toBe('wss://ws.test/graphql');
      expect(options.retryAttempts).toBe(12);
    });

    it('always retries a dropped websocket, logging why', async () => {
      await renderClient();

      const closeEvent = { code: 1006 };
      expect(lastWsOptions().shouldRetry(closeEvent)).toBe(true);
      expect(consoleWarn).toHaveBeenCalledWith(
        { errOrCloseEvent: closeEvent },
        'entering shouldRetry function for websocket',
      );
    });

    it('sends no connection headers without a token or App Check token', async () => {
      await renderClient();

      await expect(lastWsOptions().connectionParams()).resolves.toEqual({});
    });

    it('sends the authorization and App Check headers when both exist', async () => {
      mockToken = 'user-token';
      mockGetAppCheckToken.mockResolvedValue('app-check-token');
      await renderClient();

      await expect(lastWsOptions().connectionParams()).resolves.toEqual({
        Authorization: 'Bearer user-token',
        Appcheck: 'app-check-token',
      });
    });
  });

  describe('error link', () => {
    it('logs GraphQL errors, as info for PersistedQueryNotFound and as warnings otherwise', async () => {
      await renderClient();

      await act(() =>
        reportToErrorLink(
          graphQLErrors(
            { message: 'PersistedQueryNotFound', path: ['a'] },
            {
              message: 'Something failed',
              path: ['me', 'id'],
              locations: [{ line: 1, column: 2 }],
            },
          ),
        ),
      );

      // The doubled "}}" is in the log format itself.
      expect(consoleLog).toHaveBeenCalledWith(
        '[GraphQL info]: Message: PersistedQueryNotFound, Path: a}',
        { locations: undefined },
      );
      expect(consoleWarn).toHaveBeenCalledWith(
        '[GraphQL error]: Message: Something failed, Path: me,id}',
        { locations: [{ line: 1, column: 2 }] },
      );
      // GraphQL errors are answers, not network failures.
      expect(screen.getByText('network error: none')).toBeTruthy();
    });

    it("logs the GraphQL errors in a server error's body and reports it as the network error", async () => {
      await renderClient();

      const error = serverError(500, { errors: [{ message: 'Internal', path: ['x'] }] });
      await act(() => reportToErrorLink(error));

      expect(consoleWarn).toHaveBeenCalledWith('[GraphQL error]: Message: Internal, Path: x}', {
        locations: undefined,
      });
      expect(consoleLog).toHaveBeenCalledWith(`[Network error]: ${error}`);
      expect(
        screen.getByText('network error: Response not successful: Received status code 500'),
      ).toBeTruthy();
    });

    it('logs the GraphQL errors of a request the server refused as invalid, and reports no network error', async () => {
      await renderClient();

      const error = serverError(400, {
        errors: [{ message: "cannot query field 'nope' on type 'Globals'" }],
      });
      await act(() => reportToErrorLink(error));

      expect(consoleWarn).toHaveBeenCalledWith(
        "[GraphQL error]: Message: cannot query field 'nope' on type 'Globals', Path: undefined}",
        { locations: undefined },
      );
      // The server answered, so the connection is fine: the screen that asked gets the error.
      expect(consoleLog).not.toHaveBeenCalledWith(`[Network error]: ${error}`);
      expect(screen.getByText('network error: none')).toBeTruthy();
    });

    it('reports a 400 that is not a GraphQL answer as the network error', async () => {
      await renderClient();

      await act(() => reportToErrorLink(serverError(400)));

      expect(
        screen.getByText('network error: Response not successful: Received status code 400'),
      ).toBeTruthy();
    });

    it.each([
      ['a body that is not JSON', '<html>'],
      ['a null body', 'null'],
      ['a body that is not an object', '42'],
      ['a body without errors', JSON.stringify({ data: null })],
      ['errors that are not a list', JSON.stringify({ errors: 'boom' })],
    ])('logs no GraphQL errors for %s', async (_label, bodyText) => {
      await renderClient();

      const error = serverError(500);
      Object.defineProperty(error, 'bodyText', { value: bodyText });
      await act(() => reportToErrorLink(error));

      expect(consoleWarn).not.toHaveBeenCalled();
      expect(consoleLog).not.toHaveBeenCalledWith(expect.stringContaining('[GraphQL'));
      expect(consoleLog).toHaveBeenCalledWith(`[Network error]: ${error}`);
    });

    it('keeps the first network error until it is cleared', async () => {
      await renderClient();

      await act(() => reportToErrorLink(new Error('first failure')));
      expect(screen.getByText('network error: first failure')).toBeTruthy();

      await act(() => reportToErrorLink(new Error('second failure')));
      expect(screen.getByText('network error: first failure')).toBeTruthy();

      await act(() => probe.clearNetworkError?.());
      expect(screen.getByText('network error: none')).toBeTruthy();

      await act(() => reportToErrorLink(new Error('third failure')));
      expect(screen.getByText('network error: third failure')).toBeTruthy();
    });
  });

  describe('retry link', () => {
    it('retries a retryable operation that failed, logging the error', async () => {
      await renderClient();

      const error = new Error('offline');
      expect(lastMainRetryIf()(error, fakeOperation('homeAuthed'))).toBe(true);
      expect(consoleDebug).toHaveBeenCalledWith(JSON.stringify(error), 'retry on error');
    });

    it('retries an unnamed operation', async () => {
      await renderClient();

      expect(lastMainRetryIf()(new Error('offline'), fakeOperation(undefined))).toBe(true);
    });

    it('does not retry an operation carrying an idempotency key', async () => {
      await renderClient();

      expect(
        lastMainRetryIf()(
          new Error('offline'),
          fakeOperation('homeAuthed', { 'X-Idempotency-Key': 'k' }),
        ),
      ).toBe(false);
    });

    it('does not retry a payment', async () => {
      await renderClient();

      expect(lastMainRetryIf()(new Error('offline'), fakeOperation('lnInvoicePaymentSend'))).toBe(
        false,
      );
    });

    it('does not retry a 401', async () => {
      await renderClient();

      expect(lastMainRetryIf()(serverError(401), fakeOperation('homeAuthed'))).toBe(false);
    });

    it('does not resend a request the server refused as invalid', async () => {
      await renderClient();

      const refused = serverError(400, { errors: [{ message: "cannot query field 'nope'" }] });
      expect(lastMainRetryIf()(refused, fakeOperation('homeAuthed'))).toBe(false);
    });
  });

  describe('price updates', () => {
    it('polls the realtime price every 5 minutes only when authed', async () => {
      await renderClient();
      expect(mockUseRealtimePriceQuery).toHaveBeenLastCalledWith({
        fetchPolicy: 'cache-only',
        nextFetchPolicy: 'network-only',
        pollInterval: 300000,
        skip: true,
      });

      mockToken = 'user-token';
      await renderClient();
      expect(mockUseRealtimePriceQuery).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: false }),
      );
    });
  });

  describe('language sync', () => {
    it("loads and switches to the user's preferred locale when it differs", async () => {
      mockLanguage = 'es';
      await renderClient();

      await waitFor(() => expect(mockSetLocale).toHaveBeenCalledWith('es'));
      expect(mockEnsureLocaleLoaded).toHaveBeenCalledWith('es');
    });

    it('leaves the locale alone when it already matches', async () => {
      mockLanguage = 'en';
      await renderClient();

      expect(mockEnsureLocaleLoaded).not.toHaveBeenCalled();
      expect(mockSetLocale).not.toHaveBeenCalled();
    });
  });
});
