import { WalletCurrency } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { GateBalances } from '@app/screens/account-migration/gate-balances';
import { DisplayCurrency } from '@app/types/amounts';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';

loadLocale('en');
const LL = i18nObject('en');

const mockUseCustodialWalletBalances = jest.fn();
const mockFormatMoneyAmount = jest.fn();
const mockFormatDisplayAndWalletAmount = jest.fn();
let mockConvertMoneyAmount: jest.Mock | undefined;

jest.mock('@app/screens/account-migration/hooks', () => ({
  useCustodialWalletBalances: () => mockUseCustodialWalletBalances(),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: mockFormatMoneyAmount,
    formatDisplayAndWalletAmount: mockFormatDisplayAndWalletAmount,
  }),
}));

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({ convertMoneyAmount: mockConvertMoneyAmount }),
}));

const renderBalances = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <GateBalances />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const btcAmount = (amount: number) => ({
  amount,
  currency: WalletCurrency.Btc,
  currencyCode: 'BTC',
});
const usdAmount = (amount: number) => ({
  amount,
  currency: WalletCurrency.Usd,
  currencyCode: 'USD',
});

describe('GateBalances', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseCustodialWalletBalances.mockReturnValue({
      btcBalanceSats: 21000,
      usdBalanceCents: 1234,
      isReady: true,
    });
    mockFormatMoneyAmount.mockImplementation(
      ({ moneyAmount }: { moneyAmount: { amount: number; currency: string } }) =>
        `${moneyAmount.currency}:${moneyAmount.amount}`,
    );
    mockFormatDisplayAndWalletAmount.mockReturnValue('$5.00 (21,000 SAT)');
    mockConvertMoneyAmount = jest.fn().mockReturnValue({
      amount: 500,
      currency: DisplayCurrency,
      currencyCode: 'USD',
    });
  });

  it('renders nothing until the balances query settles with data', async () => {
    mockUseCustodialWalletBalances.mockReturnValue({
      btcBalanceSats: 0,
      usdBalanceCents: 0,
      isReady: false,
    });

    await renderBalances();

    expect(screen.queryByText(LL.AccountMigration.bitcoinBalance())).toBeNull();
    expect(screen.queryByText(LL.AccountMigration.dollarBalance())).toBeNull();
    expect(mockFormatMoneyAmount).not.toHaveBeenCalled();
  });

  it('shows the bitcoin balance with its display equivalent when prices are known', async () => {
    await renderBalances();

    expect(screen.getByText(LL.AccountMigration.bitcoinBalance())).toBeTruthy();
    expect(screen.getByText('$5.00 (21,000 SAT)')).toBeTruthy();
    expect(mockConvertMoneyAmount).toHaveBeenCalledWith(btcAmount(21000), DisplayCurrency);
    expect(mockFormatDisplayAndWalletAmount).toHaveBeenCalledWith({
      primaryAmount: btcAmount(21000),
      walletAmount: btcAmount(21000),
      displayAmount: { amount: 500, currency: DisplayCurrency, currencyCode: 'USD' },
    });
  });

  it('shows the dollar balance formatted from its cents', async () => {
    await renderBalances();

    expect(screen.getByText(LL.AccountMigration.dollarBalance())).toBeTruthy();
    expect(screen.getByText('USD:1234')).toBeTruthy();
    expect(mockFormatMoneyAmount).toHaveBeenCalledWith({ moneyAmount: usdAmount(1234) });
  });

  it('falls back to the bare bitcoin amount when no price conversion is available', async () => {
    mockConvertMoneyAmount = undefined;

    await renderBalances();

    expect(screen.getByText('BTC:21000')).toBeTruthy();
    expect(mockFormatDisplayAndWalletAmount).not.toHaveBeenCalled();
    expect(mockFormatMoneyAmount).toHaveBeenCalledWith({ moneyAmount: btcAmount(21000) });
  });
});
