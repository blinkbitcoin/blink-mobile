import type { Currency } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import {
  DisplayCurrencyScreen,
  getMatchingCurrencies,
  wordMatchesCurrency,
} from '@app/screens/settings-screen/display-currency-screen';
import { ListItem, ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';

const mockCurrencyListQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  useCurrencyListQuery: (options: unknown) => mockCurrencyListQuery(options),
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

const renderScreen = () =>
  render(
    <ThemeProvider theme={theme}>
      <DisplayCurrencyScreen />
    </ThemeProvider>,
  );

/** Each row renders "<id> - <name> [- <flag>]"; reading them back gives the visible order. */
const visibleRows = () =>
  screen.queryAllByText(/^[A-Z]{3} - /).map((node) => [node.props.children].flat().join('').trim());

/** The rows whose ListItem carries the check icon. */
const checkedRows = () =>
  screen.UNSAFE_getAllByType(ListItem as React.ComponentType).flatMap((item) => {
    const hasCheck = item.findAll((node) => node.props.name === 'check-circle').length > 0;
    if (!hasCheck) return [];
    return item
      .findAll((node) => (node.type as unknown) === 'Text')
      .map((node) => [node.props.children].flat().join('').trim());
  });

const typeSearch = (text: string) =>
  fireEvent.changeText(screen.getByPlaceholderText('Search'), text);

beforeEach(() => {
  jest.clearAllMocks();
  mockDisplayCurrency = 'USD';
  mockSetDisplayCurrency.mockResolvedValue(undefined);
  mockCurrencyListQuery.mockReturnValue({
    data: { currencyList: CURRENCIES },
    loading: false,
  });
});

describe('DisplayCurrencyScreen', () => {
  it('fetches the currency list from cache and network', () => {
    renderScreen();

    expect(mockCurrencyListQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-and-network',
    });
  });

  it('shows a spinner and no list while the currencies load', () => {
    mockCurrencyListQuery.mockReturnValue({ data: undefined, loading: true });

    const { queryByTestId, queryByPlaceholderText } = renderScreen();
    const { ActivityIndicator } = jest.requireActual('react-native');

    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(1);
    expect(queryByTestId('screen')).toBeNull();
    expect(queryByPlaceholderText('Search')).toBeNull();
  });

  it.each([
    ['there is no data', undefined],
    ['the currency list is null', { currencyList: null }],
  ])('shows an error when %s', (_label, data) => {
    mockCurrencyListQuery.mockReturnValue({ data, loading: false });

    const { getByText, queryByTestId } = renderScreen();

    expect(getByText('Error loading currencies')).toBeTruthy();
    expect(queryByTestId('screen')).toBeNull();
  });

  it('lists every currency in API order with the flag when there is one', () => {
    renderScreen();

    expect(visibleRows()).toEqual([
      'EUR - Euro - 🇪🇺',
      'USD - US Dollar - 🇺🇸',
      'GBP - Pound Sterling',
    ]);
  });

  it('checks the current display currency', () => {
    renderScreen();

    expect(checkedRows()).toEqual(['USD - US Dollar - 🇺🇸']);
  });

  it('checks nothing when there is no display currency', () => {
    mockDisplayCurrency = '';

    renderScreen();

    expect(checkedRows()).toEqual([]);
  });

  it('filters by name and keeps the display currency pinned on top', () => {
    renderScreen();

    typeSearch('pound');

    expect(visibleRows()).toEqual(['USD - US Dollar - 🇺🇸', 'GBP - Pound Sterling']);
  });

  it('does not duplicate the display currency when it matches the search', () => {
    renderScreen();

    typeSearch('e');

    // "e" matches all three; the display currency moves to the top.
    expect(visibleRows()).toEqual([
      'USD - US Dollar - 🇺🇸',
      'EUR - Euro - 🇪🇺',
      'GBP - Pound Sterling',
    ]);
  });

  it('shows only the matches when the display currency is not in the list', () => {
    mockDisplayCurrency = 'JPY';

    renderScreen();

    typeSearch('eur');

    expect(visibleRows()).toEqual(['EUR - Euro - 🇪🇺']);
  });

  it('lists every currency with the display currency on top when the search is cleared by typing', () => {
    renderScreen();

    typeSearch('gbp');
    typeSearch('');

    expect(visibleRows()).toEqual([
      'USD - US Dollar - 🇺🇸',
      'EUR - Euro - 🇪🇺',
      'GBP - Pound Sterling',
    ]);
  });

  it('restores the full list in API order when the clear icon is pressed', () => {
    const { getByPlaceholderText } = renderScreen();

    typeSearch('gbp');
    expect(getByPlaceholderText('Search').props.value).toBe('gbp');

    fireEvent.press(screen.UNSAFE_getAllByProps({ name: 'close' })[0]);

    expect(getByPlaceholderText('Search').props.value).toBe('');
    expect(visibleRows()).toEqual([
      'EUR - Euro - 🇪🇺',
      'USD - US Dollar - 🇺🇸',
      'GBP - Pound Sterling',
    ]);
  });

  it('updates the display currency and checks it once saved', async () => {
    renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByText('EUR - Euro - 🇪🇺'));
    });

    expect(mockSetDisplayCurrency).toHaveBeenCalledTimes(1);
    expect(mockSetDisplayCurrency).toHaveBeenCalledWith('EUR');
    expect(checkedRows()).toEqual(['EUR - Euro - 🇪🇺']);
  });

  it('does not save again when the checked currency is pressed', async () => {
    renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByText('USD - US Dollar - 🇺🇸'));
    });

    expect(mockSetDisplayCurrency).not.toHaveBeenCalled();
  });

  it('refreshes the list when the query returns new currencies', () => {
    const view = renderScreen();

    mockCurrencyListQuery.mockReturnValue({
      data: { currencyList: [GBP] },
      loading: false,
    });
    view.rerender(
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
