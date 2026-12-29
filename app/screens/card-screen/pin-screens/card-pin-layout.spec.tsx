import { CardPinLayout } from '@app/screens/card-screen/pin-screens/card-pin-layout';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { SecurityScreen: { pinTitle: () => 'PIN code' } } }),
}));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#F7931A',
        textMuted: '#666666',
        surfaceInteractive: '#1D1D1D',
        textOnBackground: '#000000',
        error: '#FF0000',
      },
    },
  }),
  makeStyles: () => () => ({
    screen: {},
    content: {},
    progressBarContainer: {},
    mainContent: {},
    iconContainer: {},
    textContainer: {},
    title: {},
    subtitle: {},
    pinDisplayWrapper: {},
    pinContainer: {},
    pinContainerError: {},
    pinText: {},
    errorText: {},
    buttonWrapper: {},
    keypadContainer: {},
  }),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children, style }: { children: React.ReactNode; style: object }) => (
    <View style={style} testID="screen">
      {children}
    </View>
  ),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({
    name,
    size,
    color,
  }: {
    name: string;
    size: number;
    color: string;
    backgroundColor: string;
    containerSize: number;
  }) => (
    <View testID={`blink-icon-${name}`} accessibilityHint={`${size}-${color}`}>
      <RNText>{name}</RNText>
    </View>
  ),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({
    title,
    accessibilityLabel,
    onPress,
  }: {
    title: string;
    accessibilityLabel: string;
    onPress: () => void;
  }) => (
    <View testID="primary-button" accessibilityLabel={accessibilityLabel}>
      <RNText onPress={onPress}>{title}</RNText>
    </View>
  ),
}));

jest.mock('@app/components/steps-progress-bar', () => ({
  StepsProgressBar: ({ steps, currentStep }: { steps: string[]; currentStep: number }) => (
    <View testID="steps-progress-bar">
      {steps.map((step, index) => (
        <RNText key={step} testID={`step-${index + 1}`}>
          {step}
          {index + 1 === currentStep ? ' (current)' : ''}
        </RNText>
      ))}
    </View>
  ),
}));

jest.mock('@app/components/numeric-keypad', () => ({
  NumericKeypad: ({
    onKeyPress,
    disabledKeys,
  }: {
    onKeyPress: (key: string) => void;
    disabledKeys: string[];
  }) => (
    <View testID="numeric-keypad">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.', '⌫'].map((key) => (
        <RNText
          key={key}
          testID={`key-${key === '⌫' ? 'backspace' : key === '.' ? 'decimal' : key}`}
          onPress={() => onKeyPress(key)}
          accessibilityState={{ disabled: disabledKeys.includes(key) }}
        >
          {key}
        </RNText>
      ))}
    </View>
  ),
  NumericKey: {
    0: '0',
    1: '1',
    2: '2',
    3: '3',
    4: '4',
    5: '5',
    6: '6',
    7: '7',
    8: '8',
    9: '9',
    Decimal: '.',
    Backspace: '⌫',
  },
}));

describe('CardPinLayout', () => {
  const mockOnPinComplete = jest.fn();
  const mockOnPinChange = jest.fn();
  const mockOnConfirm = jest.fn();

  const defaultProps = {
    steps: ['Set PIN', 'Confirm'],
    currentStep: 1,
    title: 'Enter your PIN',
    subtitle: 'Choose a 4-digit PIN for your card',
    onPinComplete: mockOnPinComplete,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<CardPinLayout {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the title', async () => {
      const { getByText } = await render(<CardPinLayout {...defaultProps} />);

      expect(getByText('Enter your PIN')).toBeTruthy();
    });

    it('displays the subtitle', async () => {
      const { getByText } = await render(<CardPinLayout {...defaultProps} />);

      expect(getByText('Choose a 4-digit PIN for your card')).toBeTruthy();
    });

    it('renders the key icon', async () => {
      const { getByTestId } = await render(<CardPinLayout {...defaultProps} />);

      expect(getByTestId('blink-icon-key-outline')).toBeTruthy();
    });

    it('renders the steps progress bar', async () => {
      const { getByTestId } = await render(<CardPinLayout {...defaultProps} />);

      expect(getByTestId('steps-progress-bar')).toBeTruthy();
    });

    it('renders the numeric keypad', async () => {
      const { getByTestId } = await render(<CardPinLayout {...defaultProps} />);

      expect(getByTestId('numeric-keypad')).toBeTruthy();
    });
  });

  describe('steps progress bar', () => {
    it('displays all steps', async () => {
      const { getByText } = await render(<CardPinLayout {...defaultProps} />);

      expect(getByText(/Set PIN/)).toBeTruthy();
      expect(getByText(/Confirm/)).toBeTruthy();
    });

    it('marks current step correctly', async () => {
      const { getByText } = await render(<CardPinLayout {...defaultProps} />);

      expect(getByText('Set PIN (current)')).toBeTruthy();
    });

    it('shows step 2 as current when currentStep is 2', async () => {
      const { getByText } = await render(<CardPinLayout {...defaultProps} currentStep={2} />);

      expect(getByText('Confirm (current)')).toBeTruthy();
    });
  });

  describe('different titles and subtitles', () => {
    it('renders with confirm title', async () => {
      const { getByText } = await render(
        <CardPinLayout {...defaultProps} title="Confirm your PIN" />,
      );

      expect(getByText('Confirm your PIN')).toBeTruthy();
    });

    it('renders with confirm subtitle', async () => {
      const { getByText } = await render(
        <CardPinLayout {...defaultProps} subtitle="Re-enter your PIN to confirm" />,
      );

      expect(getByText('Re-enter your PIN to confirm')).toBeTruthy();
    });

    it('renders with change pin title', async () => {
      const { getByText } = await render(
        <CardPinLayout {...defaultProps} title="Enter current PIN" />,
      );

      expect(getByText('Enter current PIN')).toBeTruthy();
    });
  });

  describe('error message', () => {
    it('does not display error when not provided', async () => {
      const { queryByText } = await render(<CardPinLayout {...defaultProps} />);

      expect(queryByText('PINs do not match')).toBeNull();
    });

    it('displays error message when provided', async () => {
      const { getByText } = await render(
        <CardPinLayout {...defaultProps} errorMessage="PINs do not match" />,
      );

      expect(getByText('PINs do not match')).toBeTruthy();
    });

    it('displays incorrect PIN error', async () => {
      const { getByText } = await render(
        <CardPinLayout {...defaultProps} errorMessage="Incorrect PIN" />,
      );

      expect(getByText('Incorrect PIN')).toBeTruthy();
    });
  });

  describe('confirm button', () => {
    it('does not display button when showConfirmButton is false', async () => {
      const { queryByTestId } = await render(<CardPinLayout {...defaultProps} />);

      expect(queryByTestId('primary-button')).toBeNull();
    });

    it('does not display button when showConfirmButton is true but no label', async () => {
      const { queryByTestId } = await render(
        <CardPinLayout {...defaultProps} showConfirmButton={true} />,
      );

      expect(queryByTestId('primary-button')).toBeNull();
    });

    it('does not display button when showConfirmButton is true but no onConfirm', async () => {
      const { queryByTestId } = await render(
        <CardPinLayout {...defaultProps} showConfirmButton={true} confirmButtonLabel="Confirm" />,
      );

      expect(queryByTestId('primary-button')).toBeNull();
    });

    it('displays button when all confirm props are provided', async () => {
      const { getByTestId } = await render(
        <CardPinLayout
          {...defaultProps}
          showConfirmButton={true}
          confirmButtonLabel="Confirm"
          onConfirm={mockOnConfirm}
        />,
      );

      expect(getByTestId('primary-button').props.accessibilityLabel).toBe('Confirm, PIN code');
    });

    it('displays button with correct label', async () => {
      const { getByText } = await render(
        <CardPinLayout
          {...defaultProps}
          showConfirmButton={true}
          confirmButtonLabel="Confirm PIN"
          onConfirm={mockOnConfirm}
        />,
      );

      expect(getByText('Confirm PIN')).toBeTruthy();
    });
  });

  describe('keypad interactions', () => {
    it('calls onPinComplete when 4 digits are entered', async () => {
      const { getByTestId } = await render(<CardPinLayout {...defaultProps} />);

      await fireEvent.press(getByTestId('key-1'));
      await fireEvent.press(getByTestId('key-2'));
      await fireEvent.press(getByTestId('key-3'));
      await fireEvent.press(getByTestId('key-4'));

      expect(mockOnPinComplete).toHaveBeenCalledWith('1234');
    });

    it('calls onPinChange when digit is pressed', async () => {
      const { getByTestId } = await render(
        <CardPinLayout {...defaultProps} onPinChange={mockOnPinChange} />,
      );

      await fireEvent.press(getByTestId('key-1'));

      expect(mockOnPinChange).toHaveBeenCalled();
    });

    it('handles backspace key', async () => {
      const { getByTestId } = await render(
        <CardPinLayout {...defaultProps} onPinChange={mockOnPinChange} />,
      );

      await fireEvent.press(getByTestId('key-1'));
      await fireEvent.press(getByTestId('key-2'));
      await fireEvent.press(getByTestId('key-backspace'));

      expect(mockOnPinChange).toHaveBeenCalled();
    });

    it('ignores decimal key', async () => {
      const { getByTestId } = await render(<CardPinLayout {...defaultProps} />);

      await fireEvent.press(getByTestId('key-1'));
      await fireEvent.press(getByTestId('key-decimal'));
      await fireEvent.press(getByTestId('key-2'));
      await fireEvent.press(getByTestId('key-3'));
      await fireEvent.press(getByTestId('key-4'));

      expect(mockOnPinComplete).toHaveBeenCalledWith('1234');
    });

    it('does not exceed 4 digits', async () => {
      const { getByTestId } = await render(<CardPinLayout {...defaultProps} />);

      await fireEvent.press(getByTestId('key-1'));
      await fireEvent.press(getByTestId('key-2'));
      await fireEvent.press(getByTestId('key-3'));
      await fireEvent.press(getByTestId('key-4'));

      mockOnPinComplete.mockClear();

      await fireEvent.press(getByTestId('key-5'));

      expect(mockOnPinComplete).not.toHaveBeenCalled();
    });
  });

  describe('confirm button interaction', () => {
    it('calls onConfirm when button is pressed', async () => {
      const { getByText } = await render(
        <CardPinLayout
          {...defaultProps}
          steps={['Set PIN', 'Done']}
          showConfirmButton={true}
          confirmButtonLabel="Submit PIN"
          onConfirm={mockOnConfirm}
        />,
      );

      await fireEvent.press(getByText('Submit PIN'));

      expect(mockOnConfirm).toHaveBeenCalledTimes(1);
    });
  });

  describe('reset trigger', () => {
    it('resets PIN when resetTrigger changes', async () => {
      const { getByTestId, rerender } = await render(
        <CardPinLayout {...defaultProps} resetTrigger={0} />,
      );

      await fireEvent.press(getByTestId('key-1'));
      await fireEvent.press(getByTestId('key-2'));

      await rerender(<CardPinLayout {...defaultProps} resetTrigger={1} />);

      await fireEvent.press(getByTestId('key-1'));
      await fireEvent.press(getByTestId('key-2'));
      await fireEvent.press(getByTestId('key-3'));
      await fireEvent.press(getByTestId('key-4'));

      expect(mockOnPinComplete).toHaveBeenCalledWith('1234');
    });
  });

  describe('three-step flow', () => {
    const threeStepProps = {
      ...defaultProps,
      steps: ['Current PIN', 'New PIN', 'Confirm'],
    };

    it('displays all three steps', async () => {
      const { getByText } = await render(<CardPinLayout {...threeStepProps} />);

      expect(getByText(/Current PIN/)).toBeTruthy();
      expect(getByText(/New PIN/)).toBeTruthy();
      expect(getByText(/Confirm/)).toBeTruthy();
    });

    it('shows step 1 as current initially', async () => {
      const { getByText } = await render(<CardPinLayout {...threeStepProps} />);

      expect(getByText('Current PIN (current)')).toBeTruthy();
    });

    it('shows step 2 as current when currentStep is 2', async () => {
      const { getByText } = await render(<CardPinLayout {...threeStepProps} currentStep={2} />);

      expect(getByText('New PIN (current)')).toBeTruthy();
    });

    it('shows step 3 as current when currentStep is 3', async () => {
      const { getByText } = await render(<CardPinLayout {...threeStepProps} currentStep={3} />);

      expect(getByText('Confirm (current)')).toBeTruthy();
    });
  });

  describe('rerender', () => {
    it('updates title when props change', async () => {
      const { getByText, rerender } = await render(<CardPinLayout {...defaultProps} />);

      expect(getByText('Enter your PIN')).toBeTruthy();

      await rerender(<CardPinLayout {...defaultProps} title="New title" />);

      expect(getByText('New title')).toBeTruthy();
    });

    it('updates error message when props change', async () => {
      const { getByText, queryByText, rerender } = await render(
        <CardPinLayout {...defaultProps} />,
      );

      expect(queryByText('Error')).toBeNull();

      await rerender(<CardPinLayout {...defaultProps} errorMessage="Error" />);

      expect(getByText('Error')).toBeTruthy();
    });

    it('shows confirm button when showConfirmButton changes to true', async () => {
      const { queryByTestId, getByTestId, rerender } = await render(
        <CardPinLayout {...defaultProps} />,
      );

      expect(queryByTestId('primary-button')).toBeNull();

      await rerender(
        <CardPinLayout
          {...defaultProps}
          showConfirmButton={true}
          confirmButtonLabel="Confirm"
          onConfirm={mockOnConfirm}
        />,
      );

      expect(getByTestId('primary-button')).toBeTruthy();
    });
  });
});
