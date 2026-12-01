import { ReceiveAmountRow } from '@app/components/receive-amount-row';
import { WalletCurrency } from '@app/graphql/generated';
import type { ConvertMoneyAmount } from '@app/screens/send-bitcoin-screen/payment-details';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import {
  type Text as ReactNativeText,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

const mockFormatMoneyAmount = jest.fn(
  ({ moneyAmount }: { moneyAmount: MoneyAmount<WalletOrDisplayCurrency> }) =>
    `$${moneyAmount.amount}`,
);

const mockGetSecondary = jest.fn<MoneyAmount<WalletOrDisplayCurrency> | null, []>(() => null);

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: mockFormatMoneyAmount,
    getSecondaryAmountIfCurrencyIsDifferent: mockGetSecondary,
  }),
}));

jest.mock('@rn-vui/themed', () => {
  const { Text: ReactNativeText } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
    useTheme: () => ({
      theme: {
        colors: {
          black: 'black',
          grey1: 'grey1',
          grey5: 'grey5',
          background: 'background',
        },
      },
    }),
    makeStyles:
      (factory: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
        factory({
          colors: {
            black: 'black',
            grey5: 'grey5',
            grey6: 'grey6',
            background: 'background',
          },
        }),
  };
});

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AmountInputButton: {
        tapToSetAmount: () => 'Tap to set amount',
      },
      common: {
        bitcoin: () => 'Bitcoin',
        dollar: () => 'Dollar',
      },
    },
  }),
}));

const mockTriggerSpin = jest.fn();
jest.mock('@app/components/animations', () => ({
  useAlternatingSpin: () => ({
    triggerSpin: mockTriggerSpin,
    spinStyle: {},
  }),
}));

jest.mock('@app/components/atomic/currency-pill', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    CurrencyPill: ({ currency }: { currency: string }) => (
      <View testID={`currency-pill-${currency}`} />
    ),
    useEqualPillWidth: () => ({
      widthStyle: {},
      onPillLayout: () => jest.fn(),
    }),
  };
});

jest.mock('@app/components/atomic/galoy-icon', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    GaloyIcon: ({ name }: { name: string }) => <View testID={`galoy-icon-${name}`} />,
  };
});

type ModalProps = {
  moneyAmount?: MoneyAmount<WalletOrDisplayCurrency>;
  isOpen: boolean;
  onSetAmount: (amount: MoneyAmount<WalletOrDisplayCurrency>) => void;
  close: () => void;
};
const mockModalProps: { current?: ModalProps } = {};
jest.mock('@app/components/amount-input/amount-input-modal', () => ({
  AmountInputModal: (props: ModalProps) => {
    mockModalProps.current = props;
    return null;
  },
}));

const modal = (): ModalProps => {
  if (!mockModalProps.current) throw new Error('AmountInputModal did not render');
  return mockModalProps.current;
};

jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View },
  };
});

const mockConvertMoneyAmount = jest.fn(() => ({
  amount: 100,
  currency: 'DisplayCurrency',
  currencyCode: 'USD',
})) as jest.Mock & ConvertMoneyAmount;

describe('ReceiveAmountRow', () => {
  const mockSetAmount = jest.fn();
  const mockOnToggleWallet = jest.fn();

  const defaultProps = {
    walletCurrency: WalletCurrency.Btc,
    convertMoneyAmount: mockConvertMoneyAmount,
    setAmount: mockSetAmount,
    canSetAmount: true,
    onToggleWallet: mockOnToggleWallet,
    canToggleWallet: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', () => {
      const { toJSON } = render(<ReceiveAmountRow {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('shows placeholder when no amount is set', () => {
      const { getByText } = render(<ReceiveAmountRow {...defaultProps} />);

      expect(getByText('Tap to set amount')).toBeTruthy();
    });

    it('renders currency pill with correct currency', () => {
      const { getByTestId } = render(<ReceiveAmountRow {...defaultProps} />);

      expect(getByTestId('currency-pill-BTC')).toBeTruthy();
    });

    it('renders USD currency pill when walletCurrency is USD', () => {
      const { getByTestId } = render(
        <ReceiveAmountRow {...defaultProps} walletCurrency={WalletCurrency.Usd} />,
      );

      expect(getByTestId('currency-pill-USD')).toBeTruthy();
    });

    it('renders refresh icon', () => {
      const { getByTestId } = render(<ReceiveAmountRow {...defaultProps} />);

      expect(getByTestId('galoy-icon-refresh')).toBeTruthy();
    });
  });

  describe('amount section interactions', () => {
    it('amount section is pressable when canSetAmount is true', () => {
      const { getByLabelText } = render(<ReceiveAmountRow {...defaultProps} />);

      const button = getByLabelText('Tap to set amount');
      fireEvent.press(button);

      expect(button).toBeTruthy();
    });

    it('amount section is disabled when canSetAmount is false', () => {
      const { getByLabelText } = render(
        <ReceiveAmountRow {...defaultProps} canSetAmount={false} />,
      );

      const button = getByLabelText('Tap to set amount');

      expect(button.props.accessibilityState?.disabled).toBe(true);
    });
  });

  describe('wallet toggle interactions', () => {
    it('calls onToggleWallet when toggle is pressed', () => {
      const { getByLabelText } = render(<ReceiveAmountRow {...defaultProps} />);

      fireEvent.press(getByLabelText('Toggle wallet'));

      expect(mockOnToggleWallet).toHaveBeenCalledTimes(1);
    });

    it('toggle is disabled when canToggleWallet is false', () => {
      const { getByLabelText } = render(
        <ReceiveAmountRow {...defaultProps} canToggleWallet={false} />,
      );

      fireEvent.press(getByLabelText('Toggle wallet'));

      expect(mockOnToggleWallet).not.toHaveBeenCalled();
    });
  });

  describe('toggle locked visual treatment', () => {
    // When canToggleWallet is false we hide the refresh icon (opacity 0 so the
    // layout doesn't shift) and keep the pill at normal opacity. The container
    // space stays intact so nothing reflows around it.
    const flattenStyle = (style: unknown): Record<string, unknown> => {
      if (Array.isArray(style)) {
        return style.reduce<Record<string, unknown>>((acc, entry) => {
          if (entry) Object.assign(acc, flattenStyle(entry));
          return acc;
        }, {});
      }
      return (style as Record<string, unknown>) ?? {};
    };

    const findAncestorOpacity = (testId: string, root: ReturnType<typeof render>) => {
      let node: { parent: typeof node; props: { style?: unknown } } | null =
        root.getByTestId(testId).parent;
      while (node) {
        const flat = flattenStyle(node.props.style);
        if (flat.opacity !== undefined) return flat.opacity;
        node = node.parent;
      }
      return undefined;
    };

    it('hides the refresh icon with opacity 0 when canToggleWallet is false', () => {
      const rendered = render(<ReceiveAmountRow {...defaultProps} canToggleWallet={false} />);

      expect(findAncestorOpacity('galoy-icon-refresh', rendered)).toBe(0);
    });

    it("leaves the refresh icon's ancestor opacity unset when canToggleWallet is true", () => {
      const rendered = render(<ReceiveAmountRow {...defaultProps} />);

      expect(findAncestorOpacity('galoy-icon-refresh', rendered)).toBeUndefined();
    });

    it('renders the currency pill even when the toggle is locked', () => {
      const { getByTestId } = render(
        <ReceiveAmountRow {...defaultProps} canToggleWallet={false} />,
      );

      expect(getByTestId('currency-pill-BTC')).toBeTruthy();
    });
  });

  describe('disabled state', () => {
    it('disables amount section when disabled prop is true', () => {
      const { getByLabelText } = render(<ReceiveAmountRow {...defaultProps} disabled />);

      const button = getByLabelText('Tap to set amount');

      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('wallet toggle remains functional when disabled is true but canToggleWallet is true', () => {
      const { getByLabelText } = render(<ReceiveAmountRow {...defaultProps} disabled />);

      fireEvent.press(getByLabelText('Toggle wallet'));

      expect(mockOnToggleWallet).toHaveBeenCalledTimes(1);
    });
  });

  describe('with an amount set', () => {
    const amount = {
      amount: 5000,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    } as MoneyAmount<WalletOrDisplayCurrency>;

    it('shows the display amount instead of the placeholder', () => {
      const { getByText, getByLabelText, queryByText } = render(
        <ReceiveAmountRow {...defaultProps} unitOfAccountAmount={amount} />,
      );

      expect(getByText('$100')).toBeTruthy();
      expect(getByLabelText('$100')).toBeTruthy();
      expect(queryByText('Tap to set amount')).toBeNull();
      expect(mockConvertMoneyAmount).toHaveBeenCalledWith(amount, 'DisplayCurrency');
      expect(mockConvertMoneyAmount).toHaveBeenCalledWith(amount, WalletCurrency.Btc);
    });

    it('shows the secondary amount underneath when the currencies differ', () => {
      mockGetSecondary.mockReturnValueOnce({
        amount: 5000,
        currency: WalletCurrency.Btc,
        currencyCode: 'BTC',
      } as MoneyAmount<WalletOrDisplayCurrency>);

      const { getByText } = render(
        <ReceiveAmountRow {...defaultProps} unitOfAccountAmount={amount} />,
      );

      expect(getByText('$100')).toBeTruthy();
      expect(getByText('$5000')).toBeTruthy();
    });

    it('shows only the primary amount when there is no secondary one', () => {
      const { queryByText } = render(
        <ReceiveAmountRow {...defaultProps} unitOfAccountAmount={amount} />,
      );

      expect(queryByText('$5000')).toBeNull();
    });

    it('treats a zero amount as unset', () => {
      const { getByText } = render(
        <ReceiveAmountRow {...defaultProps} unitOfAccountAmount={{ ...amount, amount: 0 }} />,
      );

      expect(getByText('Tap to set amount')).toBeTruthy();
      expect(mockConvertMoneyAmount).not.toHaveBeenCalled();
    });
  });

  describe('amount modal', () => {
    it('stays closed until the amount is pressed', () => {
      const { getByLabelText } = render(<ReceiveAmountRow {...defaultProps} />);

      expect(modal().isOpen).toBe(false);

      fireEvent.press(getByLabelText('Tap to set amount'));

      expect(modal().isOpen).toBe(true);
    });

    it('does not open when the caller cannot set an amount', () => {
      const rendered = render(<ReceiveAmountRow {...defaultProps} canSetAmount={false} />);

      fireEvent.press(rendered.getByLabelText('Tap to set amount'));
      expect(modal().isOpen).toBe(false);

      /** The Pressable is disabled as well, so the handler's own guard is only reachable
       *  by calling it directly; it must still refuse to open the modal. */
      const [amountPressable] = rendered.UNSAFE_root.findAll(
        (node) =>
          node.props.accessibilityLabel === 'Tap to set amount' &&
          typeof node.props.onPress === 'function',
      );
      act(() => amountPressable.props.onPress());
      expect(modal().isOpen).toBe(false);
    });

    it('hands the chosen amount to the caller and closes', () => {
      const { getByLabelText } = render(<ReceiveAmountRow {...defaultProps} />);
      fireEvent.press(getByLabelText('Tap to set amount'));

      const chosen = {
        amount: 42,
        currency: WalletCurrency.Usd,
        currencyCode: 'USD',
      } as MoneyAmount<WalletOrDisplayCurrency>;
      act(() => modal().onSetAmount(chosen));

      expect(mockSetAmount).toHaveBeenCalledWith(chosen);
      expect(modal().isOpen).toBe(false);
    });

    it('closes without setting an amount when dismissed', () => {
      const { getByLabelText } = render(<ReceiveAmountRow {...defaultProps} />);
      fireEvent.press(getByLabelText('Tap to set amount'));

      act(() => modal().close());

      expect(modal().isOpen).toBe(false);
      expect(mockSetAmount).not.toHaveBeenCalled();
    });
  });

  describe('press feedback', () => {
    /** The row is the one view carrying the 67pt minimum height. */
    const containerBackground = (root: ReturnType<typeof render>) => {
      const row = root
        .UNSAFE_getAllByType(View)
        .find(
          (node) => StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>)?.minHeight === 67,
        );
      return StyleSheet.flatten(row?.props.style as StyleProp<ViewStyle>)?.backgroundColor;
    };

    it.each(['Tap to set amount', 'Toggle wallet'])(
      'darkens the whole row while %s is held',
      (label) => {
        const root = render(<ReceiveAmountRow {...defaultProps} />);
        expect(containerBackground(root)).toBe('grey5');

        fireEvent(root.getByLabelText(label), 'pressIn');
        expect(containerBackground(root)).toBe('grey6');

        fireEvent(root.getByLabelText(label), 'pressOut');
        expect(containerBackground(root)).toBe('grey5');
      },
    );

    it('spins the icon before toggling the wallet', () => {
      const { getByLabelText } = render(<ReceiveAmountRow {...defaultProps} />);

      fireEvent.press(getByLabelText('Toggle wallet'));

      expect(mockTriggerSpin).toHaveBeenCalledTimes(1);
      expect(mockTriggerSpin.mock.invocationCallOrder[0]).toBeLessThan(
        mockOnToggleWallet.mock.invocationCallOrder[0],
      );
    });
  });

  it('lays a half-opaque overlay over the row when disabled', () => {
    const rendered = render(<ReceiveAmountRow {...defaultProps} disabled />);

    const overlay = rendered
      .UNSAFE_getAllByType(View)
      .find((node) => node.props.pointerEvents === 'none');
    expect(overlay?.props.style).toEqual(
      expect.objectContaining({ backgroundColor: 'background', opacity: 0.5 }),
    );
  });
});
