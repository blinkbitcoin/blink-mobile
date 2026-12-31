import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { toUsdMoneyAmount } from '@app/types/amounts';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';

const mockFormatMoneyAmount = jest.fn(
  ({
    moneyAmount,
    isApproximate,
  }: {
    moneyAmount: { amount: number; currency: string };
    isApproximate?: boolean;
  }) => `${isApproximate ? '~' : ''}${moneyAmount.currency}:${moneyAmount.amount}`,
);

type Convert = (
  moneyAmount: unknown,
  toCurrency: string,
) => { amount: number; currency: string; currencyCode: string } | undefined;

let mockConvertMoneyAmount: Convert | undefined;

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ formatMoneyAmount: mockFormatMoneyAmount }),
}));

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({ convertMoneyAmount: mockConvertMoneyAmount }),
}));

import { UsdConvertAmountRows } from '@app/components/usd-convert-to-btc-modal/usd-convert-amount-rows';

loadLocale('en');
const LL = i18nObject('en');

const renderRows = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <UsdConvertAmountRows usdWalletBalance={toUsdMoneyAmount(10001)} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('UsdConvertAmountRows', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the dollar balance and its approximate bitcoin value', async () => {
    const convert = jest.fn((_amount: unknown, toCurrency: string) => ({
      amount: 129184,
      currency: toCurrency,
      currencyCode: toCurrency,
    }));
    mockConvertMoneyAmount = convert;

    const { getByText } = await renderRows();

    expect(getByText(LL.ConvertDollarToBitcoinModal.body())).toBeTruthy();
    expect(getByText(LL.ConvertDollarToBitcoinModal.youHave())).toBeTruthy();
    expect(getByText(LL.ConvertDollarToBitcoinModal.youGet())).toBeTruthy();
    expect(getByText('USD:10001')).toBeTruthy();
    expect(getByText('~BTC:129184')).toBeTruthy();
    expect(convert).toHaveBeenCalledWith(toUsdMoneyAmount(10001), 'BTC');
  });

  it('leaves the bitcoin value empty while no price conversion is available', async () => {
    mockConvertMoneyAmount = undefined;

    const { getByText, queryByText } = await renderRows();

    expect(getByText('USD:10001')).toBeTruthy();
    expect(queryByText(/BTC:/)).toBeNull();
    expect(mockFormatMoneyAmount).toHaveBeenCalledTimes(1);
  });

  it('leaves the bitcoin value empty when the conversion yields nothing', async () => {
    mockConvertMoneyAmount = () => undefined;

    const { queryByText } = await renderRows();

    expect(queryByText(/BTC:/)).toBeNull();
    expect(mockFormatMoneyAmount).toHaveBeenCalledTimes(1);
  });
});
