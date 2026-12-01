import theme from '@app/rne-theme/theme';
import { LanguageSetting } from '@app/screens/settings-screen/settings/preferences-language';
import { getLanguageFromString } from '@app/utils/locale-detector';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockUseEffectiveLanguage = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/hooks/use-effective-language', () => ({
  useEffectiveLanguage: () => mockUseEffectiveLanguage(),
}));

// Real parsing by default; individual tests override it to reach outputs the
// real parser never produces.
jest.mock('@app/utils/locale-detector', () => {
  const actual = jest.requireActual('@app/utils/locale-detector');
  return {
    ...actual,
    getLanguageFromString: jest.fn(actual.getLanguageFromString),
  };
});

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      SettingsScreen: { setByOs: () => 'Set by OS' },
      common: { language: () => 'Language' },
    },
  }),
}));

const getLanguageFromStringMock = getLanguageFromString as jest.Mock;

const renderRow = () =>
  render(
    <ThemeProvider theme={theme}>
      <LanguageSetting />
    </ThemeProvider>,
  );

describe('LanguageSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseEffectiveLanguage.mockReturnValue({ language: 'de', loading: false });
  });

  it('shows the native name of the selected language', () => {
    const { getByText } = renderRow();

    expect(getByText('Language: Deutsch')).toBeTruthy();
    expect(getLanguageFromStringMock).toHaveBeenCalledWith('de');
  });

  it('maps a legacy server value onto its locale name', () => {
    mockUseEffectiveLanguage.mockReturnValue({ language: 'es-SV', loading: false });

    const { getByText } = renderRow();

    expect(getByText('Language: Español')).toBeTruthy();
  });

  it('shows set by OS for the DEFAULT language', () => {
    mockUseEffectiveLanguage.mockReturnValue({ language: 'DEFAULT', loading: false });

    const { getByText } = renderRow();

    expect(getByText('Language: Set by OS')).toBeTruthy();
  });

  it('shows set by OS when no language is stored', () => {
    mockUseEffectiveLanguage.mockReturnValue({ language: '', loading: false });

    const { getByText } = renderRow();

    expect(getByText('Language: Set by OS')).toBeTruthy();
  });

  it('shows set by OS when the parser returns no language', () => {
    getLanguageFromStringMock.mockReturnValueOnce(undefined);

    const { getByText } = renderRow();

    expect(getByText('Language: Set by OS')).toBeTruthy();
  });

  it('falls back to the raw language code when it has no display name', () => {
    getLanguageFromStringMock.mockReturnValueOnce('xx');

    const { getByText } = renderRow();

    expect(getByText('Language: xx')).toBeTruthy();
  });

  it('shows a skeleton instead of the title while loading', () => {
    mockUseEffectiveLanguage.mockReturnValue({ language: 'de', loading: true });

    const { queryByText } = renderRow();

    expect(queryByText('Language: Deutsch')).toBeNull();
  });

  it('navigates to the language screen when tapped', () => {
    const { getByText } = renderRow();

    fireEvent.press(getByText('Language: Deutsch'));

    expect(mockNavigate).toHaveBeenCalledWith('language');
  });
});
