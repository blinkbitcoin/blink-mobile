import { ApolloClient, ApolloLink } from '@apollo/client';

import { createCache } from '@app/graphql/cache';
import {
  activateBeta,
  markTxLastSeenId,
  PreferredAmountCurrency,
  savePreferredAmountCurrency,
  setDeviceSessionCount,
  setInnerCircleCachedValue,
  setIntroducingCirclesModalShown,
  setUpgradeModalLastShownAt,
  updateCountryCode,
  updateDeviceSessionCount,
  updateMapLastCoords,
} from '@app/graphql/client-only-query';
import {
  BetaDocument,
  CountryCodeDocument,
  DeviceSessionCountDocument,
  InnerCircleValueDocument,
  IntroducingCirclesModalShownDocument,
  PreferredAmountCurrencyDocument,
  RegionDocument,
  TxLastSeenDocument,
  UpgradeModalLastShownAtDocument,
  WalletCurrency,
} from '@app/graphql/generated';

type ClientArg = Parameters<typeof savePreferredAmountCurrency>[0];

const createMockClient = (writeQueryImpl?: ClientArg['writeQuery']) => {
  const client = {
    writeQuery: writeQueryImpl ?? jest.fn(),
  } as ClientArg;
  return client;
};

describe('PreferredAmountCurrency', () => {
  it("Display is 'display'", () => {
    expect(PreferredAmountCurrency.Display).toBe('display');
  });

  it("Default is 'default'", () => {
    expect(PreferredAmountCurrency.Default).toBe('default');
  });
});

describe('savePreferredAmountCurrency', () => {
  it('writes Display preference and returns it', () => {
    const client = createMockClient();
    const result = savePreferredAmountCurrency(client, PreferredAmountCurrency.Display);

    expect(result).toBe(PreferredAmountCurrency.Display);
    expect(client.writeQuery).toHaveBeenCalledTimes(1);
  });

  it('writes Default preference and returns it', () => {
    const client = createMockClient();
    const result = savePreferredAmountCurrency(client, PreferredAmountCurrency.Default);

    expect(result).toBe(PreferredAmountCurrency.Default);
    expect(client.writeQuery).toHaveBeenCalledTimes(1);
  });

  it('returns null when writeQuery throws', () => {
    const client = createMockClient(() => {
      throw new Error('cache error');
    });
    const result = savePreferredAmountCurrency(client, PreferredAmountCurrency.Display);

    expect(result).toBeNull();
  });

  it('passes PreferredAmountCurrencyDocument as query arg', () => {
    const client = createMockClient();
    savePreferredAmountCurrency(client, PreferredAmountCurrency.Display);

    expect(client.writeQuery).toHaveBeenCalledWith(
      expect.objectContaining({ query: PreferredAmountCurrencyDocument }),
    );
  });
});

const createRealClient = () => new ApolloClient({ cache: createCache(), link: ApolloLink.empty() });

const createThrowingClient = () => {
  const error = new Error('cache error');
  return {
    error,
    client: {
      writeQuery: jest.fn(() => {
        throw error;
      }),
      readQuery: jest.fn(() => {
        throw error;
      }),
    } as unknown as ClientArg,
  };
};

describe('writers against a real cache', () => {
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  describe('activateBeta', () => {
    it('stores the beta flag', () => {
      const client = createRealClient();
      activateBeta(client, true);
      expect(client.readQuery({ query: BetaDocument })).toEqual({ beta: true });

      activateBeta(client, false);
      expect(client.readQuery({ query: BetaDocument })).toEqual({ beta: false });
    });

    it('warns instead of throwing when the write fails', () => {
      const { client } = createThrowingClient();
      expect(() => activateBeta(client, true)).not.toThrow();
      expect(warnSpy).toHaveBeenCalledWith('impossible to update beta');
    });
  });

  describe('updateCountryCode', () => {
    it('stores the country code', () => {
      const client = createRealClient();
      updateCountryCode(client, 'US');
      expect(client.readQuery({ query: CountryCodeDocument })).toEqual({
        countryCode: 'US',
      });
    });

    it('warns instead of throwing when the write fails', () => {
      const { client } = createThrowingClient();
      updateCountryCode(client, 'US');
      expect(warnSpy).toHaveBeenCalledWith('impossible to update country code');
    });
  });

  describe('updateMapLastCoords', () => {
    it('stores the region tagged as a Region', () => {
      const client = createRealClient();
      const region = { latitude: 1, longitude: 2, latitudeDelta: 3, longitudeDelta: 4 };
      updateMapLastCoords(client, region);
      expect(client.readQuery({ query: RegionDocument })).toEqual({
        region: { __typename: 'Region', ...region },
      });
    });

    it('warns instead of throwing when the write fails', () => {
      const { client } = createThrowingClient();
      updateMapLastCoords(client, {
        latitude: 1,
        longitude: 2,
        latitudeDelta: 3,
        longitudeDelta: 4,
      });
      expect(warnSpy).toHaveBeenCalledWith('impossible to update map last coords');
    });
  });

  describe('setIntroducingCirclesModalShown', () => {
    it('marks the modal as shown', () => {
      const client = createRealClient();
      expect(client.readQuery({ query: IntroducingCirclesModalShownDocument })).toEqual({
        introducingCirclesModalShown: false,
      });
      setIntroducingCirclesModalShown(client);
      expect(client.readQuery({ query: IntroducingCirclesModalShownDocument })).toEqual({
        introducingCirclesModalShown: true,
      });
    });

    it('warns instead of throwing when the write fails', () => {
      const { client } = createThrowingClient();
      setIntroducingCirclesModalShown(client);
      expect(warnSpy).toHaveBeenCalledWith('unable to update introducingCirclesModalShown');
    });
  });

  describe('setInnerCircleCachedValue', () => {
    it('stores the inner circle value', () => {
      const client = createRealClient();
      setInnerCircleCachedValue(client, 12);
      expect(client.readQuery({ query: InnerCircleValueDocument })).toEqual({
        innerCircleValue: 12,
      });
    });

    it('warns instead of throwing when the write fails', () => {
      const { client } = createThrowingClient();
      setInnerCircleCachedValue(client, 12);
      expect(warnSpy).toHaveBeenCalledWith('unable to update InnerCircleValueDocument');
    });
  });

  describe('setUpgradeModalLastShownAt', () => {
    it('stores and returns the timestamp', () => {
      const client = createRealClient();
      const iso = '2024-05-01T10:00:00.000Z';
      expect(setUpgradeModalLastShownAt(client, iso)).toBe(iso);
      expect(client.readQuery({ query: UpgradeModalLastShownAtDocument })).toEqual({
        upgradeModalLastShownAt: iso,
      });
    });

    it('clears the timestamp when given null', () => {
      const client = createRealClient();
      setUpgradeModalLastShownAt(client, '2024-05-01T10:00:00.000Z');
      expect(setUpgradeModalLastShownAt(client, null)).toBeNull();
      expect(client.readQuery({ query: UpgradeModalLastShownAtDocument })).toEqual({
        upgradeModalLastShownAt: null,
      });
    });

    it('returns null without warning when the write fails', () => {
      const { client } = createThrowingClient();
      expect(setUpgradeModalLastShownAt(client, '2024-05-01T10:00:00.000Z')).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe('savePreferredAmountCurrency', () => {
    it('stores the preference in the cache', () => {
      const client = createRealClient();
      savePreferredAmountCurrency(client, PreferredAmountCurrency.Display);
      expect(client.readQuery({ query: PreferredAmountCurrencyDocument })).toEqual({
        preferredAmountCurrency: 'display',
      });
    });
  });

  describe('setDeviceSessionCount', () => {
    it('stores and returns the count', () => {
      const client = createRealClient();
      expect(setDeviceSessionCount(client, 5)).toBe(5);
      expect(client.readQuery({ query: DeviceSessionCountDocument })).toEqual({
        deviceSessionCount: 5,
      });
    });

    it('returns null when the write fails', () => {
      const { client } = createThrowingClient();
      expect(setDeviceSessionCount(client, 5)).toBeNull();
    });
  });

  describe('updateDeviceSessionCount', () => {
    it('starts counting from the default of 0', () => {
      const client = createRealClient();
      expect(updateDeviceSessionCount(client)).toBe(1);
      expect(updateDeviceSessionCount(client)).toBe(2);
      expect(client.readQuery({ query: DeviceSessionCountDocument })).toEqual({
        deviceSessionCount: 2,
      });
    });

    it('resets the count to 0', () => {
      const client = createRealClient();
      setDeviceSessionCount(client, 9);
      expect(updateDeviceSessionCount(client, { reset: true })).toBe(0);
      expect(updateDeviceSessionCount(client, { reset: false })).toBe(1);
    });

    it('counts from 0 when the cached read returns nothing', () => {
      const writeQuery = jest.fn();
      const client = {
        readQuery: jest.fn(() => null),
        writeQuery,
      } as unknown as ClientArg;
      expect(updateDeviceSessionCount(client)).toBe(1);
      expect(writeQuery).toHaveBeenCalledWith({
        query: DeviceSessionCountDocument,
        data: { __typename: 'Query', deviceSessionCount: 1 },
      });
    });

    it('lets a read failure propagate, since only the write is guarded', () => {
      const { client, error } = createThrowingClient();
      expect(() => updateDeviceSessionCount(client)).toThrow(error);
    });
  });

  describe('markTxLastSeenId', () => {
    const readTxLastSeen = (client: ApolloClient, accountId: string) =>
      client.readQuery({ query: TxLastSeenDocument, variables: { accountId } });

    it('returns null and writes nothing when the id is empty', () => {
      const writeQuery = jest.fn();
      const client = { readQuery: jest.fn(), writeQuery } as unknown as ClientArg;
      expect(
        markTxLastSeenId({
          client,
          accountId: 'a1',
          currency: WalletCurrency.Btc,
          id: '',
        }),
      ).toBeNull();
      expect(writeQuery).not.toHaveBeenCalled();
    });

    it('records the BTC id and keeps the USD id empty on first write', () => {
      const client = createRealClient();
      expect(
        markTxLastSeenId({
          client,
          accountId: 'a1',
          currency: WalletCurrency.Btc,
          id: 'btc-1',
        }),
      ).toBe('btc-1');
      expect(readTxLastSeen(client, 'a1')).toEqual({
        txLastSeen: {
          __typename: 'TxLastSeen',
          accountId: 'a1',
          btcId: 'btc-1',
          usdId: '',
        },
      });
    });

    it("updates one currency while keeping the other's previous id", () => {
      const client = createRealClient();
      markTxLastSeenId({
        client,
        accountId: 'a1',
        currency: WalletCurrency.Btc,
        id: 'btc-1',
      });
      markTxLastSeenId({
        client,
        accountId: 'a1',
        currency: WalletCurrency.Usd,
        id: 'usd-1',
      });
      expect(readTxLastSeen(client, 'a1')).toEqual({
        txLastSeen: {
          __typename: 'TxLastSeen',
          accountId: 'a1',
          btcId: 'btc-1',
          usdId: 'usd-1',
        },
      });

      markTxLastSeenId({
        client,
        accountId: 'a1',
        currency: WalletCurrency.Btc,
        id: 'btc-2',
      });
      expect(readTxLastSeen(client, 'a1')).toEqual({
        txLastSeen: {
          __typename: 'TxLastSeen',
          accountId: 'a1',
          btcId: 'btc-2',
          usdId: 'usd-1',
        },
      });
      // other accounts are untouched
      expect(readTxLastSeen(client, 'a2')).toEqual({
        txLastSeen: { __typename: 'TxLastSeen', accountId: 'a2', btcId: '', usdId: '' },
      });
    });

    it('falls back to empty ids when there is no previous entry', () => {
      const writeQuery = jest.fn();
      const client = {
        readQuery: jest.fn(() => null),
        writeQuery,
      } as unknown as ClientArg;
      markTxLastSeenId({ client, accountId: 'a1', currency: WalletCurrency.Usd, id: 'u' });
      markTxLastSeenId({ client, accountId: 'a1', currency: WalletCurrency.Btc, id: 'b' });
      expect(writeQuery).toHaveBeenNthCalledWith(1, {
        query: TxLastSeenDocument,
        variables: { accountId: 'a1' },
        data: {
          __typename: 'Query',
          txLastSeen: {
            __typename: 'TxLastSeen',
            accountId: 'a1',
            btcId: '',
            usdId: 'u',
          },
        },
      });
      expect(writeQuery).toHaveBeenNthCalledWith(2, {
        query: TxLastSeenDocument,
        variables: { accountId: 'a1' },
        data: {
          __typename: 'Query',
          txLastSeen: {
            __typename: 'TxLastSeen',
            accountId: 'a1',
            btcId: 'b',
            usdId: '',
          },
        },
      });
    });

    it('logs and returns null when the cache throws', () => {
      const { client, error } = createThrowingClient();
      expect(
        markTxLastSeenId({
          client,
          accountId: 'a1',
          currency: WalletCurrency.Btc,
          id: 'x',
        }),
      ).toBeNull();
      expect(errorSpy).toHaveBeenCalledWith('Failed to mark transaction as seen:', error);
    });
  });
});
