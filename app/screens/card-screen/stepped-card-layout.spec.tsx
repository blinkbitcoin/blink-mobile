import { fonts } from '@app/rne-theme/fonts';
import { SteppedCardLayout } from '@app/screens/card-screen/stepped-card-layout';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof Text>) => <Text {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        textOnBackground: '#000000',
        accent: '#3B82F6',
        textMuted: '#666666',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  // Runs the real style factory so the title/subtitle colours come from the theme
  makeStyles: (factory: (theme: { colors: Record<string, string> }) => object) => () =>
    factory({ colors: { textOnBackground: '#000000', textMuted: '#666666' } }),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name, color }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`} accessibilityHint={color}>
      <Text>{name}</Text>
    </View>
  ),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({
    title,
    onPress,
    disabled,
    loading,
  }: {
    title: string;
    onPress: () => void;
    disabled: boolean;
    loading?: boolean;
  }) => (
    <View
      testID="primary-button"
      accessibilityState={{ disabled }}
      accessibilityValue={{ text: loading ? 'loading' : 'idle' }}
      onTouchEnd={disabled ? undefined : onPress}
    >
      <Text>{title}</Text>
    </View>
  ),
}));

jest.mock('@app/components/steps-progress-bar', () => ({
  StepsProgressBar: ({ steps, currentStep }: { steps: string[]; currentStep: number }) => (
    <View testID="steps-progress-bar">
      <Text>{`Step ${currentStep} of ${steps.length}`}</Text>
    </View>
  ),
}));

describe('SteppedCardLayout', () => {
  const defaultProps = {
    steps: ['Report Issue', 'Delivery', 'Confirm'],
    currentStep: 1,
    icon: 'report-flag' as const,
    title: 'Report card Issue',
    subtitle: 'Let us know what happened.',
    buttonLabel: 'Continue',
    onButtonPress: jest.fn(),
    children: <Text>Step Content</Text>,
  };

  beforeEach(jest.clearAllMocks);

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays progress bar', async () => {
      const { getByTestId } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(getByTestId('steps-progress-bar')).toBeTruthy();
    });

    it('displays step count', async () => {
      const { getByText } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(getByText('Step 1 of 3')).toBeTruthy();
    });

    it('displays icon', async () => {
      const { getByTestId } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(getByTestId('blink-icon-report-flag')).toBeTruthy();
    });

    it('displays title', async () => {
      const { getByText } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(getByText('Report card Issue')).toBeTruthy();
    });

    it('displays subtitle', async () => {
      const { getByText } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(getByText('Let us know what happened.')).toBeTruthy();
    });

    it('displays children', async () => {
      const { getByText } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(getByText('Step Content')).toBeTruthy();
    });

    it('omits the title element when the title is empty', async () => {
      const withTitle = await render(<SteppedCardLayout {...defaultProps} />);
      const textCountWithTitle = withTitle.container.queryAll(
        (node) => node.type === 'Text',
      ).length;
      await withTitle.unmount();

      const { queryByText, getByText } = await render(
        <SteppedCardLayout {...defaultProps} title="" />,
      );

      expect(queryByText('Report card Issue')).toBeNull();
      expect(getByText('Let us know what happened.')).toBeTruthy();
      expect(screen.container.queryAll((node) => node.type === 'Text')).toHaveLength(
        textCountWithTitle - 1,
      );
    });

    it('displays button label', async () => {
      const { getByText } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(getByText('Continue')).toBeTruthy();
    });
  });

  describe('styles', () => {
    it('colours the title black and the subtitle grey2 from the theme', async () => {
      const { getByText } = await render(<SteppedCardLayout {...defaultProps} />);

      expect(getByText('Report card Issue').props.style).toMatchObject({
        color: '#000000',
        fontSize: 20,
        fontFamily: fonts.bold,
      });
      expect(getByText('Let us know what happened.').props.style).toMatchObject({
        color: '#666666',
        fontSize: 12,
      });
    });
  });

  describe('button', () => {
    it('calls onButtonPress when pressed', async () => {
      const { getByTestId } = await render(<SteppedCardLayout {...defaultProps} />);

      await fireEvent(getByTestId('primary-button'), 'touchEnd');

      expect(defaultProps.onButtonPress).toHaveBeenCalledTimes(1);
    });

    it('disables button when isButtonDisabled is true', async () => {
      const { getByTestId } = await render(
        <SteppedCardLayout {...defaultProps} isButtonDisabled={true} />,
      );

      const button = getByTestId('primary-button');
      expect(button.props.accessibilityState).toEqual({ disabled: true });
    });

    it('enables button by default', async () => {
      const { getByTestId } = await render(<SteppedCardLayout {...defaultProps} />);

      const button = getByTestId('primary-button');
      expect(button.props.accessibilityState).toEqual({ disabled: false });
    });
  });

  describe('custom icon color', () => {
    it('passes custom icon color', async () => {
      const { getByTestId } = await render(
        <SteppedCardLayout {...defaultProps} iconColor="#00FF00" />,
      );

      const icon = getByTestId('blink-icon-report-flag');
      expect(icon.props.accessibilityHint).toBe('#00FF00');
    });

    it('uses primary color by default', async () => {
      const { getByTestId } = await render(<SteppedCardLayout {...defaultProps} />);

      const icon = getByTestId('blink-icon-report-flag');
      expect(icon.props.accessibilityHint).toBe('#3B82F6');
    });
  });

  describe('loading', () => {
    it('disables button when loading is true', async () => {
      const { getByTestId } = await render(<SteppedCardLayout {...defaultProps} loading={true} />);

      const button = getByTestId('primary-button');
      expect(button.props.accessibilityState).toEqual({ disabled: true });
    });

    it('passes loading to button', async () => {
      const { getByTestId } = await render(<SteppedCardLayout {...defaultProps} loading={true} />);

      const button = getByTestId('primary-button');
      expect(button.props.accessibilityValue).toEqual({ text: 'loading' });
    });

    it('button is idle when not loading', async () => {
      const { getByTestId } = await render(<SteppedCardLayout {...defaultProps} />);

      const button = getByTestId('primary-button');
      expect(button.props.accessibilityValue).toEqual({ text: 'idle' });
    });
  });

  describe('subtitle', () => {
    it("shows the step's subtitle under its title", async () => {
      const { getByText } = await render(
        <SteppedCardLayout {...defaultProps} subtitle="Review your order before submitting." />,
      );

      expect(getByText('Report card Issue')).toBeTruthy();
      expect(getByText('Review your order before submitting.')).toBeTruthy();
    });

    /** A step the design draws with its title alone leaves no empty line under it. */
    it('leaves no empty line under the title of a step without a subtitle', async () => {
      await render(<SteppedCardLayout {...defaultProps} subtitle={undefined} />);

      const emptyTexts = screen.container
        .queryAll((node) => node.type === 'Text')
        .filter((text) => text.props.children === undefined || text.props.children === '');

      expect(emptyTexts).toHaveLength(0);
    });
  });
});
