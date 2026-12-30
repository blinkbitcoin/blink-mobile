import React from 'react';

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { renderHook, waitFor } from '@testing-library/react-native';

import { usePriceConversion } from '@app/hooks/use-price-conversion';
import { listFiatCurrencies, listFiatRates } from '@app/self-custodial/bridge/fiat';
import { SelfCustodialFiatRatesProvider } from '@app/self-custodial/providers/fiat-rates';
import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { usePersistentStateContext } from '@app/store/persistent-state';
import { withSelfCustodialFiatCurrencies } from '@app/store/persistent-state/self-custodial-fiat-currencies';
import { withSelfCustodialFiatRates } from '@app/store/persistent-state/self-custodial-fiat-rates';
import { defaultPersistentState } from '@app/store/persistent-state/state-migrations';
import { DisplayCurrency, toBtcMoneyAmount } from '@app/types/amounts';

import { flushEffects } from '../../helpers/flush-effects';

/**
 * The case the whole price phase exists for: a cold start with every Blink service
 * unreachable. Nothing is in the Apollo cache — it is deliberately never restored
 * without an auth token — and the SDK's own fiat cache is in memory, so it is empty too.
 * Only what this device persisted stands between the user and a wallet that cannot show
 * a balance.
 *
 * Unlike the sibling specs, this one wires the real provider to the real hook; the
 * seam between them is the thing under test.
 */

jest.mock('@app/self-custodial/bridge/fiat', () => ({
  listFiatRates: jest.fn(),
  listFiatCurrencies: jest.fn(),
}));
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: jest.fn(),
}));
jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: jest.fn(),
}));
jest.mock('@app/self-custodial/logging', () => ({ recordErrorOnce: jest.fn() }));
jest.mock('@app/graphql/is-authed-context', () => ({ useIsAuthed: () => false }));
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({
    activeAccount: { id: 'self-custodial-1', type: 'self-custodial' },
  }),
}));
jest.mock('@app/hooks/use-effective-display-currency', () => ({
  useEffectiveDisplayCurrency: () => ({
    displayCurrency: 'NGN',
    setDisplayCurrency: jest.fn(),
    loading: false,
  }),
}));
/** Every backend query is dead in this scenario. */
jest.mock('@app/graphql/generated', () => ({
  useRealtimePriceQuery: () => ({ data: undefined, loading: false }),
  useRealtimePriceUnauthedQuery: () => ({ data: undefined, loading: false }),
  /** The currency list is a Blink service too, so it answers nothing here. The
   *  fraction size has to come from the copy this device persisted. */
  useCurrencyListQuery: () => ({ data: undefined, loading: false }),
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
}));

const mockedListFiatRates = listFiatRates as jest.MockedFunction<typeof listFiatRates>;
const mockedListFiatCurrencies = listFiatCurrencies as jest.MockedFunction<
  typeof listFiatCurrencies
>;
const mockedUseWallet = useSelfCustodialWallet as jest.MockedFunction<
  typeof useSelfCustodialWallet
>;
const mockedUsePersistentState = usePersistentStateContext as jest.MockedFunction<
  typeof usePersistentStateContext
>;

/** One BTC is 150,000,000 NGN, so a sat is 1.5 NGN — 150 kobo, which is the unit the
 *  app works in. */
const feed = [
  { coin: 'USD', value: 100_000 },
  { coin: 'NGN', value: 150_000_000 },
];

/** Persisted beside the rates, and needed with them: Breez quotes whole units, so the
 *  fraction size is what makes them comparable with the backend's minor-unit price. */
const persistedCurrencies = [
  { id: 'NGN', flag: '🇳🇬', name: 'Nigerian Naira', symbol: '₦', fractionDigits: 2 },
  { id: 'USD', flag: '🇺🇸', name: 'US Dollar', symbol: '$', fractionDigits: 2 },
];

const storedWith = (rates: typeof feed, fetchedAt: number) =>
  withSelfCustodialFiatCurrencies(
    withSelfCustodialFiatRates(defaultPersistentState, { rates, fetchedAt }),
    { currencies: persistedCurrencies, fetchedAt },
  );

const wrapperWith = (state: typeof defaultPersistentState) => {
  mockedUsePersistentState.mockImplementation(
    () =>
      ({
        persistentState: state,
        updateState: jest.fn(),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      }) as any,
  );
  const Wrapper: React.FC<React.PropsWithChildren> = ({ children }) => (
    <SelfCustodialFiatRatesProvider>{children}</SelfCustodialFiatRatesProvider>
  );
  return Wrapper;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const connectedSdk = {} as any;

describe('a cold start with every Blink service unreachable', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseWallet.mockReturnValue({ sdk: connectedSdk } as ReturnType<
      typeof useSelfCustodialWallet
    >);
    // The SDK's fiat feed is unreachable too, which is the harshest case.
    mockedListFiatRates.mockRejectedValue(new Error('offline'));
    mockedListFiatCurrencies.mockRejectedValue(new Error('offline'));
  });

  it('falls back to sats when the rates were stored without the currency metadata', async () => {
    // Rates alone cannot be converted to fiat: Breez quotes whole units and the app
    // works in minor ones, so without a fraction size the figure would be out by a
    // factor of a hundred. Guessing is refused — and the sats fallback catches it, so
    // the two mechanisms compose rather than leaving a screen with no converter.
    const ratesOnly = withSelfCustodialFiatRates(defaultPersistentState, {
      rates: feed,
      fetchedAt: Date.now(),
    });

    const { result } = renderHook(() => usePriceConversion(), {
      wrapper: wrapperWith(ratesOnly),
    });
    await flushEffects();

    expect(result.current.isSatsOnly).toBe(true);
    expect(
      result.current.convertMoneyAmount?.(toBtcMoneyAmount(1000), DisplayCurrency)?.amount,
    ).toBe(1000);
  });

  it('converts a balance from the feed this device persisted', async () => {
    const state = storedWith(feed, Date.now());

    const { result } = renderHook(() => usePriceConversion(), {
      wrapper: wrapperWith(state),
    });
    await flushEffects();

    const converted = result.current.convertMoneyAmount?.(toBtcMoneyAmount(1000), DisplayCurrency);
    // 1,000 sats at 150 kobo each: 150,000 kobo, which renders as ₦1,500.00.
    expect(converted?.amount).toBe(150_000);
    expect(converted?.currencyCode).toBe('NGN');
  });

  it('keeps converting after the refresh has failed', async () => {
    const state = storedWith(feed, Date.now());

    const { result } = renderHook(() => usePriceConversion(), {
      wrapper: wrapperWith(state),
    });

    // A failed refresh is answered by the feed already in hand, not by blanking it.
    await flushEffects();
    expect(mockedListFiatRates).toHaveBeenCalled();
    expect(result.current.convertMoneyAmount).toBeDefined();
    expect(result.current.priceFreshness).toBe('fresh');
  });

  it('marks a day-old persisted feed stale, and still converts from it', async () => {
    const state = storedWith(feed, Date.now() - 2 * 60 * 60 * 1000);

    const { result } = renderHook(() => usePriceConversion(), {
      wrapper: wrapperWith(state),
    });
    await flushEffects();

    expect(result.current.priceFreshness).toBe('stale');
    expect(result.current.convertMoneyAmount).toBeDefined();
  });

  it('reports Unavailable, not a permanent Pending, when nothing was ever stored', async () => {
    // What stops the home balance spinning forever: the caller can tell that no rate
    // is coming. The converter below still exists, in sats.
    const { result } = renderHook(() => usePriceConversion(), {
      wrapper: wrapperWith(defaultPersistentState),
    });

    await waitFor(() => expect(result.current.priceStatus).toBe('unavailable'));
    expect(result.current.usdPerSat).toBeNull();
  });

  it('falls back to sats rather than leaving screens without a converter', async () => {
    // The worst case this whole phase exists for: a device that has never held a rate,
    // with nothing reachable to supply one. Receive and send both bail on a missing
    // converter, so without this they spin on a wallet that is otherwise healthy.
    const { result } = renderHook(() => usePriceConversion(), {
      wrapper: wrapperWith(defaultPersistentState),
    });

    await waitFor(() => expect(result.current.isSatsOnly).toBe(true));
    expect(result.current.displayCurrency).toBe('SAT');
    expect(
      result.current.convertMoneyAmount?.(toBtcMoneyAmount(1000), DisplayCurrency)?.amount,
    ).toBe(1000);
  });

  it('withholds a figure priced off a feed older than a day', async () => {
    const state = storedWith(feed, Date.now() - 25 * 60 * 60 * 1000);

    const { result } = renderHook(() => usePriceConversion(), {
      wrapper: wrapperWith(state),
    });

    // A day-old rate presented as today's is worse than no figure at all, so the fiat
    // price is withheld — and the amounts fall back to sats rather than disappearing.
    await flushEffects();
    expect(result.current.priceStatus).toBe('unavailable');
    expect(result.current.isSatsOnly).toBe(true);
    expect(result.current.displayCurrency).toBe('SAT');
  });
});
