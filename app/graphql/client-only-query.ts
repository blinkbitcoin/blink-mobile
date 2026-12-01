import { type ApolloClient, gql } from '@apollo/client';
import type { CountryCode } from 'libphonenumber-js/mobile';
import type { Region } from 'react-native-maps';

import {
  BetaDocument,
  type BetaQuery,
  CountryCodeDocument,
  type CountryCodeQuery,
  DeviceSessionCountDocument,
  type DeviceSessionCountQuery,
  InnerCircleValueDocument,
  type InnerCircleValueQuery,
  IntroducingCirclesModalShownDocument,
  type IntroducingCirclesModalShownQuery,
  PreferredAmountCurrencyDocument,
  type PreferredAmountCurrencyQuery,
  RegionDocument,
  type RegionQuery,
  TxLastSeenDocument,
  type TxLastSeenQuery,
  UpgradeModalLastShownAtDocument,
  type UpgradeModalLastShownAtQuery,
  WalletCurrency,
} from './generated';

export default gql`
  # Legacy read-only source for the "always hide balance" setting, which now lives in
  # PersistentState. Kept so HideAmountContainer can adopt the value one last time for
  # users upgrading from an older build; removable after a couple of releases.
  query hideBalance {
    hideBalance @client
  }

  query beta {
    beta @client
  }

  query countryCode {
    countryCode @client
  }

  query region {
    region @client {
      latitude
      longitude
      latitudeDelta
      longitudeDelta
    }
  }

  query introducingCirclesModalShown {
    introducingCirclesModalShown @client
  }

  query innerCircleValue {
    innerCircleValue @client
  }

  query upgradeModalLastShownAt {
    upgradeModalLastShownAt @client
  }

  query deviceSessionCount {
    deviceSessionCount @client
  }

  query preferredAmountCurrency {
    preferredAmountCurrency @client
  }

  query txLastSeen($accountId: ID!) {
    txLastSeen(accountId: $accountId) @client {
      accountId
      btcId
      usdId
    }
  }
`;

export const activateBeta = (client: ApolloClient, status: boolean) => {
  try {
    client.writeQuery<BetaQuery>({
      query: BetaDocument,
      data: {
        __typename: 'Query',
        beta: status,
      },
    });
  } catch {
    // biome-ignore lint/suspicious/noConsole: intentional diagnostic for a failed Apollo cache write
    console.warn('impossible to update beta');
  }
};

export const updateCountryCode = (client: ApolloClient, countryCode: CountryCode) => {
  try {
    client.writeQuery<CountryCodeQuery>({
      query: CountryCodeDocument,
      data: {
        __typename: 'Query',
        countryCode,
      },
    });
  } catch {
    // biome-ignore lint/suspicious/noConsole: intentional diagnostic for a failed Apollo cache write
    console.warn('impossible to update country code');
  }
};

export const updateMapLastCoords = (client: ApolloClient, region: Region) => {
  try {
    client.writeQuery<RegionQuery>({
      query: RegionDocument,
      data: {
        __typename: 'Query',
        region: {
          __typename: 'Region',
          ...region,
        },
      },
    });
  } catch {
    // biome-ignore lint/suspicious/noConsole: intentional diagnostic for a failed Apollo cache write
    console.warn('impossible to update map last coords');
  }
};

export const setIntroducingCirclesModalShown = (client: ApolloClient) => {
  try {
    client.writeQuery<IntroducingCirclesModalShownQuery>({
      query: IntroducingCirclesModalShownDocument,
      data: {
        __typename: 'Query',
        introducingCirclesModalShown: true,
      },
    });
  } catch {
    // biome-ignore lint/suspicious/noConsole: intentional diagnostic for a failed Apollo cache write
    console.warn('unable to update introducingCirclesModalShown');
  }
};

export const setInnerCircleCachedValue = (client: ApolloClient, innerCircleValue: number) => {
  try {
    client.writeQuery<InnerCircleValueQuery>({
      query: InnerCircleValueDocument,
      data: {
        __typename: 'Query',
        innerCircleValue,
      },
    });
  } catch {
    // biome-ignore lint/suspicious/noConsole: intentional diagnostic for a failed Apollo cache write
    console.warn('unable to update InnerCircleValueDocument');
  }
};

export const setUpgradeModalLastShownAt = (
  client: ApolloClient,
  isoDatetime: string | null,
): string | null => {
  try {
    client.writeQuery<UpgradeModalLastShownAtQuery>({
      query: UpgradeModalLastShownAtDocument,
      data: {
        __typename: 'Query',
        upgradeModalLastShownAt: isoDatetime,
      },
    });
    return isoDatetime;
  } catch {
    return null;
  }
};

export const PreferredAmountCurrency = {
  Display: 'display',
  Default: 'default',
} as const;
export type PreferredAmountCurrency =
  (typeof PreferredAmountCurrency)[keyof typeof PreferredAmountCurrency];

export const savePreferredAmountCurrency = (
  client: ApolloClient,
  currency: PreferredAmountCurrency,
): PreferredAmountCurrency | null => {
  try {
    client.writeQuery<PreferredAmountCurrencyQuery>({
      query: PreferredAmountCurrencyDocument,
      data: { __typename: 'Query', preferredAmountCurrency: currency },
    });
    return currency;
  } catch {
    return null;
  }
};

export const setDeviceSessionCount = (client: ApolloClient, count: number): number | null => {
  try {
    client.writeQuery<DeviceSessionCountQuery>({
      query: DeviceSessionCountDocument,
      data: { __typename: 'Query', deviceSessionCount: count },
    });
    return count;
  } catch {
    return null;
  }
};

export const updateDeviceSessionCount = (
  client: ApolloClient,
  { reset = false }: { reset?: boolean } = {},
): number | null => {
  if (reset) return setDeviceSessionCount(client, 0);

  const prev =
    client.readQuery<DeviceSessionCountQuery>({
      query: DeviceSessionCountDocument,
    })?.deviceSessionCount ?? 0;

  return setDeviceSessionCount(client, prev + 1);
};

export const markTxLastSeenId = ({
  client,
  accountId,
  currency,
  id,
}: {
  client: ApolloClient;
  accountId: string;
  currency: WalletCurrency;
  id: string;
}): string | null => {
  try {
    if (!id) return null;

    const prev = client.readQuery<TxLastSeenQuery>({
      query: TxLastSeenDocument,
      variables: { accountId },
    });

    client.writeQuery<TxLastSeenQuery>({
      query: TxLastSeenDocument,
      variables: { accountId },
      data: {
        __typename: 'Query',
        txLastSeen: {
          __typename: 'TxLastSeen',
          accountId,
          btcId: currency === WalletCurrency.Btc ? id : (prev?.txLastSeen?.btcId ?? ''),
          usdId: currency === WalletCurrency.Usd ? id : (prev?.txLastSeen?.usdId ?? ''),
        },
      },
    });

    return id;
  } catch (err) {
    // biome-ignore lint/suspicious/noConsole: intentional diagnostic for a failed Apollo cache write
    console.error('Failed to mark transaction as seen:', err);
    return null;
  }
};
