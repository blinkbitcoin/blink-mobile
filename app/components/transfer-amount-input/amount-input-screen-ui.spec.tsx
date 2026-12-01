import { AmountInputScreenUI } from '@app/components/transfer-amount-input/amount-input-screen-ui';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text as ReactNativeText } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
  makeStyles: () => () => ({
    container: {},
    errorRow: {},
    keyboardContainer: {},
  }),
  useTheme: () => ({
    theme: { colors: { error: 'red' } },
  }),
}));

jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: () => {
    const ReactNative = jest.requireActual('react-native');
    return <ReactNative.View testID="galoy-icon" />;
  },
}));

const mockCurrencyKeyboard = jest.fn();
jest.mock('@app/components/currency-keyboard', () => ({
  CurrencyKeyboard: (props: { disabled?: boolean }) => {
    mockCurrencyKeyboard(props);
    const ReactNative = jest.requireActual('react-native');
    return <ReactNative.View testID="currency-keyboard" />;
  },
}));

describe('AmountInputScreenUI', () => {
  const mockOnKeyPress = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders without error message', async () => {
    const { queryByText, getByTestId } = await render(
      <AmountInputScreenUI onKeyPress={mockOnKeyPress} />,
    );

    expect(queryByText(/invalid/i)).toBeNull();
    expect(getByTestId('currency-keyboard')).toBeTruthy();
  });

  it('renders with error message', async () => {
    const errorMessage = 'Invalid amount';
    const { getByText } = await render(
      <AmountInputScreenUI errorMessage={errorMessage} onKeyPress={mockOnKeyPress} />,
    );

    expect(getByText(errorMessage)).toBeTruthy();
  });

  it('renders CurrencyKeyboard', async () => {
    const { getByTestId } = await render(<AmountInputScreenUI onKeyPress={mockOnKeyPress} />);

    expect(getByTestId('currency-keyboard')).toBeTruthy();
  });

  it('passes the disabled flag through to the keyboard', async () => {
    await render(<AmountInputScreenUI onKeyPress={mockOnKeyPress} disabled />);

    expect(mockCurrencyKeyboard).toHaveBeenCalledWith(expect.objectContaining({ disabled: true }));
  });
});
