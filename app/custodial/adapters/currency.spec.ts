import { createCustodialCurrencyList } from '@app/custodial/adapters/currency';

const euro = { id: 'EUR', flag: '🇪🇺', name: 'Euro', symbol: '€', fractionDigits: 2 };

describe('createCustodialCurrencyList', () => {
  it("serves the backend's list as it came", () => {
    expect(createCustodialCurrencyList([euro], false)).toEqual({
      currencies: [euro],
      hasSettled: true,
    });
  });

  it('is unsettled while the query is loading', () => {
    expect(createCustodialCurrencyList(undefined, true)).toEqual({
      currencies: [],
      hasSettled: false,
    });
  });

  it('is settled with nothing once a query that answered nothing stops loading', () => {
    expect(createCustodialCurrencyList(undefined, false)).toEqual({
      currencies: [],
      hasSettled: true,
    });
  });
});
