import { CardActionButtons } from '@app/components/card-screen/card-action-buttons';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText, View } from 'react-native';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        CardDashboard: {
          Actions: {
            details: () => 'Details',
            freeze: () => 'Freeze',
            setLimits: () => 'Set limits',
            statements: () => 'Statements',
          },
        },
      },
    },
  }),
}));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#F7931A',
        error: '#FF0000',
        errorBackground: '#FFE0E0',
        neutral: '#E0E0E0',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    actionButton: {},
  }),
}));

jest.mock('@app/components/atomic/blink-icon-button/blink-icon-button', () => ({
  BlinkIconButton: ({
    text,
    onPress,
  }: {
    text: string;
    onPress: () => void;
    name: string;
    size: number;
    iconSize: number;
    color: string;
    backgroundColor: string;
  }) => (
    <View testID={`icon-button-${text}`} onTouchEnd={onPress}>
      <RNText>{text}</RNText>
    </View>
  ),
}));

const renderWithProviders = async (component: React.ReactElement) => {
  return render(component);
};

describe('CardActionButtons', () => {
  const mockOnDetails = jest.fn();
  const mockOnFreeze = jest.fn();
  const mockOnSetLimits = jest.fn();
  const mockOnStatements = jest.fn();

  const defaultProps = {
    isFrozen: false,
    onDetails: mockOnDetails,
    onFreeze: mockOnFreeze,
    onSetLimits: mockOnSetLimits,
    onStatements: mockOnStatements,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await renderWithProviders(<CardActionButtons {...defaultProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays all four action buttons', async () => {
      const { getByText } = await renderWithProviders(<CardActionButtons {...defaultProps} />);

      expect(getByText('Details')).toBeTruthy();
      expect(getByText('Freeze')).toBeTruthy();
      expect(getByText('Set limits')).toBeTruthy();
      expect(getByText('Statements')).toBeTruthy();
    });

    it('renders when card is frozen', async () => {
      const { toJSON, getByText } = await renderWithProviders(
        <CardActionButtons {...defaultProps} isFrozen={true} />,
      );

      expect(toJSON()).toBeTruthy();
      expect(getByText('Freeze')).toBeTruthy();
    });
  });

  describe('interactions', () => {
    it('calls onDetails when Details button is pressed', async () => {
      const { getByText } = await renderWithProviders(<CardActionButtons {...defaultProps} />);

      const detailsButton = getByText('Details');
      await fireEvent.press(detailsButton);

      expect(mockOnDetails).toHaveBeenCalledTimes(1);
    });

    it('calls onFreeze when Freeze button is pressed', async () => {
      const { getByText } = await renderWithProviders(<CardActionButtons {...defaultProps} />);

      const freezeButton = getByText('Freeze');
      await fireEvent.press(freezeButton);

      expect(mockOnFreeze).toHaveBeenCalledTimes(1);
    });

    it('calls onSetLimits when Set limits button is pressed', async () => {
      const { getByText } = await renderWithProviders(<CardActionButtons {...defaultProps} />);

      const setLimitsButton = getByText('Set limits');
      await fireEvent.press(setLimitsButton);

      expect(mockOnSetLimits).toHaveBeenCalledTimes(1);
    });

    it('calls onStatements when Statements button is pressed', async () => {
      const { getByText } = await renderWithProviders(<CardActionButtons {...defaultProps} />);

      const statementsButton = getByText('Statements');
      await fireEvent.press(statementsButton);

      expect(mockOnStatements).toHaveBeenCalledTimes(1);
    });

    it('allows pressing all buttons in sequence', async () => {
      const { getByText } = await renderWithProviders(<CardActionButtons {...defaultProps} />);

      await fireEvent.press(getByText('Details'));
      await fireEvent.press(getByText('Freeze'));
      await fireEvent.press(getByText('Set limits'));
      await fireEvent.press(getByText('Statements'));

      expect(mockOnDetails).toHaveBeenCalledTimes(1);
      expect(mockOnFreeze).toHaveBeenCalledTimes(1);
      expect(mockOnSetLimits).toHaveBeenCalledTimes(1);
      expect(mockOnStatements).toHaveBeenCalledTimes(1);
    });

    it('allows pressing the same button multiple times', async () => {
      const { getByText } = await renderWithProviders(<CardActionButtons {...defaultProps} />);

      const freezeButton = getByText('Freeze');
      await fireEvent.press(freezeButton);
      await fireEvent.press(freezeButton);
      await fireEvent.press(freezeButton);

      expect(mockOnFreeze).toHaveBeenCalledTimes(3);
    });
  });

  describe('frozen state', () => {
    it('renders correctly when frozen', async () => {
      const { getByText } = await renderWithProviders(
        <CardActionButtons {...defaultProps} isFrozen={true} />,
      );

      expect(getByText('Details')).toBeTruthy();
      expect(getByText('Freeze')).toBeTruthy();
      expect(getByText('Set limits')).toBeTruthy();
      expect(getByText('Statements')).toBeTruthy();
    });

    it('still calls onFreeze when card is frozen and Freeze button is pressed', async () => {
      const { getByText } = await renderWithProviders(
        <CardActionButtons {...defaultProps} isFrozen={true} />,
      );

      const freezeButton = getByText('Freeze');
      await fireEvent.press(freezeButton);

      expect(mockOnFreeze).toHaveBeenCalledTimes(1);
    });

    it('still calls other actions when card is frozen', async () => {
      const { getByText } = await renderWithProviders(
        <CardActionButtons {...defaultProps} isFrozen={true} />,
      );

      await fireEvent.press(getByText('Details'));
      await fireEvent.press(getByText('Set limits'));
      await fireEvent.press(getByText('Statements'));

      expect(mockOnDetails).toHaveBeenCalledTimes(1);
      expect(mockOnSetLimits).toHaveBeenCalledTimes(1);
      expect(mockOnStatements).toHaveBeenCalledTimes(1);
    });
  });

  describe('callback references', () => {
    it('calls updated callback when reference changes', async () => {
      const firstOnDetails = jest.fn();
      const secondOnDetails = jest.fn();

      const { getByText, rerender } = await renderWithProviders(
        <CardActionButtons {...defaultProps} onDetails={firstOnDetails} />,
      );

      await fireEvent.press(getByText('Details'));
      expect(firstOnDetails).toHaveBeenCalledTimes(1);

      await rerender(<CardActionButtons {...defaultProps} onDetails={secondOnDetails} />);

      await fireEvent.press(getByText('Details'));
      expect(secondOnDetails).toHaveBeenCalledTimes(1);
      expect(firstOnDetails).toHaveBeenCalledTimes(1);
    });
  });
});
