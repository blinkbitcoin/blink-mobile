import { WalletCurrency } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';

const mockFormatCurrency = jest.fn(
  ({ amountInMajorUnits, currency }: { amountInMajorUnits: string | number; currency: string }) =>
    `${currency} ${amountInMajorUnits}`,
);
const mockFormatMoneyAmount = jest.fn(
  ({ moneyAmount }: { moneyAmount: { amount: number; currency: string } }) =>
    `${moneyAmount.amount} ${moneyAmount.currency}`,
);

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatCurrency: mockFormatCurrency,
    formatMoneyAmount: mockFormatMoneyAmount,
  }),
}));

import { WalletSummary } from '@app/components/wallet-summary';

loadLocale('en');
const LL = i18nObject('en');

const renderSummary = async (props: React.ComponentProps<typeof WalletSummary>) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <WalletSummary {...props} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('WalletSummary', () => {
  beforeEach(() => jest.clearAllMocks());

  it('names the bitcoin account and adds the settlement amount for a received payment', async () => {
    const settlementAmount = toBtcMoneyAmount(1500);
    const { getByText } = await renderSummary({
      settlementAmount,
      txDisplayAmount: '1.25',
      txDisplayCurrency: 'USD',
      amountType: 'RECEIVE',
    });

    expect(getByText(LL.common.btcAccount())).toBeTruthy();
    expect(getByText('+USD 1.25 (1500 BTC)')).toBeTruthy();
    expect(getByText(LL.common.bitcoin())).toBeTruthy();
    expect(mockFormatCurrency).toHaveBeenCalledWith({
      amountInMajorUnits: '1.25',
      currency: 'USD',
      withSign: false,
      currencyCode: 'USD',
    });
    expect(mockFormatMoneyAmount).toHaveBeenCalledWith({ moneyAmount: settlementAmount });
  });

  it('shows only the display amount when the settlement is already in the display currency', async () => {
    const { getByText } = await renderSummary({
      settlementAmount: toUsdMoneyAmount(250),
      txDisplayAmount: 2.5,
      txDisplayCurrency: WalletCurrency.Usd,
      amountType: 'SEND',
    });

    expect(getByText(LL.common.usdAccount())).toBeTruthy();
    expect(getByText('-USD 2.5')).toBeTruthy();
    expect(getByText(LL.common.dollar())).toBeTruthy();
    expect(mockFormatMoneyAmount).not.toHaveBeenCalled();
  });

  it('falls back to the display amount alone when the settlement formats as empty', async () => {
    mockFormatMoneyAmount.mockReturnValueOnce('');
    const { getByText } = await renderSummary({
      settlementAmount: toUsdMoneyAmount(100),
      txDisplayAmount: '0.90',
      txDisplayCurrency: 'EUR',
      amountType: 'SEND',
    });

    expect(getByText('-EUR 0.90')).toBeTruthy();
  });
});
