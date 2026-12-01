import theme from '@app/rne-theme/theme';
import { CurrencySetting } from '@app/screens/settings-screen/settings/preferences-currency';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockUseDisplayCurrency = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => mockUseDisplayCurrency(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { SettingsScreen: { displayCurrency: () => 'Display currency' } },
  }),
}));

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <CurrencySetting />
    </ThemeProvider>,
  );

describe('CurrencySetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseDisplayCurrency.mockReturnValue({ displayCurrency: 'EUR' });
  });

  it('shows the current display currency in the title', async () => {
    const { getByText } = await renderRow();

    expect(getByText('Display currency: EUR')).toBeTruthy();
  });

  it('reflects a different display currency', async () => {
    mockUseDisplayCurrency.mockReturnValue({ displayCurrency: 'USD' });

    const { getByText } = await renderRow();

    expect(getByText('Display currency: USD')).toBeTruthy();
  });

  it('navigates to the currency screen when tapped', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText('Display currency: EUR'));

    expect(mockNavigate).toHaveBeenCalledWith('currency');
  });
});
