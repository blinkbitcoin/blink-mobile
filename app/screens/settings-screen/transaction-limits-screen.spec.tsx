import { AccountLevel, LevelContextProvider } from '@app/graphql/level-context';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { TransactionLimitsScreen } from '@app/screens/settings-screen/transaction-limits-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

const mockNavigate = jest.fn();
const mockUseFocusEffect = jest.fn();
const mockAccountLimitsQuery = jest.fn();
const mockRefetch = jest.fn();
const mockIsAuthed = jest.fn();
const mockConvertMoneyAmount = jest.fn();
const mockPriceConversion = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
  useAccountLimitsQuery: (options: unknown) => mockAccountLimitsQuery(options),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed(),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { galoyInstance: { name: 'Blink' } } }),
  usePriceConversion: () => mockPriceConversion(),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number; currency: string } }) =>
      `${moneyAmount.currency}:${moneyAmount.amount}`,
  }),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (callback: () => void) => mockUseFocusEffect(callback),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Screen: ({ children, preset }: { children: React.ReactNode; preset?: string }) =>
      ReactActual.createElement(View, { testID: `screen-${preset ?? 'default'}` }, children),
  };
});

/** Exposes the modal's props so visibility and callbacks can be driven directly. */
jest.mock('@app/components/upgrade-account-modal', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text, View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    TrialAccountLimitsModal: ({
      isVisible,
      closeModal,
      beforeSubmit,
    }: {
      isVisible: boolean;
      closeModal: () => void;
      beforeSubmit: () => void;
    }) =>
      ReactActual.createElement(
        View,
        null,
        ReactActual.createElement(Text, null, `modal-visible:${isVisible}`),
        ReactActual.createElement(Pressable, {
          testID: 'modal-close',
          onPress: closeModal,
        }),
        ReactActual.createElement(Pressable, {
          testID: 'modal-before-submit',
          onPress: beforeSubmit,
        }),
      ),
  };
});

loadLocale('en');
const LL = i18nObject('en');

const DAY = 24 * 60 * 60;
const WEEK = 7 * DAY;

type Limit = {
  totalLimit: number;
  remainingLimit?: number | null;
  interval?: number | null;
};

const limitsData = ({
  withdrawal = [],
  internalSend = [],
  convert = [],
}: {
  withdrawal?: Limit[];
  internalSend?: Limit[];
  convert?: Limit[];
}) => ({
  me: {
    id: 'me',
    defaultAccount: { id: 'acc', limits: { withdrawal, internalSend, convert } },
  },
});

const setQuery = (result: { data?: unknown; loading?: boolean; error?: unknown }) =>
  mockAccountLimitsQuery.mockReturnValue({
    data: undefined,
    loading: false,
    error: undefined,
    refetch: mockRefetch,
    ...result,
  });

const levelValue = (currentLevel: AccountLevel) => ({
  isAtLeastLevelZero: false,
  isAtLeastLevelOne: false,
  isAtLeastLevelTwo: false,
  isAtLeastLevelThree: false,
  currentLevel,
});

const renderScreen = async (currentLevel: AccountLevel = AccountLevel.Two) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <LevelContextProvider value={levelValue(currentLevel)}>
          <TransactionLimitsScreen />
        </LevelContextProvider>
      </TypesafeI18n>
    </ThemeProvider>,
  );

const runFocusEffect = async () => {
  const callbacks = mockUseFocusEffect.mock.calls.map(([callback]) => callback);
  await act(() => {
    callbacks[callbacks.length - 1]();
  });
};

describe('TransactionLimitsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthed.mockReturnValue(true);
    mockConvertMoneyAmount.mockImplementation(
      (moneyAmount: { amount: number }, toCurrency: string) => ({
        amount: moneyAmount.amount * 2,
        currency: toCurrency,
        currencyCode: 'EUR',
      }),
    );
    mockPriceConversion.mockReturnValue({ convertMoneyAmount: mockConvertMoneyAmount });
    setQuery({ data: limitsData({}) });
  });

  describe('query', () => {
    it('fetches limits without the cache when authed', async () => {
      await renderScreen();

      expect(mockAccountLimitsQuery).toHaveBeenCalledWith({
        fetchPolicy: 'no-cache',
        skip: false,
      });
    });

    it('skips the query when not authed', async () => {
      mockIsAuthed.mockReturnValue(false);

      await renderScreen();

      expect(mockAccountLimitsQuery).toHaveBeenCalledWith({
        fetchPolicy: 'no-cache',
        skip: true,
      });
    });
  });

  describe('error state', () => {
    it('shows the error message and a reload button that refetches', async () => {
      setQuery({ error: new Error('boom') });

      const { getByText, queryByText } = await renderScreen();

      expect(getByText(LL.TransactionLimitsScreen.error())).toBeTruthy();
      expect(queryByText(LL.TransactionLimitsScreen.receive())).toBeNull();

      await fireEvent.press(getByText('reload'));

      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });

    it('disables the reload button while a refetch is loading', async () => {
      setQuery({ error: new Error('boom'), loading: true });

      const { getByRole } = await renderScreen();

      expect(getByRole('button', { name: 'reload' })).toBeDisabled();
    });

    it('enables the reload button when not loading', async () => {
      setQuery({ error: new Error('boom') });

      const { getByRole } = await renderScreen();

      expect(getByRole('button', { name: 'reload' })).toBeEnabled();
    });
  });

  it('shows only a spinner while loading', async () => {
    setQuery({ loading: true });

    const view = await renderScreen();
    const { queryByText, getByTestId } = view;

    expect(view.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
    expect(getByTestId('screen-default')).toBeTruthy();
    expect(queryByText(LL.TransactionLimitsScreen.receive())).toBeNull();
  });

  describe('limits', () => {
    it('renders the section headings in a scrolling screen', async () => {
      const { getByText, getByTestId } = await renderScreen();

      expect(getByTestId('screen-scroll')).toBeTruthy();
      expect(getByText(LL.TransactionLimitsScreen.receive())).toBeTruthy();
      expect(getByText(LL.TransactionLimitsScreen.unlimited())).toBeTruthy();
      expect(getByText(LL.TransactionLimitsScreen.withdraw())).toBeTruthy();
      expect(
        getByText(LL.TransactionLimitsScreen.internalSend({ bankName: 'Blink' })),
      ).toBeTruthy();
      expect(getByText(LL.TransactionLimitsScreen.stablesatTransfers())).toBeTruthy();
    });

    it('renders the headings without rows when there is no data', async () => {
      setQuery({ data: undefined });

      const { getByText, queryByText } = await renderScreen();

      expect(getByText(LL.TransactionLimitsScreen.withdraw())).toBeTruthy();
      expect(queryByText(/DisplayCurrency:/)).toBeNull();
    });

    it('renders rows without limits when the account has none', async () => {
      setQuery({
        data: { me: { id: 'me', defaultAccount: { id: 'acc', limits: null } } },
      });

      const { queryByText } = await renderScreen();

      expect(queryByText(/DisplayCurrency:/)).toBeNull();
    });

    it('converts each limit to the display currency and labels the period', async () => {
      setQuery({
        data: limitsData({
          withdrawal: [{ totalLimit: 100, remainingLimit: 40, interval: DAY }],
          internalSend: [{ totalLimit: 300, remainingLimit: 0, interval: WEEK }],
          convert: [{ totalLimit: 500, remainingLimit: 250, interval: DAY }],
        }),
      });

      const { getByText } = await renderScreen();

      expect(getByText('DisplayCurrency:200 per day')).toBeTruthy();
      expect(getByText('DisplayCurrency:80 remaining')).toBeTruthy();
      expect(getByText('DisplayCurrency:600 per week')).toBeTruthy();
      expect(getByText('DisplayCurrency:0 remaining')).toBeTruthy();
      expect(getByText('DisplayCurrency:1000 per day')).toBeTruthy();
      expect(getByText('DisplayCurrency:500 remaining')).toBeTruthy();
      expect(mockConvertMoneyAmount).toHaveBeenCalledWith(
        { amount: 100, currency: 'USD', currencyCode: 'USD' },
        'DisplayCurrency',
      );
    });

    it('renders one row per withdrawal limit', async () => {
      setQuery({
        data: limitsData({
          withdrawal: [
            { totalLimit: 1, remainingLimit: 1, interval: DAY },
            { totalLimit: 2, remainingLimit: 2, interval: WEEK },
          ],
        }),
      });

      const { getAllByText } = await renderScreen();

      expect(getAllByText(/remaining$/)).toHaveLength(2);
    });

    it('leaves the remaining text empty when there is no remaining limit', async () => {
      setQuery({
        data: limitsData({
          withdrawal: [{ totalLimit: 100, remainingLimit: null, interval: DAY }],
        }),
      });

      const { getByText, queryByText } = await renderScreen();

      expect(getByText('DisplayCurrency:200 per day')).toBeTruthy();
      expect(queryByText(/remaining/)).toBeNull();
      expect(mockConvertMoneyAmount).toHaveBeenCalledTimes(1);
    });

    // Looks off: an interval that is neither a day nor a week prints "null".
    it('prints null for a period that is neither daily nor weekly', async () => {
      setQuery({
        data: limitsData({
          withdrawal: [{ totalLimit: 100, remainingLimit: 10, interval: 3600 }],
        }),
      });

      const { getByText } = await renderScreen();

      expect(getByText('DisplayCurrency:200 null')).toBeTruthy();
    });

    // Looks off: a missing interval prints the raw falsy value after the amount.
    it('prints the raw value when the interval is missing', async () => {
      setQuery({
        data: limitsData({
          withdrawal: [{ totalLimit: 100, remainingLimit: 10, interval: null }],
          internalSend: [{ totalLimit: 50, remainingLimit: 10, interval: 0 }],
        }),
      });

      const { getByText } = await renderScreen();

      expect(getByText('DisplayCurrency:200 null')).toBeTruthy();
      expect(getByText('DisplayCurrency:100 0')).toBeTruthy();
    });

    it('renders no limit rows when price conversion is unavailable', async () => {
      mockPriceConversion.mockReturnValue({ convertMoneyAmount: undefined });
      setQuery({
        data: limitsData({
          withdrawal: [{ totalLimit: 100, remainingLimit: 10, interval: DAY }],
        }),
      });

      const { getByText, queryByText } = await renderScreen();

      expect(getByText(LL.TransactionLimitsScreen.withdraw())).toBeTruthy();
      expect(queryByText(/DisplayCurrency:/)).toBeNull();
    });
  });

  describe('increase limits', () => {
    it('is hidden above level one', async () => {
      const { queryByText } = await renderScreen(AccountLevel.Two);

      expect(queryByText(LL.TransactionLimitsScreen.increaseLimits())).toBeNull();
    });

    it('opens the upgrade modal at level zero', async () => {
      const { getByText } = await renderScreen(AccountLevel.Zero);
      expect(getByText('modal-visible:false')).toBeTruthy();

      await fireEvent.press(getByText(LL.TransactionLimitsScreen.increaseLimits()));

      expect(getByText('modal-visible:true')).toBeTruthy();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('closes the upgrade modal through its close callback', async () => {
      const { getByText, getByTestId } = await renderScreen(AccountLevel.Zero);
      await fireEvent.press(getByText(LL.TransactionLimitsScreen.increaseLimits()));

      await fireEvent.press(getByTestId('modal-close'));

      expect(getByText('modal-visible:false')).toBeTruthy();
    });

    it('navigates to full onboarding at level one', async () => {
      const { getByText } = await renderScreen(AccountLevel.One);

      await fireEvent.press(getByText(LL.TransactionLimitsScreen.increaseLimits()));

      expect(mockNavigate).toHaveBeenCalledWith('fullOnboardingFlow');
      expect(getByText('modal-visible:false')).toBeTruthy();
    });
  });

  describe('returning to the screen', () => {
    it('does not open the modal on focus by default', async () => {
      const { getByText } = await renderScreen(AccountLevel.Zero);

      await runFocusEffect();

      expect(getByText('modal-visible:false')).toBeTruthy();
    });

    it('reopens the modal once on the next focus after the modal submits', async () => {
      const { getByText, getByTestId } = await renderScreen(AccountLevel.Zero);
      await fireEvent.press(getByText(LL.TransactionLimitsScreen.increaseLimits()));
      await fireEvent.press(getByTestId('modal-before-submit'));
      await fireEvent.press(getByTestId('modal-close'));
      expect(getByText('modal-visible:false')).toBeTruthy();

      await runFocusEffect();
      expect(getByText('modal-visible:true')).toBeTruthy();

      await fireEvent.press(getByTestId('modal-close'));
      await runFocusEffect();
      expect(getByText('modal-visible:false')).toBeTruthy();
    });
  });
});
