import { WalletCurrency } from '@app/graphql/generated';
import RedeemBitcoinDetailScreen from '@app/screens/redeem-lnurl-withdrawal-screen/redeem-bitcoin-detail-screen';
import { AccountType } from '@app/types/wallet';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockUsePayments = jest.fn();
const mockUsePaymentRequestQuery = jest.fn();
const mockUsePriceConversion = jest.fn();
const mockSetOptions = jest.fn();
const mockAmountInput = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    replace: mockReplace,
    setOptions: mockSetOptions,
  }),
}));

jest.mock('@react-navigation/native-stack', () => ({
  NativeStackNavigationProp: jest.fn(),
}));

jest.mock('@app/hooks/use-payments', () => ({
  usePayments: () => mockUsePayments(),
}));

jest.mock('@app/graphql/generated', () => {
  const actual = jest.requireActual('@app/graphql/generated');
  return {
    ...actual,
    usePaymentRequestQuery: (options: unknown) => mockUsePaymentRequestQuery(options),
  };
});

jest.mock('@app/hooks', () => ({
  usePriceConversion: () => mockUsePriceConversion(),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
      `${moneyAmount.amount} sats`,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => {
  let cached: { LL: Record<string, Record<string, (args?: unknown) => string>> };
  return {
    useI18nContext: () => {
      if (!cached) {
        cached = {
          LL: {
            RedeemBitcoinScreen: {
              title: () => 'Redeem Bitcoin',
              usdTitle: () => 'Redeem to Dollar account',
              redeemBitcoin: () => 'Redeem Bitcoin',
              amountToRedeemFrom: () => 'Amount to redeem',
              minMaxRange: () => 'min-max',
            },
          },
        };
      }
      return cached;
    },
  };
});

jest.mock('@app/components/amount-input', () => ({
  AmountInput: (props: unknown) => {
    mockAmountInput(props);
    return null;
  },
}));

jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    Screen: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(View, null, children),
  };
});

jest.mock('@app/components/atomic/blink-primary-button', () => {
  const ReactActual = jest.requireActual('react');
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    BlinkPrimaryButton: ({
      title,
      onPress,
      disabled,
    }: {
      title: string;
      onPress: () => void;
      disabled?: boolean;
    }) =>
      ReactActual.createElement(
        TouchableOpacity,
        {
          onPress,
          disabled,
          testID: 'redeem-button',
          accessibilityState: { disabled },
        },
        ReactActual.createElement(Text, null, title),
      ),
  };
});

jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual('react');
  return {
    makeStyles: (fn: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
      fn({ colors: { error: '#f00', textMuted: '#777', surfaceInteractive: '#eee' } }),
    Text: ({
      children,
      style,
      testID,
    }: {
      children: React.ReactNode;
      style?: object;
      testID?: string;
    }) => ReactActual.createElement('Text', { style, testID }, children),
    useTheme: () => ({ theme: { mode: 'dark' } }),
  };
});

const buildRoute = () =>
  ({
    params: {
      receiveDestination: {
        validDestination: {
          callback: 'https://example.com/cb',
          domain: 'example.com',
          k1: 'k1-value',
          defaultDescription: 'voucher description',
          minWithdrawable: 1000,
          maxWithdrawable: 100_000_000,
        },
      },
    },
  }) as unknown as Parameters<typeof RedeemBitcoinDetailScreen>[0]['route'];

const baseBtcAmount = {
  amount: 50_000,
  currency: WalletCurrency.Btc,
  currencyCode: 'BTC',
};

describe('RedeemBitcoinDetailScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePriceConversion.mockReturnValue({
      convertMoneyAmount: jest.fn().mockReturnValue(baseBtcAmount),
    });
  });

  it('navigates with receivingWalletDescriptor when account is custodial and a btcWallet is resolved', async () => {
    mockUsePayments.mockReturnValue({ accountType: AccountType.Custodial });
    mockUsePaymentRequestQuery.mockReturnValue({
      data: {
        me: {
          defaultAccount: {
            wallets: [{ id: 'btc-wallet-id', walletCurrency: WalletCurrency.Btc, balance: 1 }],
          },
        },
      },
    });

    const route = buildRoute();
    const { getByTestId } = await render(<RedeemBitcoinDetailScreen route={route} />);

    await flushEffects();

    await fireEvent.press(getByTestId('redeem-button'));

    expect(mockReplace).toHaveBeenCalledTimes(1);
    const [name, params] = mockReplace.mock.calls[0];
    expect(name).toBe('redeemBitcoinResult');
    expect(params.receivingWalletDescriptor).toEqual({
      id: 'btc-wallet-id',
      currency: WalletCurrency.Btc,
    });
  });

  it('navigates without receivingWalletDescriptor when account is self-custodial (regression #3808)', async () => {
    mockUsePayments.mockReturnValue({ accountType: AccountType.SelfCustodial });
    mockUsePaymentRequestQuery.mockReturnValue({ data: undefined });

    const route = buildRoute();
    const { getByTestId } = await render(<RedeemBitcoinDetailScreen route={route} />);

    await flushEffects();

    await fireEvent.press(getByTestId('redeem-button'));

    expect(mockReplace).toHaveBeenCalledTimes(1);
    const [name, params] = mockReplace.mock.calls[0];
    expect(name).toBe('redeemBitcoinResult');
    expect(params.receivingWalletDescriptor).toBeUndefined();
    expect(params.callback).toBe('https://example.com/cb');
    expect(params.k1).toBe('k1-value');
  });

  it('does not navigate when account is custodial and the wallet query has no btcWallet (guard preserved)', async () => {
    mockUsePayments.mockReturnValue({ accountType: AccountType.Custodial });
    mockUsePaymentRequestQuery.mockReturnValue({ data: undefined });

    const route = buildRoute();
    const { getByTestId } = await render(<RedeemBitcoinDetailScreen route={route} />);

    await flushEffects();

    await fireEvent.press(getByTestId('redeem-button'));

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('forwards minWithdrawableSatoshis and maxWithdrawableSatoshis converted from msats (root-cause guard for #3808)', async () => {
    mockUsePayments.mockReturnValue({ accountType: AccountType.SelfCustodial });
    mockUsePaymentRequestQuery.mockReturnValue({ data: undefined });

    const route = buildRoute();
    const { getByTestId } = await render(<RedeemBitcoinDetailScreen route={route} />);

    await flushEffects();

    await fireEvent.press(getByTestId('redeem-button'));

    expect(mockReplace).toHaveBeenCalledTimes(1);
    const [, params] = mockReplace.mock.calls[0];
    expect(params.minWithdrawableSatoshis).toEqual({
      amount: 1,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    });
    expect(params.maxWithdrawableSatoshis).toEqual({
      amount: 100_000,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    });
  });

  it('rounds non-divisible msats limits to the nearest sat through to navigation (rounding wire-through)', async () => {
    mockUsePayments.mockReturnValue({ accountType: AccountType.SelfCustodial });
    mockUsePaymentRequestQuery.mockReturnValue({ data: undefined });

    const route = {
      params: {
        receiveDestination: {
          validDestination: {
            callback: 'https://example.com/cb',
            domain: 'example.com',
            k1: 'k1-value',
            defaultDescription: 'voucher description',
            minWithdrawable: 1500,
            maxWithdrawable: 100_000_000,
          },
        },
      },
    } as unknown as Parameters<typeof RedeemBitcoinDetailScreen>[0]['route'];

    const { getByTestId } = await render(<RedeemBitcoinDetailScreen route={route} />);

    await flushEffects();

    await fireEvent.press(getByTestId('redeem-button'));

    const [, params] = mockReplace.mock.calls[0];
    expect(params.minWithdrawableSatoshis.amount).toBe(2);
    expect(params.maxWithdrawableSatoshis.amount).toBe(100_000);
  });

  it('skips the custodial wallet query when account is self-custodial', async () => {
    mockUsePayments.mockReturnValue({ accountType: AccountType.SelfCustodial });
    mockUsePaymentRequestQuery.mockReturnValue({ data: undefined });

    await render(<RedeemBitcoinDetailScreen route={buildRoute()} />);

    await flushEffects();

    expect(mockUsePaymentRequestQuery).toHaveBeenCalledWith(
      expect.objectContaining({ skip: true }),
    );
  });

  describe('rendering', () => {
    const routeWith = (overrides: Record<string, unknown>) =>
      ({
        params: {
          receiveDestination: {
            validDestination: {
              ...buildRoute().params.receiveDestination.validDestination,
              ...overrides,
            },
          },
        },
      }) as unknown as Parameters<typeof RedeemBitcoinDetailScreen>[0]['route'];

    type AmountInputProps = {
      walletCurrency: WalletCurrency;
      unitOfAccountAmount: { amount: number };
      setAmount: (amount: unknown) => void;
      canSetAmount: boolean;
      minAmount: { amount: number };
      maxAmount: { amount: number };
    };
    const lastAmountInputProps = (): AmountInputProps =>
      mockAmountInput.mock.calls[mockAmountInput.mock.calls.length - 1][0];

    beforeEach(() => {
      mockUsePayments.mockReturnValue({ accountType: AccountType.SelfCustodial });
      mockUsePaymentRequestQuery.mockReturnValue({ data: undefined });
    });

    it('renders nothing and logs when price conversion is unavailable', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      mockUsePriceConversion.mockReturnValue({ convertMoneyAmount: undefined });

      const { toJSON } = await render(<RedeemBitcoinDetailScreen route={buildRoute()} />);
      await flushEffects();

      expect(toJSON()).toBeNull();
      expect(logSpy).toHaveBeenCalledWith('convertMoneyAmount is undefined');
      logSpy.mockRestore();
    });

    it('titles the screen for a bitcoin redemption', async () => {
      await render(<RedeemBitcoinDetailScreen route={buildRoute()} />);
      await flushEffects();

      expect(mockSetOptions).toHaveBeenCalledWith({ title: 'Redeem Bitcoin' });
      expect(mockSetOptions).not.toHaveBeenCalledWith({
        title: 'Redeem to Dollar account',
      });
    });

    it('shows the description, the source domain and a flexible amount range', async () => {
      const { getByText, getByTestId, queryByText } = await render(
        <RedeemBitcoinDetailScreen route={buildRoute()} />,
      );
      await flushEffects();

      expect(getByTestId('description')).toBeTruthy();
      expect(getByText('voucher description')).toBeTruthy();
      expect(getByText('Amount to redeem')).toBeTruthy();
      expect(queryByText('min-max')).toBeTruthy();
      expect(queryByText('BTC')).toBeNull();
      expect(lastAmountInputProps()).toEqual(
        expect.objectContaining({
          walletCurrency: WalletCurrency.Btc,
          canSetAmount: true,
          unitOfAccountAmount: expect.objectContaining({ amount: 1 }),
          minAmount: expect.objectContaining({ amount: 1 }),
          maxAmount: expect.objectContaining({ amount: 100_000 }),
        }),
      );
    });

    it('hides the description and the range for a fixed-amount voucher', async () => {
      const { queryByTestId, queryByText } = await render(
        <RedeemBitcoinDetailScreen
          route={routeWith({
            defaultDescription: '',
            minWithdrawable: 5_000_000,
            maxWithdrawable: 5_000_000,
          })}
        />,
      );
      await flushEffects();

      expect(queryByTestId('description')).toBeNull();
      expect(queryByText('min-max')).toBeNull();
      expect(lastAmountInputProps().canSetAmount).toBe(false);
    });

    it('styles the range as info while the amount is in range and as an error outside it', async () => {
      const { getByText } = await render(<RedeemBitcoinDetailScreen route={buildRoute()} />);
      await flushEffects();

      expect(getByText('min-max').props.style).toEqual({ color: '#777', fontSize: 14 });

      await act(() => {
        lastAmountInputProps().setAmount({
          amount: 200_000,
          currency: WalletCurrency.Btc,
          currencyCode: 'BTC',
        });
      });

      expect(getByText('min-max').props.style).toEqual({ color: '#f00', fontSize: 14 });

      await act(() => {
        lastAmountInputProps().setAmount({
          amount: 0,
          currency: WalletCurrency.Btc,
          currencyCode: 'BTC',
        });
      });

      expect(getByText('min-max').props.style).toEqual({ color: '#f00', fontSize: 14 });
    });

    it.each([
      ['has no converted amount', null],
      ['is above the maximum', 100_001],
      ['is below the minimum', 0],
    ])('disables the redeem button when the converted amount %s', async (_, amount) => {
      mockUsePriceConversion.mockReturnValue({
        convertMoneyAmount: jest
          .fn()
          .mockReturnValue({ amount, currency: WalletCurrency.Btc, currencyCode: 'BTC' }),
      });

      const { getByTestId } = await render(<RedeemBitcoinDetailScreen route={buildRoute()} />);
      await flushEffects();

      expect(getByTestId('redeem-button').props.accessibilityState).toEqual({
        disabled: true,
      });
    });

    it('forwards the entered amount, the settlement and the display conversion', async () => {
      const convertMoneyAmount = jest.fn().mockReturnValue(baseBtcAmount);
      mockUsePriceConversion.mockReturnValue({ convertMoneyAmount });

      const { getByTestId } = await render(<RedeemBitcoinDetailScreen route={buildRoute()} />);
      await flushEffects();

      expect(getByTestId('redeem-button').props.accessibilityState).toEqual({
        disabled: false,
      });
      await fireEvent.press(getByTestId('redeem-button'));

      const [, params] = mockReplace.mock.calls[0];
      expect(params).toEqual(
        expect.objectContaining({
          domain: 'example.com',
          defaultDescription: 'voucher description',
          unitOfAccountAmount: expect.objectContaining({ amount: 1 }),
          settlementAmount: baseBtcAmount,
          displayAmount: baseBtcAmount,
        }),
      );
      expect(convertMoneyAmount).toHaveBeenCalledWith(baseBtcAmount, 'DisplayCurrency');
    });
  });
});
