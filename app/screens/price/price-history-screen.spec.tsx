import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { PriceHistoryScreen } from '@app/screens/price/price-history-screen';
import { it } from '@jest/globals';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';

type MockQueryResult = {
  data?: { me?: { id: string; defaultAccount?: { id: string } | null } | null };
};

let mockIsIos = false;
let mockIsAtLeastLevelTwo = false;
let mockBuyAndSellEnabled = false;
let mockQueryResult: MockQueryResult = {};
const mockUsePriceHistoryScreenQuery = jest.fn((_options?: { skip?: boolean }) => mockQueryResult);
const mockNavigate = jest.fn();

jest.mock('@app/utils/helper', () => ({
  ...jest.requireActual('@app/utils/helper'),
  get isIos() {
    return mockIsIos;
  },
}));

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useRemoteConfig: () => ({ buyAndSellEnabled: mockBuyAndSellEnabled }),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  usePriceHistoryScreenQuery: (options?: { skip?: boolean }) =>
    mockUsePriceHistoryScreenQuery(options),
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
  useNavigation: () => ({ navigate: mockNavigate }),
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

const rows = [
  { platform: 'iOS', isIos: true, isAtLeastLevelTwo: false, shownWhenEnabled: false },
  { platform: 'iOS', isIos: true, isAtLeastLevelTwo: true, shownWhenEnabled: true },
  { platform: 'Android', isIos: false, isAtLeastLevelTwo: false, shownWhenEnabled: true },
  { platform: 'Android', isIos: false, isAtLeastLevelTwo: true, shownWhenEnabled: true },
];

describe('PriceHistoryScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsIos = false;
    mockIsAtLeastLevelTwo = false;
    mockBuyAndSellEnabled = false;
    mockQueryResult = {};
  });

  it('always renders the price history chart', async () => {
    mockIsIos = true;

    await renderScreen();

    expect(screen.getByText('price-history-chart')).toBeTruthy();
  });

  describe('while buyAndSellEnabled is off', () => {
    it.each(rows)(
      'hides the button on $platform (level two: $isAtLeastLevelTwo)',
      async ({ isIos, isAtLeastLevelTwo }) => {
        mockIsIos = isIos;
        mockIsAtLeastLevelTwo = isAtLeastLevelTwo;

        await renderScreen();

        expect(screen.getByText('price-history-chart')).toBeTruthy();
        expect(screen.queryByText(LL.PriceHistoryScreen.buyAndSell())).toBeNull();
      },
    );

    it('skips the account query', async () => {
      mockIsAtLeastLevelTwo = true;

      await renderScreen();

      expect(mockUsePriceHistoryScreenQuery).toHaveBeenCalledWith({ skip: true });
    });
  });

  describe('while buyAndSellEnabled is on', () => {
    beforeEach(() => {
      mockBuyAndSellEnabled = true;
    });

    it.each(rows)(
      'shows the button on $platform (level two: $isAtLeastLevelTwo): $shownWhenEnabled',
      async ({ isIos, isAtLeastLevelTwo, shownWhenEnabled }) => {
        mockIsIos = isIos;
        mockIsAtLeastLevelTwo = isAtLeastLevelTwo;

        await renderScreen();

        expect(screen.queryByText(LL.PriceHistoryScreen.buyAndSell()) !== null).toBe(
          shownWhenEnabled,
        );
        expect(mockUsePriceHistoryScreenQuery).toHaveBeenCalledWith({
          skip: !shownWhenEnabled,
        });
      },
    );

    it('opens the fiat web view with the account id appended', async () => {
      mockQueryResult = {
        data: { me: { id: 'user-1', defaultAccount: { id: 'account 42' } } },
      };

      await renderScreen();
      await fireEvent.press(screen.getByText(LL.PriceHistoryScreen.buyAndSell()));

      expect(mockNavigate).toHaveBeenCalledWith('webView', {
        url: 'https://fiat.test?accountId=account%2042',
        initialTitle: LL.PriceHistoryScreen.buyAndSell(),
      });
    });

    it('does not open the web view before the account id loads', async () => {
      mockQueryResult = { data: { me: null } };

      await renderScreen();
      await fireEvent.press(screen.getByText(LL.PriceHistoryScreen.buyAndSell()));

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });
});
