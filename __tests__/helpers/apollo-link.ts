import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';

/**
 * The context Apollo Client 4 requires to run a link outside a client: the client the
 * request belongs to. Link specs only need one to exist, so a bare client serves.
 */
export const linkContext: ApolloLink.ExecuteContext = {
  client: new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() }),
};
