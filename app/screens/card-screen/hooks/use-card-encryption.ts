import { gql } from '@apollo/client';

import { useCardEncryptionPublicKeyLazyQuery } from '@app/graphql/generated';

gql`
  query cardEncryptionPublicKey {
    cardEncryptionPublicKey
  }
`;

type PublicKeyQueryOptions = NonNullable<Parameters<typeof useCardEncryptionPublicKeyLazyQuery>[0]>;

/** Apollo Client 4 takes the fetch policy on the hook, not on each call, so a caller that
 *  needs the key from the server every time says so here. */
export const useCardEncryption = (options?: Pick<PublicKeyQueryOptions, 'fetchPolicy'>) => {
  const [fetchPublicKey, { loading }] = useCardEncryptionPublicKeyLazyQuery(options);

  return { fetchPublicKey, loading };
};
