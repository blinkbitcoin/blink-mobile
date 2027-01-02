import { listFiatCurrencies, listFiatRates } from '@app/self-custodial/bridge/fiat';
import { recordErrorOnce } from '@app/self-custodial/logging';
import {
  SelfCustodialFiatRatesProvider,
  useFiatRates,
} from '@app/self-custodial/providers/fiat-rates';
import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { usePersistentStateContext } from '@app/store/persistent-state';
import { defaultPersistentState } from '@app/store/persistent-state/state-migrations';
import { RateFreshness } from '@app/types/price';
import { ActiveWalletStatus } from '@app/types/wallet';
import type { FiatCurrency } from '@breeztech/breez-sdk-spark-react-native';
import { act, render, renderHook, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { AppState, type AppStateStatus, Text } from 'react-native';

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
jest.mock('@app/self-custodial/logging', () => ({
  recordErrorOnce: jest.fn(),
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
const mockedRecordErrorOnce = recordErrorOnce as jest.MockedFunction<typeof recordErrorOnce>;

type State = typeof defaultPersistentState;
type Reducer = (prev: State | undefined) => State | undefined;

const feed = [{ coin: 'USD', value: 100_000 }];
const naira = {
  id: 'ngn',
  info: { name: 'Naira', fractionSize: 2, symbol: { grapheme: '₦' } },
} as unknown as FiatCurrency;
const unnamed = { id: 'XXX', info: { fractionSize: 2 } } as unknown as FiatCurrency;

const fakeSdk = {} as never;

const mount = async (now?: () => number) => {
  const updateState = jest.fn();
  mockedUsePersistentState.mockImplementation(
    () => ({ persistentState: defaultPersistentState, updateState }) as never,
  );
  let latest: ReturnType<typeof useFiatRates> | undefined;
  const Probe: React.FC = () => {
    latest = useFiatRates();
    return <Text>{latest.freshness}</Text>;
  };
  const view = await render(
    <SelfCustodialFiatRatesProvider now={now}>
      <Probe />
    </SelfCustodialFiatRatesProvider>,
  );
  const current = () => {
    if (!latest) throw new Error('the probe did not render');
    return latest;
  };
  return { updateState, view, current };
};

const reducersOf = (updateState: jest.Mock): Reducer[] =>
  updateState.mock.calls.map(([reducer]) => reducer as Reducer);

describe('SelfCustodialFiatRatesProvider refreshes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseWallet.mockReturnValue({
      sdk: fakeSdk,
      status: ActiveWalletStatus.Ready,
    } as unknown as ReturnType<typeof useSelfCustodialWallet>);
    mockedListFiatRates.mockResolvedValue(feed);
    mockedListFiatCurrencies.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('persists the currency list the SDK serves, mapped and without unnamed entries', async () => {
    mockedListFiatCurrencies.mockResolvedValue([unnamed, naira]);

    const { updateState } = await mount(() => 42);

    await waitFor(() => expect(updateState).toHaveBeenCalledTimes(2));
    const [, persistCurrencies] = reducersOf(updateState);
    expect(persistCurrencies?.(defaultPersistentState)?.selfCustodialFiatCurrencies).toEqual({
      currencies: [{ id: 'NGN', flag: '🇳🇬', name: 'Naira', symbol: '₦', fractionDigits: 2 }],
      fetchedAt: 42,
    });
  });

  it('writes nothing over a state that has not loaded', async () => {
    mockedListFiatCurrencies.mockResolvedValue([naira]);

    const { updateState } = await mount();

    await waitFor(() => expect(updateState).toHaveBeenCalledTimes(2));
    for (const reducer of reducersOf(updateState)) {
      expect(reducer(undefined)).toBeUndefined();
    }
  });

  it('persists no currency list when none of its entries can be shown', async () => {
    mockedListFiatCurrencies.mockResolvedValue([unnamed]);

    const { updateState } = await mount();

    await waitFor(() => expect(updateState).toHaveBeenCalledTimes(1));
    const [persistRates] = reducersOf(updateState);
    expect(persistRates?.(defaultPersistentState)?.selfCustodialFiatCurrencies).toBeUndefined();
  });

  it('keeps the rates when only the currency list fails, and records the failure', async () => {
    mockedListFiatCurrencies.mockRejectedValue(new Error('currencies down'));

    const { updateState } = await mount();

    await waitFor(() =>
      expect(mockedRecordErrorOnce).toHaveBeenCalledWith(
        'self-custodial-fiat-rates-refresh-failed',
        new Error('currencies down'),
      ),
    );
    expect(updateState).toHaveBeenCalledTimes(1);
  });

  it('wraps a failure that is not an Error before recording it', async () => {
    mockedListFiatRates.mockRejectedValue('timeout');

    await mount();

    await waitFor(() =>
      expect(mockedRecordErrorOnce).toHaveBeenCalledWith(
        'self-custodial-fiat-rates-refresh-failed',
        new Error('Fiat rate refresh failed: timeout'),
      ),
    );
  });

  it('shares one request between refreshes that come due together', async () => {
    let answer: (rates: typeof feed) => void = () => {};
    mockedListFiatRates.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const { current } = await mount();
    expect(mockedListFiatRates).toHaveBeenCalledTimes(1);

    let again: Promise<void> | undefined;
    await act(async () => {
      again = current().refresh();
    });
    expect(mockedListFiatRates).toHaveBeenCalledTimes(1);

    await act(async () => {
      answer(feed);
      await again;
    });
    await act(async () => {
      await current().refresh();
    });
    expect(mockedListFiatRates).toHaveBeenCalledTimes(2);
  });

  it('refreshes again when the app returns to the foreground', async () => {
    const listeners: ((status: AppStateStatus) => void)[] = [];
    const remove = jest.fn();
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener as (status: AppStateStatus) => void);
      return { remove } as never;
    });
    try {
      const { view } = await mount();
      await waitFor(() => expect(mockedListFiatRates).toHaveBeenCalledTimes(1));

      await act(async () => {
        for (const listener of listeners) listener('background');
      });
      expect(mockedListFiatRates).toHaveBeenCalledTimes(1);

      await act(async () => {
        for (const listener of listeners) listener('active');
      });
      await waitFor(() => expect(mockedListFiatRates).toHaveBeenCalledTimes(2));

      await view.unmount();
      expect(remove).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('re-reads the clock and refreshes on every tick', async () => {
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation(() => ({ remove: jest.fn() }) as never);
    jest.useFakeTimers();
    let clock = 1_000;
    const { current, view } = await mount(() => clock);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockedListFiatRates).toHaveBeenCalledTimes(1);

    clock = 2_000;
    await act(async () => {
      jest.advanceTimersByTime(5 * 60 * 1000);
    });

    expect(mockedListFiatRates).toHaveBeenCalledTimes(2);
    expect(current().freshness).toBe(RateFreshness.Expired);
    await view.unmount();
  });
  it('does nothing when asked to refresh with no SDK to ask', async () => {
    mockedUseWallet.mockReturnValue({
      sdk: null,
      status: ActiveWalletStatus.Unavailable,
    } as unknown as ReturnType<typeof useSelfCustodialWallet>);
    const { current } = await mount();

    await act(async () => {
      await current().refresh();
    });

    expect(mockedListFiatRates).not.toHaveBeenCalled();
  });
});

describe('useFiatRates outside the provider', () => {
  it('serves nothing, settled, with a refresh that does nothing', async () => {
    const { result } = await renderHook(() => useFiatRates());

    expect(result.current).toMatchObject({
      rates: [],
      fetchedAt: null,
      freshness: RateFreshness.Expired,
      hasSettled: true,
      currencies: [],
    });
    await expect(result.current.refresh()).resolves.toBeUndefined();
  });
});
