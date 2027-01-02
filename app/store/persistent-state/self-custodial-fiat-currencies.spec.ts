import {
  getSelfCustodialFiatCurrencies,
  withSelfCustodialFiatCurrencies,
} from '@app/store/persistent-state/self-custodial-fiat-currencies';
import { defaultPersistentState } from '@app/store/persistent-state/state-migrations';

const naira = { id: 'NGN', flag: '🇳🇬', name: 'Naira', symbol: '₦', fractionDigits: 2 };
const dollar = { id: 'USD', flag: '🇺🇸', name: 'US Dollar', symbol: '$', fractionDigits: 2 };

describe('getSelfCustodialFiatCurrencies', () => {
  it('returns undefined before any list has been stored', () => {
    expect(getSelfCustodialFiatCurrencies(defaultPersistentState)).toBeUndefined();
  });

  it('returns the stored list with the timestamp it was read at', () => {
    const state = withSelfCustodialFiatCurrencies(defaultPersistentState, {
      currencies: [naira],
      fetchedAt: 1_700_000_000_000,
    });

    expect(getSelfCustodialFiatCurrencies(state)).toEqual({
      currencies: [naira],
      fetchedAt: 1_700_000_000_000,
    });
  });
});

describe('withSelfCustodialFiatCurrencies', () => {
  it('replaces the list rather than merging it', () => {
    const first = withSelfCustodialFiatCurrencies(defaultPersistentState, {
      currencies: [naira, dollar],
      fetchedAt: 1,
    });

    const second = withSelfCustodialFiatCurrencies(first, { currencies: [dollar], fetchedAt: 2 });

    expect(getSelfCustodialFiatCurrencies(second)).toEqual({ currencies: [dollar], fetchedAt: 2 });
  });

  it('keeps the stored list when handed an empty one', () => {
    const stored = withSelfCustodialFiatCurrencies(defaultPersistentState, {
      currencies: [naira],
      fetchedAt: 1,
    });

    expect(withSelfCustodialFiatCurrencies(stored, { currencies: [], fetchedAt: 2 })).toBe(stored);
  });

  it('caps a broken feed at 500 entries', () => {
    const currencies = Array.from({ length: 600 }, (_, i) => ({ ...naira, id: `C${i}` }));

    const state = withSelfCustodialFiatCurrencies(defaultPersistentState, {
      currencies,
      fetchedAt: 1,
    });

    expect(getSelfCustodialFiatCurrencies(state)?.currencies).toHaveLength(500);
    expect(getSelfCustodialFiatCurrencies(state)?.currencies[499]?.id).toBe('C499');
  });

  it('leaves the rest of the state alone', () => {
    const state = withSelfCustodialFiatCurrencies(
      { ...defaultPersistentState, activeAccountId: 'sc-1' },
      { currencies: [naira], fetchedAt: 1 },
    );

    expect(state.activeAccountId).toBe('sc-1');
    expect(state.schemaVersion).toBe(defaultPersistentState.schemaVersion);
  });
});
