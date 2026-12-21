import { WalletAmountRow } from '@app/components/wallet-selector/wallet-amount-row';
import { WalletCurrency } from '@app/graphql/generated';
import type { InputRef } from '@app/types/themed-input.types';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { type Text as ReactNativeText, StyleSheet } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text: ReactNativeText } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
    // eslint-disable-next-line react/display-name
    Input: React.forwardRef(
      (
        {
          value,
          placeholder,
          testID,
          onFocus,
          onChangeText,
          selection,
          showSoftInputOnFocus,
          pointerEvents,
        }: {
          value: string;
          onFocus: () => void;
          onChangeText: (text: string) => void;
          placeholder: string;
          testID?: string;
          selection: { start: number; end: number };
          showSoftInputOnFocus: boolean;
          pointerEvents: string;
        },
        _ref: React.Ref<InputRef>,
      ) => {
        const ReactNative = jest.requireActual('react-native');
        return (
          <ReactNative.View>
            <ReactNativeText testID={testID}>{value || placeholder}</ReactNativeText>
            <ReactNative.TextInput
              testID="amount-input"
              value={value}
              onFocus={onFocus}
              onChangeText={onChangeText}
              selection={selection}
              showSoftInputOnFocus={showSoftInputOnFocus}
              pointerEvents={pointerEvents}
            />
          </ReactNative.View>
        );
      },
    ),
    useTheme: () => ({
      theme: {
        colors: {
          textMuted: 'textMuted',
        },
      },
    }),
    // Runs the real style factory so the row's styles are part of what is checked
    makeStyles:
      (factory: (theme: { colors: Record<string, string> }) => Record<string, unknown>) => () =>
        factory({ colors: { black: 'black', grey1: 'grey1', grey3: 'grey3' } }),
  };
});

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        bitcoin: () => 'Bitcoin',
        dollar: () => 'Dollar',
      },
      Accessibility: {
        amountIn: ({ currency }: { currency: string }) => `Amount in ${currency}`,
      },
    },
  }),
}));

jest.mock('@app/components/atomic/currency-pill', () => ({
  CurrencyPill: ({ currency, label }: { currency: WalletCurrency; label?: string }) => {
    const ReactNative = jest.requireActual('react-native');
    const fallbackLabel = currency === WalletCurrency.Usd ? 'Dollar' : 'Bitcoin';
    return <ReactNative.Text testID="currency-pill">{label ?? fallbackLabel}</ReactNative.Text>;
  },
}));

describe('WalletAmountRow', () => {
  const mockInputRef = React.createRef<InputRef>();
  const mockOnOverlayPress = jest.fn();
  const mockOnFocus = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders with BTC currency and balances', async () => {
    const { getByText } = await render(
      <WalletAmountRow
        inputRef={mockInputRef}
        value="1000"
        placeholder="0"
        selection={{ start: 0, end: 0 }}
        isLocked={false}
        onOverlayPress={mockOnOverlayPress}
        onFocus={mockOnFocus}
        currency={WalletCurrency.Btc}
        balancePrimary="1,000 sats"
        balanceSecondary="$10.00"
      />,
    );

    expect(getByText('Bitcoin')).toBeTruthy();
    expect(getByText('1,000 sats')).toBeTruthy();
  });

  it('renders with USD currency and balances', async () => {
    const { getByText } = await render(
      <WalletAmountRow
        inputRef={mockInputRef}
        value="100"
        placeholder="0"
        selection={{ start: 0, end: 0 }}
        isLocked={false}
        onOverlayPress={mockOnOverlayPress}
        onFocus={mockOnFocus}
        currency={WalletCurrency.Usd}
        balancePrimary="$100.00"
        balanceSecondary="10,000 sats"
      />,
    );

    expect(getByText('Dollar')).toBeTruthy();
    expect(getByText('$100.00')).toBeTruthy();
  });

  it('renders balanceSecondary with approximate prefix', async () => {
    const { getByText } = await render(
      <WalletAmountRow
        inputRef={mockInputRef}
        value="50"
        placeholder="0"
        selection={{ start: 0, end: 0 }}
        isLocked={false}
        onOverlayPress={mockOnOverlayPress}
        onFocus={mockOnFocus}
        currency={WalletCurrency.Usd}
        balancePrimary="$50.00"
        balanceSecondary="5,000 sats"
      />,
    );

    expect(getByText('~ 5,000 sats')).toBeTruthy();
  });

  it('does not render balanceSecondary when null', async () => {
    const { queryByText } = await render(
      <WalletAmountRow
        inputRef={mockInputRef}
        value="100"
        placeholder="0"
        selection={{ start: 0, end: 0 }}
        isLocked={false}
        onOverlayPress={mockOnOverlayPress}
        onFocus={mockOnFocus}
        currency={WalletCurrency.Btc}
        balancePrimary="1,000 sats"
        balanceSecondary={null}
      />,
    );

    expect(queryByText(/~/)).toBeNull();
  });

  it('keeps an invisible secondary line when there is no secondary balance', async () => {
    const { getByTestId } = await render(
      <WalletAmountRow
        inputRef={mockInputRef}
        value="100"
        placeholder="0"
        selection={{ start: 0, end: 0 }}
        isLocked={false}
        onOverlayPress={mockOnOverlayPress}
        onFocus={mockOnFocus}
        currency={WalletCurrency.Usd}
        balancePrimary="$1.00"
        balanceSecondary={null}
      />,
    );

    const placeholder = getByTestId('wallet-amount-row-secondary-placeholder', {
      includeHiddenElements: true,
    });
    expect(placeholder.props).toMatchObject({
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no',
    });
    expect(StyleSheet.flatten(placeholder.props.style)).toMatchObject({
      opacity: 0,
      fontSize: 10,
      lineHeight: 14,
    });
  });

  it('renders placeholder when value is empty', async () => {
    const { getByText } = await render(
      <WalletAmountRow
        inputRef={mockInputRef}
        value=""
        placeholder="Enter amount"
        selection={{ start: 0, end: 0 }}
        isLocked={false}
        onOverlayPress={mockOnOverlayPress}
        onFocus={mockOnFocus}
        currency={WalletCurrency.Btc}
        balancePrimary="1,000 sats"
      />,
    );

    expect(getByText('Enter amount')).toBeTruthy();
  });

  const renderRow = async (overrides: Partial<React.ComponentProps<typeof WalletAmountRow>> = {}) =>
    render(
      <WalletAmountRow
        inputRef={mockInputRef}
        value="100"
        placeholder="0"
        selection={{ start: 1, end: 2 }}
        isLocked={false}
        onOverlayPress={mockOnOverlayPress}
        onFocus={mockOnFocus}
        currency={WalletCurrency.Btc}
        balancePrimary="1,000 sats"
        {...overrides}
      />,
    );

  it('keeps the soft keyboard away and ignores typed text', async () => {
    const { getByTestId, getByText } = await renderRow();
    const input = getByTestId('amount-input');

    expect(input.props.showSoftInputOnFocus).toBe(false);
    expect(input.props.pointerEvents).toBe('none');
    expect(input.props.selection).toEqual({ start: 1, end: 2 });

    await fireEvent.changeText(input, '999');
    expect(getByText('100')).toBeTruthy();
  });

  it('forwards focus from the input', async () => {
    const { getByTestId } = await renderRow();

    await fireEvent(getByTestId('amount-input'), 'focus');

    expect(mockOnFocus).toHaveBeenCalledTimes(1);
  });

  it('calls onOverlayPress when the overlay over the input is pressed', async () => {
    const { root } = await renderRow();
    if (!root) throw new Error('no root');
    // The overlay is the row's last child, laid over the input
    const overlay = root.children.at(-1);
    if (typeof overlay !== 'object' || overlay === undefined) throw new Error('no overlay');

    await fireEvent.press(overlay);

    expect(mockOnOverlayPress).toHaveBeenCalledTimes(1);
  });

  it('names the overlay by the amount it opens, so it can be found without a test ID', async () => {
    await renderRow();

    await fireEvent.press(screen.getByLabelText('Amount in BTC'));

    expect(mockOnOverlayPress).toHaveBeenCalledTimes(1);
  });

  it('dims the row while locked and not otherwise', async () => {
    const locked = await renderRow({ isLocked: true, containerStyle: { margin: 3 } });
    expect(locked.root).toHaveStyle({ opacity: 0.5, margin: 3 });
    await locked.unmount();

    const unlocked = await renderRow();
    expect(unlocked.root).not.toHaveStyle({ opacity: 0.5 });
    expect(unlocked.root).toHaveStyle({ flexDirection: 'row' });
  });
});
