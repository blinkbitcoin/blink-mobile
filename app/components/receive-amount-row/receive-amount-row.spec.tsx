import { ReceiveAmountRow } from '@app/components/receive-amount-row';
import { WalletCurrency } from '@app/graphql/generated';
import type { ConvertMoneyAmount } from '@app/screens/send-bitcoin-screen/payment-details';
import { CARD, type MoneyAmount, type WalletOrDisplayCurrency } from '@app/types/amounts';
import { haptics } from '@app/utils/haptics';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import {
  type Text as ReactNativeText,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from 'react-native';

jest.mock('@app/utils/haptics', () => ({ haptics: { select: jest.fn() } }));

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
          textOnBackground: 'textOnBackground',
          textSecondary: 'textSecondary',
          surfaceInteractive: 'surfaceInteractive',
          background: 'background',
        },
      },
    }),
    makeStyles:
      (factory: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
        factory({
          colors: {
            textOnBackground: 'black',
            surfaceInteractive: 'grey5',
            surfacePressed: 'grey6',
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

const mockPillProps = jest.fn();
const mockEqualWidthStyle = { width: 72 };
jest.mock('@app/components/atomic/currency-pill', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    CurrencyPill: (props: { currency: string }) => {
      mockPillProps(props);
      return <View testID={`currency-pill-${props.currency}`} />;
    },
    useEqualPillWidth: () => ({
      widthStyle: mockEqualWidthStyle,
      onPillLayout: () => jest.fn(),
    }),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIcon: ({ name }: { name: string }) => <View testID={`blink-icon-${name}`} />,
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

/** The real Pressable, but every set of props it is rendered with is recorded, so a test
 *  can reach a handler the host output no longer exposes. */
type RecordedPressableProps = { accessibilityLabel?: string; onPress?: () => void };
const mockPressableProps = jest.fn<void, [RecordedPressableProps]>();
jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => {
  const actual = jest.requireActual('react-native/Libraries/Components/Pressable/Pressable');
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RealPressable = actual.default;
  const RecordingPressable = ReactActual.forwardRef(
    (props: RecordedPressableProps, ref: React.Ref<unknown>) => {
      mockPressableProps(props);
      return <RealPressable ref={ref} {...props} />;
    },
  );
  return { __esModule: true, ...actual, default: RecordingPressable };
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
    it('renders without crashing', async () => {
      const { toJSON } = await render(<ReceiveAmountRow {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('shows placeholder when no amount is set', async () => {
      const { getByText } = await render(<ReceiveAmountRow {...defaultProps} />);

      expect(getByText('Tap to set amount')).toBeTruthy();
    });

    it('renders currency pill with correct currency', async () => {
      const { getByTestId } = await render(<ReceiveAmountRow {...defaultProps} />);

      expect(getByTestId('currency-pill-BTC')).toBeTruthy();
    });

    it('renders USD currency pill when walletCurrency is USD', async () => {
      const { getByTestId } = await render(
        <ReceiveAmountRow {...defaultProps} walletCurrency={WalletCurrency.Usd} />,
      );

      expect(getByTestId('currency-pill-USD')).toBeTruthy();
    });

    it('renders refresh icon', async () => {
      const { getByTestId } = await render(<ReceiveAmountRow {...defaultProps} />);

      expect(getByTestId('blink-icon-refresh')).toBeTruthy();
    });
  });

  describe('amount section interactions', () => {
    it('amount section is pressable when canSetAmount is true', async () => {
      const { getByLabelText } = await render(<ReceiveAmountRow {...defaultProps} />);

      const button = getByLabelText('Tap to set amount');
      await fireEvent.press(button);

      expect(button).toBeTruthy();
    });

    it('amount section is disabled when canSetAmount is false', async () => {
      const { getByLabelText } = await render(
        <ReceiveAmountRow {...defaultProps} canSetAmount={false} />,
      );

      const button = getByLabelText('Tap to set amount');

      expect(button.props.accessibilityState?.disabled).toBe(true);
    });
  });

  describe('wallet toggle interactions', () => {
    it('calls onToggleWallet when toggle is pressed', async () => {
      const { getByLabelText } = await render(<ReceiveAmountRow {...defaultProps} />);

      await fireEvent.press(getByLabelText('Toggle wallet'));

      expect(mockOnToggleWallet).toHaveBeenCalledTimes(1);
    });

    it('toggle is disabled when canToggleWallet is false', async () => {
      const { getByLabelText } = await render(
        <ReceiveAmountRow {...defaultProps} canToggleWallet={false} />,
      );

      await fireEvent.press(getByLabelText('Toggle wallet'));

      expect(mockOnToggleWallet).not.toHaveBeenCalled();
    });

    it('fires the select haptic once per wallet switch', async () => {
      const { getByLabelText } = await render(<ReceiveAmountRow {...defaultProps} />);

      await fireEvent.press(getByLabelText('Toggle wallet'));

      expect(haptics.select).toHaveBeenCalledTimes(1);
    });

    it("stays silent when the wallet can't be switched", async () => {
      const { getByLabelText } = await render(
        <ReceiveAmountRow {...defaultProps} canToggleWallet={false} />,
      );

      await fireEvent.press(getByLabelText('Toggle wallet'));

      expect(haptics.select).not.toHaveBeenCalled();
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

    const findAncestorOpacity = (testId: string, root: Awaited<ReturnType<typeof render>>) => {
      let node: { parent: typeof node; props: { style?: unknown } } | null =
        root.getByTestId(testId).parent;
      while (node) {
        const flat = flattenStyle(node.props.style);
        if (flat.opacity !== undefined) return flat.opacity;
        node = node.parent;
      }
      return undefined;
    };

    it('hides the refresh icon with opacity 0 when canToggleWallet is false', async () => {
      const rendered = await render(<ReceiveAmountRow {...defaultProps} canToggleWallet={false} />);

      expect(findAncestorOpacity('blink-icon-refresh', rendered)).toBe(0);
    });

    it("leaves the refresh icon's ancestor opacity unset when canToggleWallet is true", async () => {
      const rendered = await render(<ReceiveAmountRow {...defaultProps} />);

      expect(findAncestorOpacity('blink-icon-refresh', rendered)).toBeUndefined();
    });

    it('renders the currency pill even when the toggle is locked', async () => {
      const { getByTestId } = await render(
        <ReceiveAmountRow {...defaultProps} canToggleWallet={false} />,
      );

      expect(getByTestId('currency-pill-BTC')).toBeTruthy();
    });
  });

  describe('disabled state', () => {
    it('disables amount section when disabled prop is true', async () => {
      const { getByLabelText } = await render(<ReceiveAmountRow {...defaultProps} disabled />);

      const button = getByLabelText('Tap to set amount');

      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('wallet toggle remains functional when disabled is true but canToggleWallet is true', async () => {
      const { getByLabelText } = await render(<ReceiveAmountRow {...defaultProps} disabled />);

      await fireEvent.press(getByLabelText('Toggle wallet'));

      expect(mockOnToggleWallet).toHaveBeenCalledTimes(1);
    });
  });

  describe('with an amount set', () => {
    const amount = {
      amount: 5000,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    } as MoneyAmount<WalletOrDisplayCurrency>;

    it('shows the display amount instead of the placeholder', async () => {
      const { getByText, getByLabelText, queryByText } = await render(
        <ReceiveAmountRow {...defaultProps} unitOfAccountAmount={amount} />,
      );

      expect(getByText('$100')).toBeTruthy();
      expect(getByLabelText('$100')).toBeTruthy();
      expect(queryByText('Tap to set amount')).toBeNull();
      expect(mockConvertMoneyAmount).toHaveBeenCalledWith(amount, 'DisplayCurrency');
      expect(mockConvertMoneyAmount).toHaveBeenCalledWith(amount, WalletCurrency.Btc);
    });

    it('shows the secondary amount underneath when the currencies differ', async () => {
      mockGetSecondary.mockReturnValueOnce({
        amount: 5000,
        currency: WalletCurrency.Btc,
        currencyCode: 'BTC',
      } as MoneyAmount<WalletOrDisplayCurrency>);

      const { getByText } = await render(
        <ReceiveAmountRow {...defaultProps} unitOfAccountAmount={amount} />,
      );

      expect(getByText('$100')).toBeTruthy();
      expect(getByText('$5000')).toBeTruthy();
    });

    it('shows only the primary amount when there is no secondary one', async () => {
      const { queryByText } = await render(
        <ReceiveAmountRow {...defaultProps} unitOfAccountAmount={amount} />,
      );

      expect(queryByText('$5000')).toBeNull();
    });

    it('treats a zero amount as unset', async () => {
      const { getByText } = await render(
        <ReceiveAmountRow {...defaultProps} unitOfAccountAmount={{ ...amount, amount: 0 }} />,
      );

      expect(getByText('Tap to set amount')).toBeTruthy();
      expect(mockConvertMoneyAmount).not.toHaveBeenCalled();
    });
  });

  describe('amount modal', () => {
    it('stays closed until the amount is pressed', async () => {
      const { getByLabelText } = await render(<ReceiveAmountRow {...defaultProps} />);

      expect(modal().isOpen).toBe(false);

      await fireEvent.press(getByLabelText('Tap to set amount'));

      expect(modal().isOpen).toBe(true);
    });

    it('does not open when the caller cannot set an amount', async () => {
      const rendered = await render(<ReceiveAmountRow {...defaultProps} canSetAmount={false} />);

      await fireEvent.press(rendered.getByLabelText('Tap to set amount'));
      expect(modal().isOpen).toBe(false);

      /** The Pressable is disabled as well, so the handler's own guard is only reachable
       *  by calling it directly; it must still refuse to open the modal. */
      // The latest render's props, so the handler closes over the current state.
      const amountPressable = mockPressableProps.mock.calls
        .map(([props]) => props)
        .reverse()
        .find(
          (props) =>
            props.accessibilityLabel === 'Tap to set amount' && typeof props.onPress === 'function',
        );
      const onPressAmount = amountPressable?.onPress;
      if (!onPressAmount) throw new Error('the amount Pressable was not rendered with onPress');
      await act(() => onPressAmount());
      expect(modal().isOpen).toBe(false);
    });

    it('hands the chosen amount to the caller and closes', async () => {
      const { getByLabelText } = await render(<ReceiveAmountRow {...defaultProps} />);
      await fireEvent.press(getByLabelText('Tap to set amount'));

      const chosen = {
        amount: 42,
        currency: WalletCurrency.Usd,
        currencyCode: 'USD',
      } as MoneyAmount<WalletOrDisplayCurrency>;
      await act(() => modal().onSetAmount(chosen));

      expect(mockSetAmount).toHaveBeenCalledWith(chosen);
      expect(modal().isOpen).toBe(false);
    });

    it('closes without setting an amount when dismissed', async () => {
      const { getByLabelText } = await render(<ReceiveAmountRow {...defaultProps} />);
      await fireEvent.press(getByLabelText('Tap to set amount'));

      await act(() => modal().close());

      expect(modal().isOpen).toBe(false);
      expect(mockSetAmount).not.toHaveBeenCalled();
    });
  });

  describe('press feedback', () => {
    /** The row is the one view carrying the 67pt minimum height. */
    const containerBackground = (root: Awaited<ReturnType<typeof render>>) => {
      const row = root.container
        .queryAll((node) => node.type === 'View')
        .find(
          (node) => StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>)?.minHeight === 67,
        );
      return StyleSheet.flatten(row?.props.style as StyleProp<ViewStyle>)?.backgroundColor;
    };

    it.each(['Tap to set amount', 'Toggle wallet'])(
      'darkens the whole row while %s is held',
      async (label) => {
        const root = await render(<ReceiveAmountRow {...defaultProps} />);
        expect(containerBackground(root)).toBe('grey5');

        await fireEvent(root.getByLabelText(label), 'pressIn');
        expect(containerBackground(root)).toBe('grey6');

        await fireEvent(root.getByLabelText(label), 'pressOut');
        expect(containerBackground(root)).toBe('grey5');
      },
    );

    // The switch spins once the wallet has changed, not on the press itself.
    it('toggles the wallet on press and spins the icon once the wallet changes', async () => {
      const { getByLabelText, rerender } = await render(<ReceiveAmountRow {...defaultProps} />);

      await fireEvent.press(getByLabelText('Toggle wallet'));
      expect(mockOnToggleWallet).toHaveBeenCalledTimes(1);
      expect(mockTriggerSpin).not.toHaveBeenCalled();

      await rerender(<ReceiveAmountRow {...defaultProps} walletCurrency={WalletCurrency.Usd} />);

      expect(mockTriggerSpin).toHaveBeenCalledTimes(1);
    });
  });

  it('lays a half-opaque overlay over the row when disabled', async () => {
    const rendered = await render(<ReceiveAmountRow {...defaultProps} disabled />);

    const overlay = rendered.container
      .queryAll((node) => node.type === 'View')
      .find((node) => node.props.pointerEvents === 'none');
    expect(overlay?.props.style).toEqual(
      expect.objectContaining({ backgroundColor: 'background', opacity: 0.5 }),
    );
  });

  describe('the sats the request asks for', () => {
    const tenCents = { amount: 10, currency: 'DisplayCurrency', currencyCode: 'USD' };

    it('shows the sats the request counted when its amount was set', async () => {
      const requestedSats = {
        amount: 90,
        currency: WalletCurrency.Btc,
        currencyCode: 'BTC',
      };
      await render(
        <ReceiveAmountRow
          {...defaultProps}
          unitOfAccountAmount={tenCents as MoneyAmount<WalletOrDisplayCurrency>}
          requestedSats={requestedSats}
        />,
      );

      expect(mockGetSecondary).toHaveBeenCalledWith(
        expect.objectContaining({ walletAmount: requestedSats }),
      );
      expect(mockConvertMoneyAmount).not.toHaveBeenCalledWith(
        expect.anything(),
        WalletCurrency.Btc,
      );
    });

    it('shows the fixed sats for an amount set in sats, with its fiat at the current price', async () => {
      const tenThousandSats = { amount: 10000, currency: 'BTC', currencyCode: 'BTC' };
      const requestedSats = {
        amount: 10000,
        currency: WalletCurrency.Btc,
        currencyCode: 'BTC',
      };
      await render(
        <ReceiveAmountRow
          {...defaultProps}
          unitOfAccountAmount={tenThousandSats as MoneyAmount<WalletOrDisplayCurrency>}
          requestedSats={requestedSats}
        />,
      );

      expect(mockConvertMoneyAmount).toHaveBeenCalledWith(tenThousandSats, 'DisplayCurrency');
      expect(mockGetSecondary).toHaveBeenCalledWith(
        expect.objectContaining({ walletAmount: requestedSats }),
      );
    });

    it('counts the sats at the current price when the request fixed none', async () => {
      await render(
        <ReceiveAmountRow
          {...defaultProps}
          unitOfAccountAmount={tenCents as MoneyAmount<WalletOrDisplayCurrency>}
        />,
      );

      expect(mockConvertMoneyAmount).toHaveBeenCalledWith(tenCents, WalletCurrency.Btc);
    });
  });

  describe('fixed destination', () => {
    it('names the Card Balance in the pill when the payment lands there', async () => {
      const { getByTestId, queryByTestId } = await render(
        <ReceiveAmountRow {...defaultProps} destination={CARD} canToggleWallet={false} />,
      );

      expect(getByTestId('currency-pill-CARD')).toBeTruthy();
      expect(queryByTestId('currency-pill-BTC')).toBeNull();
    });

    it('keeps the Card pill its own width, since it never flips with a wallet', async () => {
      await render(<ReceiveAmountRow {...defaultProps} destination={CARD} />);

      expect(mockPillProps).toHaveBeenLastCalledWith(
        expect.objectContaining({ containerStyle: undefined, onLayout: undefined }),
      );
    });

    it('gives the wallet pills one width, so the row does not jump on a flip', async () => {
      await render(<ReceiveAmountRow {...defaultProps} />);

      expect(mockPillProps).toHaveBeenLastCalledWith(
        expect.objectContaining({
          containerStyle: mockEqualWidthStyle,
          onLayout: expect.any(Function),
        }),
      );
    });
  });
});
