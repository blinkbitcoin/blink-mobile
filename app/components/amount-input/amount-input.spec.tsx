import { AmountInput } from '@app/components/amount-input/amount-input';
import { WalletCurrency } from '@app/graphql/generated';
import { act, fireEvent, render } from '@testing-library/react-native';

const mockFormatMoneyAmount = jest.fn();
const mockGetSecondaryAmount = jest.fn();

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: mockFormatMoneyAmount,
    getSecondaryAmountIfCurrencyIsDifferent: mockGetSecondaryAmount,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AmountInputButton: { tapToSetAmount: () => 'Tap to set amount' },
      SendBitcoinScreen: { max: () => 'Max' },
    },
  }),
}));

jest.mock('@app/config', () => ({
  APPROXIMATE_PREFIX: '~',
}));

let capturedButtonProps: Record<string, unknown> = {};

jest.mock('@app/components/amount-input/amount-input-button', () => ({
  AmountInputButton: (props: Record<string, unknown>) => {
    capturedButtonProps = props;
    const RN = jest.requireActual('react-native');
    return (
      <RN.TouchableOpacity
        testID="amount-input-button"
        onPress={props.onPress as () => void}
        disabled={props.disabled as boolean}
      />
    );
  },
}));

let capturedModalProps: Record<string, unknown> = {};

jest.mock('@app/components/amount-input/amount-input-modal', () => ({
  AmountInputModal: (props: Record<string, unknown>) => {
    capturedModalProps = props;
    const RN = jest.requireActual('react-native');
    return <RN.View testID="amount-input-modal" />;
  },
}));

describe('AmountInput', () => {
  const mockSetAmount = jest.fn();
  const mockConvertMoneyAmount = jest.fn();

  const defaultProps = {
    walletCurrency: WalletCurrency.Btc,
    convertMoneyAmount: mockConvertMoneyAmount,
    setAmount: mockSetAmount,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    capturedButtonProps = {};
    capturedModalProps = {};
    mockConvertMoneyAmount.mockImplementation((amount) => amount);
    mockFormatMoneyAmount.mockReturnValue('');
    mockGetSecondaryAmount.mockReturnValue(undefined);
  });

  it('renders both AmountInputButton and AmountInputModal as siblings', async () => {
    const { getByTestId } = await render(<AmountInput {...defaultProps} />);

    expect(getByTestId('amount-input-button')).toBeTruthy();
    expect(getByTestId('amount-input-modal')).toBeTruthy();
  });

  it('modal starts with isOpen=false', async () => {
    await render(<AmountInput {...defaultProps} />);

    expect(capturedModalProps.isOpen).toBe(false);
  });

  it('button press opens modal', async () => {
    const { getByTestId } = await render(<AmountInput {...defaultProps} />);

    await fireEvent.press(getByTestId('amount-input-button'));

    expect(capturedModalProps.isOpen).toBe(true);
  });

  it('setting amount closes modal and calls setAmount', async () => {
    await render(<AmountInput {...defaultProps} />);

    const onSetAmount = capturedModalProps.onSetAmount as (amount: Record<string, unknown>) => void;
    const amount = { amount: 100, currency: 'BTC', currencyCode: 'SAT' };
    onSetAmount(amount);

    expect(mockSetAmount).toHaveBeenCalledWith(amount);
    expect(capturedModalProps.isOpen).toBe(false);
  });

  it('close callback sets isOpen to false', async () => {
    const { getByTestId } = await render(<AmountInput {...defaultProps} />);

    await fireEvent.press(getByTestId('amount-input-button'));
    expect(capturedModalProps.isOpen).toBe(true);

    const close = capturedModalProps.close as () => void;
    await act(() => {
      close();
    });

    expect(capturedModalProps.isOpen).toBe(false);
  });

  it('button disabled and no onPress when canSetAmount=false', async () => {
    await render(<AmountInput {...defaultProps} canSetAmount={false} />);

    expect(capturedButtonProps.disabled).toBe(true);
    expect(capturedButtonProps.onPress).toBeUndefined();
  });

  it('formats primary and secondary amounts when non-zero', async () => {
    mockFormatMoneyAmount.mockReturnValue('$10.00');
    mockGetSecondaryAmount.mockReturnValue({
      amount: 1000,
      currency: WalletCurrency.Btc,
      currencyCode: 'SAT',
    });

    await render(
      <AmountInput
        {...defaultProps}
        unitOfAccountAmount={{
          amount: 1000,
          currency: 'DisplayCurrency',
          currencyCode: 'USD',
        }}
      />,
    );

    expect(capturedButtonProps.value).toBeDefined();
    expect(capturedButtonProps.secondaryValue).toBeDefined();
  });

  it('passes undefined values when amount is zero', async () => {
    await render(
      <AmountInput
        {...defaultProps}
        unitOfAccountAmount={{
          amount: 0,
          currency: 'DisplayCurrency',
          currencyCode: 'USD',
        }}
      />,
    );

    expect(capturedButtonProps.value).toBeUndefined();
    expect(capturedButtonProps.secondaryValue).toBeUndefined();
  });
  describe('amount formatting', () => {
    const btcAmount = { amount: 2000, currency: WalletCurrency.Btc, currencyCode: 'SAT' };
    const usdAmount = { amount: 150, currency: WalletCurrency.Usd, currencyCode: 'USD' };
    const displayAmount = {
      amount: 150,
      currency: 'DisplayCurrency' as const,
      currencyCode: 'EUR',
    };

    beforeEach(() => {
      mockFormatMoneyAmount.mockImplementation(
        ({ moneyAmount, isApproximate }) =>
          `${isApproximate ? '~' : ''}${moneyAmount.amount} ${moneyAmount.currencyCode}`,
      );
    });

    it('shows the amount in display currency with the wallet amount underneath', async () => {
      mockConvertMoneyAmount.mockImplementation((amount, currency) =>
        currency === 'DisplayCurrency' ? displayAmount : amount,
      );
      mockGetSecondaryAmount.mockReturnValue(btcAmount);

      await render(
        <AmountInput
          {...defaultProps}
          walletCurrency={WalletCurrency.Btc}
          unitOfAccountAmount={btcAmount}
        />,
      );

      expect(mockGetSecondaryAmount).toHaveBeenCalledWith({
        primaryAmount: displayAmount,
        walletAmount: btcAmount,
        displayAmount,
      });
      expect(capturedButtonProps.value).toBe('150 EUR');
      expect(capturedButtonProps.secondaryValue).toBe('2000 SAT');
    });

    it('marks a sat-denominated amount for a USD wallet as approximate in USD', async () => {
      mockConvertMoneyAmount.mockImplementation((amount, currency) => {
        if (currency === 'DisplayCurrency') return displayAmount;
        if (currency === WalletCurrency.Usd) return usdAmount;
        return amount;
      });
      mockGetSecondaryAmount.mockReturnValue(usdAmount);

      await render(
        <AmountInput
          {...defaultProps}
          walletCurrency={WalletCurrency.Usd}
          unitOfAccountAmount={btcAmount}
        />,
      );

      expect(capturedButtonProps.value).toBe('150 EUR');
      expect(capturedButtonProps.secondaryValue).toBe('~150 USD');
    });

    it('marks the primary amount approximate when a USD wallet has no secondary amount', async () => {
      mockConvertMoneyAmount.mockImplementation((amount, currency) =>
        currency === 'DisplayCurrency' ? usdAmount : amount,
      );
      mockGetSecondaryAmount.mockReturnValue(undefined);

      await render(
        <AmountInput
          {...defaultProps}
          walletCurrency={WalletCurrency.Usd}
          unitOfAccountAmount={btcAmount}
        />,
      );

      expect(capturedButtonProps.value).toBe('~150 USD');
      expect(capturedButtonProps.secondaryValue).toBeUndefined();
    });

    it('does not mark a non-USD secondary amount as approximate', async () => {
      mockConvertMoneyAmount.mockImplementation((amount, currency) =>
        currency === 'DisplayCurrency' ? displayAmount : amount,
      );
      mockGetSecondaryAmount.mockReturnValue(btcAmount);

      await render(
        <AmountInput
          {...defaultProps}
          walletCurrency={WalletCurrency.Usd}
          unitOfAccountAmount={btcAmount}
        />,
      );

      expect(capturedButtonProps.secondaryValue).toBe('2000 SAT');
    });

    it('labels the amount as an approximate max when sending the whole balance', async () => {
      mockConvertMoneyAmount.mockImplementation((amount, currency) =>
        currency === 'DisplayCurrency' ? displayAmount : amount,
      );

      await render(<AmountInput {...defaultProps} unitOfAccountAmount={btcAmount} isSendingMax />);

      expect(capturedButtonProps.value).toBe('~ 150 EUR (Max)');
    });

    it('does not add the max label when there is no amount yet', async () => {
      await render(<AmountInput {...defaultProps} isSendingMax />);

      expect(capturedButtonProps.value).toBeUndefined();
    });
  });

  it('passes its fixed and configured props to the button', async () => {
    await render(<AmountInput {...defaultProps} showValuesIfDisabled={false} big={false} />);

    expect(capturedButtonProps).toMatchObject({
      placeholder: 'Tap to set amount',
      iconName: 'pencil',
      disabled: false,
      primaryTextTestProps: 'Amount Input Button Amount',
      showValuesIfDisabled: false,
      big: false,
      testID: 'Amount Input Button',
    });
  });

  it('passes the amount and limits to the modal', async () => {
    const unitOfAccountAmount = {
      amount: 0,
      currency: 'DisplayCurrency' as const,
      currencyCode: 'USD',
    };
    const maxAmount = { amount: 500, currency: WalletCurrency.Btc, currencyCode: 'SAT' };
    const minAmount = { amount: 1, currency: WalletCurrency.Btc, currencyCode: 'SAT' };

    await render(
      <AmountInput
        {...defaultProps}
        unitOfAccountAmount={unitOfAccountAmount}
        maxAmount={maxAmount}
        maxAmountIsBalance
        minAmount={minAmount}
      />,
    );

    expect(capturedModalProps).toMatchObject({
      moneyAmount: unitOfAccountAmount,
      walletCurrency: WalletCurrency.Btc,
      convertMoneyAmount: mockConvertMoneyAmount,
      maxAmount,
      maxAmountIsBalance: true,
      minAmount,
    });
  });

  it('closes the modal on a set amount even without a setAmount callback', async () => {
    const { getByTestId } = await render(
      <AmountInput
        walletCurrency={WalletCurrency.Btc}
        convertMoneyAmount={mockConvertMoneyAmount}
      />,
    );
    await fireEvent.press(getByTestId('amount-input-button'));
    expect(capturedModalProps.isOpen).toBe(true);

    const onSetAmount = capturedModalProps.onSetAmount as (amount: unknown) => void;
    await act(() => {
      onSetAmount({ amount: 1, currency: 'BTC', currencyCode: 'SAT' });
    });

    expect(capturedModalProps.isOpen).toBe(false);
    expect(mockSetAmount).not.toHaveBeenCalled();
  });
});
