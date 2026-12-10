import {
  ApolloClient,
  ApolloLink,
  CombinedGraphQLErrors,
  type ErrorLike,
  HttpLink,
  ServerError,
} from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ErrorLink } from '@apollo/client/link/error';
import { createPersistedQueryLink } from '@apollo/client/link/persisted-queries';
import { RetryLink } from '@apollo/client/link/retry';
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { ApolloProvider } from '@apollo/client/react';
import { getMainDefinition } from '@apollo/client/utilities';
import { useDevScenario } from '@app/config/dev-scenario';
import { useAppConfig } from '@app/hooks';
import { AccountRegistryProvider } from '@app/hooks/use-account-registry';
import { useEffectiveLanguage } from '@app/hooks/use-effective-language';
import { usePhoneLanguageSync } from '@app/hooks/use-phone-language-sync';
import { useI18nContext } from '@app/i18n/i18n-react';
import { ensureLocaleLoaded } from '@app/i18n/lazy-locale-loader';
import { getAppCheckToken } from '@app/screens/get-started-screen/use-device-token';
import { getLanguageFromString, getLocaleFromLanguage } from '@app/utils/locale-detector';
import type { GraphQLFormattedError } from 'graphql';
import { createClient } from 'graphql-ws';
import jsSha256 from 'js-sha256';
import type React from 'react';
import { type PropsWithChildren, useCallback, useEffect, useRef, useState } from 'react';
import { getReadableVersion } from 'react-native-device-info';
import { isIos } from '../utils/helper';
import { AnalyticsContainer } from './analytics';
import {
  recordBlinkServiceTransportError,
  resetBlinkServicesStatus,
} from './blink-services-status';
import { createCache } from './cache';
import { createPersistedCache, type PersistedCache } from './cache-persistence';
import { circlesFixtureLinksFor } from './circles-fixture-link';
import { devScenarioLinksFor } from './dev-scenario-link';
import { useRealtimePriceQuery } from './generated';
import { HideAmountContainer } from './hide-amount-component';
import { useApolloRebuildLifecycle } from './hooks/use-apollo-rebuild-lifecycle';
import { useEffectiveAuthToken } from './hooks/use-effective-auth-token';
import { IsAuthedContextProvider, useIsAuthed } from './is-authed-context';
import { LevelContainer } from './level-component';
import { MessagingContainer } from './messaging';
import { NetworkErrorContextProvider } from './network-error-context';
import { requestSignalLink } from './request-signal-link';
import {
  createUnauthorizedRetryLink,
  hasIdempotencyKey,
  shouldRetryOperation,
} from './retry-policy';
import { sendFaultInjectionLinksFor } from './send-fault-injection-link';
import { createServerTimeLink } from './server-time';
import { createNetworkFailureLink } from './transport-error';

/** The GraphQL errors in a response body, if it is a GraphQL response at all. */
const graphQLErrorsInBody = (bodyText: string): GraphQLFormattedError[] => {
  try {
    const body: unknown = JSON.parse(bodyText);
    return body && typeof body === 'object' && 'errors' in body && Array.isArray(body.errors)
      ? body.errors
      : [];
  } catch {
    return [];
  }
};

const getAuthorizationHeader = (token: string): string => {
  return `Bearer ${token}`;
};

/** The session token a request went out with, which may be another saved account's. */
const requestTokenOf = (operation: ApolloLink.Operation): string => {
  const headers = operation.getContext().headers as { authorization?: string } | undefined;
  return headers?.authorization?.replace(/^Bearer /, '') ?? '';
};

const BlinkClient: React.FC<PropsWithChildren> = ({ children }) => {
  const { appConfig } = useAppConfig();
  const effectiveToken = useEffectiveAuthToken();

  /** The error with the token its request used, so that a 401 ends only that session. */
  const [networkFailure, setNetworkFailure] = useState<{ error: ErrorLike; token: string }>();
  /** The session of the error waiting to be handled, or undefined when there is none. */
  const pendingFailureTokenRef = useRef<string | undefined>(undefined);

  const clearNetworkError = useCallback(() => {
    setNetworkFailure(undefined);
    pendingFailureTokenRef.current = undefined;
  }, []);

  const [apolloClient, setApolloClient] = useState<{
    client: ApolloClient;
    isAuthed: boolean;
  }>();

  const { registerActiveClient } = useApolloRebuildLifecycle(effectiveToken);

  useEffect(() => {
    /** Set when this client is superseded. Its persisted cache is retired so a late
     *  write from the outgoing session cannot land in the next session's cache. */
    let cancelled = false;
    let persistedCache: PersistedCache | undefined;
    (async () => {
      const token = effectiveToken;

      // biome-ignore lint/suspicious/noConsole: deliberate diagnostic of each client rebuild, asserted by the spec
      console.log(
        `creating new apollo client, token: ${Boolean(token)}, uri: ${
          appConfig.blinkInstance.graphqlUri
        }`,
      );

      const appCheckLink = new SetContextLink(async ({ headers }) => {
        const appCheckToken = await getAppCheckToken(appConfig.blinkInstance.id);
        return appCheckToken
          ? {
              headers: {
                ...headers,
                Appcheck: appCheckToken,
              },
            }
          : {
              headers,
            };
      });

      const wsLinkConnectionParams = async () => {
        const authHeaders = token ? { Authorization: getAuthorizationHeader(token) } : {};
        const appCheckToken = await getAppCheckToken(appConfig.blinkInstance.id);
        const appCheckHeaders = appCheckToken ? { Appcheck: appCheckToken } : {};

        return {
          ...authHeaders,
          ...appCheckHeaders,
        };
      };

      const wsLink = new GraphQLWsLink(
        createClient({
          url: appConfig.blinkInstance.graphqlWsUri,
          retryAttempts: 12,
          connectionParams: wsLinkConnectionParams,
          shouldRetry: (errOrCloseEvent) => {
            // biome-ignore lint/suspicious/noConsole: deliberate warning on websocket reconnection, asserted by the spec
            console.warn({ errOrCloseEvent }, 'entering shouldRetry function for websocket');
            // TODO: understand how the backend is closing the connection
            // for instance during a new version rollout or k8s upgrade
            //
            // in the meantime:
            // returning true instead of the default 'Any non-`CloseEvent`'
            // to force createClient to attempt a reconnection
            return true;
          },
          // Voluntary not using: webSocketImpl: WebSocket
          // seems react native already have an implement of the websocket?
          //
          // TODO: implement keepAlive and reconnection?
          // https://github.com/enisdenjo/graphql-ws/blob/master/docs/interfaces/client.ClientOptions.md#keepalive
        }),
      );

      const logGraphQLErrors = (errors: readonly GraphQLFormattedError[]) =>
        errors.forEach(({ message, locations, path }) => {
          if (message === 'PersistedQueryNotFound') {
            // biome-ignore lint/suspicious/noConsole: deliberate GraphQL info log, asserted by the spec
            console.log(`[GraphQL info]: Message: ${message}, Path: ${path}}`, {
              locations,
            });
          } else {
            // biome-ignore lint/suspicious/noConsole: deliberate GraphQL error report, asserted by the spec
            console.warn(`[GraphQL error]: Message: ${message}, Path: ${path}}`, {
              locations,
            });
          }
        });

      const errorLink = new ErrorLink(({ error, operation }) => {
        // graphqlErrors should be managed locally
        if (CombinedGraphQLErrors.is(error)) {
          logGraphQLErrors(error.errors);
          return;
        }
        // A non-2xx response's GraphQL errors, logged as Apollo Client 3 did before
        // reporting the network error.
        if (ServerError.is(error)) logGraphQLErrors(graphQLErrorsInBody(error.bodyText));
        // only network error are managed globally
        // biome-ignore lint/suspicious/noConsole: deliberate network error report, asserted by the spec
        console.log(`[Network error]: ${error}`);
        recordBlinkServiceTransportError(error);
        const requestToken = requestTokenOf(operation);
        const pendingToken = pendingFailureTokenRef.current;
        const isNonePending = pendingToken === undefined;
        // two sessions can fail at the same time, and the active one must not go unnoticed
        const isActiveBehindAnother =
          !cancelled && requestToken === token && pendingToken !== requestToken;
        if (isNonePending || isActiveBehindAnother) {
          setNetworkFailure({ error, token: requestToken });
          pendingFailureTokenRef.current = requestToken;
        }
      });

      const retryLink = new RetryLink({
        attempts: {
          max: 5,
          retryIf: (error, operation) => {
            // biome-ignore lint/suspicious/noConsole: deliberate retry diagnostic, asserted by the spec
            console.debug(JSON.stringify(error), 'retry on error');
            return (
              !hasIdempotencyKey(operation) &&
              shouldRetryOperation(error, operation.operationName ?? '')
            );
          },
        },
      });

      const retry401ErrorLink = createUnauthorizedRetryLink();

      let authLink: ApolloLink;
      if (token) {
        authLink = new SetContextLink(({ headers }) => ({
          headers: {
            authorization: getAuthorizationHeader(token),
            ...headers,
          },
        }));
      } else {
        authLink = new SetContextLink(({ headers }) => ({
          headers: {
            authorization: '',
            ...headers,
          },
        }));
      }

      // persistedQuery provide client side bandwidth optimization by returning a hash
      // of the query instead of the whole query
      //
      // use the following line if you want to deactivate in dev
      // const persistedQueryLink = httpLink
      //
      // we are using "js-sha256" because crypto-hash has compatibility issue with react-native
      // from "@apollo/client/link/persisted-queries/types" but not exporterd
      type SHA256Function = (...args: unknown[]) => string | PromiseLike<string>;
      const sha256: SHA256Function = jsSha256 as unknown as SHA256Function;
      const persistedQueryLink = createPersistedQueryLink({ sha256 });

      const httpLink = new HttpLink({
        uri: appConfig.blinkInstance.graphqlUri,
        // Apollo Client 4 asks for application/graphql-response+json by default, and it
        // reads such a response's errors as GraphQL errors whatever the HTTP status: a 401
        // or 5xx would stop being a ServerError, and the 401 retry, the transient retries
        // and the network-error banner all key off that. Ask for what Apollo Client 3 did,
        // so the server answers exactly as before.
        headers: { accept: '*/*' },
      });

      /** Records the server clock from each response's Date header, so a migration proof
       *  the backend later rejects for device clock skew can be told from a real failure. */
      const serverTimeLink = createServerTimeLink();

      /** Dev builds against staging only: breaks custodial sends on the developer
       *  screen's say, to try a lost outcome on a real backend. */
      const sendFaultLinks = sendFaultInjectionLinksFor(appConfig.blinkInstance.id);
      const circlesFixtureLinks = circlesFixtureLinksFor(appConfig.blinkInstance.id);
      const devScenarioLinks = devScenarioLinksFor(appConfig.blinkInstance.id);

      const link = ApolloLink.split(
        ({ query }) => {
          const definition = getMainDefinition(query);
          return (
            definition.kind === 'OperationDefinition' && definition.operation === 'subscription'
          );
        },
        wsLink,
        ApolloLink.from([
          errorLink,
          serverTimeLink,
          retryLink,
          appCheckLink,
          authLink,
          retry401ErrorLink,
          ...sendFaultLinks,
          ...circlesFixtureLinks,
          ...devScenarioLinks,
          persistedQueryLink,
          requestSignalLink,
          httpLink,
        ]),
      );

      /** A new client means a new connection, and possibly a new instance or token, so
       *  what the old one observed says nothing about this one. */
      resetBlinkServicesStatus();

      const cache = createCache();

      const cachePersistence = createPersistedCache(cache);
      persistedCache = cachePersistence;

      const readableVersion = getReadableVersion();

      const client = new ApolloClient({
        cache,
        // First, so every error the chain emits (subscriptions included) is marked as the
        // network failure Apollo Client 3 called networkError; see transport-error.ts.
        link: ApolloLink.from([createNetworkFailureLink(), link]),
        clientAwareness: {
          name: isIos ? 'iOS' : 'Android',
          version: readableVersion,
        },
        // Apollo Client 4 adds its own name and version to every request body; Apollo
        // Client 3 sent only the headers above.
        enhancedClientAwareness: { transport: false },
        // Apollo Client 4 turned this on by default, which flips `loading` on every refetch
        // and poll. Off, as in Apollo Client 3; a query that wants it still opts in.
        defaultOptions: { watchQuery: { notifyOnNetworkStatusChange: false } },
        devtools: { enabled: true },
      });

      await cachePersistence.open(token, () => cancelled);
      if (cancelled) return;

      if (token) {
        // Bound: passed bare, purge would run without its `this` and throw.
        client.onClearStore(() => cachePersistence.persistor.purge());
      }

      registerActiveClient(client);
      setApolloClient({
        client,
        isAuthed: Boolean(token),
      });
      clearNetworkError();
    })();

    return () => {
      cancelled = true;
      persistedCache?.retire();
    };
  }, [effectiveToken, appConfig.blinkInstance, clearNetworkError, registerActiveClient]);

  const devScenario = useDevScenario();
  useEffect(() => {
    if (!__DEV__ || !apolloClient || !devScenario) return;
    try {
      apolloClient.client
        .refetchQueries({ include: ['SettingsScreen', 'HomeAuthed'] })
        .catch(() => {});
    } catch {
      // Ignore refetch errors on client-only queries in dev.
    }
  }, [apolloClient, devScenario]);

  // Before we show the app, we have to wait for our state to be ready.
  // In the meantime, don't render anything. This will be the background
  // color set in native by rootView's background color.
  //
  // This step should be completely covered over by the splash screen though.
  //
  // You're welcome to swap in your own component to render if your boot up
  // sequence is too slow though.
  if (!apolloClient) {
    return null;
  }

  return (
    <ApolloProvider client={apolloClient.client}>
      <IsAuthedContextProvider value={apolloClient.isAuthed}>
        <AccountRegistryProvider>
          <LevelContainer>
            <HideAmountContainer>
              <NetworkErrorContextProvider
                value={{
                  networkError: networkFailure?.error,
                  clearNetworkError,
                  token: networkFailure?.token,
                }}
              >
                <MessagingContainer />
                <LanguageSync />
                <AnalyticsContainer />
                <MyPriceUpdates />
                {children}
              </NetworkErrorContextProvider>
            </HideAmountContainer>
          </LevelContainer>
        </AccountRegistryProvider>
      </IsAuthedContextProvider>
    </ApolloProvider>
  );
};

const MyPriceUpdates = () => {
  const isAuthed = useIsAuthed();

  const pollInterval = 5 * 60 * 1000; // 5 min
  useRealtimePriceQuery({
    // only fetch after pollInterval
    // the first query is done by the home page automatically
    fetchPolicy: 'cache-only',
    nextFetchPolicy: 'network-only',
    pollInterval,
    skip: !isAuthed,
  });

  return null;
};

const LanguageSync = () => {
  const { language } = useEffectiveLanguage();
  usePhoneLanguageSync();

  const userPreferredLocale = getLocaleFromLanguage(getLanguageFromString(language));
  const { locale, setLocale } = useI18nContext();

  useEffect(() => {
    // Lazy load locale before switching if needed
    const switchLocale = async () => {
      if (userPreferredLocale !== locale) {
        await ensureLocaleLoaded(userPreferredLocale);
        setLocale(userPreferredLocale);
      }
    };
    switchLocale();
    // setLocale is not set as a dependency because it changes every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userPreferredLocale, locale]);

  return null;
};

export { BlinkClient };
