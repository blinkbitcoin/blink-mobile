import theme from '@app/rne-theme/theme';
import { ThemeSetting } from '@app/screens/settings-screen/settings/preferences-theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockUseEffectiveTheme = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/hooks/use-effective-theme', () => ({
  useEffectiveTheme: () => mockUseEffectiveTheme(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      SettingsScreen: { setByOs: () => 'Set by OS', theme: () => 'Theme' },
      ThemeScreen: { setToLight: () => 'Light mode', setToDark: () => 'Dark mode' },
    },
  }),
}));

const renderRow = async () =>
  render(
    <ThemeProvider theme={theme}>
      <ThemeSetting />
    </ThemeProvider>,
  );

describe('ThemeSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseEffectiveTheme.mockReturnValue({ theme: 'system', setTheme: jest.fn() });
  });

  it('labels the system preference as set by the OS', async () => {
    const { getByText } = await renderRow();

    expect(getByText('Theme: Set by OS')).toBeTruthy();
  });

  it('labels the light preference', async () => {
    mockUseEffectiveTheme.mockReturnValue({ theme: 'light', setTheme: jest.fn() });

    const { getByText } = await renderRow();

    expect(getByText('Theme: Light mode')).toBeTruthy();
  });

  it('labels the dark preference', async () => {
    mockUseEffectiveTheme.mockReturnValue({ theme: 'dark', setTheme: jest.fn() });

    const { getByText } = await renderRow();

    expect(getByText('Theme: Dark mode')).toBeTruthy();
  });

  it('navigates to the theme screen when tapped', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText('Theme: Set by OS'));

    expect(mockNavigate).toHaveBeenCalledWith('theme');
  });
});
