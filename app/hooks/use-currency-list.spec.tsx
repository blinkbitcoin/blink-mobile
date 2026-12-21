import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider, useQuery } from '@apollo/client/react';
import { CurrencyListDocument } from '@app/graphql/generated';
import { useCurrencyList } from '@app/hooks/use-currency-list';
import { AccountType } from '@app/types/wallet';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { renderHook, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Observable } from 'rxjs';

const mockUseCurrencyListQuery = jest.fn();
const mockUseAccountRegistry = jest.fn();
const mockUseFiatRates = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual<object>('@app/graphql/generated'),
  useCurrencyListQuery: (options: unknown) => mockUseCurrencyListQuery(options),
}));
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));
jest.mock('@app/self-custodial/providers/fiat-rates', () => ({
  useFiatRates: () => mockUseFiatRates(),
}));

/** Breez's own wording, which is the raw ISO 4217 column: inconsistent, and for some
 *  currencies in the issuing country's language ("Peso Colombiano"). */
const sdkList = [
  { id: 'USD', flag: '🇺🇸', name: 'US Dollar', symbol: '$', fractionDigits: 2 },
  { id: 'NGN', flag: '🇳🇬', name: 'Naira', symbol: '₦', fractionDigits: 2 },
  { id: 'COP', flag: '🇨🇴', name: 'Peso Colombiano', symbol: '$', fractionDigits: 2 },
];

const backendList = [{ id: 'EUR', flag: '🇪🇺', name: 'Euro', symbol: '€', fractionDigits: 2 }];

/** What the backend answers for the same codes the SDK carries. */
const backendNames = [
  { id: 'NGN', flag: '🇳🇬', name: 'Nigerian Naira', symbol: '₦', fractionDigits: 2 },
  { id: 'COP', flag: '🇨🇴', name: 'Colombian Peso', symbol: '$', fractionDigits: 2 },
];

const selfCustodial = () =>
  mockUseAccountRegistry.mockReturnValue({
    activeAccount: { id: 'self-custodial-1', type: AccountType.SelfCustodial },
  });

const custodial = () =>
  mockUseAccountRegistry.mockReturnValue({
    activeAccount: { id: 'custodial-1', type: AccountType.Custodial },
  });

const fiatRates = (currencies: typeof sdkList, hasSettled = true) =>
  mockUseFiatRates.mockReturnValue({ currencies, hasSettled });

describe('useCurrencyList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    custodial();
    fiatRates([]);
    mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: false });
  });

  it('serves the SDK list to a self-custodial account', async () => {
    selfCustodial();
    fiatRates(sdkList);

    const { result } = await renderHook(() => useCurrencyList());

    expect(result.current.currencyList).toEqual(sdkList);
    expect(result.current.loading).toBe(false);
  });

  it('still asks the backend when the SDK has a list, since its entries win', async () => {
    // Breez carries the raw ISO 4217 names; the backend's are the uniformly
    // country-qualified ones the picker has always shown.
    selfCustodial();
    fiatRates(sdkList);

    await renderHook(() => useCurrencyList());

    expect(mockUseCurrencyListQuery).toHaveBeenCalledWith(
      expect.objectContaining({ fetchPolicy: 'cache-first' }),
    );
  });

  it('asks the backend once, however many consumers mount', async () => {
    // Every price conversion and every display-currency consumer runs this hook, so a
    // policy that goes to the network per mount sends a request each time a screen
    // opens. This drives the real Apollo client and counts what reaches the link.
    let requests = 0;
    const link = new ApolloLink(
      () =>
        new Observable((observer) => {
          requests += 1;
          observer.next({
            data: {
              currencyList: backendNames.map((entry) => ({
                __typename: 'Currency',
                ...entry,
              })),
            },
          });
          observer.complete();
        }),
    );
    const client = new ApolloClient({ link, cache: new InMemoryCache() });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ApolloProvider client={client}>{children}</ApolloProvider>
    );
    mockUseCurrencyListQuery.mockImplementation((options) =>
      useQuery(CurrencyListDocument, options as useQuery.Options),
    );

    const first = await renderHook(() => useCurrencyList(), { wrapper });
    await waitFor(() => expect(first.result.current.currencyList).toHaveLength(2));
    await first.unmount();
    const second = await renderHook(() => useCurrencyList(), { wrapper });

    expect(second.result.current.currencyList.map((entry) => entry.id)).toEqual(['NGN', 'COP']);
    expect(requests).toBe(1);
  });

  describe('wording', () => {
    it("takes the backend's names over the SDK's", async () => {
      selfCustodial();
      fiatRates(sdkList);
      mockUseCurrencyListQuery.mockReturnValue({
        data: { currencyList: backendNames },
        loading: false,
      });

      const { result } = await renderHook(() => useCurrencyList());
      const byId = (id: string) => result.current.currencyList.find((c) => c.id === id);

      expect(byId('NGN')?.name).toBe('Nigerian Naira');
      expect(byId('COP')?.name).toBe('Colombian Peso');
    });

    it("carries every code either list has, the backend's first", async () => {
      // Neither contains the other: the feed alone is what is left offline, and the
      // backend alone prices some currencies the feed does not carry.
      selfCustodial();
      fiatRates(sdkList);
      mockUseCurrencyListQuery.mockReturnValue({
        data: { currencyList: [...backendNames, ...backendList] },
        loading: false,
      });

      const { result } = await renderHook(() => useCurrencyList());

      expect(result.current.currencyList.map((c) => c.id)).toEqual(['NGN', 'COP', 'EUR', 'USD']);
    });

    it("formats a currency only the backend carries with the backend's entry", async () => {
      // The account is priced by the backend there; without the entry its amounts were
      // formatted with dollar defaults.
      selfCustodial();
      fiatRates(sdkList);
      mockUseCurrencyListQuery.mockReturnValue({
        data: { currencyList: backendList },
        loading: false,
      });

      const { result } = await renderHook(() => useCurrencyList());

      expect(result.current.currencyList.find((c) => c.id === 'EUR')).toEqual(backendList[0]);
    });

    it("takes the backend's fraction size where the two disagree", async () => {
      // The backend's rate is in its own minor units, so its size is the only one both
      // rates are right under.
      selfCustodial();
      fiatRates([{ ...sdkList[2], fractionDigits: 0 }]);
      mockUseCurrencyListQuery.mockReturnValue({
        data: { currencyList: backendNames },
        loading: false,
      });

      const { result } = await renderHook(() => useCurrencyList());

      expect(result.current.currencyList.find((c) => c.id === 'COP')?.fractionDigits).toBe(2);
    });

    /**
     * The regression this describe block exists to prevent. The currency screen seeds
     * its filtered rows from an effect keyed on this list, so a new array identity on
     * every render re-seeded them on the render after each keystroke and the search box
     * appeared to do nothing. The overlay made that visible; the cause was a `useMemo`
     * depending on source objects rebuilt every render, which never memoised anything.
     */
    it('returns the same list across renders when nothing has changed', async () => {
      selfCustodial();
      fiatRates(sdkList);
      mockUseCurrencyListQuery.mockReturnValue({
        data: { currencyList: backendNames },
        loading: false,
      });

      const { result, rerender } = await renderHook(() => useCurrencyList());
      const first = result.current.currencyList;
      await rerender({});

      expect(result.current.currencyList).toBe(first);
    });

    it('returns a new list once the wording actually arrives', async () => {
      // The flip side: stability must not mean staleness.
      selfCustodial();
      fiatRates(sdkList);
      mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: false });

      const { result, rerender } = await renderHook(() => useCurrencyList());
      const beforeNames = result.current.currencyList;
      expect(beforeNames.find((c) => c.id === 'NGN')?.name).toBe('Naira');

      mockUseCurrencyListQuery.mockReturnValue({
        data: { currencyList: backendNames },
        loading: false,
      });
      await rerender({});

      expect(result.current.currencyList).not.toBe(beforeNames);
      expect(result.current.currencyList.find((c) => c.id === 'NGN')?.name).toBe('Nigerian Naira');
    });

    it("falls back to the SDK's wording when the backend is unreachable", async () => {
      selfCustodial();
      fiatRates(sdkList);
      mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: false });

      const { result } = await renderHook(() => useCurrencyList());

      expect(result.current.currencyList.find((c) => c.id === 'NGN')?.name).toBe('Naira');
    });
  });

  it('keeps a custodial account on the backend list even when an SDK list exists', async () => {
    // A second wallet on the device may have fetched one; it is not this account's.
    custodial();
    fiatRates(sdkList);
    mockUseCurrencyListQuery.mockReturnValue({
      data: { currencyList: backendList },
      loading: false,
    });

    const { result } = await renderHook(() => useCurrencyList());

    expect(result.current.currencyList).toEqual(backendList);
  });

  it('falls back to the backend while the SDK has served nothing', async () => {
    selfCustodial();
    fiatRates([]);
    mockUseCurrencyListQuery.mockReturnValue({
      data: { currencyList: backendList },
      loading: false,
    });

    const { result } = await renderHook(() => useCurrencyList());

    // The query carries no `skip` any more: it is asked whenever the backend is
    // reachable, because it is the authority on the wording even when the SDK has
    // supplied the list itself.
    expect(result.current.currencyList).toEqual(backendList);
  });

  it('reports Unavailable when both sources have finished empty', async () => {
    selfCustodial();
    fiatRates([], true);
    mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: false });

    const { result } = await renderHook(() => useCurrencyList());

    // The picker must say so rather than spin: nothing else is coming.
    expect(result.current.isUnavailable).toBe(true);
    expect(result.current.loading).toBe(false);
  });

  it('stays loading while the SDK has not settled', async () => {
    selfCustodial();
    fiatRates([], false);
    mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: true });

    const { result } = await renderHook(() => useCurrencyList());

    expect(result.current.isUnavailable).toBe(false);
    expect(result.current.loading).toBe(true);
  });

  it('never reports Unavailable for a custodial account', async () => {
    // Its only source is the backend, and a query that has stopped loading may still be
    // retried; today's behaviour there is to keep waiting.
    custodial();
    mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: false });

    const { result } = await renderHook(() => useCurrencyList());

    expect(result.current.isUnavailable).toBe(false);
  });

  describe('hasPendingSource', () => {
    it('stays pending while the backend is in flight, even with a stored SDK list', async () => {
      // The backend carries codes the SDK lacks (GHS, TZS, XAF), so a code missing from
      // the SDK list may still arrive. `loading` is already false here: the picker has
      // rows to show.
      selfCustodial();
      fiatRates(sdkList);
      mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: true });

      const { result } = await renderHook(() => useCurrencyList());

      expect(result.current.loading).toBe(false);
      expect(result.current.hasPendingSource).toBe(true);
    });

    it('stays pending while the SDK has not settled, even with the backend list in', async () => {
      selfCustodial();
      fiatRates([], false);
      mockUseCurrencyListQuery.mockReturnValue({
        data: { currencyList: backendList },
        loading: false,
      });

      const { result } = await renderHook(() => useCurrencyList());

      expect(result.current.hasPendingSource).toBe(true);
    });

    it('ends once every source has answered', async () => {
      selfCustodial();
      fiatRates(sdkList);
      mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: false });

      const { result } = await renderHook(() => useCurrencyList());

      expect(result.current.hasPendingSource).toBe(false);
    });

    it('follows the backend alone for a custodial account', async () => {
      custodial();
      fiatRates([], false);
      mockUseCurrencyListQuery.mockReturnValue({ data: undefined, loading: true });

      const { result, rerender } = await renderHook(() => useCurrencyList());
      expect(result.current.hasPendingSource).toBe(true);

      mockUseCurrencyListQuery.mockReturnValue({
        data: { currencyList: backendList },
        loading: false,
      });
      await rerender({});

      expect(result.current.hasPendingSource).toBe(false);
    });
  });
});
