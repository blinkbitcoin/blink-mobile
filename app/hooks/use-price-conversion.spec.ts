// sort-imports-ignore

import type { useRealtimePriceQuery } from '@app/graphql/generated';
import { AccountType } from '@app/types/wallet';

type MockUseRealtimePriceResponse = Pick<ReturnType<typeof useRealtimePriceQuery>, 'data'>;
const mockUseRealtimePriceQuery = jest.fn<
  MockUseRealtimePriceResponse,
  Parameters<typeof useRealtimePriceQuery>
>();
const mockUseRealtimePriceUnauthedQuery = jest.fn().mockReturnValue({ data: undefined });
const mockUseAccountRegistry = jest.fn().mockReturnValue({ activeAccount: undefined });
const mockUseEffectiveDisplayCurrency = jest.fn().mockReturnValue({
  displayCurrency: 'NGN',
  setDisplayCurrency: jest.fn(),
  loading: false,
});
/** Defaulted at module scope, not only in `beforeEach`: one describe body below calls
 *  `renderHook` at collection time, before any hook has run. */
/** Supplies the display currency's fraction size, which is what makes the SDK's
 *  whole-unit rates comparable with the backend's minor-unit ones. */
const mockUseCurrencyList = jest.fn().mockReturnValue({
  currencyList: [
    { id: 'NGN', flag: '🇳🇬', name: 'Nigerian Naira', symbol: '₦', fractionDigits: 2 },
    { id: 'USD', flag: '🇺🇸', name: 'US Dollar', symbol: '$', fractionDigits: 2 },
  ],
  loading: false,
  isUnavailable: false,
});

const mockUseFiatRates = jest.fn().mockReturnValue({
  rates: [],
  fetchedAt: null,
  freshness: 'expired',
  hasSettled: true,
  refresh: jest.fn(),
});

import { usePriceConversion } from '@app/hooks/use-price-conversion';
import {
  type BtcMoneyAmount,
  type DisplayAmount,
  DisplayCurrency,
  toBtcMoneyAmount,
  toUsdMoneyAmount,
  type UsdMoneyAmount,
} from '@app/types/amounts';
import { RateFreshness } from '@app/types/price';
import { renderHook } from '@testing-library/react-native';

jest.mock('@app/graphql/generated', () => {
  return {
    ...jest.requireActual('@app/graphql/generated'),
    get useRealtimePriceQuery() {
      return mockUseRealtimePriceQuery;
    },
    useRealtimePriceUnauthedQuery: (...args: unknown[]) =>
      mockUseRealtimePriceUnauthedQuery(...args),
  };
});

jest.mock('@app/graphql/is-authed-context', () => ({ useIsAuthed: () => true }));
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));
jest.mock('@app/hooks/use-effective-display-currency', () => ({
  useEffectiveDisplayCurrency: () => mockUseEffectiveDisplayCurrency(),
}));
jest.mock('@app/self-custodial/providers/fiat-rates', () => ({
  useFiatRates: () => mockUseFiatRates(),
}));
jest.mock('@app/hooks/use-currency-list', () => ({
  useCurrencyList: () => mockUseCurrencyList(),
}));

const mockPriceData: MockUseRealtimePriceResponse = {
  data: {
    __typename: 'Query',
    me: {
      id: 'f2b1d23f-816c-51db-aea4-4b773cfdf7a7',
      __typename: 'User',
      defaultAccount: {
        __typename: 'ConsumerAccount',
        id: 'f2b1d0bf-816c-51db-aea4-4b773cfdf7a7',
        realtimePrice: {
          __typename: 'RealtimePrice',
          btcSatPrice: {
            __typename: 'PriceOfOneSatInMinorUnit',
            base: 10118784000000,
            offset: 12,
          },
          denominatorCurrency: 'NGN',
          id: 'f2b1d0bf-816c-51db-aea4-4b773cfdf7a7',
          timestamp: 1678314952,
          usdCentPrice: {
            __typename: 'PriceOfOneUsdCentInMinorUnit',
            base: 460434879,
            offset: 6,
          },
        },
      },
    },
  },
};

const SECONDS_PER_HOUR = 60 * 60;
const nowInSeconds = () => Math.floor(Date.now() / 1000);

/** The same NGN market as `mockPriceData`, in the shape the unauthed query returns, as
 *  the backend just served it: a self-custodial session ages it by this timestamp. */
const mockUnauthedNgnPrice = {
  __typename: 'RealtimePrice' as const,
  id: 'unauthed-ngn',
  timestamp: nowInSeconds(),
  denominatorCurrency: 'NGN',
  btcSatPrice: {
    __typename: 'PriceOfOneSatInMinorUnit' as const,
    base: 10118784000000,
    offset: 12,
  },
  usdCentPrice: {
    __typename: 'PriceOfOneUsdCentInMinorUnit' as const,
    base: 460434879,
    offset: 6,
  },
};

const oneThousandDollars: UsdMoneyAmount = toUsdMoneyAmount(100000); // $1,000
const oneThousandDollarsInSats: BtcMoneyAmount = toBtcMoneyAmount(4550299); // 4,550,299 sats
const oneThousandDollarsInNairaMinorUnits: DisplayAmount = {
  amount: 46043488,
  currency: DisplayCurrency,
  currencyCode: 'NGN',
}; // 460,434.88 Naira

const amounts = {
  oneThousandDollars,
  oneThousandDollarsInSats,
  oneThousandDollarsInNairaMinorUnits,
};

/** What the provider serves before anything has been stored, and outside a
 *  self-custodial session. */
const noSdkRates = {
  rates: [],
  fetchedAt: null,
  freshness: RateFreshness.Expired,
  /** Settled and empty — the SDK answered and its feed carries nothing for NGN. */
  hasSettled: true,
  refresh: jest.fn(),
};

/** One BTC is 150,000,000 NGN and 100,000 USD here, so a sat is 1.5 NGN — 150 kobo —
 *  and a US cent is 15 NGN, or 1,500 kobo. The app works in minor units throughout, so
 *  those are the numbers the conversions below produce. */
const sdkFeed = [
  { coin: 'USD', value: 100_000 },
  { coin: 'NGN', value: 150_000_000 },
];

const sdkRatesAt = (freshness: RateFreshness) => ({
  rates: sdkFeed,
  fetchedAt: 1_700_000_000_000,
  freshness,
  hasSettled: true,
  refresh: jest.fn(),
});

describe('usePriceConversion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });
    mockUseEffectiveDisplayCurrency.mockReturnValue({
      displayCurrency: 'NGN',
      setDisplayCurrency: jest.fn(),
      loading: false,
    });
    mockUseRealtimePriceUnauthedQuery.mockReturnValue({ data: undefined });
    mockUseFiatRates.mockReturnValue(noSdkRates);
  });

  it('should return null fields when no price is provided', async () => {
    mockUseRealtimePriceQuery.mockReturnValue({ data: undefined });

    const { result } = await renderHook(() => usePriceConversion());
    expect(result.current).toEqual(
      expect.objectContaining({
        convertMoneyAmount: undefined,
        usdPerSat: null,
      }),
    );
  });

  describe('convertMoneyAmount', () => {
    let convertMoneyAmount: NonNullable<
      ReturnType<typeof usePriceConversion>['convertMoneyAmount']
    >;

    beforeEach(async () => {
      mockUseRealtimePriceQuery.mockReturnValue(mockPriceData);

      const { result } = await renderHook(() => usePriceConversion());
      const converter = result.current.convertMoneyAmount;
      if (!converter) {
        throw new Error('convertMoneyAmount is undefined');
      }
      convertMoneyAmount = converter;
    });

    it('should make proper conversions', () => {
      // test all conversions
      for (const fromCurrency of Object.keys(amounts)) {
        for (const toCurrency of Object.keys(amounts)) {
          const fromAmount = amounts[fromCurrency as keyof typeof amounts];
          const toAmount = amounts[toCurrency as keyof typeof amounts];

          const convertedAmount = convertMoneyAmount(fromAmount, toAmount.currency);
          // expect amounts to be within .01% of each other due to rounding
          expect((toAmount.amount - convertedAmount.amount) / convertedAmount.amount).toBeLessThan(
            0.0001,
          );
        }
      }
    });

    it('should return input if the toCurrency is the same', () => {
      const amountsArray = Object.values(amounts);

      amountsArray.forEach((amount) => {
        expect(convertMoneyAmount(amount, amount.currency)).toBe(amount);
      });
    });
  });

  describe('displayCurrency', () => {
    it('comes from the effective adapter, not from the realtime price', async () => {
      mockUseRealtimePriceQuery.mockReturnValue(mockPriceData);
      mockUseEffectiveDisplayCurrency.mockReturnValue({
        displayCurrency: 'EUR',
        setDisplayCurrency: jest.fn(),
        loading: false,
      });

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.displayCurrency).toBe('EUR');
    });
  });

  describe('fetchPolicy', () => {
    it('authed query uses cache-and-network so account switches refresh', async () => {
      mockUseRealtimePriceQuery.mockReturnValue({ data: undefined });

      await renderHook(() => usePriceConversion());

      expect(mockUseRealtimePriceQuery).toHaveBeenCalledWith(
        expect.objectContaining({ fetchPolicy: 'cache-and-network' }),
      );
    });

    it('unauthed query uses cache-and-network so currency changes refresh', async () => {
      mockUseAccountRegistry.mockReturnValue({
        activeAccount: { id: 'self-custodial-1', type: AccountType.SelfCustodial },
      });
      mockUseRealtimePriceQuery.mockReturnValue({ data: undefined });

      await renderHook(() => usePriceConversion());

      expect(mockUseRealtimePriceUnauthedQuery).toHaveBeenCalledWith(
        expect.objectContaining({ fetchPolicy: 'cache-and-network' }),
      );
    });
  });

  describe('self-custodial isolation', () => {
    beforeEach(() => {
      mockUseAccountRegistry.mockReturnValue({
        activeAccount: { id: 'self-custodial-1', type: AccountType.SelfCustodial },
      });
    });

    it('skips the authed query when active account is self-custodial', async () => {
      mockUseRealtimePriceQuery.mockReturnValue({ data: undefined });

      await renderHook(() => usePriceConversion());

      expect(mockUseRealtimePriceQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: true }),
      );
    });

    it('forwards the effective display currency to the unauthed query', async () => {
      mockUseRealtimePriceQuery.mockReturnValue({ data: undefined });
      mockUseEffectiveDisplayCurrency.mockReturnValue({
        displayCurrency: 'JPY',
        setDisplayCurrency: jest.fn(),
        loading: false,
      });

      await renderHook(() => usePriceConversion());

      expect(mockUseRealtimePriceUnauthedQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: false,
          variables: { currency: 'JPY' },
        }),
      );
    });

    it('ignores a stale authed price even if the cache still serves it', async () => {
      mockUseRealtimePriceQuery.mockReturnValue(mockPriceData);
      mockUseRealtimePriceUnauthedQuery.mockReturnValue({ data: undefined });

      const { result } = await renderHook(() => usePriceConversion());

      // A converter exists — it falls back to sats rather than leaving screens without
      // one — but the authed price is not what is behind it.
      expect(result.current.isSatsOnly).toBe(true);
      expect(result.current.displayCurrency).toBe('SAT');
      expect(result.current.usdPerSat).toBeNull();
    });
  });

  describe('cached-currency guard', () => {
    it('discards a price whose denominatorCurrency differs from the preference', async () => {
      mockUseRealtimePriceQuery.mockReturnValue(mockPriceData);
      mockUseEffectiveDisplayCurrency.mockReturnValue({
        displayCurrency: 'EUR',
        setDisplayCurrency: jest.fn(),
        loading: false,
      });

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.convertMoneyAmount).toBeUndefined();
    });

    it('trusts a price whose denominatorCurrency matches the preference', async () => {
      mockUseRealtimePriceQuery.mockReturnValue(mockPriceData);
      mockUseEffectiveDisplayCurrency.mockReturnValue({
        displayCurrency: 'NGN',
        setDisplayCurrency: jest.fn(),
        loading: false,
      });

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.convertMoneyAmount).toBeDefined();
    });
  });

  describe('the SDK fiat feed', () => {
    beforeEach(() => {
      mockUseAccountRegistry.mockReturnValue({
        activeAccount: { id: 'self-custodial-1', type: AccountType.SelfCustodial },
      });
      mockUseRealtimePriceQuery.mockReturnValue({ data: undefined });
      mockUseRealtimePriceUnauthedQuery.mockReturnValue({ data: undefined });
    });

    it('prices a self-custodial account with the backend answering nothing', async () => {
      // The whole point of the phase: no Blink service is reachable here.
      mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Fresh));

      const { result } = await renderHook(() => usePriceConversion());

      const converted = result.current.convertMoneyAmount?.(
        toBtcMoneyAmount(1000),
        DisplayCurrency,
      );
      // 1,000 sats at 150 kobo each: 150,000 kobo, which renders as ₦1,500.00.
      expect(converted?.amount).toBe(150_000);
      expect(converted?.currencyCode).toBe('NGN');
    });

    it('stops asking the backend for a price once the SDK has one', async () => {
      mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Fresh));

      await renderHook(() => usePriceConversion());

      expect(mockUseRealtimePriceUnauthedQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: true }),
      );
    });

    it('still asks the backend for a currency the SDK feed cannot price', async () => {
      // The feed's own gap, not an outage: an exotic code the backend carries and the
      // SDK does not.
      mockUseEffectiveDisplayCurrency.mockReturnValue({
        displayCurrency: 'ZWL',
        setDisplayCurrency: jest.fn(),
        loading: false,
      });
      mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Fresh));

      await renderHook(() => usePriceConversion());

      expect(mockUseRealtimePriceUnauthedQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: false, variables: { currency: 'ZWL' } }),
      );
    });

    it('still prices off a stale feed, and says it is stale', async () => {
      mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Stale));

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.convertMoneyAmount).toBeDefined();
      expect(result.current.priceFreshness).toBe(RateFreshness.Stale);
    });

    it('refuses an expired feed and falls back to the backend', async () => {
      mockUseFiatRates.mockReturnValue({
        ...sdkRatesAt(RateFreshness.Expired),
      });
      mockUseRealtimePriceUnauthedQuery.mockReturnValue({
        data: { realtimePrice: mockUnauthedNgnPrice },
      });

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.convertMoneyAmount).toBeDefined();
      expect(result.current.priceFreshness).toBe(RateFreshness.Fresh);
    });

    /** The cache keeps the last answer when a refresh fails, so with Blink unreachable
     *  the backend price on hand can be days old. */
    describe('a backend price the cache has held for a while', () => {
      const backendPriceServedHoursAgo = (hours: number) => ({
        data: {
          realtimePrice: {
            ...mockUnauthedNgnPrice,
            timestamp: nowInSeconds() - hours * SECONDS_PER_HOUR,
          },
        },
      });

      it('is not taken for a fresh price once it is two days old', async () => {
        mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Expired));
        mockUseRealtimePriceUnauthedQuery.mockReturnValue(backendPriceServedHoursAgo(48));

        const { result } = await renderHook(() => usePriceConversion());

        expect(result.current.isSatsOnly).toBe(true);
        expect(result.current.displayCurrency).toBe('SAT');
        expect(result.current.priceFreshness).toBe(RateFreshness.Expired);
        expect(
          result.current.convertMoneyAmount?.(toBtcMoneyAmount(1000), DisplayCurrency),
        ).toEqual({ amount: 1000, currency: DisplayCurrency, currencyCode: 'SAT' });
      });

      it('still prices the wallet within the day, and says it is stale', async () => {
        mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Expired));
        mockUseRealtimePriceUnauthedQuery.mockReturnValue(backendPriceServedHoursAgo(3));

        const { result } = await renderHook(() => usePriceConversion());

        expect(result.current.isSatsOnly).toBe(false);
        expect(result.current.displayCurrency).toBe('NGN');
        expect(result.current.priceFreshness).toBe(RateFreshness.Stale);
      });

      it('waits rather than falling back to sats while the refresh is in flight', async () => {
        mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Expired));
        mockUseRealtimePriceUnauthedQuery.mockReturnValue({
          ...backendPriceServedHoursAgo(48),
          loading: true,
        });

        const { result } = await renderHook(() => usePriceConversion());

        expect(result.current.isSatsOnly).toBe(false);
        expect(result.current.priceStatus).toBe('pending');
        expect(result.current.convertMoneyAmount).toBeUndefined();
      });

      it('is still read as current by a custodial session, whose only source it is', async () => {
        mockUseAccountRegistry.mockReturnValue({
          activeAccount: { id: 'custodial-1', type: AccountType.Custodial },
        });
        mockUseRealtimePriceQuery.mockReturnValue({
          data: {
            __typename: 'Query',
            me: {
              __typename: 'User',
              id: 'custodial-user',
              defaultAccount: {
                __typename: 'ConsumerAccount',
                id: 'custodial-account',
                realtimePrice: {
                  ...mockUnauthedNgnPrice,
                  timestamp: nowInSeconds() - 48 * SECONDS_PER_HOUR,
                },
              },
            },
          },
        });

        const { result } = await renderHook(() => usePriceConversion());

        expect(result.current.convertMoneyAmount).toBeDefined();
        expect(result.current.priceFreshness).toBe(RateFreshness.Fresh);
      });
    });

    it('leaves a custodial account on the backend price', async () => {
      mockUseAccountRegistry.mockReturnValue({
        activeAccount: { id: 'custodial-1', type: AccountType.Custodial },
      });
      // A feed is in memory from a self-custodial account on the same device; it must
      // not reach the custodial session, whose price is the backend's.
      mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Fresh));
      mockUseRealtimePriceQuery.mockReturnValue({ data: undefined });

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.convertMoneyAmount).toBeUndefined();
    });

    it('prefers the SDK when both sources answer and they disagree', async () => {
      // Both quote the same market, so preferring the source that survives an outage
      // keeps an amount from changing meaning as services come and go.
      mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Fresh));
      mockUseRealtimePriceUnauthedQuery.mockReturnValue({
        data: {
          realtimePrice: {
            ...mockUnauthedNgnPrice,
            // Half the SDK's rate: 0.75 NGN per sat instead of 1.5.
            btcSatPrice: { ...mockUnauthedNgnPrice.btcSatPrice, base: 750_000_000_000 },
          },
        },
      });

      const { result } = await renderHook(() => usePriceConversion());

      expect(
        result.current.convertMoneyAmount?.(toBtcMoneyAmount(1000), DisplayCurrency)?.amount,
      ).toBe(150_000);
    });

    it('reads Expired when neither source can price the account', async () => {
      mockUseFiatRates.mockReturnValue(noSdkRates);

      const { result } = await renderHook(() => usePriceConversion());

      // Expired is about the rate, not about the converter: the sats fallback below
      // supplies one so no screen is left waiting on a price that is not coming.
      expect(result.current.priceFreshness).toBe(RateFreshness.Expired);
      expect(result.current.priceStatus).toBe('unavailable');
    });
  });

  describe('when nothing can price the wallet', () => {
    beforeEach(() => {
      mockUseAccountRegistry.mockReturnValue({
        activeAccount: { id: 'self-custodial-1', type: AccountType.SelfCustodial },
      });
      mockUseRealtimePriceQuery.mockReturnValue({ data: undefined });
      mockUseRealtimePriceUnauthedQuery.mockReturnValue({
        data: undefined,
        loading: false,
      });
      // Settled and empty: the SDK answered, and its feed does not carry NGN.
      mockUseFiatRates.mockReturnValue(noSdkRates);
    });

    it('gives a converter instead of undefined, so no screen can spin forever', async () => {
      // This is the whole point: `receive-screen` and `use-payment-request` both bail
      // on a missing converter, and a healthy wallet whose currency nothing can price
      // used to sit on a loader indefinitely.
      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.convertMoneyAmount).toBeDefined();
      expect(result.current.isSatsOnly).toBe(true);
    });

    it('states a Bitcoin amount in sats, one for one', async () => {
      const { result } = await renderHook(() => usePriceConversion());

      const converted = result.current.convertMoneyAmount?.(
        toBtcMoneyAmount(1000),
        DisplayCurrency,
      );
      expect(converted?.amount).toBe(1000);
      expect(converted?.currencyCode).toBe('SAT');
    });

    it('round-trips back to Bitcoin without drift', async () => {
      const { result } = await renderHook(() => usePriceConversion());
      const convert = result.current.convertMoneyAmount;

      /** Taken off the amount rather than imported: `WalletCurrency` is a value on the
       *  mocked `@app/graphql/generated`, and importing it here would load that module
       *  before the mocks above are initialised. */
      const btc = toBtcMoneyAmount(2500);
      if (!convert) throw new Error('no converter');
      const asDisplay = convert(btc, DisplayCurrency);
      expect(convert(asDisplay, btc.currency).amount).toBe(2500);
    });

    it('reports sats as the display currency, not the unpriceable preference', async () => {
      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.displayCurrency).toBe('SAT');
    });

    it('still reports the price as unavailable', async () => {
      // The converter exists, but there is no fiat price. Callers keyed on this — the
      // balance header's sats fallback — must not start behaving as though there were.
      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.priceStatus).toBe('unavailable');
    });

    it('leaves the dollar legs unknown rather than inventing them', async () => {
      // Expressing a held USDB balance in sats needs the very rate that is missing.
      const { result } = await renderHook(() => usePriceConversion());

      expect(
        result.current.convertMoneyAmount?.(toUsdMoneyAmount(100), DisplayCurrency)?.amount,
      ).toBeNaN();
    });

    it('does not engage while a source is still trying', async () => {
      // Sats would flash up and then be replaced by the real currency a moment later.
      mockUseFiatRates.mockReturnValue({ ...noSdkRates, hasSettled: false });

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.isSatsOnly).toBe(false);
      expect(result.current.convertMoneyAmount).toBeUndefined();
    });

    it('does not engage for a custodial account', async () => {
      // Its only source is the backend, which may still be retried; today's behaviour
      // there is to keep waiting rather than change denomination.
      mockUseAccountRegistry.mockReturnValue({
        activeAccount: { id: 'custodial-1', type: AccountType.Custodial },
      });

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.isSatsOnly).toBe(false);
      expect(result.current.convertMoneyAmount).toBeUndefined();
    });

    it('steps aside the moment a real rate arrives', async () => {
      mockUseFiatRates.mockReturnValue(sdkRatesAt(RateFreshness.Fresh));

      const { result } = await renderHook(() => usePriceConversion());

      expect(result.current.isSatsOnly).toBe(false);
      expect(result.current.displayCurrency).toBe('NGN');
    });
  });
});
