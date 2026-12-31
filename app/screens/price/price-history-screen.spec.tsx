import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { PriceHistoryScreen } from '@app/screens/price/price-history-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';

type MockQueryResult = {
  data?: { me?: { id: string; defaultAccount?: { id: string } | null } | null };
};

let mockIsIos = false;
let mockIsAtLeastLevelTwo = false;
let mockQueryResult: MockQueryResult = {};

jest.mock('@app/utils/helper', () => ({
  ...jest.requireActual('@app/utils/helper'),
  get isIos() {
    return mockIsIos;
  },
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  usePriceHistoryScreenQuery: () => mockQueryResult,
}));

jest.mock('@app/graphql/level-context', () => ({
  ...jest.requireActual('@app/graphql/level-context'),
  useLevel: () => ({ isAtLeastLevelTwo: mockIsAtLeastLevelTwo }),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { fiatUrl: 'https://fiat.test' } } }),
}));

jest.mock('@app/components/price-history', () => {
  const { Text } = jest.requireActual('react-native');
  return { PriceHistory: () => <Text>price-history-chart</Text> };
});

// The real Screen schedules a gesture-handler state update outside act.
jest.mock('@app/components/screen', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    Screen: ({ children }: { children: React.ReactNode }) => <MockView>{children}</MockView>,
  };
});

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));

loadLocale('en');
const LL = i18nObject('en');

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <PriceHistoryScreen />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('PriceHistoryScreen', () => {
  beforeEach(() => {
    mockIsIos = false;
    mockIsAtLeastLevelTwo = false;
    mockQueryResult = {};
  });

  it('always renders the price history chart', async () => {
    mockIsIos = true;

    await renderScreen();

    expect(screen.getByText('price-history-chart')).toBeTruthy();
  });

  // Buy and sell is temporarily unavailable (blinkbitcoin/blink-wip#2511)
  it('hides the buy and sell button on iOS below level two', async () => {
    mockIsIos = true;
    mockIsAtLeastLevelTwo = false;

    await renderScreen();

    expect(screen.queryByText(LL.PriceHistoryScreen.buyAndSell())).toBeNull();
  });

  it('hides the buy and sell button on iOS at level two', async () => {
    mockIsIos = true;
    mockIsAtLeastLevelTwo = true;

    await renderScreen();

    expect(screen.queryByText(LL.PriceHistoryScreen.buyAndSell())).toBeNull();
  });

  it('hides the buy and sell button on Android at any level', async () => {
    mockIsIos = false;
    mockIsAtLeastLevelTwo = true;

    await renderScreen();

    expect(screen.queryByText(LL.PriceHistoryScreen.buyAndSell())).toBeNull();
  });
});
