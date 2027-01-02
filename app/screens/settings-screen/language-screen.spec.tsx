import type { ItemProps } from '@app/components/menu-select/item';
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

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      Languages: { DEFAULT: () => 'Default (OS)' },
      errors: { generic: () => 'Something went wrong' },
    },
  }),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) =>
    jest.requireActual('react').createElement('View', null, children),
}));

/** Records the props MenuSelect hands each option's Item, while still rendering
 *  the real Item so presses run its own handler. */
const mockItemProps = jest.fn<void, [ItemProps]>();
jest.mock('@app/components/menu-select/item', () => {
  const ReactActual = jest.requireActual('react');
  const actual = jest.requireActual('@app/components/menu-select/item');
  return {
    ...actual,
    Item: (props: ItemProps) => {
      mockItemProps(props);
      return ReactActual.createElement(actual.Item, props);
    },
  };
});

/** The props of every Item as last rendered, in list order. */
const renderedItems = (): { props: ItemProps }[] => {
  const latest = new Map<string, ItemProps>();
  for (const [props] of mockItemProps.mock.calls) latest.set(props.value, props);
  return [...latest.values()].map((props) => ({ props }));
};

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <LanguageScreen />
    </ThemeProvider>,
  );

const selectedValues = () =>
  renderedItems()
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

  it('lists the OS default first, then every locale in its own name', async () => {
    await renderScreen();

    const items = renderedItems();

    expect(items.map((item) => item.props.value)).toEqual([...Languages]);
    expect(items[0].props.children).toBe('Default (OS)');
    expect(items[0].props.testPropId).toBe('Default (OS)');
    const english = items.find((item) => item.props.value === 'en');
    expect(english?.props.children).toBe(LocaleToTranslateLanguageSelector.en);
    expect(screen.getByTestId('English')).toBeTruthy();
  });

  it('selects the server language, matching a legacy region code to its locale', async () => {
    mockEffectiveLanguage.mockReturnValue({
      language: 'es-SV',
      setLanguage: mockSetLanguage,
      loading: false,
    });

    await renderScreen();

    expect(selectedValues()).toEqual(['es']);
  });

  it('selects the OS default when the server has no language', async () => {
    mockEffectiveLanguage.mockReturnValue({
      language: '',
      setLanguage: mockSetLanguage,
      loading: false,
    });

    await renderScreen();

    expect(selectedValues()).toEqual(['DEFAULT']);
  });

  it('saves the picked language and selects it before the server value changes', async () => {
    await renderScreen();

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
    await renderScreen();

    await pressOption('Español');

    expect(mockSetLanguage).not.toHaveBeenCalled();
    expect(selectedValues()).toEqual(['en']);
  });

  it('keeps the previous selection and shows an error when saving the language fails', async () => {
    mockSetLanguage.mockRejectedValue(new Error('network down'));
    await renderScreen();

    await act(async () => {
      await fireEvent.press(screen.getByText('Español'));
    });

    expect(selectedValues()).toEqual(['DEFAULT']);
    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Something went wrong' }),
    );
  });
});
