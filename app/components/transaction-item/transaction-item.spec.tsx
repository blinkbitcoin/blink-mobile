import { MemoizedTransactionItem } from '@app/components/transaction-item/transaction-item';
import { radius } from '@app/rne-theme/radius';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { type Text as RNText, StyleSheet } from 'react-native';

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

  const _colors = {
    textOnBackground: '#000000',
    textPrimary: '#333333',
    textSecondary: '#555555',
    textMuted: '#999999',
    neutral: '#CCCCCC',
    surfaceStatic: '#EEEEEE',
    success: '#00AA00',
    accent: '#F7931A',
  };

  // The real style factories, run with these colours, so a test can read the row's own
  // corners and divider rather than a stand-in.
  return {
    Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
    ListItem,
    useTheme: () => ({
      theme: {
        colors: {
          textPrimary: '#333333',
          textSecondary: '#555555',
          neutral: '#CCCCCC',
          surfaceInteractive: '#F5F5F5',
          success: '#00AA00',
          accent: '#F7931A',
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
              textPrimary: 'grey0',
              textSecondary: 'grey1',
              textMuted: 'grey2',
              neutral: 'grey4',
              surfaceInteractive: 'grey5',
              success: 'green',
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

beforeEach(async () => {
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
    appConfig: { blinkInstance: { name: 'Blink' } },
  });

  mockUseDisplayCurrency.mockReturnValue({
    formatMoneyAmount: () => '1,000 sats',
    formatCurrency: () => '$10.00',
  });
});

describe('MemoizedTransactionItem', () => {
  describe('when hideAmount is false', () => {
    it('shows the formatted display amount text', async () => {
      const { getByText } = await render(<MemoizedTransactionItem txid="tx-1" />);
      expect(getByText('$10.00')).toBeTruthy();
    });

    it('does not render the HiddenBalancePlaceholder', async () => {
      const { queryByTestId } = await render(<MemoizedTransactionItem txid="tx-1" />);
      expect(queryByTestId('hidden-balance-placeholder')).toBeNull();
    });
  });

  describe('when hideAmount is true', () => {
    beforeEach(async () => {
      mockUseHideAmount.mockReturnValue({
        hideAmount: true,
        toggleHideAmount: jest.fn(),
      });
    });

    it('does not show amount text', async () => {
      const { queryByText } = await render(<MemoizedTransactionItem txid="tx-1" />);
      expect(queryByText('$10.00')).toBeNull();
    });

    it('renders the HiddenBalancePlaceholder', async () => {
      const { getByTestId } = await render(<MemoizedTransactionItem txid="tx-1" />);
      expect(getByTestId('hidden-balance-placeholder')).toBeTruthy();
    });
  });

  describe('pressing the row', () => {
    it("pressing the amount area triggers the row's onPress, not the hide toggle", async () => {
      const mockToggle = jest.fn();
      const mockOnPress = jest.fn();
      mockUseHideAmount.mockReturnValue({
        hideAmount: false,
        toggleHideAmount: mockToggle,
      });

      const { getByText } = await render(
        <MemoizedTransactionItem txid="tx-1" onPress={mockOnPress} />,
      );
      await fireEvent.press(getByText('$10.00'));

      expect(mockOnPress).toHaveBeenCalledTimes(1);
      expect(mockToggle).not.toHaveBeenCalled();
    });

    it('pressing the row navigates', async () => {
      const mockOnPress = jest.fn();

      const { getByTestId } = await render(
        <MemoizedTransactionItem txid="tx-1" onPress={mockOnPress} />,
      );
      await fireEvent.press(getByTestId('transaction-item'));

      expect(mockOnPress).toHaveBeenCalledTimes(1);
    });

    it('passes its own txid to onPress, so the list can share one callback', async () => {
      const mockOnPress = jest.fn();

      const { getByTestId } = await render(
        <MemoizedTransactionItem txid="tx-1" onPress={mockOnPress} />,
      );
      await fireEvent.press(getByTestId('transaction-item'));

      expect(mockOnPress).toHaveBeenCalledWith('tx-1');
    });

    it('stays inert when no onPress is given', async () => {
      // The contact-transactions list renders rows without a handler, and they
      // must not look tappable: handlePress is always defined internally, so
      // only the guard at the call site keeps those rows from being pressable.
      const { getByTestId } = await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByTestId('transaction-item').props.onPress).toBeUndefined();
    });

    it('pressing the hidden placeholder does not toggle hide state', async () => {
      const mockToggle = jest.fn();
      mockUseHideAmount.mockReturnValue({
        hideAmount: true,
        toggleHideAmount: mockToggle,
      });

      const { getByTestId } = await render(
        <MemoizedTransactionItem txid="tx-1" onPress={jest.fn()} />,
      );
      await fireEvent.press(getByTestId('hidden-balance-placeholder'));

      expect(mockToggle).not.toHaveBeenCalled();
    });
  });

  describe('re-render cost', () => {
    it('does not subscribe to navigation focus when not highlighted', async () => {
      await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(mockUseIsFocused).not.toHaveBeenCalled();
    });

    it('subscribes to navigation focus when highlighted', async () => {
      await render(<MemoizedTransactionItem txid="tx-1" highlight />);

      expect(mockUseIsFocused).toHaveBeenCalled();
    });

    it('does not remount the row when the highlight clears', async () => {
      // Tapping an unseen transaction marks it seen, which flips highlight
      // true -> false. Swapping the element type at that position would throw
      // the whole row subtree away and rebuild it.
      const { rerender } = await render(<MemoizedTransactionItem txid="tx-1" highlight />);
      expect(mockIconMounts).toBe(1);

      await rerender(<MemoizedTransactionItem txid="tx-1" highlight={false} />);

      expect(mockIconMounts).toBe(1);
    });

    it('does not remount the row when the highlight turns on', async () => {
      // The screen's highlight baseline and last-seen ids both arrive after the
      // rows have mounted, so the row the user came to see mounts unhighlighted
      // and flips false -> true. That is the common direction, and it must not
      // rebuild the subtree either.
      const { rerender } = await render(<MemoizedTransactionItem txid="tx-1" highlight={false} />);
      expect(mockIconMounts).toBe(1);

      await rerender(<MemoizedTransactionItem txid="tx-1" highlight />);

      expect(mockIconMounts).toBe(1);
    });

    it('stops the bounce when the highlight clears, without dropping the subscriber', async () => {
      const { rerender } = await render(<MemoizedTransactionItem txid="tx-1" highlight />);
      expect(mockUseBounceInAnimation).toHaveBeenLastCalledWith(
        expect.objectContaining({ visible: true }),
      );

      await rerender(<MemoizedTransactionItem txid="tx-1" highlight={false} />);

      expect(mockUseBounceInAnimation).toHaveBeenLastCalledWith(
        expect.objectContaining({ visible: false }),
      );
    });
  });

  describe('bounce-in wiring', () => {
    it("drives the bounce with the focus state and the row's timings", async () => {
      // Guards the move of the subscription into its own component: rendering
      // the subscriber without still calling the animation would leave every
      // other test in this file green while the bounce silently stopped.
      mockUseIsFocused.mockReturnValue(true);

      await render(<MemoizedTransactionItem txid="tx-1" highlight />);

      expect(mockUseBounceInAnimation).toHaveBeenCalledWith({
        isFocused: true,
        visible: true,
        scale: expect.objectContaining({ value: 1 }),
        delay: 300,
        duration: 120,
      });
    });

    it('passes the focus state through when the screen is not focused', async () => {
      mockUseIsFocused.mockReturnValue(false);

      await render(<MemoizedTransactionItem txid="tx-1" highlight />);

      expect(mockUseBounceInAnimation).toHaveBeenLastCalledWith(
        expect.objectContaining({ isFocused: false }),
      );
    });

    it('does not run the bounce for a row that was never highlighted', async () => {
      await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(mockUseBounceInAnimation).not.toHaveBeenCalled();
    });
  });

  describe('returns null for incomplete transaction data', () => {
    it('renders nothing when fragment data is empty', async () => {
      mockUseFragment.mockReturnValue({ data: {} });
      const { toJSON } = await render(<MemoizedTransactionItem txid="tx-1" />);
      expect(toJSON()).toBeNull();
    });

    it('renders nothing when required fields are missing', async () => {
      mockUseFragment.mockReturnValue({
        data: { id: 'tx-1', status: null, direction: 'SEND' },
      });
      const { toJSON } = await render(<MemoizedTransactionItem txid="tx-1" />);
      expect(toJSON()).toBeNull();
    });
  });

  describe('card variant', () => {
    const rowStyle = (screen: Awaited<ReturnType<typeof render>>) =>
      StyleSheet.flatten(screen.getByTestId('transaction-item').props.style);

    /** The divider is the only absolutely positioned view inside the row. */
    const dividers = (screen: Awaited<ReturnType<typeof render>>) =>
      screen.root?.queryAll(
        (node) =>
          node.type === 'View' && StyleSheet.flatten(node.props.style)?.position === 'absolute',
      );

    it('signs a send on both lines, the display amount as well as the wallet amount', async () => {
      mockUseFragment.mockReturnValue({
        data: makeTx({ settlementAmount: -1000, settlementDisplayAmount: '-10.00' }),
      });
      mockUseDisplayCurrency.mockReturnValue({
        formatMoneyAmount: () => '-1,000 SAT',
        formatCurrency: ({ amountInMajorUnits }: { amountInMajorUnits: string | number }) =>
          Number(amountInMajorUnits) < 0 ? '-$10.00' : '$10.00',
      });

      const screen = await render(<MemoizedTransactionItem txid="tx-1" variant="card" />);

      expect(screen.getByText('-$10.00')).toBeTruthy();
      expect(screen.getByText('-1,000 SAT')).toBeTruthy();
    });

    it("signs a send's display amount even when it arrives unsigned, as self-custodial ones do", async () => {
      mockUseFragment.mockReturnValue({
        data: makeTx({ settlementAmount: -1000, settlementDisplayAmount: '10.00' }),
      });
      mockUseDisplayCurrency.mockReturnValue({
        formatMoneyAmount: () => '-1,000 SAT',
        formatCurrency: ({ amountInMajorUnits }: { amountInMajorUnits: string | number }) =>
          Number(amountInMajorUnits) < 0 ? '-$10.00' : '$10.00',
      });

      const screen = await render(<MemoizedTransactionItem txid="tx-1" variant="card" />);

      expect(screen.getByText('-$10.00')).toBeTruthy();
    });

    it("keeps a receive's display amount unsigned", async () => {
      mockUseFragment.mockReturnValue({
        data: makeTx({
          direction: 'RECEIVE',
          settlementAmount: 1000,
          settlementDisplayAmount: '10.00',
        }),
      });
      mockUseDisplayCurrency.mockReturnValue({
        formatMoneyAmount: () => '1,000 SAT',
        formatCurrency: ({ amountInMajorUnits }: { amountInMajorUnits: string | number }) =>
          Number(amountInMajorUnits) < 0 ? '-$10.00' : '$10.00',
      });

      const screen = await render(<MemoizedTransactionItem txid="tx-1" variant="card" />);

      expect(screen.getByText('$10.00')).toBeTruthy();
    });

    it("titles the row with the note to self over the payment's own memo", async () => {
      mockUseFragment.mockReturnValue({ data: makeTx({ memo: 'Invoice 42' }) });

      const screen = await render(
        <MemoizedTransactionItem txid="tx-1" variant="card" noteToSelf="Rent for March" />,
      );

      expect(screen.getByTestId('tx-description').props.children).toBe('Rent for March');
    });

    it("keeps the payment's own title without a note to self", async () => {
      mockUseFragment.mockReturnValue({ data: makeTx({ memo: 'Invoice 42' }) });

      const screen = await render(<MemoizedTransactionItem txid="tx-1" variant="card" />);

      expect(screen.getByTestId('tx-description').props.children).toBe('Invoice 42');
    });

    it('rounds the top corners of the first row only', async () => {
      const screen = await render(<MemoizedTransactionItem txid="tx-1" variant="card" isFirst />);

      expect(rowStyle(screen)).toMatchObject({
        borderTopLeftRadius: radius.default,
        borderTopRightRadius: radius.default,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
      });
    });

    it('rounds the bottom corners of the last row only', async () => {
      const screen = await render(<MemoizedTransactionItem txid="tx-1" variant="card" isLast />);

      expect(rowStyle(screen)).toMatchObject({
        borderTopLeftRadius: 0,
        borderTopRightRadius: 0,
        borderBottomLeftRadius: radius.default,
        borderBottomRightRadius: radius.default,
      });
    });

    it('draws no divider above the first row', async () => {
      const screen = await render(<MemoizedTransactionItem txid="tx-1" variant="card" isFirst />);

      expect(dividers(screen)).toHaveLength(0);
    });

    it('draws a 1px neutral divider inset 10 from each side above every other row', async () => {
      const screen = await render(<MemoizedTransactionItem txid="tx-1" variant="card" />);

      expect(dividers(screen)).toHaveLength(1);
      expect(StyleSheet.flatten(dividers(screen)?.[0]?.props.style)).toMatchObject({
        top: 0,
        left: 10,
        right: 10,
        height: 1,
        backgroundColor: 'grey4',
      });
      // The line replaced a full-width top border.
      expect(rowStyle(screen).borderTopWidth).toBeUndefined();
    });
  });

  describe('bounce prop', () => {
    it('does not bounce a highlighted row mounted with bounce={false}', async () => {
      await render(<MemoizedTransactionItem txid="tx-1" highlight bounce={false} />);

      expect(mockUseBounceInAnimation).not.toHaveBeenCalled();
      expect(mockUseIsFocused).not.toHaveBeenCalled();
    });

    it('does not bounce a card row mounted with bounce={false}', async () => {
      await render(<MemoizedTransactionItem txid="tx-1" variant="card" highlight bounce={false} />);

      expect(mockUseBounceInAnimation).not.toHaveBeenCalled();
    });

    it('keeps a bounce that started when bounce turns false, since it is read at mount', async () => {
      const { rerender } = await render(
        <MemoizedTransactionItem txid="tx-1" variant="card" highlight />,
      );
      expect(mockUseBounceInAnimation).toHaveBeenLastCalledWith(
        expect.objectContaining({ visible: true }),
      );

      await rerender(
        <MemoizedTransactionItem txid="tx-1" variant="card" highlight bounce={false} />,
      );

      expect(mockUseBounceInAnimation).toHaveBeenLastCalledWith(
        expect.objectContaining({ visible: true }),
      );
    });
  });

  describe('description', () => {
    const descriptionFor = async (overrides: Record<string, unknown>) => {
      mockUseFragment.mockReturnValue({ data: makeTx(overrides) });
      const { getByTestId } = await render(<MemoizedTransactionItem txid="tx-1" />);
      return getByTestId('tx-description').props.children;
    };

    it('prefers the memo over anything derived from the settlement', async () => {
      expect(
        await descriptionFor({
          memo: 'Coffee',
          settlementVia: { __typename: 'SettlementViaOnChain' },
        }),
      ).toBe('Coffee');
    });

    it('labels an on-chain payment', async () => {
      expect(await descriptionFor({ settlementVia: { __typename: 'SettlementViaOnChain' } })).toBe(
        'OnChain Payment',
      );
    });

    it('labels a lightning payment as an invoice', async () => {
      expect(await descriptionFor({ settlementVia: { __typename: 'SettlementViaLn' } })).toBe(
        'Invoice',
      );
    });

    it('names the sender of an intraledger receive', async () => {
      expect(
        await descriptionFor({
          direction: 'RECEIVE',
          settlementVia: {
            __typename: 'SettlementViaIntraLedger',
            counterPartyUsername: 'alice',
          },
        }),
      ).toBe('from alice');
    });

    it("falls back to the bank's user for an intraledger receive without a username", async () => {
      expect(
        await descriptionFor({
          direction: 'RECEIVE',
          settlementVia: {
            __typename: 'SettlementViaIntraLedger',
            counterPartyUsername: null,
          },
        }),
      ).toBe('from Blink User');
    });

    it('names the recipient of an intraledger send', async () => {
      expect(
        await descriptionFor({
          direction: 'SEND',
          settlementVia: {
            __typename: 'SettlementViaIntraLedger',
            counterPartyUsername: 'bob',
          },
        }),
      ).toBe('to bob');
    });

    it("falls back to the bank's user for an intraledger send without a username", async () => {
      expect(
        await descriptionFor({
          direction: 'SEND',
          settlementVia: {
            __typename: 'SettlementViaIntraLedger',
            counterPartyUsername: '',
          },
        }),
      ).toBe('to Blink User');
    });

    it('leaves the title empty for an unknown or missing settlement type', async () => {
      expect(await descriptionFor({ settlementVia: undefined })).toBeUndefined();
    });
  });

  describe('amounts', () => {
    it('shows the settlement amount beneath the display amount when the currencies differ', async () => {
      const formatMoneyAmount = jest.fn(() => '1,000 sats');
      const formatCurrency = jest.fn(() => '$10.00');
      mockUseDisplayCurrency.mockReturnValue({ formatMoneyAmount, formatCurrency });

      const { getByText } = await render(<MemoizedTransactionItem txid="tx-1" />);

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

    it('shows only the display amount when it is already in the settlement currency', async () => {
      mockUseFragment.mockReturnValue({
        data: makeTx({ settlementCurrency: 'USD', settlementDisplayCurrency: 'USD' }),
      });

      const { getByText, queryByText } = await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toBeTruthy();
      expect(queryByText('1,000 sats')).toBeNull();
    });

    it('colours a sent amount grey0', async () => {
      const { getByText } = await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toHaveStyle({ color: 'grey0' });
      expect(getByText('1,000 sats')).toHaveStyle({ color: 'grey0' });
    });

    it('colours a received amount green', async () => {
      mockUseFragment.mockReturnValue({ data: makeTx({ direction: 'RECEIVE' }) });

      const { getByText } = await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toHaveStyle({ color: 'green' });
    });

    it('colours a pending amount grey1 whatever its direction', async () => {
      mockUseFragment.mockReturnValue({
        data: makeTx({ direction: 'RECEIVE', status: 'PENDING' }),
      });

      const { getByText } = await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(getByText('$10.00')).toHaveStyle({ color: 'grey1' });
    });
  });

  describe('subtitle', () => {
    it('shows the date without the time when subtitle is on', async () => {
      const { getByTestId } = await render(<MemoizedTransactionItem txid="tx-1" subtitle />);

      expect(getByTestId('transaction-date').props.children).toBe('1700000000 SUCCESS false');
    });

    it('shows no date by default', async () => {
      const { queryByTestId } = await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(queryByTestId('transaction-date')).toBeNull();
    });
  });

  describe('row styling', () => {
    const containerStyle = async (
      props: Partial<React.ComponentProps<typeof MemoizedTransactionItem>>,
    ) => {
      const { getByTestId } = await render(<MemoizedTransactionItem txid="tx-1" {...props} />);
      return getByTestId(props.testId ?? 'transaction-item').props.containerStyle;
    };

    it('draws a top border and square corners for a middle row', async () => {
      expect(await containerStyle({})).toEqual(
        expect.objectContaining({
          backgroundColor: 'grey5',
          borderTopWidth: 1,
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
        }),
      );
    });

    it('drops the top border on the first row outside the home screen', async () => {
      expect(await containerStyle({ isFirst: true })).toEqual(
        expect.objectContaining({ borderTopWidth: 0 }),
      );
    });

    it('keeps the top border on the first row of the home screen', async () => {
      expect(await containerStyle({ isFirst: true, isOnHomeScreen: true })).toEqual(
        expect.objectContaining({ borderTopWidth: 1 }),
      );
    });

    it('rounds the bottom corners of the last row only on the home screen', async () => {
      expect(await containerStyle({ isLast: true, isOnHomeScreen: true })).toEqual(
        expect.objectContaining({
          borderBottomLeftRadius: 12,
          borderBottomRightRadius: 12,
        }),
      );
      expect(await containerStyle({ isLast: true })).toEqual(
        expect.objectContaining({
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
        }),
      );
    });

    it('tints a highlighted row', async () => {
      expect(await containerStyle({ highlight: true })).toEqual(
        expect.objectContaining({ backgroundColor: 'grey4' }),
      );
    });

    it('uses a caller-supplied test id', async () => {
      expect(await containerStyle({ testId: 'custom-row' })).toBeDefined();
    });

    it('scales the row through the shared value', async () => {
      const { root } = await render(<MemoizedTransactionItem txid="tx-1" />);

      expect(root).toHaveStyle({ transform: [{ scale: 1 }] });
      expect(root).not.toHaveStyle({ transform: [{ scale: 2 }] });
    });
  });

  it('renders nothing while the fragment has no data', async () => {
    mockUseFragment.mockReturnValue({ data: undefined });

    const { toJSON } = await render(<MemoizedTransactionItem txid="tx-1" />);

    expect(toJSON()).toBeNull();
  });
});
