import { gql } from '@apollo/client';

import { type ApiKeysQuery, Scope, useApiKeysQuery } from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import type { TranslationFunctions } from '@app/i18n/i18n-types';

gql`
  query apiKeys {
    me {
      id
      apiKeys {
        id
        name
        createdAt
        revoked
        expired
        lastUsedAt
        expiresAt
        scopes
        readOnly
      }
    }
  }

  mutation apiKeyCreate($input: ApiKeyCreateInput!) {
    apiKeyCreate(input: $input) {
      apiKey {
        id
        name
        createdAt
        revoked
        expired
        lastUsedAt
        expiresAt
        scopes
        readOnly
      }
      apiKeySecret
    }
  }

  mutation apiKeyRevoke($input: ApiKeyRevokeInput!) {
    apiKeyRevoke(input: $input) {
      apiKey {
        id
        name
        createdAt
        revoked
        expired
        lastUsedAt
        expiresAt
        scopes
        readOnly
      }
    }
  }
`;

export type ApiKeyItem = NonNullable<ApiKeysQuery['me']>['apiKeys'][number];

export type ApiKeyStatus = 'active' | 'revoked' | 'expired';

export const apiKeyStatus = (apiKey: ApiKeyItem): ApiKeyStatus => {
  if (apiKey.revoked) return 'revoked';
  if (apiKey.expired) return 'expired';
  return 'active';
};

export const formatScopes = (scopes: readonly Scope[], LL: TranslationFunctions): string => {
  const labels: Record<Scope, string> = {
    [Scope.Read]: LL.ApiScreen.scopeRead(),
    [Scope.Receive]: LL.ApiScreen.scopeReceive(),
    [Scope.Write]: LL.ApiScreen.scopeWrite(),
  };
  return scopes
    .map((scope) => labels[scope])
    .filter(Boolean)
    .join(', ');
};

export const useApiKeysList = () => {
  const isAuthed = useIsAuthed();
  // cache-and-network so keys revoked or expired outside the app show up on
  // revisit; loading is only surfaced before the first data arrives
  const { data, loading, error } = useApiKeysQuery({
    skip: !isAuthed,
    fetchPolicy: 'cache-and-network',
  });

  const apiKeys = [...(data?.me?.apiKeys ?? [])].sort(
    (a, b) => Number(b.createdAt) - Number(a.createdAt),
  );
  const activeKeys = apiKeys.filter((apiKey) => apiKeyStatus(apiKey) === 'active');
  const inactiveKeys = apiKeys.filter((apiKey) => apiKeyStatus(apiKey) !== 'active');

  return { activeKeys, inactiveKeys, loading: loading && !data, hasError: Boolean(error) };
};
