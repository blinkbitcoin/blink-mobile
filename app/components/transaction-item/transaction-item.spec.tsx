import { MemoizedTransactionItem } from '@app/components/transaction-item/transaction-item';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import type { Text as RNText } from 'react-native';

// --- react-native-reanimated ---
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (initial: number) => ({ value: initial }),
    // Runs the worklet so the scale it maps onto the row's transform is checkable
    useAnimatedStyle: (fn: () => object) => fn(),
  };
});

// --- @apollo/client ---
jest.mock('@apollo/client/react', () => ({
  useFragment: jest.fn(),
}));

// --- @app/graphql/generated ---
jest.mock('@app/graphql/generated', () => ({
  TransactionFragmentDoc: {},
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
}));

// --- @app/graphql/hide-amount-context ---
jest.mock('@app/graphql/hide-amount-context', () => ({
  useHideAmount: jest.fn(),
}));

// --- @app/hooks ---
jest.mock('@app/hooks', () => ({
  useAppConfig: jest.fn(),
}));

// --- @app/hooks/use-display-currency ---
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: jest.fn(),
}));

// --- @app/i18n/i18n-react ---
jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        from: () => 'from',
        to: () => 'to',
      },
    },
  }),
}));

// --- @react-navigation/native ---
// jest.fn so the focus subscription itself is assertable: only highlighted rows
// should subscribe, otherwise opening a transaction re-renders every mounted row.
jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(() => true),
}));

// --- @app/components/animations ---
jest.mock('@app/components/animations', () => ({
  useBounceInAnimation: jest.fn(),
}));

// --- @app/utils/testProps ---
jest.mock('@app/utils/testProps', () => ({
  testProps: (id: string) => ({ testID: id }),
}));

// --- HiddenBalancePlaceholder ---
jest.mock('@app/components/hidden-balance-placeholder/hidden-balance-placeholder', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    HiddenBalancePlaceholder: () => <View testID="hidden-balance-placeholder" />,
  };
});

// --- child components that would otherwise require native modules ---
// The mount counter is what makes a remount of the row subtree assertable:
// re-rendering leaves it alone, unmounting and rebuilding bumps it.
let mockIconMounts = 0;
jest.mock('@app/components/icon-transactions', () => ({
  IconTransaction: () => {
    const react = jest.requireActual('react');
    react.useEffect(() => {
      mockIconMounts += 1;
    }, []);
    return null;
  },
}));

jest.mock('@app/components/transaction-date', () => ({
  TransactionDate: ({
    createdAt,
    status,
    includeTime,
  }: {
    createdAt: number;
    status: string;
    includeTime: boolean;
  }) => {
    const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
    return <Text testID="transaction-date">{`${createdAt} ${status} ${includeTime}`}</Text>;
  },
}));

// --- @rn-vui/themed ---
jest.mock('@rn-vui/themed', () => {
  const { Text: RNText, View } = jest.requireActual<typeof import('react-native')>('react-native');
  const ListItemContent = ({ children }: React.PropsWithChildren) => <View>{children}</View>;
  const ListItemTitle = ({
    children,
    ...rest
  }: React.PropsWithChildren<Record<string, unknown>>) => <RNText {...rest}>{children}</RNText>;
  const ListItemSubtitle = ({ children }: React.PropsWithChildren) => <View>{children}</View>;

  const ListItem = ({ children, ...rest }: React.PropsWithChildren<Record<string, unknown>>) => (
    <View {...rest}>{children}</View>
  );
  ListItem.Content = ListItemContent;
  ListItem.Title = ListItemTitle;
  ListItem.Subtitle = ListItemSubtitle;

  return {
    Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
    ListItem,
    useTheme: () => ({
      theme: {
        colors: {
          grey0: '#333333',
          grey1: '#555555',
          grey4: '#CCCCCC',
          grey5: '#F5F5F5',
          _green: '#00AA00',
          primary: '#F7931A',
        },
      },
    }),
    // Runs the row's real style factory so its prop-driven styles are checkable
    makeStyles:
      (
        factory: (
          theme: { colors: Record<string, string> },
          props: unknown,
        ) => Record<string, unknown>,
      ) =>
      (props: unknown) =>
        factory(
          {
            colors: {
              grey0: 'grey0',
              grey1: 'grey1',
              grey2: 'grey2',
              grey4: 'grey4',
              grey5: 'grey5',
              _green: 'green',
            },
          },
          props,
        ),
  };
});

// --- @app/types/amounts ---
jest.mock('@app/types/amounts', () => ({
  toWalletAmount: ({ amount, currency }: { amount: number; currency: string }) => ({
    amount,
    currency,
  }),
}));

// ─── imports needed for mocking ───────────────────────────────────────────────
import { useFragment } from '@apollo/client/react';
import { useBounceInAnimation } from '@app/components/animations';
import { useHideAmount } from '@app/graphql/hide-amount-context';
import { useAppConfig } from '@app/hooks';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useIsFocused } from '@react-navigation/native';

const mockUseFragment = useFragment as unknown as jest.Mock;
const mockUseBounceInAnimation = useBounceInAnimation as jest.Mock;
const mockUseIsFocused = useIsFocused as jest.Mock;
const mockUseHideAmount = useHideAmount as jest.Mock;
const mockUseAppConfig = useAppConfig as jest.Mock;
const mockUseDisplayCurrency = useDisplayCurrency as jest.Mock;

// ─── minimal transaction fragment ────────────────────────────────────────────
const makeTx = (overrides = {}) => ({
  id: 'tx-1',
  status: 'SUCCESS',
  direction: 'SEND',
  memo: null,
  createdAt: 1700000000,
  settlementAmount: 1000,
  settlementFee: 1,
  settlementDisplayFee: '0.01',
  settlementCurrency: 'BTC',
  settlementDisplayAmount: '10.00',
  settlementDisplayCurrency: 'USD',
  settlementPrice: { base: 1, offset: 0, currencyUnit: 'USDCENT', formattedAmount: '1' },
  initiationVia: { __typename: 'InitiationViaLn' },
  settlementVia: { __typename: 'SettlementViaLn' },
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockIconMounts = 0;

  mockUseFragment.mockReturnValue({ data: makeTx() });

  // clearAllMocks keeps return values, so pin the default here rather than let
  // a test that needs an unfocused screen leak into the ones after it.
  mockUseIsFocused.mockReturnValue(true);

  mockUseHideAmount.mockReturnValue({
    hideAmount: false,
    toggleHideAmount: jest.fn(),
  });

  mockUseAppConfig.mockReturnValue({
    appConfig: { galoyInstance: { name: 'Blink' } },
  });

  mockUseDisplayCurrency.mockReturnValue({
    formatMoneyAmount: () => '1,000 sats',
    formatCurrency: () => '$10.00',
  });
});

describe('MemoizedTransactionItem', () => {
  describe('when hideAmount is false', () => {
    it('shows the formatted display amount text', () => {
      const { getByText } = render(<MemoizedTransactionItem txid="tx-1" />);
      expect(getByText('$10.00')).toBeTruthy();
    });

    it('does not render the HiddenBalancePlaceholder', () => {
      const { queryByTestId } = render(<MemoizedTransactionItem txid="tx-1" />);
      expect(queryByTestId('hidden-balance-placeholder')).toBeNull();
    });
  });

  describe('when hideAmount is true', () => {
    beforeEach(() => {
      mockUseHideAmount.mockReturnValue({
        hideAmount: true,
        toggleHideAmount: jest.fn(),
      });
    });

    it('does not show amount text', () => {
      const { queryByText } = render(<MemoizedTransactionItem txid="tx-1" />);
      expect(queryByText('$10.00')).toBeNull();
    });

    it('renders the HiddenBalancePlaceholder', () => {
      const { getByTestId } = render(<MemoizedTransactionItem txid="tx-1" />);
      expect(getByTestId('hidden-balance-placeholder')).toBeTruthy();
    });
  });

  describe('pressing the row', () => {
    it("pressing the amount area triggers the row's onPress, not the hide toggle", () => {
      const mockToggle = jest.fn();
      const mockOnPress = jest.fn();
      mockUseHideAmount.mockReturnValue({
        hideAmount: false,
        toggleHideAmount: mockToggle,
      });

      const { getByText } = render(<MemoizedTransactionItem txid="tx-1" onPress={mockOnPress} />);
      fireEvent.press(getByText('$10.00'));

      expect(mockOnPress).toHaveBeenCalledTimes(1);
      expect(mockToggle).not.toHaveBeenCalled();
    });

    it('pressing the row navigates', () => {
      const mockOnPress = jest.fn();

      const { getByTestId } = render(<MemoizedTransactionItem txid="tx-1" onPress={mockOnPress} />);
      fireEvent.press(getByTestId('transaction-item'));

      expect(mockOnPress).toHaveBeenCalledTimes(1);
    });

    it('passes its own txid to onPress, so the list can share one callback', () => {
      const mockOnPress = jest.fn();

      const { getByTestId } = render(<MemoizedTransactionItem txid="tx-1" onPress={mockOnPress} />);
      fireEvent.press(getByTestId('transaction-item'));

      expect(mockOnPress).toHaveBeenCalledWith('tx-1');
    });

    it('stays inert when no onPress is given', () => {
      // The contact-transactions list renders rows without a handler, and they
      // must not look tappable: handlePress is always defined internally, so
      // only the guard at the call site keeps those rows from being pressable.
      const { getByTestId } = render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByTestId('transaction-item').props.onPress).toBeUndefined();
    });

    it('pressing the hidden placeholder does not toggle hide state', () => {
      const mockToggle = jest.fn();
      mockUseHideAmount.mockReturnValue({
        hideAmount: true,
        toggleHideAmount: mockToggle,
      });

      const { getByTestId } = render(<MemoizedTransactionItem txid="tx-1" onPress={jest.fn()} />);
      fireEvent.press(getByTestId('hidden-balance-placeholder'));

      expect(mockToggle).not.toHaveBeenCalled();
    });
  });

  describe('re-render cost', () => {
    it('does not subscribe to navigation focus when not highlighted', () => {
      render(<MemoizedTransactionItem txid="tx-1" />);

      expect(mockUseIsFocused).not.toHaveBeenCalled();
    });

    it('subscribes to navigation focus when highlighted', () => {
      render(<MemoizedTransactionItem txid="tx-1" highlight />);

      expect(mockUseIsFocused).toHaveBeenCalled();
    });

    it('does not remount the row when the highlight clears', () => {
      // Tapping an unseen transaction marks it seen, which flips highlight
      // true -> false. Swapping the element type at that position would throw
      // the whole row subtree away and rebuild it.
      const { rerender } = render(<MemoizedTransactionItem txid="tx-1" highlight />);
      expect(mockIconMounts).toBe(1);

      rerender(<MemoizedTransactionItem txid="tx-1" highlight={false} />);

      expect(mockIconMounts).toBe(1);
    });

    it('does not remount the row when the highlight turns on', () => {
      // The screen's highlight baseline and last-seen ids both arrive after the
      // rows have mounted, so the row the user came to see mounts unhighlighted
      // and flips false -> true. That is the common direction, and it must not
      // rebuild the subtree either.
      const { rerender } = render(<MemoizedTransactionItem txid="tx-1" highlight={false} />);
      expect(mockIconMounts).toBe(1);

      rerender(<MemoizedTransactionItem txid="tx-1" highlight />);

      expect(mockIconMounts).toBe(1);
    });

    it('stops the bounce when the highlight clears, without dropping the subscriber', () => {
      const { rerender } = render(<MemoizedTransactionItem txid="tx-1" highlight />);
      expect(mockUseBounceInAnimation).toHaveBeenLastCalledWith(
        expect.objectContaining({ visible: true }),
      );

      rerender(<MemoizedTransactionItem txid="tx-1" highlight={false} />);

      expect(mockUseBounceInAnimation).toHaveBeenLastCalledWith(
        expect.objectContaining({ visible: false }),
      );
    });
  });

  describe('bounce-in wiring', () => {
    it("drives the bounce with the focus state and the row's timings", () => {
      // Guards the move of the subscription into its own component: rendering
      // the subscriber without still calling the animation would leave every
      // other test in this file green while the bounce silently stopped.
      mockUseIsFocused.mockReturnValue(true);

      render(<MemoizedTransactionItem txid="tx-1" highlight />);

      expect(mockUseBounceInAnimation).toHaveBeenCalledWith({
        isFocused: true,
        visible: true,
        scale: expect.objectContaining({ value: 1 }),
        delay: 300,
        duration: 120,
      });
    });

    it('passes the focus state through when the screen is not focused', () => {
      mockUseIsFocused.mockReturnValue(false);

      render(<MemoizedTransactionItem txid="tx-1" highlight />);

      expect(mockUseBounceInAnimation).toHaveBeenLastCalledWith(
        expect.objectContaining({ isFocused: false }),
      );
    });

    it('does not run the bounce for a row that was never highlighted', () => {
      render(<MemoizedTransactionItem txid="tx-1" />);

      expect(mockUseBounceInAnimation).not.toHaveBeenCalled();
    });
  });

  describe('returns null for incomplete transaction data', () => {
    it('renders nothing when fragment data is empty', () => {
      mockUseFragment.mockReturnValue({ data: {} });
      const { toJSON } = render(<MemoizedTransactionItem txid="tx-1" />);
      expect(toJSON()).toBeNull();
    });

    it('renders nothing when required fields are missing', () => {
      mockUseFragment.mockReturnValue({
        data: { id: 'tx-1', status: null, direction: 'SEND' },
      });
      const { toJSON } = render(<MemoizedTransactionItem txid="tx-1" />);
      expect(toJSON()).toBeNull();
    });
  });

  describe('description', () => {
    const descriptionFor = (overrides: Record<string, unknown>) => {
      mockUseFragment.mockReturnValue({ data: makeTx(overrides) });
      const { getByTestId } = render(<MemoizedTransactionItem txid="tx-1" />);
      return getByTestId('tx-description').props.children;
    };

    it('prefers the memo over anything derived from the settlement', () => {
      expect(
        descriptionFor({
          memo: 'Coffee',
          settlementVia: { __typename: 'SettlementViaOnChain' },
        }),
      ).toBe('Coffee');
    });

    it('labels an on-chain payment', () => {
      expect(descriptionFor({ settlementVia: { __typename: 'SettlementViaOnChain' } })).toBe(
        'OnChain Payment',
      );
    });

    it('labels a lightning payment as an invoice', () => {
      expect(descriptionFor({ settlementVia: { __typename: 'SettlementViaLn' } })).toBe('Invoice');
    });

    it('names the sender of an intraledger receive', () => {
      expect(
        descriptionFor({
          direction: 'RECEIVE',
          settlementVia: {
            __typename: 'SettlementViaIntraLedger',
            counterPartyUsername: 'alice',
          },
        }),
      ).toBe('from alice');
    });

    it("falls back to the bank's user for an intraledger receive without a username", () => {
      expect(
        descriptionFor({
          direction: 'RECEIVE',
          settlementVia: {
            __typename: 'SettlementViaIntraLedger',
            counterPartyUsername: null,
          },
        }),
      ).toBe('from Blink User');
    });

    it('names the recipient of an intraledger send', () => {
      expect(
        descriptionFor({
          direction: 'SEND',
          settlementVia: {
            __typename: 'SettlementViaIntraLedger',
            counterPartyUsername: 'bob',
          },
        }),
      ).toBe('to bob');
    });

    it("falls back to the bank's user for an intraledger send without a username", () => {
      expect(
        descriptionFor({
          direction: 'SEND',
          settlementVia: {
            __typename: 'SettlementViaIntraLedger',
            counterPartyUsername: '',
          },
        }),
      ).toBe('to Blink User');
    });

    it('leaves the title empty for an unknown or missing settlement type', () => {
      expect(descriptionFor({ settlementVia: undefined })).toBeUndefined();
    });
  });

  describe('amounts', () => {
    it('shows the settlement amount beneath the display amount when the currencies differ', () => {
      const formatMoneyAmount = jest.fn(() => '1,000 sats');
      const formatCurrency = jest.fn(() => '$10.00');
      mockUseDisplayCurrency.mockReturnValue({ formatMoneyAmount, formatCurrency });

      const { getByText } = render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toBeTruthy();
      expect(getByText('1,000 sats')).toBeTruthy();
      expect(formatMoneyAmount).toHaveBeenCalledWith({
        moneyAmount: { amount: 1000, currency: 'BTC' },
      });
      expect(formatCurrency).toHaveBeenCalledWith({
        amountInMajorUnits: '10.00',
        currency: 'USD',
      });
    });

    it('shows only the display amount when it is already in the settlement currency', () => {
      mockUseFragment.mockReturnValue({
        data: makeTx({ settlementCurrency: 'USD', settlementDisplayCurrency: 'USD' }),
      });

      const { getByText, queryByText } = render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toBeTruthy();
      expect(queryByText('1,000 sats')).toBeNull();
    });

    it('colours a sent amount grey0', () => {
      const { getByText } = render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toHaveStyle({ color: 'grey0' });
      expect(getByText('1,000 sats')).toHaveStyle({ color: 'grey0' });
    });

    it('colours a received amount green', () => {
      mockUseFragment.mockReturnValue({ data: makeTx({ direction: 'RECEIVE' }) });

      const { getByText } = render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toHaveStyle({ color: 'green' });
    });

    it('colours a pending amount grey1 whatever its direction', () => {
      mockUseFragment.mockReturnValue({
        data: makeTx({ direction: 'RECEIVE', status: 'PENDING' }),
      });

      const { getByText } = render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toHaveStyle({ color: 'grey1' });
    });
  });

  describe('subtitle', () => {
    it('shows the date without the time when subtitle is on', () => {
      const { getByTestId } = render(<MemoizedTransactionItem txid="tx-1" subtitle />);

      expect(getByTestId('transaction-date').props.children).toBe('1700000000 SUCCESS false');
    });

    it('shows no date by default', () => {
      const { queryByTestId } = render(<MemoizedTransactionItem txid="tx-1" />);

      expect(queryByTestId('transaction-date')).toBeNull();
    });
  });

  describe('row styling', () => {
    const containerStyle = (
      props: Partial<React.ComponentProps<typeof MemoizedTransactionItem>>,
    ) => {
      const { getByTestId } = render(<MemoizedTransactionItem txid="tx-1" {...props} />);
      return getByTestId(props.testId ?? 'transaction-item').props.containerStyle;
    };

    it('draws a top border and square corners for a middle row', () => {
      expect(containerStyle({})).toEqual(
        expect.objectContaining({
          backgroundColor: 'grey5',
          borderTopWidth: 1,
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
        }),
      );
    });

    it('drops the top border on the first row outside the home screen', () => {
      expect(containerStyle({ isFirst: true })).toEqual(
        expect.objectContaining({ borderTopWidth: 0 }),
      );
    });

    it('keeps the top border on the first row of the home screen', () => {
      expect(containerStyle({ isFirst: true, isOnHomeScreen: true })).toEqual(
        expect.objectContaining({ borderTopWidth: 1 }),
      );
    });

    it('rounds the bottom corners of the last row only on the home screen', () => {
      expect(containerStyle({ isLast: true, isOnHomeScreen: true })).toEqual(
        expect.objectContaining({
          borderBottomLeftRadius: 12,
          borderBottomRightRadius: 12,
        }),
      );
      expect(containerStyle({ isLast: true })).toEqual(
        expect.objectContaining({
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
        }),
      );
    });

    it('tints a highlighted row', () => {
      expect(containerStyle({ highlight: true })).toEqual(
        expect.objectContaining({ backgroundColor: 'grey4' }),
      );
    });

    it('uses a caller-supplied test id', () => {
      expect(containerStyle({ testId: 'custom-row' })).toBeDefined();
    });

    it('scales the row through the shared value', () => {
      const { root } = render(<MemoizedTransactionItem txid="tx-1" />);

      expect(root).toHaveStyle({ transform: [{ scale: 1 }] });
      expect(root).not.toHaveStyle({ transform: [{ scale: 2 }] });
    });
  });

  it('renders nothing while the fragment has no data', () => {
    mockUseFragment.mockReturnValue({ data: undefined });

    const { toJSON } = render(<MemoizedTransactionItem txid="tx-1" />);

    expect(toJSON()).toBeNull();
  });
});
