import { type ApolloClient, gql } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { BlinkClient } from '@app/graphql/client';
import { NetworkErrorComponent } from '@app/graphql/network-error-component';
import { act, render } from '@testing-library/react-native';
import type React from 'react';
import { useEffect } from 'react';

/**
 * Which session a 401 ends. The client, its links, the error handler and the account
 * switch are the real ones; only the server, the storage and the logout are scripted.
 */

const RETRY_WINDOW_MS = 6000;
const ACTIVE = 'active-token';
const OTHER = 'other-token';

let mockToken = ACTIVE;
let mockSavedTokens: string[] = [];
const mockBlinkInstance = {
  id: 'Main',
  graphqlUri: 'https://api.test/graphql',
  graphqlWsUri: 'wss://ws.test/graphql',
};
const mockLogout = jest.fn();
const mockSaveToken = jest.fn();
const mockLogoutAndRoute = jest.fn();

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { token: mockToken, blinkInstance: mockBlinkInstance },
    saveToken: mockSaveToken,
  }),
}));
jest.mock('@app/graphql/hooks/use-effective-auth-token', () => ({
  useEffectiveAuthToken: () => mockToken,
}));
jest.mock('@app/graphql/hooks/use-apollo-rebuild-lifecycle', () => {
  const registerActiveClient = jest.fn();
  return { useApolloRebuildLifecycle: () => ({ registerActiveClient }) };
});
jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  getAppCheckToken: async () => undefined,
}));
jest.mock('@app/graphql/cache-persistence', () => ({
  createPersistedCache: () => ({
    open: async () => {},
    retire: () => {},
    persistor: { purge: async () => {} },
  }),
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
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: false }),
}));
jest.mock('@app/hooks/use-effective-language', () => ({
  useEffectiveLanguage: () => ({ language: 'DEFAULT' }),
}));
jest.mock('@app/hooks/use-phone-language-sync', () => ({ usePhoneLanguageSync: () => {} }));
jest.mock('@app/hooks/use-logout', () => ({
  __esModule: true,
  default: () => ({ logout: mockLogout }),
}));
jest.mock('@app/hooks/use-logout-and-route', () => ({
  useLogoutAndRoute: () => ({ logoutAndRoute: mockLogoutAndRoute, routeAfterLogout: jest.fn() }),
}));
jest.mock('@app/hooks/use-return-to-gate', () => ({ useReturnToGate: () => jest.fn() }));
jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({ readIsAppLocked: () => false }),
}));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ popTo: jest.fn() }) }));
jest.mock('@app/i18n/i18n-react', () => {
  const i18n = {
    locale: 'en',
    setLocale: jest.fn(),
    LL: { ProfileScreen: { switchAccount: () => 'Switched account' } },
  };
  return { useI18nContext: () => i18n };
});
jest.mock('@app/i18n/lazy-locale-loader', () => ({ ensureLocaleLoaded: async () => {} }));
jest.mock('@app/utils/toast', () => ({ toastShow: jest.fn() }));
jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    readSessionProfiles: async () => ({
      status: 'found',
      profiles: mockSavedTokens.map((token) => ({ token })),
    }),
  },
}));
jest.mock('graphql-ws', () => ({ createClient: () => ({ subscribe: jest.fn() }) }));

const ME_QUERY = gql`
  query me {
    me {
      id
    }
  }
`;

let currentClient: ApolloClient | undefined;
const ClientProbe = () => {
  const client = useApolloClient();
  useEffect(() => {
    currentClient = client;
  });
  return <NetworkErrorComponent />;
};

const app = () => (
  <BlinkClient>
    <ClientProbe />
  </BlinkClient>
);

const settle = (ms = 0) => act(() => jest.advanceTimersByTimeAsync(ms));

/** Sends a request and does not wait for it, as the active account or as another one. */
const send = (token?: string) => {
  if (!currentClient) throw new Error('the client is not ready');
  currentClient
    .query({
      query: ME_QUERY,
      fetchPolicy: 'no-cache',
      context: {
        // two sessions send the same query here, and each one has to reach the server
        queryDeduplication: false,
        ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
      },
    })
    .catch(() => {});
};

const originalFetch = global.fetch;
const fetchMock = jest.fn();
const sentAuthorizations = () => fetchMock.mock.calls.map(([, init]) => init.headers.authorization);

describe('an expired session (integration: real client and error handler)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockToken = ACTIVE;
    mockSavedTokens = [ACTIVE, OTHER];
    currentClient = undefined;
    mockLogout.mockResolvedValue({ isAppLockKept: true });
    mockSaveToken.mockResolvedValue(undefined);
    fetchMock.mockImplementation(async () => new Response('{}', { status: 401 }));
    global.fetch = fetchMock;
    for (const method of ['log', 'debug'] as const) {
      jest.spyOn(console, method).mockImplementation(() => {});
    }
  });

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("keeps the active account when another saved account's session expired", async () => {
    await render(app());
    await settle();

    send(OTHER);
    await settle(RETRY_WINDOW_MS);

    expect(sentAuthorizations()).toEqual([`Bearer ${OTHER}`, `Bearer ${OTHER}`]);
    expect(mockLogout).not.toHaveBeenCalled();
    expect(mockSaveToken).not.toHaveBeenCalled();
  });

  it("keeps both tokens out of the logs when another saved account's session expired", async () => {
    const debugSpy = jest.spyOn(console, 'debug');
    const logSpy = jest.spyOn(console, 'log');
    await render(app());
    await settle();

    send(OTHER);
    await settle(RETRY_WINDOW_MS);

    expect(debugSpy).toHaveBeenCalledWith('Ignoring 401 for non-active token');
    const logged = JSON.stringify([debugSpy.mock.calls, logSpy.mock.calls]);
    expect(logged).not.toContain(ACTIVE);
    expect(logged).not.toContain(OTHER);
  });

  it('ends the active session when it is the one that expired', async () => {
    await render(app());
    await settle();

    send();
    await settle(RETRY_WINDOW_MS);

    expect(sentAuthorizations()).toEqual([`Bearer ${ACTIVE}`, `Bearer ${ACTIVE}`]);
    expect(mockLogout).toHaveBeenCalledWith(expect.objectContaining({ token: ACTIVE }));
    expect(mockSaveToken).toHaveBeenCalledWith(OTHER);
  });

  it('still ends the active session after a 401 of another account', async () => {
    await render(app());
    await settle();

    send(OTHER);
    await settle(RETRY_WINDOW_MS);
    send();
    await settle(RETRY_WINDOW_MS);

    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(mockLogout).toHaveBeenCalledWith(expect.objectContaining({ token: ACTIVE }));
  });

  it.each([
    ['the other account first', [OTHER, undefined]],
    ['the active account first', [undefined, OTHER]],
  ])('ends only the active session when both expire together, %s', async (_, tokens) => {
    await render(app());
    await settle();

    tokens.forEach(send);
    await settle(RETRY_WINDOW_MS);

    expect(new Set(sentAuthorizations())).toEqual(new Set([`Bearer ${ACTIVE}`, `Bearer ${OTHER}`]));
    expect(mockLogout).toHaveBeenCalledWith(expect.objectContaining({ token: ACTIVE }));
    expect(mockLogout).not.toHaveBeenCalledWith(expect.objectContaining({ token: OTHER }));
  });

  it('keeps the account just switched to when the previous one answers late', async () => {
    const { rerender } = await render(app());
    await settle();

    send();
    await settle();
    mockToken = OTHER;
    await rerender(app());
    await settle(RETRY_WINDOW_MS);

    expect(sentAuthorizations()).toEqual([`Bearer ${ACTIVE}`, `Bearer ${ACTIVE}`]);
    expect(mockLogout).not.toHaveBeenCalled();
    expect(mockSaveToken).not.toHaveBeenCalled();
  });

  it('ends the session just switched to when the previous one is rejected right after it', async () => {
    const retries: Record<string, PromiseWithResolvers<Response>> = {
      [`Bearer ${ACTIVE}`]: Promise.withResolvers<Response>(),
      [`Bearer ${OTHER}`]: Promise.withResolvers<Response>(),
    };
    const seen = new Set<string>();
    fetchMock.mockImplementation(async (_, { headers }) => {
      if (seen.has(headers.authorization)) return retries[headers.authorization].promise;
      seen.add(headers.authorization);
      return new Response('{}', { status: 401 });
    });
    const { rerender } = await render(app());
    await settle();
    send();
    await settle();
    mockToken = OTHER;
    await rerender(app());
    await settle();
    send();
    await settle(RETRY_WINDOW_MS);

    await act(async () => {
      retries[`Bearer ${OTHER}`].resolve(new Response('{}', { status: 401 }));
      await jest.advanceTimersByTimeAsync(0);
      retries[`Bearer ${ACTIVE}`].resolve(new Response('{}', { status: 401 }));
      await jest.advanceTimersByTimeAsync(0);
    });
    await settle();

    expect(mockLogout).toHaveBeenCalledWith(expect.objectContaining({ token: OTHER }));
    expect(mockLogout).not.toHaveBeenCalledWith(expect.objectContaining({ token: ACTIVE }));
  });

  it('leaves the saved sessions alone when there is no active session', async () => {
    mockToken = '';
    await render(app());
    await settle();

    send();
    await settle(RETRY_WINDOW_MS);

    expect(mockLogoutAndRoute).toHaveBeenCalledWith({ preserveStoredCredentials: true });
    expect(mockLogout).not.toHaveBeenCalled();
  });
});
