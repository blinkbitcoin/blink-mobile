import { createSelfCustodialCurrencyList } from '@app/self-custodial/adapters/currency';

const naira = { id: 'NGN', flag: '🇳🇬', name: 'Naira', symbol: '₦', fractionDigits: 2 };

describe('createSelfCustodialCurrencyList', () => {
  it('presents the mapped SDK list and whether the provider has settled', () => {
    const currencies = [naira];

    const source = createSelfCustodialCurrencyList(currencies, true);

    expect(source).toEqual({ currencies: [naira], hasSettled: true });
    // Thin by design: the list it was handed, not a copy.
    expect(source.currencies).toBe(currencies);
  });

  it('is unsettled while the provider is still trying', () => {
    expect(createSelfCustodialCurrencyList([], false)).toEqual({
      currencies: [],
      hasSettled: false,
    });
  });
});
