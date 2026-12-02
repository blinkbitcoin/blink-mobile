import { WalletCurrency } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import {
  AmountInvalidReason,
  type AmountStatus,
  LimitType,
} from '@app/screens/send-bitcoin-screen/payment-details';
import { SendBitcoinDetailsExtraInfo } from '@app/screens/send-bitcoin-screen/send-bitcoin-details-extra-info';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';

/** RNTL 14 renders host elements only, so the error box stands in as one that records the
 *  props it is handed and shows its message. */
const mockErrorBoxProps = jest.fn();
jest.mock('@app/components/atomic/blink-error-box', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    BlinkErrorBox: (props: { errorMessage: string }) => {
      mockErrorBoxProps(props);
      return <Text testID="blink-error-box">{props.errorMessage}</Text>;
    },
  };
});

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ formatMoneyAmount: () => '$418.90' }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      SendBitcoinScreen: {
        amountExceedsLimit: ({ limit }: { limit: string }) =>
          `Amount exceeds your remaining daily limit of ${limit}`,
        amountExceed: ({ balance }: { balance: string }) =>
          `Amount exceeds your balance of ${balance}`,
      },
    },
  }),
}));

const overLimit: AmountStatus = {
  validAmount: false,
  invalidReason: AmountInvalidReason.InsufficientLimit,
  remainingLimit: { amount: 41890, currency: WalletCurrency.Usd, currencyCode: 'USD' },
  limitType: LimitType.Withdrawal,
};

const overBalance: AmountStatus = {
  validAmount: false,
  invalidReason: AmountInvalidReason.InsufficientBalance,
  balance: { amount: 41890, currency: WalletCurrency.Usd, currencyCode: 'USD' },
};

const renderInfo = (props: React.ComponentProps<typeof SendBitcoinDetailsExtraInfo>) =>
  render(
    <ThemeProvider theme={theme}>
      <SendBitcoinDetailsExtraInfo {...props} />
    </ThemeProvider>,
  );

/** The amount step's error is one centred line in the slot under the amount
 *  (blink-wip#2354); the daily limit's upgrade actions were dropped with the move. */
describe('SendBitcoinDetailsExtraInfo', () => {
  beforeEach(() => {
    mockErrorBoxProps.mockClear();
  });

  it('shows only the message over the daily limit, with no upgrade action', async () => {
    await renderInfo({ amountStatus: overLimit });

    expect(screen.getAllByTestId('blink-error-box')).toHaveLength(1);
    expect(screen.getByText('Amount exceeds your remaining daily limit of $418.90')).toBeTruthy();
    expect(screen.queryByText('Upgrade your account')).toBeNull();
    expect(screen.queryByText('Increase your limits')).toBeNull();
  });

  it('draws the error as the centred, unfilled, announced line', async () => {
    await renderInfo({ amountStatus: overBalance });

    expect(mockErrorBoxProps.mock.lastCall?.[0]).toMatchObject({
      errorMessage: 'Amount exceeds your balance of $418.90',
      filled: false,
      centered: true,
      announce: true,
    });
  });

  it("shows a passed error ahead of the amount's own", async () => {
    await renderInfo({ errorMessage: 'Network error', amountStatus: overBalance });

    expect(screen.getByTestId('blink-error-box')).toHaveTextContent('Network error');
  });

  it('leaves the slot empty for a valid amount', async () => {
    await renderInfo({ amountStatus: { validAmount: true } });

    expect(screen.queryByTestId('blink-error-box')).toBeNull();
  });

  it('leaves the slot empty before an amount is entered', async () => {
    await renderInfo({
      amountStatus: { validAmount: false, invalidReason: AmountInvalidReason.NoAmount },
    });

    expect(screen.queryByTestId('blink-error-box')).toBeNull();
  });
});
