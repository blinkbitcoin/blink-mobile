import { Item } from '@app/components/menu-select/item';
import { LocaleToTranslateLanguageSelector } from '@app/i18n/mapping';
import theme from '@app/rne-theme/theme';
import { LanguageScreen } from '@app/screens/settings-screen/language-screen';
import { Languages } from '@app/utils/locale-detector';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';

const mockSetLanguage = jest.fn();
const mockEffectiveLanguage = jest.fn();
jest.mock('@app/hooks/use-effective-language', () => ({
  useEffectiveLanguage: () => mockEffectiveLanguage(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { Languages: { DEFAULT: () => 'Default (OS)' } },
  }),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) =>
    jest.requireActual('react').createElement('View', null, children),
}));

const renderScreen = () =>
  render(
    <ThemeProvider theme={theme}>
      <LanguageScreen />
    </ThemeProvider>,
  );

const selectedValues = () =>
  screen
    .UNSAFE_getAllByType(Item)
    .filter((item) => item.props.selected)
    .map((item) => item.props.value);

const pressOption = async (label: string) => {
  await act(async () => {
    await fireEvent.press(screen.getByText(label));
  });
};

describe('LanguageScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetLanguage.mockResolvedValue(undefined);
    mockEffectiveLanguage.mockReturnValue({
      language: 'DEFAULT',
      setLanguage: mockSetLanguage,
      loading: false,
    });
  });

  it('lists the OS default first, then every locale in its own name', () => {
    renderScreen();

    const items = screen.UNSAFE_getAllByType(Item);

    expect(items.map((item) => item.props.value)).toEqual([...Languages]);
    expect(items[0].props.children).toBe('Default (OS)');
    expect(items[0].props.testPropId).toBe('Default (OS)');
    const english = items.find((item) => item.props.value === 'en');
    expect(english?.props.children).toBe(LocaleToTranslateLanguageSelector.en);
    expect(screen.getByTestId('English')).toBeTruthy();
  });

  it('selects the server language, matching a legacy region code to its locale', () => {
    mockEffectiveLanguage.mockReturnValue({
      language: 'es-SV',
      setLanguage: mockSetLanguage,
      loading: false,
    });

    renderScreen();

    expect(selectedValues()).toEqual(['es']);
  });

  it('selects the OS default when the server has no language', () => {
    mockEffectiveLanguage.mockReturnValue({
      language: '',
      setLanguage: mockSetLanguage,
      loading: false,
    });

    renderScreen();

    expect(selectedValues()).toEqual(['DEFAULT']);
  });

  it('saves the picked language and selects it before the server value changes', async () => {
    renderScreen();

    await pressOption('Español');

    expect(mockSetLanguage).toHaveBeenCalledTimes(1);
    expect(mockSetLanguage).toHaveBeenCalledWith('es');
    expect(selectedValues()).toEqual(['es']);
  });

  it('ignores a pick while the language is still loading', async () => {
    mockEffectiveLanguage.mockReturnValue({
      language: 'en',
      setLanguage: mockSetLanguage,
      loading: true,
    });
    renderScreen();

    await pressOption('Español');

    expect(mockSetLanguage).not.toHaveBeenCalled();
    expect(selectedValues()).toEqual(['en']);
  });

  it('keeps the previous selection when saving the language fails', async () => {
    mockSetLanguage.mockRejectedValue(new Error('network down'));
    renderScreen();

    await act(async () => {
      await expect(fireEvent.press(screen.getByText('Español'))).rejects.toThrow('network down');
    });

    expect(selectedValues()).toEqual(['DEFAULT']);
  });
});
