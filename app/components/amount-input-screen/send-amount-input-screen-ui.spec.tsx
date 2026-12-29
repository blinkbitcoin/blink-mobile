import {
  AmountInputScreenUI,
  type AmountInputScreenUIProps,
} from '@app/components/amount-input-screen/amount-input-screen-ui';
import { haptics } from '@app/utils/haptics';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as ReactNativeText } from 'react-native';
import type { TestInstance } from 'test-renderer';

/** The hidden paste field is hidden from accessibility, so it is found by its host type. */
const theOnlyTextInput = (container: TestInstance): TestInstance => {
  const inputs = container.queryAll((node) => node.type === 'TextInput');
  expect(inputs).toHaveLength(1);
  return inputs[0];
};

jest.mock('@app/utils/haptics', () => ({ haptics: { select: jest.fn() } }));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      Accessibility: { switchCurrencies: () => 'Switch currencies' },
      AmountInputScreen: {
        setAmount: () => 'Set Amount',
      },
    },
  }),
}));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: 'accent',
        error: 'error',
        neutral: 'neutral',
        surfaceInteractive: 'surfaceInteractive',
        surfacePressed: 'surfacePressed',
        textOnBackground: 'textOnBackground',
        backgroundDefault: 'backgroundDefault',
        textDisabled: 'textDisabled',
      },
    },
  }),
  makeStyles: () => () => ({
    sheet: {},
    currencyInputGroup: {},
    inputRow: {},
    primaryRowBg: {},
    singleRow: {},
    topRow: {},
    bottomRow: {},
    toggleOverlay: {},
    toggleButton: {},
    amountContainer: {},
    amountText: {},
    hiddenInput: {},
    errorRow: {},
    currencyInputGroupError: {},
    keyboardContainer: {},
    ctaSection: {},
  }),
}));

jest.mock('@app/components/currency-keyboard', () => ({
  CurrencyKeyboard: () => {
    const ReactNative = jest.requireActual('react-native');
    return <ReactNative.View testID="currency-keyboard" />;
  },
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({
    title,
    disabled,
    onPress,
  }: {
    title: string;
    disabled: boolean;
    onPress?: () => void;
  }) => {
    const ReactNative = jest.requireActual('react-native');
    return (
      <ReactNative.View testID="set-amount-button" accessibilityState={{ disabled }}>
        <ReactNative.TouchableOpacity onPress={onPress} disabled={disabled}>
          <ReactNative.Text>{title}</ReactNative.Text>
        </ReactNative.TouchableOpacity>
      </ReactNative.View>
    );
  },
}));

jest.mock('@app/components/atomic/currency-pill/currency-pill', () => ({
  CurrencyPill: ({ label }: { label?: string }) => {
    const ReactNative = jest.requireActual('react-native');
    return <ReactNative.Text testID="currency-pill">{label}</ReactNative.Text>;
  },
}));

jest.mock('@app/components/atomic/blink-icon/blink-icon', () => ({
  BlinkIcon: ({ name }: { name: string }) => {
    const ReactNative = jest.requireActual('react-native');
    return <ReactNative.View testID={`blink-icon-${name}`} />;
  },
}));

describe('AmountInputScreenUI', () => {
  const mockOnKeyPress = jest.fn();
  const mockOnPaste = jest.fn();
  const mockOnClearAmount = jest.fn();
  const mockOnToggleCurrency = jest.fn();
  const mockOnSetAmountPress = jest.fn();

  const defaultProps: AmountInputScreenUIProps = {
    primaryCurrencyCode: 'USD',
    onKeyPress: mockOnKeyPress,
    onPaste: mockOnPaste,
    onClearAmount: mockOnClearAmount,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders primary currency with symbol and amount', async () => {
    const { getByText } = await render(
      <AmountInputScreenUI
        {...defaultProps}
        primaryCurrencySymbol="$"
        primaryCurrencyFormattedAmount="42.50"
      />,
    );

    expect(getByText('$42.50')).toBeTruthy();
  });

  it("renders default '0' when no formatted amount", async () => {
    const { getByText } = await render(<AmountInputScreenUI {...defaultProps} />);

    expect(getByText('0')).toBeTruthy();
  });

  it('renders single row when no secondary currency', async () => {
    const { queryByTestId } = await render(<AmountInputScreenUI {...defaultProps} />);

    expect(queryByTestId('blink-icon-transfer')).toBeNull();
  });

  it('renders dual rows when secondary exists', async () => {
    const { getByTestId } = await render(
      <AmountInputScreenUI
        {...defaultProps}
        secondaryCurrencyFormattedAmount="1,500"
        secondaryCurrencyCode="SAT"
        secondaryCurrencySymbol=""
        onToggleCurrency={mockOnToggleCurrency}
      />,
    );

    expect(getByTestId('blink-icon-transfer')).toBeTruthy();
  });

  it('toggle button calls onToggleCurrency on press', async () => {
    const { getByTestId } = await render(
      <AmountInputScreenUI
        {...defaultProps}
        secondaryCurrencyFormattedAmount="1,500"
        secondaryCurrencyCode="SAT"
        onToggleCurrency={mockOnToggleCurrency}
      />,
    );

    await fireEvent.press(getByTestId('blink-icon-transfer'));
    expect(mockOnToggleCurrency).toHaveBeenCalledTimes(1);
  });

  it('fires the select haptic once per currency swap', async () => {
    const { getByTestId } = await render(
      <AmountInputScreenUI
        {...defaultProps}
        secondaryCurrencyFormattedAmount="1,500"
        secondaryCurrencyCode="SAT"
        onToggleCurrency={mockOnToggleCurrency}
      />,
    );

    await fireEvent.press(getByTestId('blink-icon-transfer'));

    expect(haptics.select).toHaveBeenCalledTimes(1);
  });

  it('stays silent with no currency to swap to', async () => {
    const { getByLabelText } = await render(
      <AmountInputScreenUI
        {...defaultProps}
        secondaryCurrencyFormattedAmount="1,500"
        secondaryCurrencyCode="SAT"
      />,
    );

    await fireEvent.press(getByLabelText('Switch currencies'));

    expect(haptics.select).not.toHaveBeenCalled();
  });

  it('does not render error text when no error message', async () => {
    const { getByTestId } = await render(<AmountInputScreenUI {...defaultProps} />);

    expect(getByTestId('blink-icon-warning')).toBeTruthy();
  });

  it('renders error message text', async () => {
    const { getByText } = await render(
      <AmountInputScreenUI {...defaultProps} errorMessage="Maximum exceeded" />,
    );

    expect(getByText('Maximum exceeded')).toBeTruthy();
  });

  it('renders CurrencyKeyboard', async () => {
    const { getByTestId } = await render(<AmountInputScreenUI {...defaultProps} />);

    expect(getByTestId('currency-keyboard')).toBeTruthy();
  });

  it('renders Set Amount button enabled', async () => {
    const { getByTestId } = await render(
      <AmountInputScreenUI {...defaultProps} onSetAmountPress={mockOnSetAmountPress} />,
    );

    const button = getByTestId('set-amount-button');
    expect(button).toBeTruthy();
    expect(button.props.accessibilityState.disabled).toBeFalsy();
  });

  it('Set Amount button disabled when setAmountDisabled=true', async () => {
    const { getByTestId } = await render(
      <AmountInputScreenUI
        {...defaultProps}
        onSetAmountPress={mockOnSetAmountPress}
        setAmountDisabled
      />,
    );

    expect(getByTestId('set-amount-button').props.accessibilityState.disabled).toBe(true);
  });

  it('Set Amount button disabled when onSetAmountPress undefined', async () => {
    const { getByTestId } = await render(<AmountInputScreenUI {...defaultProps} />);

    expect(getByTestId('set-amount-button').props.accessibilityState.disabled).toBe(true);
  });

  it('hidden TextInput paste strips non-numeric and calls onPaste', async () => {
    const { container } = await render(<AmountInputScreenUI {...defaultProps} />);

    const hiddenInput = theOnlyTextInput(container);
    await fireEvent.changeText(hiddenInput, 'abc42.50xyz');

    expect(mockOnPaste).toHaveBeenCalledWith(42.5);
  });

  it('invalid paste with double decimal does NOT call onPaste', async () => {
    const { container } = await render(<AmountInputScreenUI {...defaultProps} />);

    const hiddenInput = theOnlyTextInput(container);
    await fireEvent.changeText(hiddenInput, '42..50');

    expect(mockOnPaste).not.toHaveBeenCalled();
  });
});
