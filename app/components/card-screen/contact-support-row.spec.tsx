import { ContactSupportRow } from '@app/components/card-screen';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Linking } from 'react-native';

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    feedbackEmailAddress: 'support@blink.sv',
  }),
}));

jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    openURL: jest.fn(),
  },
}));

const renderWithProviders = async (component: React.ReactElement) => {
  return render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">{component}</TypesafeI18n>
    </ThemeProvider>,
  );
};

describe('ContactSupportRow', () => {
  const mockOnPress = jest.fn();

  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await renderWithProviders(<ContactSupportRow onPress={mockOnPress} />);
      expect(toJSON()).toBeTruthy();
    });

    it('displays contact support title', async () => {
      const { getByText } = await renderWithProviders(<ContactSupportRow onPress={mockOnPress} />);
      expect(getByText('Contact Support')).toBeTruthy();
    });

    it('displays the feedback email address as subtitle', async () => {
      const { getByText } = await renderWithProviders(<ContactSupportRow onPress={mockOnPress} />);
      expect(getByText('support@blink.sv')).toBeTruthy();
    });

    it('renders with custom right icon color', async () => {
      const { toJSON } = await renderWithProviders(
        <ContactSupportRow onPress={mockOnPress} rightIconColor="#FF0000" />,
      );
      expect(toJSON()).toBeTruthy();
    });
  });

  describe('interaction', () => {
    it('calls onPress when pressed', async () => {
      const { getByRole } = await renderWithProviders(<ContactSupportRow onPress={mockOnPress} />);

      const button = getByRole('button');
      await fireEvent.press(button);

      expect(mockOnPress).toHaveBeenCalledTimes(1);
    });

    it('calls onPress multiple times when pressed multiple times', async () => {
      const { getByRole } = await renderWithProviders(<ContactSupportRow onPress={mockOnPress} />);

      const button = getByRole('button');
      await fireEvent.press(button);
      await fireEvent.press(button);
      await fireEvent.press(button);

      expect(mockOnPress).toHaveBeenCalledTimes(3);
    });

    it('opens mailto link by default when no onPress is provided', async () => {
      const { getByRole } = await renderWithProviders(<ContactSupportRow />);

      await fireEvent.press(getByRole('button'));

      expect(Linking.openURL).toHaveBeenCalledWith('mailto:support@blink.sv');
    });
  });

  describe('accessibility', () => {
    it('has correct accessibility role', async () => {
      const { getByRole } = await renderWithProviders(<ContactSupportRow onPress={mockOnPress} />);
      expect(getByRole('button')).toBeTruthy();
    });

    it('has correct accessibility label with title and subtitle', async () => {
      const { getByLabelText } = await renderWithProviders(
        <ContactSupportRow onPress={mockOnPress} />,
      );
      expect(getByLabelText('Contact Support, support@blink.sv')).toBeTruthy();
    });
  });
});
