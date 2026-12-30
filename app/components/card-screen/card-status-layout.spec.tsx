import { CardStatusLayout } from '@app/components/card-screen/card-status-layout';
import { fireEvent, render, within } from '@testing-library/react-native';
import type React from 'react';
import { Text, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof Text>) => <Text {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        success: '#22C55E',
        textOnBackground: '#000000',
        textMuted: '#666666',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles: () => () => ({
    screen: {},
    content: {},
    heroSection: {},
    cardSection: {},
    iconContainer: {},
    textContainer: {},
    title: {},
    subtitle: {},
    bottomSection: {},
  }),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name }: { name: string; size: number; color: string }) => (
    <View testID={`blink-icon-${name}`}>
      <Text>{name}</Text>
    </View>
  ),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({
    title,
    onPress,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <View
      testID="blink-primary-button"
      onTouchEnd={onPress}
      accessibilityState={{ disabled: Boolean(disabled) }}
    >
      <Text>{title}</Text>
    </View>
  ),
}));

jest.mock('@app/components/atomic/blink-secondary-button', () => ({
  BlinkSecondaryButton: ({
    title,
    onPress,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <View
      testID="blink-secondary-button"
      onTouchEnd={onPress}
      accessibilityState={{ disabled: Boolean(disabled) }}
    >
      <Text>{title}</Text>
    </View>
  ),
}));

jest.mock('@app/components/blink-card/blink-card', () => ({
  BlinkCard: () => <View testID="blink-card" />,
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <View testID="screen">{children}</View>,
}));

jest.mock('@app/components/card-screen/add-to-wallet-button', () => ({
  AddToWalletButton: ({ onPress, disabled }: { onPress: () => void; disabled: boolean }) => (
    <View testID="add-to-wallet-button" accessibilityState={{ disabled }} onTouchEnd={onPress}>
      <Text>Add to Wallet</Text>
    </View>
  ),
}));

describe('CardStatusLayout', () => {
  const mockOnPrimaryButtonPress = jest.fn();
  const mockOnAddToWallet = jest.fn();

  const defaultProps = {
    title: 'Card is on the way',
    subtitle: 'Your card has been shipped and should arrive soon.',
    buttonLabel: 'Continue',
    onPrimaryButtonPress: mockOnPrimaryButtonPress,
    onAddToWallet: mockOnAddToWallet,
    iconName: 'check-badge' as const,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<CardStatusLayout {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays title and subtitle', async () => {
      const { getByText } = await render(<CardStatusLayout {...defaultProps} />);

      expect(getByText('Card is on the way')).toBeTruthy();
      expect(getByText('Your card has been shipped and should arrive soon.')).toBeTruthy();
    });

    it('displays button label', async () => {
      const { getByText } = await render(<CardStatusLayout {...defaultProps} />);

      expect(getByText('Continue')).toBeTruthy();
    });

    it('renders the icon', async () => {
      const { getByTestId } = await render(<CardStatusLayout {...defaultProps} />);

      expect(getByTestId('blink-icon-check-badge')).toBeTruthy();
    });
  });

  describe('interactions', () => {
    it('calls onPrimaryButtonPress when button pressed', async () => {
      const { getByTestId } = await render(<CardStatusLayout {...defaultProps} />);

      await fireEvent(getByTestId('blink-primary-button'), 'touchEnd');

      expect(mockOnPrimaryButtonPress).toHaveBeenCalledTimes(1);
    });
  });

  describe('BlinkCard visibility', () => {
    it('shows BlinkCard when showCard is true (default)', async () => {
      const { getByTestId } = await render(<CardStatusLayout {...defaultProps} />);

      expect(getByTestId('blink-card')).toBeTruthy();
    });

    it('hides BlinkCard when showCard is false', async () => {
      const { queryByTestId } = await render(
        <CardStatusLayout {...defaultProps} showCard={false} />,
      );

      expect(queryByTestId('blink-card')).toBeNull();
    });
  });

  describe('AddToWalletButton visibility', () => {
    it('shows AddToWalletButton when showAddToWallet is true', async () => {
      const { getByTestId } = await render(
        <CardStatusLayout {...defaultProps} showAddToWallet={true} />,
      );

      expect(getByTestId('add-to-wallet-button')).toBeTruthy();
    });

    it('hides AddToWalletButton when showAddToWallet is false', async () => {
      const { queryByTestId } = await render(
        <CardStatusLayout {...defaultProps} showAddToWallet={false} />,
      );

      expect(queryByTestId('add-to-wallet-button')).toBeNull();
    });

    it('offers no wallet on a screen that does not handle it', async () => {
      const { onAddToWallet: _onAddToWallet, ...propsWithoutWallet } = defaultProps;
      const { queryByTestId } = await render(<CardStatusLayout {...propsWithoutWallet} />);

      expect(queryByTestId('add-to-wallet-button')).toBeNull();
    });

    it('calls onAddToWallet when AddToWalletButton is pressed', async () => {
      const { getByTestId } = await render(
        <CardStatusLayout {...defaultProps} showAddToWallet={true} />,
      );

      await fireEvent(getByTestId('add-to-wallet-button'), 'touchEnd');

      expect(mockOnAddToWallet).toHaveBeenCalledTimes(1);
    });

    it('disables AddToWalletButton while the card is being added', async () => {
      const { getByTestId } = await render(
        <CardStatusLayout {...defaultProps} isAddingToWallet={true} />,
      );

      expect(getByTestId('add-to-wallet-button').props.accessibilityState).toEqual({
        disabled: true,
      });
    });

    /** Until the wallet's sheet shows, leaving for another step would let a late answer
     *  move the member on from wherever they went. */
    it("holds the screen's other actions while the card is being added", async () => {
      const { getByTestId, rerender } = await render(
        <CardStatusLayout
          {...defaultProps}
          secondaryButtonLabel="Skip for now"
          onSecondaryButtonPress={jest.fn()}
          isAddingToWallet={true}
        />,
      );

      expect(getByTestId('blink-primary-button').props.accessibilityState).toEqual({
        disabled: true,
      });
      expect(getByTestId('blink-secondary-button').props.accessibilityState).toEqual({
        disabled: true,
      });

      await rerender(
        <CardStatusLayout
          {...defaultProps}
          secondaryButtonLabel="Skip for now"
          onSecondaryButtonPress={jest.fn()}
        />,
      );

      expect(getByTestId('blink-primary-button').props.accessibilityState).toEqual({
        disabled: false,
      });
      expect(getByTestId('blink-secondary-button').props.accessibilityState).toEqual({
        disabled: false,
      });
    });
  });

  /** The designs stack the wallet button right above the screen's action, both at the
   *  bottom, with an optional secondary action as text under them. */
  describe('actions', () => {
    it('puts the wallet button at the bottom, with the action', async () => {
      const { getByTestId } = await render(
        <CardStatusLayout {...defaultProps} showAddToWallet={true} />,
      );

      const actions = within(getByTestId('card-status-actions'));

      expect(actions.getByTestId('add-to-wallet-button')).toBeTruthy();
      expect(actions.getByTestId('blink-primary-button')).toBeTruthy();
    });

    it('shows a secondary action under the others when given', async () => {
      const mockOnSecondaryButtonPress = jest.fn();
      const { getByTestId } = await render(
        <CardStatusLayout
          {...defaultProps}
          secondaryButtonLabel="Back to dashboard"
          onSecondaryButtonPress={mockOnSecondaryButtonPress}
        />,
      );

      const secondary = within(getByTestId('card-status-actions')).getByTestId(
        'blink-secondary-button',
      );
      await fireEvent(secondary, 'touchEnd');

      expect(within(secondary).getByText('Back to dashboard')).toBeTruthy();
      expect(mockOnSecondaryButtonPress).toHaveBeenCalledTimes(1);
    });

    it('shows no secondary action by default', async () => {
      const { queryByTestId } = await render(<CardStatusLayout {...defaultProps} />);

      expect(queryByTestId('blink-secondary-button')).toBeNull();
    });

    it('shows no primary button when the screen has no primary action', async () => {
      const { queryByTestId } = await render(
        <CardStatusLayout
          {...defaultProps}
          buttonLabel={undefined}
          onPrimaryButtonPress={undefined}
          secondaryButtonLabel="Back to dashboard"
          onSecondaryButtonPress={jest.fn()}
        />,
      );

      expect(queryByTestId('blink-primary-button')).toBeNull();
    });
  });
});
