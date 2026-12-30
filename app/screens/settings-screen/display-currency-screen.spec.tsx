import type { Currency } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import {
  DisplayCurrencyScreen,
  getMatchingCurrencies,
  wordMatchesCurrency,
} from '@app/screens/settings-screen/display-currency-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type React from 'react';
import { Keyboard } from 'react-native';

const mockUseCurrencyList = jest.fn();
/** The hook's answer, as the screen reads it. */
const currencyListResult = (currencyList: readonly unknown[], loading = false) => ({
  currencyList,
  loading,
  isUnavailable: false,
});
jest.mock('@app/hooks/use-currency-list', () => ({
  useCurrencyList: () => mockUseCurrencyList(),
}));

let mockDisplayCurrency: string;
const mockSetDisplayCurrency = jest.fn();
jest.mock('@app/hooks/use-effective-display-currency', () => ({
  useEffectiveDisplayCurrency: () => ({
    displayCurrency: mockDisplayCurrency,
    setDisplayCurrency: mockSetDisplayCurrency,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { search: () => 'Search' },
      DisplayCurrencyScreen: { errorLoading: () => 'Error loading currencies' },
      Accessibility: { clear: () => 'Clear' },
    },
  }),
}));

jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    Screen: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(View, { testID: 'screen' }, children),
  };
});

const currency = (id: string, name: string, flag = ''): Currency => ({
  __typename: 'Currency',
  id,
  name,
  flag,
  symbol: '$',
  fractionDigits: 2,
});

const EUR = currency('EUR', 'Euro', '🇪🇺');
const USD = currency('USD', 'US Dollar', '🇺🇸');
const GBP = currency('GBP', 'Pound Sterling');
const CURRENCIES = [EUR, USD, GBP];

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <DisplayCurrencyScreen />
    </ThemeProvider>,
  );

/** Each row renders "<id> - <name> [- <flag>]"; reading them back gives the visible order. */
const visibleRows = () =>
  screen.queryAllByText(/^[A-Z]{3} - /).map((node) => [node.props.children].flat().join('').trim());

/** The rows whose ListItem carries the check icon (each ListItem lays out in one pad view). */
const checkedRows = () =>
  screen.queryAllByTestId('RNE__LISTITEM__padView').flatMap((item) => {
    const hasCheck = within(item).queryAllByTestId('icon-check-circle').length > 0;
    if (!hasCheck) return [];
    return item
      .queryAll((node) => node.type === 'Text')
      .map((node) => [node.props.children].flat().join('').trim());
  });

const typeSearch = async (text: string) =>
  fireEvent.changeText(screen.getByPlaceholderText('Search'), text);

beforeEach(() => {
  jest.clearAllMocks();
  mockDisplayCurrency = 'USD';
  mockSetDisplayCurrency.mockResolvedValue(undefined);
  mockUseCurrencyList.mockReturnValue(currencyListResult(CURRENCIES));
});

describe('DisplayCurrencyScreen', () => {
  it('reads the currency list from the shared hook', async () => {
    // The fetch policy and the merge with the SDK's list live in useCurrencyList.
    await renderScreen();

    expect(mockUseCurrencyList).toHaveBeenCalled();
  });

  it('shows a spinner and no list while the currencies load', async () => {
    mockUseCurrencyList.mockReturnValue(currencyListResult([], true));

    const { queryByTestId, queryByPlaceholderText } = await renderScreen();

    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
    expect(queryByTestId('screen')).toBeNull();
    expect(queryByPlaceholderText('Search')).toBeNull();
  });

  it('shows an error when no source has a currency to offer', async () => {
    mockUseCurrencyList.mockReturnValue(currencyListResult([]));

    const { getByText, queryByTestId } = await renderScreen();

    expect(getByText('Error loading currencies')).toBeTruthy();
    expect(queryByTestId('screen')).toBeNull();
  });

  it('lists every currency in API order with the flag when there is one', async () => {
    await renderScreen();

    expect(visibleRows()).toEqual([
      'EUR - Euro - 🇪🇺',
      'USD - US Dollar - 🇺🇸',
      'GBP - Pound Sterling',
    ]);
  });

  it('checks the current display currency', async () => {
    await renderScreen();

    expect(checkedRows()).toEqual(['USD - US Dollar - 🇺🇸']);
  });

  it('checks nothing when there is no display currency', async () => {
    mockDisplayCurrency = '';

    await renderScreen();

    expect(checkedRows()).toEqual([]);
  });

  it('filters by name and keeps the display currency pinned on top', async () => {
    await renderScreen();

    await typeSearch('pound');

    expect(visibleRows()).toEqual(['USD - US Dollar - 🇺🇸', 'GBP - Pound Sterling']);
  });

  it('does not duplicate the display currency when it matches the search', async () => {
    await renderScreen();

    await typeSearch('e');

    // "e" matches all three; the display currency moves to the top.
    expect(visibleRows()).toEqual([
      'USD - US Dollar - 🇺🇸',
      'EUR - Euro - 🇪🇺',
      'GBP - Pound Sterling',
    ]);
  });

  it('shows only the matches when the display currency is not in the list', async () => {
    mockDisplayCurrency = 'JPY';

    await renderScreen();

    await typeSearch('eur');

    expect(visibleRows()).toEqual(['EUR - Euro - 🇪🇺']);
  });

  it('lists every currency with the display currency on top when the search is cleared by typing', async () => {
    await renderScreen();

    await typeSearch('gbp');
    await typeSearch('');

    expect(visibleRows()).toEqual([
      'USD - US Dollar - 🇺🇸',
      'EUR - Euro - 🇪🇺',
      'GBP - Pound Sterling',
    ]);
  });

  it('restores the full list in API order when the clear icon is pressed', async () => {
    const { getByPlaceholderText } = await renderScreen();

    await typeSearch('gbp');
    expect(getByPlaceholderText('Search').props.value).toBe('gbp');

    await fireEvent.press(screen.getByLabelText('Clear'));

    expect(getByPlaceholderText('Search').props.value).toBe('');
    expect(visibleRows()).toEqual([
      'EUR - Euro - 🇪🇺',
      'USD - US Dollar - 🇺🇸',
      'GBP - Pound Sterling',
    ]);
  });

  it('updates the display currency, dismisses the keyboard, and checks it once saved', async () => {
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss');
    await renderScreen();

    await act(async () => {
      await fireEvent.press(screen.getByText('EUR - Euro - 🇪🇺'));
    });

    expect(dismissSpy).toHaveBeenCalledTimes(1);
    expect(mockSetDisplayCurrency).toHaveBeenCalledTimes(1);
    expect(mockSetDisplayCurrency).toHaveBeenCalledWith('EUR');
    expect(checkedRows()).toEqual(['EUR - Euro - 🇪🇺']);
  });

  it('does not save again when the checked currency is pressed', async () => {
    await renderScreen();

    await act(async () => {
      await fireEvent.press(screen.getByText('USD - US Dollar - 🇺🇸'));
    });

    expect(mockSetDisplayCurrency).not.toHaveBeenCalled();
  });

  it('refreshes the list when the query returns new currencies', async () => {
    const view = await renderScreen();

    mockUseCurrencyList.mockReturnValue(currencyListResult([GBP]));
    await view.rerender(
      <ThemeProvider theme={theme}>
        <DisplayCurrencyScreen />
      </ThemeProvider>,
    );

    expect(visibleRows()).toEqual(['GBP - Pound Sterling']);
  });
});

describe('wordMatchesCurrency', () => {
  it('matches on the name, case-insensitively', () => {
    expect(wordMatchesCurrency('DOLLAR', USD)).toBe(true);
  });

  it('matches on the id, case-insensitively', () => {
    expect(wordMatchesCurrency('us', USD)).toBe(true);
  });

  it('rejects a word found in neither', () => {
    expect(wordMatchesCurrency('yen', USD)).toBe(false);
  });
});

describe('getMatchingCurrencies', () => {
  it('keeps currencies matching any word of the search', () => {
    expect(getMatchingCurrencies('euro pound', CURRENCIES)).toEqual([EUR, GBP]);
  });

  it('ignores extra whitespace between words', () => {
    expect(getMatchingCurrencies('  usd   ', CURRENCIES)).toEqual([USD]);
  });

  it('returns nothing for a blank search', () => {
    expect(getMatchingCurrencies('   ', CURRENCIES)).toEqual([]);
  });
});
