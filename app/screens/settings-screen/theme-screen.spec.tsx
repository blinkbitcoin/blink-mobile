import theme from '@app/rne-theme/theme';
import { ThemeScreen } from '@app/screens/settings-screen/theme-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';

const mockSetTheme = jest.fn();
const mockUseEffectiveTheme = jest.fn();

jest.mock('@app/hooks/use-effective-theme', () => ({
  useEffectiveTheme: () => mockUseEffectiveTheme(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      ThemeScreen: {
        system: () => 'System setting',
        light: () => 'Light mode',
        dark: () => 'Dark mode',
        info: () => 'Pick your preferred theme',
      },
    },
  }),
}));

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <ThemeScreen />
    </ThemeProvider>,
  );

describe('ThemeScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseEffectiveTheme.mockReturnValue({ theme: 'system', setTheme: mockSetTheme });
  });

  it('lists the three theme options and the info text', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('System setting')).toBeTruthy();
    expect(getByText('Light mode')).toBeTruthy();
    expect(getByText('Dark mode')).toBeTruthy();
    expect(getByText('Pick your preferred theme')).toBeTruthy();
  });

  it('sets the chosen theme when an option is tapped', async () => {
    const { getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Dark mode'));
    });

    expect(mockSetTheme).toHaveBeenCalledTimes(1);
    expect(mockSetTheme).toHaveBeenCalledWith('dark');
  });

  it('does not set the theme again when the current option is tapped', async () => {
    mockUseEffectiveTheme.mockReturnValue({ theme: 'light', setTheme: mockSetTheme });
    const { getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Light mode'));
    });

    expect(mockSetTheme).not.toHaveBeenCalled();

    await act(async () => {
      await fireEvent.press(getByText('System setting'));
    });

    expect(mockSetTheme).toHaveBeenCalledWith('system');
  });
});
