import { CardStatusLayout } from '@app/components/card-screen/card-status-layout';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text, View } from 'react-native';

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof Text>) => <Text {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        _green: '#22C55E',
        black: '#000000',
        grey2: '#666666',
        grey5: '#F5F5F5',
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

jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: ({ name }: { name: string; size: number; color: string }) => (
    <View testID={`galoy-icon-${name}`}>
      <Text>{name}</Text>
    </View>
  ),
}));

jest.mock('@app/components/atomic/galoy-primary-button', () => ({
  GaloyPrimaryButton: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <View testID="galoy-primary-button" onTouchEnd={onPress}>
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
  AddToWalletButton: ({ onPress }: { onPress: () => void }) => (
    <View testID="add-to-wallet-button" onTouchEnd={onPress}>
      <Text>Add to Wallet</Text>
    </View>
  ),
}));

describe('CardStatusLayout', () => {
  const mockOnPrimaryButtonPress = jest.fn();

  const defaultProps = {
    title: 'Card is on the way',
    subtitle: 'Your card has been shipped and should arrive soon.',
    buttonLabel: 'Continue',
    onPrimaryButtonPress: mockOnPrimaryButtonPress,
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

      expect(getByTestId('galoy-icon-check-badge')).toBeTruthy();
    });
  });

  describe('interactions', () => {
    it('calls onPrimaryButtonPress when button pressed', async () => {
      const { getByTestId } = await render(<CardStatusLayout {...defaultProps} />);

      await fireEvent(getByTestId('galoy-primary-button'), 'touchEnd');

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

    it('calls internal handler when AddToWalletButton is pressed', async () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const { getByTestId } = await render(
        <CardStatusLayout {...defaultProps} showAddToWallet={true} />,
      );

      await fireEvent(getByTestId('add-to-wallet-button'), 'touchEnd');

      expect(consoleSpy).toHaveBeenCalledWith('Add to wallet pressed');
      consoleSpy.mockRestore();
    });
  });
});
