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
import { SCHEMA_VERSION_KEY } from '@app/config';
import { useAppConfig } from '@app/hooks';
import { AccountRegistryProvider } from '@app/hooks/use-account-registry';
import { useEffectiveLanguage } from '@app/hooks/use-effective-language';
import { useI18nContext } from '@app/i18n/i18n-react';
import { ensureLocaleLoaded } from '@app/i18n/lazy-locale-loader';
import { getAppCheckToken } from '@app/screens/get-started-screen/use-device-token';
import { getLanguageFromString, getLocaleFromLanguage } from '@app/utils/locale-detector';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AsyncStorageWrapper, CachePersistor } from 'apollo3-cache-persist';
import type { GraphQLFormattedError } from 'graphql';
import { createClient } from 'graphql-ws';
import jsSha256 from 'js-sha256';
import type React from 'react';
import { type PropsWithChildren, useCallback, useEffect, useRef, useState } from 'react';
import { getReadableVersion } from 'react-native-device-info';

import { isIos } from '../utils/helper';
import { loadString, saveString } from '../utils/storage';
import { AnalyticsContainer } from './analytics';
import {
  recordBlinkServiceTransportError,
  resetBlinkServicesStatus,
} from './blink-services-status';
import { createCache } from './cache';
import { useRealtimePriceQuery } from './generated';
import { HideAmountContainer } from './hide-amount-component';
import { useApolloRebuildLifecycle } from './hooks/use-apollo-rebuild-lifecycle';
import { useEffectiveAuthToken } from './hooks/use-effective-auth-token';
import { IsAuthedContextProvider, useIsAuthed } from './is-authed-context';
import { LevelContainer } from './level-component';
import { MessagingContainer } from './messaging';
import { NetworkErrorContextProvider } from './network-error-context';
import {
  createUnauthorizedRetryLink,
  hasIdempotencyKey,
  shouldRetryOperation,
} from './retry-policy';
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

const BlinkClient: React.FC<PropsWithChildren> = ({ children }) => {
  const { appConfig } = useAppConfig();
  const effectiveToken = useEffectiveAuthToken();

  const [networkError, setNetworkError] = useState<ErrorLike | undefined>(undefined);
  const hasNetworkErrorRef = useRef<boolean>(false);

  const clearNetworkError = useCallback(() => {
    setNetworkError(undefined);
    hasNetworkErrorRef.current = false;
  }, []);

  const [apolloClient, setApolloClient] = useState<{
    client: ApolloClient;
    isAuthed: boolean;
  }>();

  const { registerActiveClient } = useApolloRebuildLifecycle(effectiveToken);

  useEffect(() => {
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

      const errorLink = new ErrorLink(({ error }) => {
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
        if (!hasNetworkErrorRef.current) {
          setNetworkError(error);
          hasNetworkErrorRef.current = true;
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
          persistedQueryLink,
          httpLink,
        ]),
      );

      /** A new client means a new connection, and possibly a new instance or token, so
       *  what the old one observed says nothing about this one. */
      resetBlinkServicesStatus();

      const cache = createCache();

      const persistor = new CachePersistor({
        cache,
        storage: new AsyncStorageWrapper(AsyncStorage),
        debug: __DEV__,

        persistenceMapper: async (_data) => {
          // TODO:
          // we should only store the last 20 transactions to keep the cache small
          // there could be other data to filter as well
          // filter your cached data and queries
          // return filteredData
          return _data;
        },
      });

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

      const SCHEMA_VERSION = '1';

      // Read the current version from AsyncStorage.
      const currentVersion = await loadString(SCHEMA_VERSION_KEY);

      if (currentVersion === SCHEMA_VERSION) {
        // Skip restore in self-custodial mode so the persisted custodial cache cannot leak.
        if (token) {
          await persistor.restore();
        }
      } else {
        // Otherwise, we'll want to purge the outdated persisted cache
        // and mark ourselves as having updated to the latest version.

        // init the DB. will be override if a cache exists
        await persistor.purge();
        await saveString(SCHEMA_VERSION_KEY, SCHEMA_VERSION);
      }

      if (token) {
        // Bound: passed bare, purge would run without its `this` and throw.
        client.onClearStore(() => persistor.purge());
      }

      registerActiveClient(client);
      setApolloClient({
        client,
        isAuthed: Boolean(token),
      });
      clearNetworkError();

      return () => client.cache.reset();
    })();
  }, [effectiveToken, appConfig.blinkInstance, clearNetworkError, registerActiveClient]);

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
                  networkError,
                  clearNetworkError,
                  token: appConfig.token,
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
