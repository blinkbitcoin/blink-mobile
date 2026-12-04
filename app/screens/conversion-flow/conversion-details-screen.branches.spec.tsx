/**
 * The integration suite in conversion-details-screen.spec.tsx drives the real keypad and
 * Apollo. This suite swaps the heavy children (rows, keypad, chips, currency input) for
 * stubs that expose their props, so the screen's own edge paths can be driven directly:
 * presses before the overlays are ready, presses while locked, focus before any formatted
 * values exist, wallets that drop out of the query, and the self-custodial error rows.
 */

import type { CurrencyInput } from '@app/components/currency-input';
import type { PercentageSelector } from '@app/components/percentage-selector';
import { type AmountInputScreen, ConvertInputType } from '@app/components/transfer-amount-input';
import type { WalletAmountRow, WalletToggleButton } from '@app/components/wallet-selector';
import { WalletCurrency } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ConversionDetailsScreen } from '@app/screens/conversion-flow/conversion-details-screen';
import {
  armMigrationConversion,
  resetDrainConversionArmed,
} from '@app/screens/conversion-flow/drain-conversion';
import type {
  InputField,
  InputValues,
} from '@app/screens/conversion-flow/use-convert-money-details';
import {
  DisplayCurrency,
  type MoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import type { InputRef } from '@app/types/themed-input.types';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

type RowProps = React.ComponentProps<typeof WalletAmountRow>;
type ToggleProps = React.ComponentProps<typeof WalletToggleButton>;
type CurrencyInputProps = React.ComponentProps<typeof CurrencyInput>;
type PercentProps = React.ComponentProps<typeof PercentageSelector>;
type AmountInputProps = React.ComponentProps<typeof AmountInputScreen>;

type MockLatest = {
  fromRow: RowProps;
  toRow: RowProps;
  toggle: ToggleProps;
  currencyInput: CurrencyInputProps;
  percent: PercentProps;
  /** The screen always passes these, and its formatted-values handler also takes null. */
  amountInput: Omit<AmountInputProps, 'onSetFormattedAmount' | 'onAfterRecalc' | 'focusedInput'> & {
    onSetFormattedAmount: (values: InputValues | null) => void;
    onAfterRecalc: () => void;
    focusedInput: InputField;
  };
};

// Latest props each stubbed child was rendered with; every test renders the screen first.
const mockLatest = {} as MockLatest;
const mockInputRefs: Record<string, { focus: jest.Mock; setNativeProps: jest.Mock }> = {};

// No last Transfer choice: the screen opens on its own defaults.
jest.mock('@app/store/persistent-state', () => ({
  ...jest.requireActual('@app/store/persistent-state'),
  usePersistentStateContext: () => ({
    persistentState: { schemaVersion: 24, blinkInstance: { id: 'Main' }, blinkAuthToken: '' },
    updateState: jest.fn(),
    resetState: jest.fn(),
  }),
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const mockConversionQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useConversionScreenQuery: (...args: unknown[]) => mockConversionQuery(...args),
  useRealtimePriceQuery: jest.fn(),
}));

let mockDisplayCurrency = 'USD';
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    displayCurrency: mockDisplayCurrency,
    zeroDisplayAmount: {
      amount: 0,
      currency: 'DisplayCurrency',
      currencyCode: mockDisplayCurrency,
    },
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: MoneyAmount<WalletOrDisplayCurrency> }) =>
      `${moneyAmount.currency}:${moneyAmount.amount}`,
    moneyAmountToDisplayCurrencyString: ({
      moneyAmount,
    }: {
      moneyAmount: MoneyAmount<WalletOrDisplayCurrency>;
    }) => `display:${moneyAmount.currency}:${moneyAmount.amount}`,
    getCurrencySymbol: ({ currency }: { currency: string }) => (currency === 'EUR' ? '€' : '$'),
  }),
}));

// Value of one minor unit, in sats; display currency is USD-like.
const mockSatsPerUnit: Record<string, number> = {
  BTC: 1,
  USD: 10,
  DisplayCurrency: 10,
};
jest.mock('@app/hooks/use-price-conversion', () => {
  const convertWithRounding = (
    moneyAmount: MoneyAmount<WalletOrDisplayCurrency>,
    toCurrency: string,
    roundingFn: (value: number) => number,
  ) => ({
    amount: roundingFn(
      (moneyAmount.amount * mockSatsPerUnit[moneyAmount.currency]) / mockSatsPerUnit[toCurrency],
    ),
    currency: toCurrency,
    currencyCode: toCurrency,
  });
  const converters = {
    convertMoneyAmount: (moneyAmount: MoneyAmount<WalletOrDisplayCurrency>, toCurrency: string) =>
      convertWithRounding(moneyAmount, toCurrency, Math.round),
    convertMoneyAmountWithRounding: convertWithRounding,
  };
  return { usePriceConversion: () => converters };
});

const mockUseActiveWallet = jest.fn();
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockUseActiveWallet(),
}));

const mockLimits = jest.fn();
jest.mock('@app/self-custodial/hooks', () => ({
  useNonCustodialConversionLimits: (...args: unknown[]) => mockLimits(...args),
}));

const mockDollarGuard = jest.fn();
const mockTransferGuard = jest.fn();
jest.mock('@app/hooks/use-dollar-balance-restriction-guard', () => ({
  useDollarBalanceRestrictionGuard: (...args: unknown[]) => mockDollarGuard(...args),
}));
jest.mock('@app/hooks/use-transfer-blocked-guard', () => ({
  useTransferBlockedGuard: (...args: unknown[]) => mockTransferGuard(...args),
}));

const mockConversionGuard = jest.fn();
jest.mock('@app/screens/conversion-flow/hooks/self-custodial/use-conversion-guard', () => ({
  useSelfCustodialConversionGuard: (...args: unknown[]) => mockConversionGuard(...args),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@app/components/atomic/currency-pill/use-equal-pill-width', () => ({
  useEqualPillWidth: () => ({ widthStyle: undefined, onPillLayout: () => jest.fn() }),
}));

jest.mock('@app/components/wallet-selector', () => {
  const RN = jest.requireActual('react-native');
  const { Text } = RN;
  return {
    // Only the top row gets a pill wrapper style, which tells the two rows apart.
    WalletAmountRow: (props: RowProps) => {
      const id = props.pillWrapperStyle ? 'from' : 'to';
      mockLatest[`${id}Row`] = props;
      if (!props.inputRef.current) {
        mockInputRefs[id] = { focus: jest.fn(), setNativeProps: jest.fn() };
        props.inputRef.current = mockInputRefs[id] as unknown as InputRef;
      }
      return (
        <RN.View testID={`${id}-row`}>
          <RN.TextInput
            testID={`${id}-input`}
            value={props.value}
            placeholder={props.placeholder}
            onFocus={props.onFocus}
          />
          <Text testID={`${id}-balance`}>
            {`${props.balancePrimary}|${props.balanceSecondary ?? 'none'}`}
          </Text>
          <RN.Pressable testID={`${id}-overlay`} onPress={props.onOverlayPress} />
        </RN.View>
      );
    },
    // Presses go through whatever the disabled flag says, so the screen's own guard is what
    // is under test.
    WalletToggleButton: (props: ToggleProps) => {
      mockLatest.toggle = props;
      return <RN.Pressable testID="wallet-toggle-button" onPress={props.onPress} />;
    },
  };
});

jest.mock('@app/components/currency-input', () => {
  const RN = jest.requireActual('react-native');
  return {
    CurrencyInput: (props: CurrencyInputProps) => {
      mockLatest.currencyInput = props;
      return (
        <RN.TextInput
          testID="currency-input"
          value={props.value}
          placeholder={props.placeholder}
          onFocus={props.onFocus}
          onChangeText={props.onChangeText}
        />
      );
    },
  };
});

jest.mock('@app/components/percentage-selector', () => ({
  ...jest.requireActual('@app/components/percentage-selector'),
  PercentageSelector: (props: PercentProps) => {
    mockLatest.percent = props;
    return null;
  },
}));

jest.mock('@app/components/transfer-amount-input', () => ({
  ...jest.requireActual('@app/components/transfer-amount-input'),
  AmountInputScreen: (props: AmountInputProps) => {
    mockLatest.amountInput = props as MockLatest['amountInput'];
    return null;
  },
}));

loadLocale('en');
const LL = i18nObject('en');

const btcWallet = {
  id: 'btc-wallet-id',
  balance: 1000,
  walletCurrency: WalletCurrency.Btc,
};
const usdWallet = {
  id: 'usd-wallet-id',
  balance: 500,
  walletCurrency: WalletCurrency.Usd,
};

const custodialData = (wallets: unknown[] = [btcWallet, usdWallet]) => ({
  data: { me: { id: 'user-id', defaultAccount: { id: 'account-id', wallets } } },
});

const btc = (amount: number): MoneyAmount<WalletOrDisplayCurrency> => ({
  amount,
  currency: WalletCurrency.Btc,
  currencyCode: WalletCurrency.Btc,
});

const custodialActiveWallet = {
  isSelfCustodial: false,
  isReady: true,
  accountType: AccountType.Custodial,
  wallets: [],
};

const selfCustodialWallets = [
  {
    id: 'sc-btc',
    walletCurrency: WalletCurrency.Btc,
    balance: { amount: 1000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
  },
  {
    id: 'sc-usd',
    walletCurrency: WalletCurrency.Usd,
    balance: { amount: 500, currency: WalletCurrency.Usd, currencyCode: 'USD' },
  },
];

const selfCustodialActiveWallet = {
  isSelfCustodial: true,
  isReady: true,
  accountType: AccountType.SelfCustodial,
  wallets: selfCustodialWallets,
};

const formattedValues = (overrides: Partial<InputValues> = {}): InputValues => ({
  formattedAmount: '1',
  fromInput: {
    id: ConvertInputType.FROM,
    currency: WalletCurrency.Btc,
    amount: btc(1),
    isFocused: false,
    formattedAmount: '1 SAT',
  },
  toInput: {
    id: ConvertInputType.TO,
    currency: WalletCurrency.Usd,
    amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    isFocused: false,
    formattedAmount: '$0.00',
  },
  currencyInput: {
    id: ConvertInputType.CURRENCY,
    currency: DisplayCurrency,
    amount: { amount: 0, currency: DisplayCurrency, currencyCode: 'USD' },
    isFocused: false,
    formattedAmount: '$0.00',
  },
  ...overrides,
});

const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">{children}</TypesafeI18n>
  </ThemeProvider>
);

const renderScreen = async () =>
  render(
    <Wrapper>
      <ConversionDetailsScreen />
    </Wrapper>,
  );

const nextDisabled = () => screen.getByTestId('next-button').props.accessibilityState?.disabled;

const errorText = () => screen.getByTestId('amount-field-error').props.children;

/** Walks up from a row stub to the animated row that owns its onLayout handler. */
const animatedRowOf = (testID: string): ReactTestInstance => {
  let node: ReactTestInstance | null = screen.getByTestId(testID);
  while (node && !node.props.onLayout) node = node.parent;
  if (!node) throw new Error(`no layout owner for ${testID}`);
  return node;
};

const layout = async (testID: string, height: number) =>
  fireEvent(screen.getByTestId(testID), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
  });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  for (const key of Object.keys(mockLatest) as (keyof MockLatest)[]) {
    delete (mockLatest as Partial<MockLatest>)[key];
  }
  for (const key of Object.keys(mockInputRefs)) delete mockInputRefs[key];
  mockDisplayCurrency = 'USD';
  mockConversionQuery.mockReturnValue(custodialData());
  mockUseActiveWallet.mockReturnValue(custodialActiveWallet);
  mockLimits.mockReturnValue({ limits: null, loading: false, error: null });
  mockDollarGuard.mockReturnValue({ isGated: false, isRegionPending: false });
  mockTransferGuard.mockReturnValue({ isGated: false, isRegionPending: false });
  mockConversionGuard.mockReturnValue({
    isQuoting: false,
    hasQuoteError: false,
    blockingReason: null,
  });
});

afterEach(() => {
  jest.useRealTimers();
  resetDrainConversionArmed();
});

describe('ConversionDetailsScreen region refusal', () => {
  it('renders nothing when the dollar balance guard refuses', async () => {
    mockDollarGuard.mockReturnValue({ isGated: true, isRegionPending: false });

    await renderScreen();

    expect(screen.toJSON()).toBeNull();
    expect(mockDollarGuard).toHaveBeenCalledWith({ enabled: true });
    expect(mockConversionQuery).not.toHaveBeenCalled();
  });

  it('renders nothing when the transfer guard refuses, even while the region is pending', async () => {
    mockTransferGuard.mockReturnValue({ isGated: true, isRegionPending: true });

    await renderScreen();

    expect(screen.toJSON()).toBeNull();
    expect(screen.queryByTestId('conversion-details-region-pending')).toBeNull();
  });

  it('disables both guards for a drain conversion', async () => {
    armMigrationConversion();

    await renderScreen();

    expect(mockDollarGuard).toHaveBeenCalledWith({ enabled: false });
    expect(mockTransferGuard).toHaveBeenCalledWith({ enabled: false });
  });
});

describe('ConversionDetailsScreen wallet loading', () => {
  it('renders nothing until the custodial wallets arrive, then renders the rows', async () => {
    mockConversionQuery.mockReturnValue({ data: undefined });

    const { rerender } = await renderScreen();

    expect(screen.queryByTestId('wallet-toggle-button')).toBeNull();
    expect(mockConversionQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-and-network',
      returnPartialData: true,
      skip: false,
    });

    mockConversionQuery.mockReturnValue(custodialData());
    await rerender(
      <Wrapper>
        <ConversionDetailsScreen />
      </Wrapper>,
    );

    expect(screen.getByTestId('from-input').props.placeholder).toBe('0 SAT');
    expect(screen.getByTestId('to-input').props.placeholder).toBe('$0');
  });

  it('renders nothing for a self-custodial account missing its dollar wallet', async () => {
    mockUseActiveWallet.mockReturnValue({
      ...selfCustodialActiveWallet,
      wallets: [selfCustodialWallets[0]],
    });
    mockConversionQuery.mockReturnValue({ data: undefined });

    await renderScreen();

    expect(screen.queryByTestId('wallet-toggle-button')).toBeNull();
    expect(mockConversionQuery).toHaveBeenCalledWith(expect.objectContaining({ skip: true }));
  });

  it('shows NaN balances once the wallets drop out of the query after mounting', async () => {
    const { rerender } = await renderScreen();
    expect(screen.getByTestId('from-balance').props.children).toBe('BTC:1000|display:BTC:1000');
    expect(screen.getByTestId('to-balance').props.children).toBe('USD:500|none');

    mockConversionQuery.mockReturnValue(custodialData([]));
    await rerender(
      <Wrapper>
        <ConversionDetailsScreen />
      </Wrapper>,
    );

    // Looks off: the convert state keeps the old wallets, so the rows stay up with NaN balances.
    expect(screen.getByTestId('from-balance').props.children).toBe('BTC:NaN|display:BTC:NaN');
    expect(screen.getByTestId('to-balance').props.children).toBe('USD:NaN|none');
  });
});

describe('ConversionDetailsScreen row heights', () => {
  it('gives both rows the taller measured height as their minimum', async () => {
    await renderScreen();

    expect(StyleSheet.flatten(animatedRowOf('from-row').props.style).minHeight).toBe(undefined);

    await act(async () => {
      await layout('from-row', 40);
      await layout('to-row', 60);
    });

    expect(StyleSheet.flatten(animatedRowOf('from-row').props.style).minHeight).toBe(60);
    expect(StyleSheet.flatten(animatedRowOf('to-row').props.style).minHeight).toBe(60);

    await act(async () => {
      await layout('to-row', 60);
      await layout('from-row', 80);
    });

    expect(StyleSheet.flatten(animatedRowOf('to-row').props.style).minHeight).toBe(80);
  });
});

describe('ConversionDetailsScreen initial focus', () => {
  it('focuses the from row with the caret at 0 when its formatted amount is missing', async () => {
    await renderScreen();

    const { formattedAmount: _omit, ...fromWithoutFormatted } = formattedValues().fromInput;
    await act(() => {
      mockLatest.amountInput.onSetFormattedAmount(
        formattedValues({ fromInput: fromWithoutFormatted as InputValues['fromInput'] }),
      );
    });
    await act(() => {
      jest.advanceTimersByTime(50);
    });

    expect(mockLatest.amountInput.focusedInput).toEqual(
      expect.objectContaining({ id: ConvertInputType.FROM, isFocused: true }),
    );

    await act(() => {
      jest.advanceTimersByTime(10);
    });

    expect(mockInputRefs.from.focus).toHaveBeenCalledTimes(1);
    expect(mockInputRefs.from.setNativeProps).toHaveBeenCalledWith({
      selection: { start: 0, end: 0 },
    });
  });

  it('focuses the display currency input when the display currency is not USD', async () => {
    mockDisplayCurrency = 'EUR';
    await renderScreen();

    await act(() => {
      jest.advanceTimersByTime(60);
    });

    expect(mockLatest.amountInput.focusedInput).toEqual(
      expect.objectContaining({ id: ConvertInputType.CURRENCY, isFocused: true }),
    );
    expect(mockLatest.currencyInput.isFocused).toBe(true);
    expect(mockInputRefs.from.focus).not.toHaveBeenCalled();
  });
});

describe('ConversionDetailsScreen formatted values', () => {
  it('ignores a null snapshot and shows the next real one', async () => {
    await renderScreen();

    await act(() => {
      mockLatest.amountInput.onSetFormattedAmount(null);
    });
    expect(screen.getByTestId('from-input').props.value).toBe('');

    await act(() => {
      mockLatest.amountInput.onSetFormattedAmount(formattedValues());
    });
    expect(screen.getByTestId('from-input').props.value).toBe('1 SAT');
    expect(screen.getByTestId('to-input').props.value).toBe('$0.00');
  });
});

describe('ConversionDetailsScreen wallet toggle', () => {
  it('swaps wallets and focuses the from row when toggled before anything is focused', async () => {
    await renderScreen();

    await act(async () => {
      await fireEvent.press(screen.getByTestId('wallet-toggle-button'));
    });

    expect(screen.getByTestId('from-input').props.placeholder).toBe('$0');
    expect(screen.getByTestId('to-input').props.placeholder).toBe('0 SAT');
    expect(mockLatest.amountInput.focusedInput).toEqual(
      expect.objectContaining({
        id: ConvertInputType.FROM,
        isFocused: true,
        currency: WalletCurrency.Usd,
      }),
    );
    expect(mockInputRefs.from.focus).toHaveBeenCalledTimes(1);
  });

  it('ignores toggles and chip presses while a percentage is applying', async () => {
    await renderScreen();

    await act(() => {
      mockLatest.percent.onSelect(25);
    });

    expect(mockLatest.amountInput.initialAmount).toEqual(btc(250));
    expect(mockLatest.percent.loadingPercent).toBe(25);
    expect(mockLatest.toggle.disabled).toBe(true);

    await act(async () => {
      await fireEvent.press(screen.getByTestId('wallet-toggle-button'));
      mockLatest.percent.onSelect(50);
    });

    expect(screen.getByTestId('from-input').props.placeholder).toBe('0 SAT');
    expect(mockLatest.amountInput.initialAmount).toEqual(btc(250));
    expect(mockLatest.percent.selectedPercent).toBe(25);

    await act(() => {
      mockLatest.amountInput.onAfterRecalc();
    });

    expect(mockLatest.percent.loadingPercent).toBeNull();
    expect(mockLatest.toggle.disabled).toBe(false);
  });
});

describe('ConversionDetailsScreen row overlays', () => {
  it('only focuses a row once the overlays are ready and the screen is unlocked', async () => {
    mockDisplayCurrency = 'EUR';
    await renderScreen();

    await act(async () => {
      await fireEvent.press(screen.getByTestId('from-overlay'));
      await fireEvent.press(screen.getByTestId('to-overlay'));
    });
    expect(mockInputRefs.from.focus).not.toHaveBeenCalled();
    expect(mockInputRefs.to.focus).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(50);
    });

    await act(async () => {
      await fireEvent.press(screen.getByTestId('to-overlay'));
    });
    expect(mockInputRefs.to.focus).toHaveBeenCalledTimes(1);
    expect(mockLatest.amountInput.focusedInput.id).toBe(ConvertInputType.TO);

    await act(async () => {
      await fireEvent.press(screen.getByTestId('from-overlay'));
    });
    expect(mockInputRefs.from.focus).toHaveBeenCalledTimes(1);
    expect(mockLatest.amountInput.focusedInput.id).toBe(ConvertInputType.FROM);

    await act(() => {
      mockLatest.percent.onSelect(100);
    });
    await act(async () => {
      await fireEvent.press(screen.getByTestId('from-overlay'));
      await fireEvent.press(screen.getByTestId('to-overlay'));
    });

    expect(mockInputRefs.from.focus).toHaveBeenCalledTimes(1);
    expect(mockInputRefs.to.focus).toHaveBeenCalledTimes(1);
  });
});

describe('ConversionDetailsScreen input focus', () => {
  it('falls back to the raw input values when focused before anything is formatted', async () => {
    mockDisplayCurrency = 'EUR';
    await renderScreen();

    await fireEvent(screen.getByTestId('from-input'), 'focus');
    expect(mockLatest.amountInput.focusedInput).toEqual(
      expect.objectContaining({
        id: ConvertInputType.FROM,
        formattedAmount: '',
        currency: WalletCurrency.Btc,
        amount: { amount: 0, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      }),
    );

    await fireEvent(screen.getByTestId('to-input'), 'focus');
    expect(mockLatest.amountInput.focusedInput).toEqual(
      expect.objectContaining({
        id: ConvertInputType.TO,
        formattedAmount: '',
        currency: WalletCurrency.Usd,
        amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      }),
    );

    await fireEvent(screen.getByTestId('currency-input'), 'focus');
    expect(mockLatest.amountInput.focusedInput).toEqual(
      expect.objectContaining({
        id: ConvertInputType.CURRENCY,
        formattedAmount: '',
        currency: DisplayCurrency,
        amount: { amount: 0, currency: DisplayCurrency, currencyCode: 'EUR' },
      }),
    );
    expect(screen.getByTestId('currency-input').props.placeholder).toBe('€0');
  });

  it('uses the formatted values when focused after they arrive', async () => {
    mockDisplayCurrency = 'EUR';
    await renderScreen();

    await act(() => {
      mockLatest.amountInput.onSetFormattedAmount(formattedValues());
    });
    await fireEvent(screen.getByTestId('to-input'), 'focus');

    expect(mockLatest.amountInput.focusedInput.formattedAmount).toBe('$0.00');
  });

  it('ignores text typed straight into the currency input', async () => {
    mockDisplayCurrency = 'EUR';
    await renderScreen();
    const before = mockLatest.amountInput.focusedInput;

    await fireEvent.changeText(screen.getByTestId('currency-input'), '42');

    expect(mockLatest.currencyInput.onChangeText('42')).toBeUndefined();
    expect(mockLatest.amountInput.focusedInput).toBe(before);
  });
});

describe('ConversionDetailsScreen self-custodial errors', () => {
  const enterSats = async (sats: number) =>
    act(() => {
      mockLatest.amountInput.onAmountChange(btc(sats));
    });

  it('flags an amount below the self-custodial minimum', async () => {
    mockUseActiveWallet.mockReturnValue(selfCustodialActiveWallet);
    mockLimits.mockReturnValue({
      limits: { minFromAmount: 500, minToAmount: null },
      loading: false,
      error: null,
    });

    await renderScreen();
    await enterSats(100);

    expect(mockLimits).toHaveBeenLastCalledWith('btc_to_usd');
    expect(errorText()).toBe(LL.StableBalance.minimumConversion({ amount: 'BTC:500' }));
    expect(nextDisabled()).toBe(true);

    await enterSats(600);

    expect(errorText()).toBe(' ');
    expect(nextDisabled()).toBe(false);
  });

  it('flags an amount the conversion guard blocks as dust', async () => {
    mockUseActiveWallet.mockReturnValue(selfCustodialActiveWallet);
    mockConversionGuard.mockReturnValue({
      isQuoting: false,
      hasQuoteError: false,
      blockingReason: 'dust',
    });

    await renderScreen();
    await enterSats(600);

    expect(errorText()).toBe(LL.ConversionDetailsScreen.dustError());
    expect(nextDisabled()).toBe(true);
  });

  it('keeps Next disabled while the self-custodial wallet is still booting', async () => {
    mockUseActiveWallet.mockReturnValue({ ...selfCustodialActiveWallet, isReady: false });

    await renderScreen();
    await enterSats(600);

    expect(errorText()).toBe(' ');
    expect(nextDisabled()).toBe(true);
  });

  it('navigates with the self-custodial amount once booted', async () => {
    mockUseActiveWallet.mockReturnValue(selfCustodialActiveWallet);

    await renderScreen();
    await enterSats(600);
    await fireEvent.press(screen.getByTestId('next-button'));

    expect(mockNavigate).toHaveBeenCalledWith('conversionConfirmation', {
      fromWalletCurrency: WalletCurrency.Btc,
      moneyAmount: btc(600),
      drainConversion: null,
    });
  });
});
