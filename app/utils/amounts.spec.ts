import { WalletCurrency } from '@app/graphql/generated';
import {
  DisplayCurrency,
  type MoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import {
  centsToTokenBaseUnits,
  formatUsdInDisplay,
  msatsToSats,
  satsToMsats,
  tokenBaseUnitsToCents,
  tokenBaseUnitsToCentsCeil,
  tokenBaseUnitsToCentsExact,
  toSatsAmount,
} from '@app/utils/amounts';

const mockConvert = jest.fn();

describe('toSatsAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns sats directly when amount is already BTC', () => {
    const btcAmount = { amount: 5000, currency: WalletCurrency.Btc, currencyCode: 'BTC' };
    mockConvert.mockReturnValue(btcAmount);

    const result = toSatsAmount(btcAmount, mockConvert);

    expect(result).toBe(5000);
    expect(mockConvert).toHaveBeenCalledWith(btcAmount, WalletCurrency.Btc);
  });

  it('converts USD amount to sats', () => {
    const usdAmount = { amount: 500, currency: WalletCurrency.Usd, currencyCode: 'USD' };
    mockConvert.mockReturnValue({
      amount: 6678,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    });

    const result = toSatsAmount(usdAmount, mockConvert);

    expect(result).toBe(6678);
    expect(mockConvert).toHaveBeenCalledWith(usdAmount, WalletCurrency.Btc);
  });
});

describe('tokenBaseUnitsToCentsExact', () => {
  it('preserves sub-cent precision when token decimals exceed display decimals', () => {
    // 1.000001 USDB (6 decimals) = 1.0000001 cents (lossless)
    expect(tokenBaseUnitsToCentsExact(1_000_001, 6)).toBe(100.0001);
    expect(tokenBaseUnitsToCentsExact(1_500_000, 6)).toBe(150);
  });

  it('returns the raw amount when token decimals match display decimals', () => {
    expect(tokenBaseUnitsToCentsExact(150, 2)).toBe(150);
  });

  it('returns the raw amount when token has fewer decimals than display', () => {
    expect(tokenBaseUnitsToCentsExact(150, 1)).toBe(150);
  });
});

describe('tokenBaseUnitsToCents (round)', () => {
  it('rounds to the nearest cent', () => {
    expect(tokenBaseUnitsToCents(1_499_999, 6)).toBe(150);
    expect(tokenBaseUnitsToCents(1_500_001, 6)).toBe(150);
  });

  it("rounds 0.5 ¢ residue up to the next cent (banker's rounding off)", () => {
    expect(tokenBaseUnitsToCents(1_005_000, 6)).toBe(101);
  });
});

describe('tokenBaseUnitsToCentsCeil — for SDK minimums', () => {
  it('rounds up when there is any sub-cent residue', () => {
    expect(tokenBaseUnitsToCentsCeil(1_000_001, 6)).toBe(101);
  });

  it('does not change values that are already on a whole-cent boundary', () => {
    expect(tokenBaseUnitsToCentsCeil(1_500_000, 6)).toBe(150);
  });

  it('rounds up tiny fractional residues to 1 cent', () => {
    expect(tokenBaseUnitsToCentsCeil(1, 6)).toBe(1);
  });
});

describe('centsToTokenBaseUnits', () => {
  it('scales cents into token base units when token has more decimals', () => {
    expect(centsToTokenBaseUnits(150, 6)).toBe(1_500_000);
  });

  it('returns the input untouched when decimals match display', () => {
    expect(centsToTokenBaseUnits(150, 2)).toBe(150);
  });

  it('rounds the scaled product so non-integer cents survive without drift', () => {
    expect(centsToTokenBaseUnits(0.5, 6)).toBe(5000);
  });
});

describe('token base-unit round-trip', () => {
  it('survives cents -> base units -> cents', () => {
    const cents = 137;
    const tokenDecimals = 6;
    const baseUnits = centsToTokenBaseUnits(cents, tokenDecimals);
    expect(tokenBaseUnitsToCents(baseUnits, tokenDecimals)).toBe(cents);
  });
});

describe('satsToMsats', () => {
  it('multiplies sats by the Lightning protocol factor of 1000', () => {
    expect(satsToMsats(1)).toBe(1000);
    expect(satsToMsats(1500)).toBe(1_500_000);
  });

  it('returns 0 when given 0 sats', () => {
    expect(satsToMsats(0)).toBe(0);
  });

  it('preserves negative values verbatim (callers may use it for deltas)', () => {
    expect(satsToMsats(-7)).toBe(-7000);
  });
});

describe('msatsToSats', () => {
  it('divides msats by 1000 and returns an integer', () => {
    expect(msatsToSats(1000)).toBe(1);
    expect(msatsToSats(1_500_000)).toBe(1500);
  });

  it('rounds to the nearest sat (half-up) so the SDK never sees a fractional sat', () => {
    expect(msatsToSats(1499)).toBe(1);
    expect(msatsToSats(1500)).toBe(2);
    expect(msatsToSats(1501)).toBe(2);
  });

  it('returns 0 when given 0 msats', () => {
    expect(msatsToSats(0)).toBe(0);
  });
});

describe('sat <-> msat round-trip', () => {
  it('survives sats -> msats -> sats for whole-sat values', () => {
    expect(msatsToSats(satsToMsats(2500))).toBe(2500);
  });
});

describe('formatUsdInDisplay', () => {
  const formatMoneyAmount = ({
    moneyAmount,
  }: {
    moneyAmount: MoneyAmount<WalletOrDisplayCurrency>;
  }) => `${moneyAmount.amount} ${moneyAmount.currencyCode}`;

  it('formats the amount in the display currency when it converts', () => {
    const convertMoneyAmount = () => ({
      amount: 4250,
      currency: DisplayCurrency,
      currencyCode: 'EUR',
    });

    expect(formatUsdInDisplay(5000, { formatMoneyAmount, convertMoneyAmount })).toBe('4250 EUR');
  });

  it('formats the raw dollars while no converter is loaded', () => {
    expect(formatUsdInDisplay(5000, { formatMoneyAmount })).toBe('5000 USD');
  });

  it('formats the raw dollars when the converter has no dollar rate', () => {
    const convertMoneyAmount = () => ({
      amount: Number.NaN,
      currency: DisplayCurrency,
      currencyCode: 'SAT',
    });

    expect(formatUsdInDisplay(5000, { formatMoneyAmount, convertMoneyAmount })).toBe('5000 USD');
  });
});
