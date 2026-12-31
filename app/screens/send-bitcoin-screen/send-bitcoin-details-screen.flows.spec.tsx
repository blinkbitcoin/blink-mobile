import theme from '@app/rne-theme/theme';
import SendBitcoinDetailsScreen from '@app/screens/send-bitcoin-screen/send-bitcoin-details-screen';
import { fetchLnurlPayJson } from '@app/utils/lnurl-fetch';
import { ThemeProvider } from '@rn-vui/themed';
import { act, render, screen } from '@testing-library/react-native';
import type React from 'react';

/** A captured prop, read back loosely: compared, read field by field, or called. */
type CapturedValue = ((...args: unknown[]) => unknown) & { readonly [key: string]: CapturedValue };
type CapturedProps = Record<string, CapturedValue>;
const mockCaptured: Record<string, CapturedProps> = {};
/** Stores the props a stand-in rendered with under its name, for the assertions to read. */
const mockCapture = (name: string, props: unknown) => {
  mockCaptured[name] = props as CapturedProps;
};

const mockSendWallets = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/use-send-wallets', () => ({
  useSendWallets: () => mockSendWallets(),
}));

type Amount = { amount: number; currency: string; currencyCode: string };

/** Converts by relabelling: the amount is kept, so every converted value is predictable. */
const CONVERT = (amount: Amount, toCurrency: string): Amount => ({
  amount: amount.amount,
  currency: toCurrency,
  currencyCode: toCurrency === 'DisplayCurrency' ? 'DISPLAY' : toCurrency,
});
const OTHER_CONVERT = (amount: Amount, toCurrency: string): Amount => CONVERT(amount, toCurrency);

let mockPriceConversion: { convertMoneyAmount: unknown; displayCurrency?: string } = {
  convertMoneyAmount: CONVERT,
  displayCurrency: 'DISPLAY',
};
jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => mockPriceConversion,
}));

const ZERO_DISPLAY = { amount: 0, currency: 'DisplayCurrency', currencyCode: 'DISPLAY' };
const DISPLAY_CURRENCY = {
  formatMoneyAmount: ({
    moneyAmount,
    isApproximate,
  }: {
    moneyAmount: Amount;
    isApproximate?: boolean;
  }) => `${isApproximate ? '~' : ''}${moneyAmount.currencyCode}:${moneyAmount.amount}`,
  /** The hook's own rule: nothing when the wallet is in the display currency, the wallet
   *  amount under a display-currency primary, the display amount otherwise. */
  getSecondaryAmountIfCurrencyIsDifferent: ({
    primaryAmount,
    walletAmount,
    displayAmount,
  }: {
    primaryAmount: Amount;
    walletAmount: Amount;
    displayAmount: Amount;
  }) => {
    if (walletAmount.currency === displayAmount.currencyCode) return undefined;
    return primaryAmount.currency === 'DisplayCurrency' ? walletAmount : displayAmount;
  },
  zeroDisplayAmount: ZERO_DISPLAY,
};
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => DISPLAY_CURRENCY,
}));

const LN_ADDRESS_HOSTNAME = 'blink.test';
const APP_CONFIG = {
  appConfig: { blinkInstance: { lnAddressHostname: LN_ADDRESS_HOSTNAME } },
};
jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => APP_CONFIG,
}));

const mockInitialFocus = jest.fn();
jest.mock('@app/hooks/use-initial-accessibility-focus', () => ({
  useInitialAccessibilityFocus: (target: unknown) => mockInitialFocus(target),
}));

let mockKeyboardVisible = false;
jest.mock('@app/hooks/use-keyboard-visible', () => ({
  useKeyboardVisible: () => mockKeyboardVisible,
}));

const LEVEL = { currentLevel: 'ONE' };
jest.mock('@app/graphql/level-context', () => ({
  ...jest.requireActual('@app/graphql/level-context'),
  useLevel: () => LEVEL,
}));

let mockIsAuthed = true;
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

const mockWithdrawalLimitsQuery = jest.fn();
const mockInternalLimitsQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSendBitcoinWithdrawalLimitsQuery: (options: unknown) => mockWithdrawalLimitsQuery(options),
  useSendBitcoinInternalLimitsQuery: (options: unknown) => mockInternalLimitsQuery(options),
}));

let mockFeeTier: Record<string, unknown> = {};
const mockUseOnchainFeeTierOptions = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/use-onchain-fee-tier-options', () => ({
  useOnchainFeeTierOptions: (args: unknown) => {
    mockUseOnchainFeeTierOptions(args);
    return mockFeeTier;
  },
}));

const mockShouldWarn = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/high-fee-alert', () => ({
  shouldWarnAboutHighFee: (args: unknown) => mockShouldWarn(args),
}));

const mockIsValidAmount = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/payment-details', () => ({
  ...jest.requireActual('@app/screens/send-bitcoin-screen/payment-details'),
  isValidAmount: (args: unknown) => mockIsValidAmount(args),
}));

const mockNavigate = jest.fn();
const NAVIGATION = { navigate: mockNavigate, setOptions: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => NAVIGATION,
}));

const mockCopyToClipboard = jest.fn();
jest.mock('@app/hooks/use-clipboard', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: { blinkInstance: { id: 'Main' } },
    updateState: jest.fn(),
  }),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

const mockRequestInvoiceWithServiceParams = jest.fn();
jest.mock('lnurl-pay', () => ({
  ...jest.requireActual('lnurl-pay'),
  requestInvoiceWithServiceParams: (...args: unknown[]) =>
    mockRequestInvoiceWithServiceParams(...args),
}));

const mockDecodeInvoiceString = jest.fn();
jest.mock('@blinkbitcoin/blink-client', () => ({
  ...jest.requireActual('@blinkbitcoin/blink-client'),
  decodeInvoiceString: (...args: unknown[]) => mockDecodeInvoiceString(...args),
}));

/** The keypad's state lives in useNumberPad; a stand-in hands back this pad, which the tests
 *  set per case, and records the args the screen gave it (onAmountChange among them). */
type AmountPad = {
  padCurrency: string;
  padAmount: Amount;
  typedAmountText: string;
  hasTyped: boolean;
  disabledKeys: Set<string>;
  onKeyPress: jest.Mock;
  showAmount: jest.Mock;
  toggleCurrency: jest.Mock;
};
const makeAmountPad = (): AmountPad => ({
  padCurrency: 'DisplayCurrency',
  padAmount: { amount: 7, currency: 'DisplayCurrency', currencyCode: 'DISPLAY' },
  typedAmountText: '',
  hasTyped: false,
  disabledKeys: new Set(),
  onKeyPress: jest.fn(),
  showAmount: jest.fn(),
  toggleCurrency: jest.fn(),
});
let mockAmountPad = makeAmountPad();
const mockUseNumberPad = jest.fn();
jest.mock('@app/components/amount-input-screen/use-number-pad', () => ({
  useNumberPad: (args: unknown) => {
    mockUseNumberPad(args);
    return mockAmountPad;
  },
}));

/** The args of the screen's latest useNumberPad call. */
const numberPadArgs = () => mockUseNumberPad.mock.lastCall?.[0] as CapturedProps;

jest.mock('@app/components/currency-keyboard', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    CurrencyKeyboard: (props: unknown) => {
      mockCapture('keyboard', props);
      return ReactActual.createElement(Text, null, 'keypad');
    },
  };
});

jest.mock('@app/screens/send-bitcoin-screen/send-hero', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    SendHero: (props: { caption: string }) => {
      mockCapture('hero', props);
      return ReactActual.createElement(Text, null, `hero:${props.caption}`);
    },
  };
});

jest.mock('@app/screens/send-bitcoin-screen/amount-entry/send-wallet-summary', () => ({
  SendWalletSummary: (props: unknown) => {
    mockCapture('walletSummary', props);
    return null;
  },
}));

jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    Screen: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(View, { testID: 'screen' }, children),
  };
});

jest.mock('@app/components/note-input', () => ({
  NoteInput: (props: unknown) => {
    mockCapture('noteInput', props);
    return null;
  },
}));

jest.mock('@app/components/atomic/blink-primary-button', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    BlinkPrimaryButton: (props: { title: string }) => {
      mockCapture('nextButton', props);
      return ReactActual.createElement(Text, null, props.title);
    },
  };
});

jest.mock('@app/screens/send-bitcoin-screen/high-fee-sheet', () => ({
  HighFeeSheet: (props: unknown) => {
    mockCapture('confirmFees', props);
    return null;
  },
}));

jest.mock('@app/screens/send-bitcoin-screen/amount-entry/amount-entry-error-sheet', () => ({
  AmountEntryErrorSheet: (props: unknown) => {
    mockCapture('errorSheet', props);
    return null;
  },
}));

jest.mock('@app/screens/send-bitcoin-screen/send-bitcoin-details-extra-info', () => ({
  SendBitcoinDetailsExtraInfo: (props: unknown) => {
    mockCapture('extraInfo', props);
    return null;
  },
}));

jest.mock('@app/screens/send-bitcoin-screen/fee-tier-selector', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    FeeTierSelector: (props: { title: string }) => {
      mockCapture('feeTierSelector', props);
      return ReactActual.createElement(Text, null, `fee-tier:${props.title}`);
    },
  };
});

/** Every translation renders as its own key path, so assertions name the copy they expect.
 *  Proxies are cached per path so an introspecting caller cannot allocate forever. */
const llCache = new Map<string, unknown>();
const makeLL = (path: string): unknown => {
  const cached = llCache.get(path);
  if (cached) return cached;
  const proxy = new Proxy(() => path, {
    get: (_target, key) =>
      typeof key === 'string' && key !== 'then' ? makeLL(path ? `${path}.${key}` : key) : undefined,
  });
  llCache.set(path, proxy);
  return proxy;
};
const I18N = { LL: makeLL('') };
jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => I18N,
}));

const BTC_WALLET = { id: 'btc-1', walletCurrency: 'BTC', balance: 100000 };
const USD_WALLET = { id: 'usd-1', walletCurrency: 'USD', balance: 5000 };

const WALLETS = {
  wallets: [BTC_WALLET, USD_WALLET],
  defaultWallet: BTC_WALLET,
  btcWallet: BTC_WALLET,
  usdWallet: USD_WALLET,
  network: 'mainnet',
  isSelfCustodial: false,
  loading: false,
};

const mockSetAmount = jest.fn();
const mockSetConvert = jest.fn();
const mockSetWallet = jest.fn();
const mockSetMemo = jest.fn();
const mockSetSuccessAction = jest.fn();
const mockSetInvoice = jest.fn();

type DetailFields = {
  paymentType: string;
  destination: string;
  sendingWalletDescriptor: { id: string; currency: string };
  unitOfAccountAmount: Amount;
  settlementAmount?: Amount;
  canSetAmount: boolean;
  isSendingMax: boolean;
  canSetMemo: boolean;
  memo?: string;
  comment?: string;
  lnurlParams?: Record<string, unknown>;
  sendPaymentMutation?: jest.Mock;
  successAction?: unknown;
  withoutSetAmount?: boolean;
  withoutSetMemo?: boolean;
  invoiceHasMutation?: boolean;
};

const makeDetail = (fields: DetailFields): Record<string, unknown> => ({
  ...fields,
  convertMoneyAmount: CONVERT,
  setConvertMoneyAmount: (convert: unknown) => {
    mockSetConvert(convert);
    return makeDetail(fields);
  },
  setAmount: fields.withoutSetAmount
    ? undefined
    : (amount: Amount, sendMax?: boolean) => {
        mockSetAmount(amount, sendMax);
        return makeDetail({
          ...fields,
          unitOfAccountAmount: amount,
          isSendingMax: Boolean(sendMax),
        });
      },
  setSendingWalletDescriptor: (descriptor: { id: string; currency: string }) => {
    mockSetWallet(descriptor);
    return makeDetail({ ...fields, sendingWalletDescriptor: descriptor });
  },
  setMemo: fields.withoutSetMemo
    ? undefined
    : (memo: string) => {
        mockSetMemo(memo);
        return makeDetail({ ...fields, memo, comment: memo });
      },
  setSuccessAction: (successAction: unknown) => {
    mockSetSuccessAction(successAction);
    return makeDetail({ ...fields, successAction });
  },
  setInvoice: (params: unknown) => {
    mockSetInvoice(params);
    return makeDetail({
      ...fields,
      paymentType: 'lightning',
      sendPaymentMutation: fields.invoiceHasMutation === false ? undefined : jest.fn(),
    });
  },
});

const baseFields = (overrides: Partial<DetailFields> = {}): DetailFields => ({
  paymentType: 'intraledger',
  destination: 'alice',
  sendingWalletDescriptor: { id: BTC_WALLET.id, currency: 'BTC' },
  unitOfAccountAmount: { amount: 1000, currency: 'BTC', currencyCode: 'BTC' },
  settlementAmount: { amount: 1000, currency: 'BTC', currencyCode: 'BTC' },
  canSetAmount: false,
  isSendingMax: false,
  canSetMemo: true,
  memo: 'lunch',
  sendPaymentMutation: jest.fn(),
  ...overrides,
});

const mockCreatePaymentDetail = jest.fn();
const PAYMENT_DESTINATION = { createPaymentDetail: mockCreatePaymentDetail };
const route = { params: { paymentDestination: PAYMENT_DESTINATION } } as never;

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <SendBitcoinDetailsScreen route={route} />
    </ThemeProvider>,
  );

const rerenderScreen = (rerender: (el: React.ReactElement) => Promise<void>) =>
  rerender(
    <ThemeProvider theme={theme}>
      <SendBitcoinDetailsScreen route={route} />
    </ThemeProvider>,
  );

const seedWith = (overrides: Partial<DetailFields> = {}) =>
  mockCreatePaymentDetail.mockReturnValue(makeDetail(baseFields(overrides)));

const pressNext = async () => {
  await act(async () => {
    await mockCaptured.nextButton.onPress();
  });
};

/** Types an amount the way the keypad does: through the callback the screen gave the pad. */
const typeAmount = (amount: Amount) => act(() => numberPadArgs().onAmountChange(amount));

const FEE = { amount: 5, currency: 'BTC', currencyCode: 'BTC' };
const FEE_QUOTE = { selectedTierFee: FEE, hasFeeQuote: true };

const defaultFeeTier = () => ({
  feeTier: 'medium',
  setFeeTier: jest.fn(),
  feeTierOptions: [{ id: 'medium', label: 'medium-with-fee' }],
  feeTierErrorMessage: undefined,
  isSelfPayment: false,
  isQuotingFees: false,
  isQuotingFeesForNext: false,
  isOnchain: false,
  quoteFeesForNext: jest.fn(async () => FEE_QUOTE),
});

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockCaptured)) delete mockCaptured[key];
  mockPriceConversion = { convertMoneyAmount: CONVERT, displayCurrency: 'DISPLAY' };
  mockAmountPad = makeAmountPad();
  mockKeyboardVisible = false;
  mockIsAuthed = true;
  mockFeeTier = defaultFeeTier();
  mockSendWallets.mockReturnValue(WALLETS);
  mockWithdrawalLimitsQuery.mockReturnValue({ data: undefined });
  mockInternalLimitsQuery.mockReturnValue({ data: undefined });
  mockShouldWarn.mockReturnValue(false);
  mockIsValidAmount.mockReturnValue({ validAmount: true });
  seedWith();
});

describe('SendBitcoinDetailsScreen seeding', () => {
  it('renders nothing until a price conversion is available', async () => {
    mockPriceConversion = { convertMoneyAmount: undefined };

    const { toJSON } = await renderScreen();

    expect(toJSON()).toBeNull();
    expect(mockCreatePaymentDetail).not.toHaveBeenCalled();
    expect(mockInitialFocus).toHaveBeenLastCalledWith(undefined);
  });

  it('renders nothing while there is no default wallet', async () => {
    mockSendWallets.mockReturnValue({ ...WALLETS, defaultWallet: undefined });

    const { toJSON } = await renderScreen();

    expect(toJSON()).toBeNull();
    expect(mockCreatePaymentDetail).not.toHaveBeenCalled();
  });

  it('creates the payment detail from the default wallet and the cached conversion', async () => {
    await renderScreen();

    expect(mockCreatePaymentDetail).toHaveBeenCalledTimes(1);
    expect(mockCreatePaymentDetail).toHaveBeenCalledWith({
      convertMoneyAmount: CONVERT,
      sendingWalletDescriptor: { id: BTC_WALLET.id, currency: 'BTC' },
    });
    expect(screen.getByText(`hero:alice@${LN_ADDRESS_HOSTNAME}`)).toBeTruthy();
  });

  it('seeds from the wallet the caller asked for when the flow offers it', async () => {
    await render(
      <ThemeProvider theme={theme}>
        <SendBitcoinDetailsScreen
          route={
            {
              params: { paymentDestination: PAYMENT_DESTINATION, sendingWalletId: USD_WALLET.id },
            } as never
          }
        />
      </ThemeProvider>,
    );

    expect(mockCreatePaymentDetail).toHaveBeenCalledWith({
      convertMoneyAmount: CONVERT,
      sendingWalletDescriptor: { id: USD_WALLET.id, currency: 'USD' },
    });
  });

  it('starts an amount-settable payment at zero in the display currency', async () => {
    seedWith({ canSetAmount: true });

    await renderScreen();

    expect(mockSetAmount).toHaveBeenCalledWith(ZERO_DISPLAY, undefined);
    expect(numberPadArgs().amountOfRecord).toEqual(ZERO_DISPLAY);
  });

  it("leaves a fixed-amount payment's amount alone", async () => {
    await renderScreen();

    expect(mockSetAmount).not.toHaveBeenCalled();
    expect(numberPadArgs().amountOfRecord).toEqual({
      amount: 1000,
      currency: 'BTC',
      currencyCode: 'BTC',
    });
  });

  it('hands a new conversion to the existing payment detail without re-seeding', async () => {
    const { rerender } = await renderScreen();
    expect(mockSetConvert).not.toHaveBeenCalled();

    mockPriceConversion = { convertMoneyAmount: OTHER_CONVERT, displayCurrency: 'DISPLAY' };
    await rerenderScreen(rerender);

    expect(mockSetConvert).toHaveBeenCalledWith(OTHER_CONVERT);
    expect(mockCreatePaymentDetail).toHaveBeenCalledTimes(1);
  });

  it('keeps the payment on its last conversion when the price goes away', async () => {
    const { rerender } = await renderScreen();

    mockPriceConversion = { convertMoneyAmount: undefined, displayCurrency: 'DISPLAY' };
    await rerenderScreen(rerender);

    expect(mockSetConvert).not.toHaveBeenCalled();
    expect(screen.getByText(`hero:alice@${LN_ADDRESS_HOSTNAME}`)).toBeTruthy();
  });

  it('re-prices from what the amount settles to when the display currency changes', async () => {
    seedWith({
      canSetAmount: true,
      settlementAmount: { amount: 300, currency: 'BTC', currencyCode: 'BTC' },
    });
    const { rerender } = await renderScreen();
    mockSetAmount.mockClear();

    mockPriceConversion = { convertMoneyAmount: CONVERT, displayCurrency: 'EUR' };
    await rerenderScreen(rerender);

    expect(mockSetAmount).toHaveBeenCalledWith(
      { amount: 300, currency: 'BTC', currencyCode: 'BTC' },
      false,
    );
    expect(mockSetConvert).toHaveBeenCalledWith(CONVERT);
    expect(numberPadArgs().amountOfRecord).toEqual({
      amount: 300,
      currency: 'BTC',
      currencyCode: 'BTC',
    });
    expect(mockCreatePaymentDetail).toHaveBeenCalledTimes(1);
  });

  it('restarts at zero in the new display currency when nothing settles yet', async () => {
    seedWith({
      canSetAmount: true,
      settlementAmount: { amount: 0, currency: 'BTC', currencyCode: 'BTC' },
    });
    const { rerender } = await renderScreen();
    mockSetAmount.mockClear();

    mockPriceConversion = { convertMoneyAmount: CONVERT, displayCurrency: 'EUR' };
    await rerenderScreen(rerender);

    expect(numberPadArgs().amountOfRecord).toEqual({
      amount: 0,
      currency: 'DisplayCurrency',
      currencyCode: 'EUR',
    });
    expect(mockCreatePaymentDetail).toHaveBeenCalledTimes(1);
  });

  it("passes the screen's state to the fee tier hook", async () => {
    await renderScreen();

    expect(mockUseOnchainFeeTierOptions).toHaveBeenLastCalledWith({
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
      isSelfCustodial: false,
      isAmountSliding: false,
      paymentDestination: PAYMENT_DESTINATION,
      convertMoneyAmount: CONVERT,
    });
  });
});

describe('SendBitcoinDetailsScreen limits', () => {
  it('skips both limit queries before a payment detail exists', async () => {
    mockPriceConversion = { convertMoneyAmount: undefined };

    await renderScreen();

    expect(mockWithdrawalLimitsQuery).toHaveBeenCalledWith({
      fetchPolicy: 'no-cache',
      skip: true,
    });
    expect(mockInternalLimitsQuery).toHaveBeenCalledWith({
      fetchPolicy: 'no-cache',
      skip: true,
    });
  });

  it('asks for internal limits only for an intraledger payment', async () => {
    await renderScreen();

    expect(mockWithdrawalLimitsQuery).toHaveBeenLastCalledWith({
      fetchPolicy: 'no-cache',
      skip: true,
    });
    expect(mockInternalLimitsQuery).toHaveBeenLastCalledWith({
      fetchPolicy: 'no-cache',
      skip: false,
    });
  });

  it('asks for withdrawal limits only for an outgoing payment', async () => {
    seedWith({ paymentType: 'lightning' });

    await renderScreen();

    expect(mockWithdrawalLimitsQuery).toHaveBeenLastCalledWith({
      fetchPolicy: 'no-cache',
      skip: false,
    });
    expect(mockInternalLimitsQuery).toHaveBeenLastCalledWith({
      fetchPolicy: 'no-cache',
      skip: true,
    });
  });

  it('skips both limit queries when signed out', async () => {
    mockIsAuthed = false;

    await renderScreen();

    expect(mockWithdrawalLimitsQuery).toHaveBeenLastCalledWith({
      fetchPolicy: 'no-cache',
      skip: true,
    });
    expect(mockInternalLimitsQuery).toHaveBeenLastCalledWith({
      fetchPolicy: 'no-cache',
      skip: true,
    });
  });

  it('validates the amount against the balances and the fetched limits', async () => {
    const internalSend = [{ totalLimit: 10, remainingLimit: 5 }];
    const withdrawal = [{ totalLimit: 20, remainingLimit: 15 }];
    mockInternalLimitsQuery.mockReturnValue({
      data: { me: { defaultAccount: { limits: { internalSend } } } },
    });
    mockWithdrawalLimitsQuery.mockReturnValue({
      data: { me: { defaultAccount: { limits: { withdrawal } } } },
    });

    await renderScreen();

    expect(mockIsValidAmount).toHaveBeenLastCalledWith({
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
      usdWalletAmount: { amount: 5000, currency: 'USD', currencyCode: 'USD' },
      btcWalletAmount: { amount: 100000, currency: 'BTC', currencyCode: 'BTC' },
      intraledgerLimits: internalSend,
      withdrawalLimits: withdrawal,
    });
  });

  it('validates without limits when the queries return no account', async () => {
    mockInternalLimitsQuery.mockReturnValue({ data: { me: null } });
    mockWithdrawalLimitsQuery.mockReturnValue({ data: { me: { defaultAccount: null } } });

    await renderScreen();

    expect(mockIsValidAmount).toHaveBeenLastCalledWith(
      expect.objectContaining({
        intraledgerLimits: undefined,
        withdrawalLimits: undefined,
      }),
    );
  });

  it('asks the high-fee check about the current payment and the fee quoted on next', async () => {
    await renderScreen();

    await pressNext();

    expect(mockShouldWarn).toHaveBeenLastCalledWith({
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
      selectedTierFee: FEE,
      hasFeeQuote: true,
    });
  });
});

describe('SendBitcoinDetailsScreen destination', () => {
  it.each([
    ['intraledger', 'alice', `alice@${LN_ADDRESS_HOSTNAME}`],
    ['lnurl', 'alice@pay.example', 'alice@pay.example'],
    ['lightning', 'lnbc1abcdefghijklmnopqrstuvwxyz0123456789', 'lnbc1abcde...23456789'],
    ['onchain', 'bc1q6pwejx0000000000000000000mg9fq4aw', 'bc1q6pwejx...mg9fq4aw'],
  ])('captions a %s payment to %s as %s', async (paymentType, destination, caption) => {
    seedWith({ paymentType, destination });

    await renderScreen();

    expect(mockCaptured.hero.caption).toBe(caption);
  });

  /** A tap, as on review; a username goes with its host, so it pastes as an address. */
  it('copies the destination, as an address, to the clipboard on a tap of the caption', async () => {
    await renderScreen();

    await act(() => mockCaptured.hero.onCaptionPress());

    expect(mockCopyToClipboard).toHaveBeenCalledWith({
      content: `alice@${LN_ADDRESS_HOSTNAME}`,
      message: 'SendBitcoinScreen.copiedDestination',
    });
  });
});

describe('SendBitcoinDetailsScreen sending wallet', () => {
  it("shows the bitcoin wallet's balance and its display value", async () => {
    await renderScreen();

    expect(mockCaptured.walletSummary).toEqual(
      expect.objectContaining({
        currency: 'BTC',
        balancePrimary: 'BTC:100000',
        balanceSecondary: '~DISPLAY:100000',
        hasError: false,
      }),
    );
  });

  it("shows the dollar wallet's balance and its display value", async () => {
    seedWith({ sendingWalletDescriptor: { id: USD_WALLET.id, currency: 'USD' } });

    await renderScreen();

    expect(mockCaptured.walletSummary).toEqual(
      expect.objectContaining({
        currency: 'USD',
        balancePrimary: 'USD:5000',
        balanceSecondary: '~DISPLAY:5000',
      }),
    );
  });

  it('shows no secondary balance when the wallet is in the display currency', async () => {
    mockPriceConversion = {
      convertMoneyAmount: (amount: Amount, toCurrency: string) => ({
        ...CONVERT(amount, toCurrency),
        currencyCode: toCurrency === 'DisplayCurrency' ? 'BTC' : toCurrency,
      }),
      displayCurrency: 'BTC',
    };
    // The payment detail converts with the relabelling convert, so stand its own in too.
    mockCreatePaymentDetail.mockReturnValue({
      ...makeDetail(baseFields()),
      convertMoneyAmount: (amount: Amount, toCurrency: string) => ({
        ...CONVERT(amount, toCurrency),
        currencyCode: toCurrency === 'DisplayCurrency' ? 'BTC' : toCurrency,
      }),
    });

    await renderScreen();

    expect(mockCaptured.walletSummary.balanceSecondary).toBeUndefined();
    expect(mockCaptured.hero.secondaryAmount).toBeUndefined();
  });

  it('switches wallet and carries the amount over in the display currency', async () => {
    seedWith({ canSetAmount: true });
    await renderScreen();
    mockSetAmount.mockClear();

    await act(() => mockCaptured.walletSummary.onSwitch());

    expect(mockSetWallet).toHaveBeenCalledWith({ id: USD_WALLET.id, currency: 'USD' });
    // The seeded zero display amount, converted back to the display currency.
    expect(mockSetAmount).toHaveBeenCalledWith(ZERO_DISPLAY, undefined);
    expect(mockCaptured.walletSummary.currency).toBe('USD');
    expect(numberPadArgs().walletCurrency).toBe('USD');
    // The pad already types in the display currency, so it is left as it is.
    expect(mockAmountPad.showAmount).not.toHaveBeenCalled();
  });

  it('moves the keypad to the display currency when it typed in the old wallet unit', async () => {
    mockAmountPad.padCurrency = 'BTC';
    seedWith({ canSetAmount: true });
    await renderScreen();

    await act(() => mockCaptured.walletSummary.onSwitch());

    expect(mockAmountPad.showAmount).toHaveBeenCalledWith(ZERO_DISPLAY, 'DisplayCurrency');
  });

  it('switches wallet without touching a fixed amount', async () => {
    await renderScreen();

    await act(() => mockCaptured.walletSummary.onSwitch());

    expect(mockSetWallet).toHaveBeenCalledWith({ id: USD_WALLET.id, currency: 'USD' });
    expect(mockSetAmount).not.toHaveBeenCalled();
    expect(mockAmountPad.showAmount).not.toHaveBeenCalled();
  });

  it('offers no switch when there is no wallet list', async () => {
    mockSendWallets.mockReturnValue({ ...WALLETS, wallets: undefined });

    await renderScreen();

    expect(mockCaptured.walletSummary.onSwitch).toBeUndefined();
  });

  it('offers no switch when there is no other wallet', async () => {
    mockSendWallets.mockReturnValue({ ...WALLETS, wallets: [BTC_WALLET] });

    await renderScreen();

    expect(mockCaptured.walletSummary.onSwitch).toBeUndefined();
  });

  it('offers no switch while the fee for next is being quoted', async () => {
    mockFeeTier = { ...defaultFeeTier(), isQuotingFeesForNext: true };

    await renderScreen();

    expect(mockCaptured.walletSummary.onSwitch).toBeUndefined();
  });

  it.each([
    ['InsufficientBalance', true],
    ['InsufficientLimit', true],
    ['NoAmount', false],
  ])('outlines the wallet for an amount invalid by %s: %s', async (invalidReason, hasError) => {
    // A limit the amount is over comes with what is left of it, which the sheet names.
    mockIsValidAmount.mockReturnValue({
      validAmount: false,
      invalidReason,
      remainingLimit: { amount: 100, currency: 'USD', currencyCode: 'USD' },
    });

    await renderScreen();

    expect(mockCaptured.walletSummary.hasError).toBe(hasError);
  });

  it('leaves the wallet alone for a fee error', async () => {
    mockFeeTier = { ...defaultFeeTier(), feeTierErrorMessage: 'fee failed' };

    await renderScreen();

    expect(mockCaptured.walletSummary.hasError).toBe(false);
  });
});

describe('SendBitcoinDetailsScreen amount', () => {
  it('sets the keypad up in the sending wallet with the payment conversion', async () => {
    seedWith({ canSetAmount: true });

    await renderScreen();

    expect(numberPadArgs()).toEqual(
      expect.objectContaining({
        walletCurrency: 'BTC',
        convertMoneyAmount: CONVERT,
        amountOfRecord: ZERO_DISPLAY,
      }),
    );
    expect(mockCaptured.keyboard).toEqual(
      expect.objectContaining({
        onPress: mockAmountPad.onKeyPress,
        disabledKeys: mockAmountPad.disabledKeys,
        disabled: false,
      }),
    );
  });

  it('sets the keypad up in the default wallet before the payment exists', async () => {
    mockPriceConversion = { convertMoneyAmount: undefined };

    await renderScreen();

    expect(numberPadArgs()).toEqual(
      expect.objectContaining({ walletCurrency: 'BTC', amountOfRecord: undefined }),
    );
  });

  it('falls back to bitcoin for the keypad when there is no default wallet', async () => {
    mockSendWallets.mockReturnValue({ ...WALLETS, defaultWallet: undefined });

    await renderScreen();

    expect(numberPadArgs().walletCurrency).toBe('BTC');
  });

  it('shows no keypad for a fixed amount', async () => {
    await renderScreen();

    expect(screen.queryByText('keypad')).toBeNull();
  });

  it('gives the keypad up to the system keyboard while the note is typed', async () => {
    mockKeyboardVisible = true;
    seedWith({ canSetAmount: true });

    await renderScreen();

    expect(screen.queryByText('keypad')).toBeNull();
  });

  it('disables the keypad while the fee for next is being quoted', async () => {
    mockFeeTier = { ...defaultFeeTier(), isQuotingFeesForNext: true };
    seedWith({ canSetAmount: true });

    await renderScreen();

    expect(mockCaptured.keyboard.disabled).toBe(true);
  });

  it('applies an amount typed on the keypad', async () => {
    seedWith({ canSetAmount: true });
    await renderScreen();
    const typed = { amount: 42, currency: 'BTC', currencyCode: 'BTC' };

    await typeAmount(typed);

    expect(mockSetAmount).toHaveBeenCalledWith(typed, undefined);
    expect(numberPadArgs().amountOfRecord).toEqual(typed);
  });

  it('keeps the payment as is when it cannot take an amount', async () => {
    seedWith({ withoutSetAmount: true });
    await renderScreen();
    const before = numberPadArgs().amountOfRecord;

    await typeAmount({ amount: 42, currency: 'BTC', currencyCode: 'BTC' });

    expect(numberPadArgs().amountOfRecord).toBe(before);
  });

  it('leads with the pad amount, muted, before anything is typed', async () => {
    seedWith({ canSetAmount: true });

    await renderScreen();

    expect(mockCaptured.hero).toEqual(
      expect.objectContaining({
        active: true,
        primaryAmount: 'DISPLAY:7',
        primaryCurrency: 'DisplayCurrency',
        secondaryAmount: 'BTC:0',
        isEmpty: true,
      }),
    );
    expect(typeof mockCaptured.hero.onSwapCurrency).toBe('function');
  });

  it('leads with the text typed so far once the sender types', async () => {
    mockAmountPad.hasTyped = true;
    mockAmountPad.typedAmountText = '$0.4';
    seedWith({ canSetAmount: true });
    await renderScreen();

    await typeAmount({ amount: 40, currency: 'DisplayCurrency', currencyCode: 'DISPLAY' });

    expect(mockCaptured.hero.primaryAmount).toBe('$0.4');
    expect(mockCaptured.hero.isEmpty).toBe(false);
    expect(mockCaptured.hero.secondaryAmount).toBe('BTC:40');
  });

  it('leads a fixed amount with the display currency, as review does, and no swap', async () => {
    await renderScreen();

    expect(mockCaptured.hero).toEqual(
      expect.objectContaining({
        primaryAmount: 'DISPLAY:1000',
        primaryCurrency: 'DisplayCurrency',
        secondaryAmount: 'BTC:1000',
        isEmpty: false,
        onSwapCurrency: undefined,
      }),
    );
  });

  it('swaps the keypad from the display currency to the wallet currency', async () => {
    seedWith({ canSetAmount: true });
    await renderScreen();

    await act(() => mockCaptured.hero.onSwapCurrency());

    expect(mockAmountPad.toggleCurrency).toHaveBeenCalledWith('BTC', ZERO_DISPLAY);
  });

  it('swaps the keypad from the wallet currency back to the display currency', async () => {
    mockAmountPad.padCurrency = 'BTC';
    seedWith({ canSetAmount: true });
    await renderScreen();

    await act(() => mockCaptured.hero.onSwapCurrency());

    expect(mockAmountPad.toggleCurrency).toHaveBeenCalledWith('DisplayCurrency', ZERO_DISPLAY);
  });

  it('focuses the keypad for a screen reader while no amount is entered', async () => {
    seedWith({ canSetAmount: true });

    await renderScreen();

    expect(mockInitialFocus).toHaveBeenLastCalledWith(mockCaptured.keyboard.firstKeyRef);
  });

  it('focuses next for a screen reader once there is an amount', async () => {
    await renderScreen();

    expect(mockInitialFocus).toHaveBeenLastCalledWith(mockCaptured.nextButton.pressableRef);
  });

  describe('lnurl bounds', () => {
    /** An lnurl that takes an amount seeds at zero, so the amount under test is typed. */
    const typeLnurlAmount = async (amount: number, paymentType = 'lnurl') => {
      seedWith({
        paymentType,
        canSetAmount: true,
        sendPaymentMutation: undefined,
        lnurlParams: { max: 900, min: 10 },
      });
      await renderScreen();
      if (amount) await typeAmount({ amount, currency: 'BTC', currencyCode: 'BTC' });
    };

    it("holds next over the service's maximum", async () => {
      await typeLnurlAmount(901);

      expect(mockCaptured.extraInfo.errorMessage).toBe('SendBitcoinScreen.amountMaximum');
      expect(mockCaptured.nextButton.disabled).toBe(true);
      expect(mockCaptured.walletSummary.hasError).toBe(true);
    });

    it("holds next under the service's minimum", async () => {
      await typeLnurlAmount(9);

      expect(mockCaptured.extraInfo.errorMessage).toBe('SendBitcoinScreen.amountMinimum');
      expect(mockCaptured.nextButton.disabled).toBe(true);
      expect(mockCaptured.walletSummary.hasError).toBe(true);
    });

    it('lets an amount within the bounds through', async () => {
      await typeLnurlAmount(500);

      expect(mockCaptured.extraInfo.errorMessage).toBeUndefined();
      expect(mockCaptured.nextButton.disabled).toBe(false);
      expect(mockCaptured.walletSummary.hasError).toBe(false);
    });

    it('does not judge a zero amount against the bounds', async () => {
      await typeLnurlAmount(0);

      expect(mockCaptured.extraInfo.errorMessage).toBeUndefined();
      expect(mockCaptured.walletSummary.hasError).toBe(false);
      expect(mockCaptured.nextButton.title).toBe('SendBitcoinScreen.addAmount');
    });

    it('applies no bound the service does not give', async () => {
      seedWith({
        paymentType: 'lnurl',
        canSetAmount: true,
        sendPaymentMutation: undefined,
        lnurlParams: {},
      });
      await renderScreen();
      await typeAmount({ amount: 5, currency: 'BTC', currencyCode: 'BTC' });

      expect(mockCaptured.extraInfo.errorMessage).toBeUndefined();
      expect(mockCaptured.nextButton.disabled).toBe(false);
    });

    it('ignores lnurl params on a payment that is not lnurl', async () => {
      await typeLnurlAmount(901, 'lightning');

      expect(mockCaptured.extraInfo.errorMessage).toBeUndefined();
    });

    it('ignores the bounds on an lnurl payment whose amount is fixed', async () => {
      seedWith({
        paymentType: 'lnurl',
        lnurlParams: { max: 900, min: 10 },
        unitOfAccountAmount: { amount: 901, currency: 'BTC', currencyCode: 'BTC' },
      });
      await renderScreen();

      expect(mockCaptured.extraInfo.errorMessage).toBeUndefined();
    });
  });
});

describe('SendBitcoinDetailsScreen fee tier', () => {
  it('hides the fee tier selector off-chain', async () => {
    await renderScreen();

    expect(screen.queryByText('fee-tier:SendBitcoinScreen.feeTier')).toBeNull();
  });

  it("shows the fee tier selector on-chain with the hook's options, named by tier", async () => {
    mockFeeTier = { ...defaultFeeTier(), isOnchain: true };

    await renderScreen();

    expect(screen.getByText('fee-tier:SendBitcoinScreen.feeTier')).toBeTruthy();
    expect(mockCaptured.feeTierSelector).toEqual(
      expect.objectContaining({
        options: [{ id: 'medium', label: 'SendBitcoinScreen.medium' }],
        selected: 'medium',
        disabled: false,
      }),
    );
  });

  it('disables the fee tier selector while the fee for next is being quoted', async () => {
    mockFeeTier = { ...defaultFeeTier(), isOnchain: true, isQuotingFeesForNext: true };

    await renderScreen();

    expect(mockCaptured.feeTierSelector.disabled).toBe(true);
  });

  it('replaces the payment with the one rebuilt for the picked tier', async () => {
    const setFeeTier = jest.fn(() => makeDetail(baseFields({ destination: 'rebuilt-for-fast' })));
    mockFeeTier = { ...defaultFeeTier(), isOnchain: true, setFeeTier };
    await renderScreen();

    await act(() => mockCaptured.feeTierSelector.onSelect('fast'));

    expect(setFeeTier).toHaveBeenCalledWith(
      'fast',
      expect.objectContaining({ destination: 'alice' }),
    );
    expect(screen.getByText(`hero:rebuilt-for-fast@${LN_ADDRESS_HOSTNAME}`)).toBeTruthy();
  });

  it('keeps the payment when the tier change rebuilds nothing', async () => {
    const setFeeTier = jest.fn(() => null);
    mockFeeTier = { ...defaultFeeTier(), isOnchain: true, setFeeTier };
    await renderScreen();

    await act(() => mockCaptured.feeTierSelector.onSelect('slow'));

    expect(setFeeTier).toHaveBeenCalledWith('slow', expect.anything());
    expect(screen.getByText(`hero:alice@${LN_ADDRESS_HOSTNAME}`)).toBeTruthy();
  });
});

describe('SendBitcoinDetailsScreen note', () => {
  it('shows the memo and lets it be edited', async () => {
    await renderScreen();

    expect(mockCaptured.noteInput.value).toBe('lunch');
    expect(mockCaptured.noteInput.editable).toBe(true);

    await act(() => mockCaptured.noteInput.onChangeText('dinner'));

    expect(mockSetMemo).toHaveBeenCalledWith('dinner');
    expect(mockCaptured.noteInput.value).toBe('dinner');
  });

  it('shows an empty note when there is no memo', async () => {
    seedWith({ memo: undefined, canSetMemo: false });

    await renderScreen();

    expect(mockCaptured.noteInput.value).toBe('');
    expect(mockCaptured.noteInput.editable).toBe(false);
  });

  it('locks the note while the fee for next is being quoted', async () => {
    mockFeeTier = { ...defaultFeeTier(), isQuotingFeesForNext: true };

    await renderScreen();

    expect(mockCaptured.noteInput.editable).toBe(false);
  });

  it('ignores typing when the payment cannot take a memo', async () => {
    seedWith({ withoutSetMemo: true });
    await renderScreen();

    await act(() => mockCaptured.noteInput.onChangeText('dinner'));

    expect(mockSetMemo).not.toHaveBeenCalled();
    expect(mockCaptured.noteInput.value).toBe('lunch');
  });
});

describe('SendBitcoinDetailsScreen extra info and next button', () => {
  it('passes the amount status to the extra info', async () => {
    const amountStatus = { validAmount: false, invalidReason: 'NoAmount' };
    mockIsValidAmount.mockReturnValue(amountStatus);

    await renderScreen();

    expect(mockCaptured.extraInfo).toEqual({
      errorMessage: undefined,
      amountStatus,
    });
  });

  it('shows a fee error once the amount is valid', async () => {
    mockFeeTier = { ...defaultFeeTier(), feeTierErrorMessage: 'fee failed' };

    await renderScreen();

    expect(mockCaptured.extraInfo.errorMessage).toBe('fee failed');
  });

  it('withholds a fee error while the amount is invalid', async () => {
    mockIsValidAmount.mockReturnValue({ validAmount: false });
    mockFeeTier = { ...defaultFeeTier(), feeTierErrorMessage: 'fee failed' };

    await renderScreen();

    expect(mockCaptured.extraInfo.errorMessage).toBeUndefined();
  });

  it('enables next for a valid payment that can be sent', async () => {
    await renderScreen();

    expect(screen.getByText('common.next')).toBeTruthy();
    expect(mockCaptured.nextButton.disabled).toBe(false);
    expect(mockCaptured.nextButton.loading).toBe(false);
    expect(mockCaptured.nextButton.accessibilityLabel).toBe('common.next');
    expect(typeof mockCaptured.nextButton.onPress).toBe('function');
  });

  it('asks for an amount while an amount-settable payment has none', async () => {
    seedWith({ canSetAmount: true });

    await renderScreen();

    expect(screen.getByText('SendBitcoinScreen.addAmount')).toBeTruthy();
    expect(mockCaptured.nextButton.accessibilityLabel).toBe('SendBitcoinScreen.addAmount');
  });

  it('says funds are low when the amount is over the balance', async () => {
    mockIsValidAmount.mockReturnValue({ validAmount: false, invalidReason: 'InsufficientBalance' });

    await renderScreen();

    expect(screen.getByText('SendBitcoinScreen.lowFunds')).toBeTruthy();
    expect(mockCaptured.nextButton.disabled).toBe(true);
  });

  it('disables next when there is nothing to send with', async () => {
    seedWith({ paymentType: 'lightning', sendPaymentMutation: undefined });

    await renderScreen();

    expect(mockCaptured.nextButton.disabled).toBe(true);
    expect(mockCaptured.nextButton.onPress).toBeUndefined();
  });

  it('disables next for an invalid amount', async () => {
    mockIsValidAmount.mockReturnValue({ validAmount: false });

    await renderScreen();

    expect(mockCaptured.nextButton.disabled).toBe(true);
  });

  it('disables next for a payment to oneself', async () => {
    mockFeeTier = { ...defaultFeeTier(), isSelfPayment: true };

    await renderScreen();

    expect(mockCaptured.nextButton.disabled).toBe(true);
  });

  /** The hold shows as Next's spinner, not a dimmed Next, since a quote can take seconds. */
  it('holds next on its spinner while fees are being quoted', async () => {
    mockFeeTier = { ...defaultFeeTier(), isQuotingFees: true };

    await renderScreen();

    expect(mockCaptured.nextButton.loading).toBe(true);
    expect(mockCaptured.nextButton.disabled).toBe(false);
  });

  it('shows the loader while the fee for next is being quoted', async () => {
    mockFeeTier = { ...defaultFeeTier(), isQuotingFeesForNext: true };

    await renderScreen();

    expect(mockCaptured.nextButton.loading).toBe(true);
  });

  it('goes to confirmation with the payment when the fee is fine', async () => {
    await renderScreen();

    await pressNext();

    expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinConfirmation', {
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
      usedAmountSlider: false,
    });
    expect(mockCaptured.confirmFees.isVisible).toBe(false);
  });

  it('stays put when the fee for next cannot be quoted', async () => {
    const quoteFeesForNext = jest.fn(async () => undefined);
    mockFeeTier = { ...defaultFeeTier(), quoteFeesForNext };
    await renderScreen();

    await pressNext();

    expect(quoteFeesForNext).toHaveBeenCalled();
    expect(mockShouldWarn).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('drops a quote for a payment that changed while it was out', async () => {
    let resolveQuote: (value: unknown) => void = () => undefined;
    mockFeeTier = {
      ...defaultFeeTier(),
      quoteFeesForNext: jest.fn(
        () =>
          new Promise((resolve) => {
            resolveQuote = resolve;
          }),
      ),
    };
    await renderScreen();

    let pending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      pending = mockCaptured.nextButton.onPress() as Promise<unknown>;
    });
    await act(() => mockCaptured.noteInput.onChangeText('dinner'));
    await act(async () => {
      resolveQuote(FEE_QUOTE);
      await pending;
    });

    expect(mockShouldWarn).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('asks for confirmation first when the fee is high', async () => {
    mockShouldWarn.mockReturnValue(true);
    await renderScreen();

    await pressNext();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockCaptured.confirmFees.isVisible).toBe(true);
  });

  it('continues to confirmation once the high fee is accepted', async () => {
    mockShouldWarn.mockReturnValue(true);
    await renderScreen();
    await pressNext();

    await act(() => mockCaptured.confirmFees.onAccept());

    expect(mockCaptured.confirmFees.isVisible).toBe(false);
    expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinConfirmation', {
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
      usedAmountSlider: false,
    });
  });

  it('stays put when the high fee is declined', async () => {
    mockShouldWarn.mockReturnValue(true);
    await renderScreen();
    await pressNext();

    await act(() => mockCaptured.confirmFees.onClose());

    expect(mockCaptured.confirmFees.isVisible).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('SendBitcoinDetailsScreen lnurl invoice', () => {
  const LNURL_PARAMS = { callback: 'https://pay.example/cb', commentAllowed: 100 };
  const SUCCESS_ACTION = { tag: 'message', message: 'thanks' };

  const seedLnurl = (overrides: Partial<DetailFields> = {}) =>
    seedWith({
      paymentType: 'lnurl',
      sendPaymentMutation: undefined,
      lnurlParams: LNURL_PARAMS,
      unitOfAccountAmount: { amount: 2000, currency: 'BTC', currencyCode: 'BTC' },
      ...overrides,
    });

  beforeEach(() => {
    mockRequestInvoiceWithServiceParams.mockResolvedValue({
      invoice: 'lnbc20u1invoice',
      successAction: SUCCESS_ACTION,
    });
    mockDecodeInvoiceString.mockReturnValue({ millisatoshis: '2000000' });
  });

  it('fails without asking for an invoice when the service params are missing', async () => {
    seedLnurl({ lnurlParams: undefined });
    await renderScreen();

    await pressNext();

    expect(mockRequestInvoiceWithServiceParams).not.toHaveBeenCalled();
    // Too long for the line under the amount: the line says so, the sheet tells it.
    expect(mockCaptured.extraInfo.errorMessage).toBe(
      'SendBitcoinConfirmationScreen.somethingWentWrong',
    );
    expect(mockCaptured.errorSheet.lnurlError).toEqual(
      expect.objectContaining({ message: 'SendBitcoinScreen.failedToFetchLnurlInvoice' }),
    );
    expect(mockCaptured.nextButton.loading).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('requests the invoice from the vetted params with the typed note as comment', async () => {
    seedLnurl({ comment: 'lunch' });
    await renderScreen();

    await pressNext();

    expect(mockRequestInvoiceWithServiceParams).toHaveBeenCalledWith({
      params: LNURL_PARAMS,
      tokens: 2000,
      comment: 'lunch',
      // The shared fetcher, bounded by a timeout, rather than lnurl-pay's own.
      fetchGet: fetchLnurlPayJson,
    });
    expect(mockDecodeInvoiceString).toHaveBeenCalledWith('lnbc20u1invoice', 'mainnet');
  });

  it('leaves the comment out when the service does not allow one', async () => {
    seedLnurl({ lnurlParams: { callback: 'https://pay.example/cb', commentAllowed: 0 } });
    await renderScreen();

    await pressNext();

    expect(mockRequestInvoiceWithServiceParams).toHaveBeenCalledWith({
      params: { callback: 'https://pay.example/cb', commentAllowed: 0 },
      tokens: 2000,
      fetchGet: fetchLnurlPayJson,
    });
  });

  it('goes to confirmation with the invoice and the success action', async () => {
    seedLnurl();
    await renderScreen();

    await pressNext();

    expect(mockSetSuccessAction).toHaveBeenCalledWith(SUCCESS_ACTION);
    expect(mockSetInvoice).toHaveBeenCalledWith({
      paymentRequest: 'lnbc20u1invoice',
      paymentRequestAmount: { amount: 2000, currency: 'BTC', currencyCode: 'BTC' },
    });
    expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinConfirmation', {
      paymentDetail: expect.objectContaining({
        paymentType: 'lightning',
        successAction: SUCCESS_ACTION,
      }),
      usedAmountSlider: false,
    });
    expect(mockCaptured.nextButton.loading).toBe(false);
  });

  it('shows the loader while the invoice is being fetched', async () => {
    let resolveInvoice: (value: unknown) => void = () => undefined;
    mockRequestInvoiceWithServiceParams.mockReturnValue(
      new Promise((resolve) => {
        resolveInvoice = resolve;
      }),
    );
    seedLnurl();
    await renderScreen();

    let pending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      pending = mockCaptured.nextButton.onPress() as Promise<unknown>;
    });
    expect(mockCaptured.nextButton.loading).toBe(true);

    await act(async () => {
      resolveInvoice({ invoice: 'lnbc20u1invoice', successAction: SUCCESS_ACTION });
      await pending;
    });
    expect(mockCaptured.nextButton.loading).toBe(false);
  });

  it('refuses an invoice for a different amount than asked', async () => {
    mockDecodeInvoiceString.mockReturnValue({ millisatoshis: '1999000' });
    seedLnurl();
    await renderScreen();

    await pressNext();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockSetInvoice).not.toHaveBeenCalled();
    // Too long for the line under the amount: the line says so, the sheet tells it.
    expect(mockCaptured.extraInfo.errorMessage).toBe(
      'SendBitcoinConfirmationScreen.somethingWentWrong',
    );
    expect(mockCaptured.errorSheet.lnurlError).toEqual(
      expect.objectContaining({ message: 'SendBitcoinScreen.lnurlInvoiceIncorrectAmount' }),
    );
  });

  it('reports and shows a failed invoice request', async () => {
    const failure = new Error('service down');
    mockRequestInvoiceWithServiceParams.mockRejectedValue(failure);
    seedLnurl();
    await renderScreen();

    await pressNext();

    expect(mockReportError).toHaveBeenCalledWith('send-bitcoin-details', failure);
    // Too long for the line under the amount: the line says so, the sheet tells it.
    expect(mockCaptured.extraInfo.errorMessage).toBe(
      'SendBitcoinConfirmationScreen.somethingWentWrong',
    );
    expect(mockCaptured.errorSheet.lnurlError).toEqual(
      expect.objectContaining({ message: 'SendBitcoinScreen.failedToFetchLnurlInvoice' }),
    );
    expect(mockCaptured.nextButton.loading).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows the fetch error ahead of any fee error', async () => {
    mockFeeTier = { ...defaultFeeTier(), feeTierErrorMessage: 'fee failed' };
    seedLnurl({ lnurlParams: undefined });
    await renderScreen();
    expect(mockCaptured.extraInfo.errorMessage).toBe('fee failed');

    await pressNext();

    // Too long for the line under the amount: the line says so, the sheet tells it.
    expect(mockCaptured.extraInfo.errorMessage).toBe(
      'SendBitcoinConfirmationScreen.somethingWentWrong',
    );
    expect(mockCaptured.errorSheet.lnurlError).toEqual(
      expect.objectContaining({ message: 'SendBitcoinScreen.failedToFetchLnurlInvoice' }),
    );
  });

  it('does not navigate when the invoiced payment still has no way to send', async () => {
    seedLnurl({ invoiceHasMutation: false });
    await renderScreen();

    await pressNext();

    expect(mockSetInvoice).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('skips the fetch for an lnurl payment that can already be sent', async () => {
    seedLnurl({ sendPaymentMutation: jest.fn() });
    await renderScreen();

    await pressNext();

    expect(mockRequestInvoiceWithServiceParams).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinConfirmation', {
      paymentDetail: expect.objectContaining({ paymentType: 'lnurl' }),
      usedAmountSlider: false,
    });
  });
});
