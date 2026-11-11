import theme from '@app/rne-theme/theme';
import SendBitcoinDetailsScreen from '@app/screens/send-bitcoin-screen/send-bitcoin-details-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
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

let mockPriceConversion: { convertMoneyAmount: unknown } = { convertMoneyAmount: CONVERT };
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
  zeroDisplayAmount: ZERO_DISPLAY,
};
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => DISPLAY_CURRENCY,
}));

const LEVEL = { currentLevel: 'ONE' };
jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => LEVEL,
}));

let mockHideAmount = false;
jest.mock('@app/graphql/hide-amount-context', () => ({
  useHideAmount: () => ({ hideAmount: mockHideAmount }),
}));

let mockIsAuthed = true;
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

const mockWithdrawalLimitsQuery = jest.fn();
const mockInternalLimitsQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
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
jest.mock('@app/screens/send-bitcoin-screen/hooks/onchain-fee-alert', () => ({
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

/** The wallet picker opens through react-native-modal; a stand-in that renders its
 *  children only while visible keeps the picker's open/closed state observable. */
jest.mock('react-native-modal', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockModal = (props: { isVisible: boolean; children: React.ReactNode }) => {
    mockCapture('walletModal', props);
    return props.isVisible
      ? ReactActual.createElement(View, { testID: 'wallet-modal' }, props.children)
      : null;
  };
  return MockModal;
});

jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    Screen: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(View, { testID: 'screen' }, children),
  };
});

jest.mock('@app/components/amount-input/amount-input', () => ({
  AmountInput: (props: unknown) => {
    mockCapture('amountInput', props);
    return null;
  },
}));

jest.mock('@app/components/note-input', () => ({
  NoteInput: (props: unknown) => {
    mockCapture('noteInput', props);
    return null;
  },
}));

jest.mock('@app/components/payment-destination-display', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    PaymentDestinationDisplay: ({ destination }: { destination: string }) =>
      ReactActual.createElement(Text, null, `destination:${destination}`),
  };
});

jest.mock('@app/components/hidden-balance-placeholder/hidden-balance-placeholder', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    HiddenBalancePlaceholder: () => ReactActual.createElement(Text, null, 'hidden-balance'),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    BlinkIcon: ({ name }: { name: string }) =>
      ReactActual.createElement(Text, null, `icon:${name}`),
  };
});

jest.mock('@app/components/atomic/currency-pill', () => ({
  CurrencyPill: () => null,
  useEqualPillWidth: () => ({ widthStyle: {}, onPillLayout: () => undefined }),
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

jest.mock('@app/components/atomic/blink-tertiary-button', () => {
  const ReactActual = jest.requireActual('react');
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    BlinkTertiaryButton: ({ title, onPress }: { title: string; onPress: () => void }) =>
      ReactActual.createElement(
        Pressable,
        { onPress },
        ReactActual.createElement(Text, null, title),
      ),
  };
});

jest.mock('@app/screens/send-bitcoin-screen/confirm-fees-modal', () => ({
  ConfirmFeesModal: (props: unknown) => {
    mockCapture('confirmFees', props);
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
  unitOfAccountAmount?: Amount;
  settlementAmount?: Amount;
  canSetAmount: boolean;
  canSendMax: boolean;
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
  canSendMax: false,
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

const defaultFeeTier = () => ({
  feeTier: 'medium',
  setFeeTier: jest.fn(),
  feeTierOptions: [{ value: 'medium' }],
  feeTierErrorMessage: undefined,
  isFeeTierErrorBlocking: false,
  isQuotingFees: false,
  isOnchain: false,
  selectedTierFee: { amount: 5, currency: 'BTC', currencyCode: 'BTC' },
  hasFeeQuote: true,
});

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockCaptured)) delete mockCaptured[key];
  mockPriceConversion = { convertMoneyAmount: CONVERT };
  mockHideAmount = false;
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
    expect(screen.getByText('destination:alice')).toBeTruthy();
  });

  it('starts an amount-settable payment at zero in the display currency', async () => {
    seedWith({ canSetAmount: true });

    await renderScreen();

    expect(mockSetAmount).toHaveBeenCalledWith(ZERO_DISPLAY, undefined);
    expect(mockCaptured.amountInput.unitOfAccountAmount).toEqual(ZERO_DISPLAY);
  });

  it("leaves a fixed-amount payment's amount alone", async () => {
    await renderScreen();

    expect(mockSetAmount).not.toHaveBeenCalled();
    expect(mockCaptured.amountInput.unitOfAccountAmount).toEqual({
      amount: 1000,
      currency: 'BTC',
      currencyCode: 'BTC',
    });
  });

  it('hands a new conversion to the existing payment detail without re-seeding', async () => {
    const { rerender } = await renderScreen();
    expect(mockSetConvert).not.toHaveBeenCalled();

    mockPriceConversion = { convertMoneyAmount: OTHER_CONVERT };
    await rerenderScreen(rerender);

    expect(mockSetConvert).toHaveBeenCalledWith(OTHER_CONVERT);
    expect(mockCreatePaymentDetail).toHaveBeenCalledTimes(1);
  });

  it("passes the screen's state to the fee tier hook", async () => {
    await renderScreen();

    expect(mockUseOnchainFeeTierOptions).toHaveBeenLastCalledWith({
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
      isSelfCustodial: false,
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

  it('asks the high-fee check about the current payment and the quoted fee', async () => {
    await renderScreen();

    expect(mockShouldWarn).toHaveBeenLastCalledWith({
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
      isSelfCustodial: false,
      selectedTierFee: { amount: 5, currency: 'BTC', currencyCode: 'BTC' },
      hasFeeQuote: true,
    });
  });
});

describe('SendBitcoinDetailsScreen destination', () => {
  it.each([
    ['intraledger', 'common.intraledger'],
    ['onchain', 'common.onchain'],
    ['lightning', 'common.lightning'],
    ['lnurl', 'common.lightning'],
    ['spark', 'common.spark'],
  ])('labels a %s payment as %s', async (paymentType, label) => {
    seedWith({ paymentType });

    await renderScreen();

    expect(screen.getByText(`SendBitcoinScreen.destination - ${label}`)).toBeTruthy();
  });

  it('leaves the type label empty for a payment type it does not know', async () => {
    seedWith({ paymentType: 'mystery' });

    await renderScreen();

    // The default normalizer trims the trailing space after the dash.
    expect(screen.getByText('SendBitcoinScreen.destination -')).toBeTruthy();
  });

  it('copies the destination to the clipboard', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByText('icon:copy-paste'));

    expect(mockCopyToClipboard).toHaveBeenCalledWith({
      content: 'alice',
      message: 'SendBitcoinScreen.copiedDestination',
    });
  });
});

describe('SendBitcoinDetailsScreen sending wallet', () => {
  it("shows the bitcoin wallet's balance and its display value", async () => {
    await renderScreen();

    expect(screen.getAllByText('BTC:100000').length).toBeGreaterThan(0);
    expect(screen.getByTestId('BTC Wallet Balance')).toHaveTextContent('~DISPLAY:100000');
    expect(screen.queryByText('hidden-balance')).toBeNull();
  });

  it("shows the dollar wallet's balance and its bitcoin value", async () => {
    seedWith({ sendingWalletDescriptor: { id: USD_WALLET.id, currency: 'USD' } });

    await renderScreen();

    expect(screen.getByText('USD:5000')).toBeTruthy();
    expect(screen.getByTestId('USD Wallet Balance')).toHaveTextContent('~BTC:5000');
  });

  it('hides the balance behind a placeholder when amounts are hidden', async () => {
    mockHideAmount = true;

    await renderScreen();

    expect(screen.getByText('hidden-balance')).toBeTruthy();
    expect(screen.queryByTestId('BTC Wallet Balance')).toBeNull();
  });

  it('opens a picker listing every wallet with its balances', async () => {
    await renderScreen();
    expect(screen.queryByTestId('wallet-modal')).toBeNull();

    await fireEvent.press(screen.getByTestId('choose-wallet-to-send-from'));

    expect(screen.getByTestId('wallet-modal')).toBeTruthy();
    expect(screen.getByTestId('BTC')).toBeTruthy();
    expect(screen.getByTestId('USD')).toBeTruthy();
    expect(screen.getAllByText('BTC:100000')).toHaveLength(2);
    expect(screen.getAllByText('~DISPLAY:100000')).toHaveLength(2);
    expect(screen.getByText('USD:5000')).toBeTruthy();
    expect(screen.getByText('~BTC:5000')).toBeTruthy();
  });

  it('closes the picker from the back button and the backdrop', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByTestId('choose-wallet-to-send-from'));
    await act(() => mockCaptured.walletModal.onBackButtonPress());
    expect(screen.queryByTestId('wallet-modal')).toBeNull();

    await fireEvent.press(screen.getByTestId('choose-wallet-to-send-from'));
    await act(() => mockCaptured.walletModal.onBackdropPress());
    expect(screen.queryByTestId('wallet-modal')).toBeNull();
  });

  it('switches wallet and carries the amount over in the display currency', async () => {
    seedWith({ canSetAmount: true });
    await renderScreen();
    mockSetAmount.mockClear();

    await fireEvent.press(screen.getByTestId('choose-wallet-to-send-from'));
    await fireEvent.press(screen.getByTestId('USD'));

    expect(mockSetWallet).toHaveBeenCalledWith({ id: USD_WALLET.id, currency: 'USD' });
    // The seeded zero display amount, converted back to the display currency.
    expect(mockSetAmount).toHaveBeenCalledWith(
      { amount: 0, currency: 'DisplayCurrency', currencyCode: 'DISPLAY' },
      undefined,
    );
    expect(screen.queryByTestId('wallet-modal')).toBeNull();
    expect(screen.getByTestId('USD Wallet Balance')).toBeTruthy();
  });

  it('switches wallet without touching a fixed amount', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByTestId('choose-wallet-to-send-from'));
    await fireEvent.press(screen.getByTestId('USD'));

    expect(mockSetWallet).toHaveBeenCalledWith({ id: USD_WALLET.id, currency: 'USD' });
    expect(mockSetAmount).not.toHaveBeenCalled();
  });

  it('renders no picker when there is no wallet list', async () => {
    mockSendWallets.mockReturnValue({ ...WALLETS, wallets: undefined });
    await renderScreen();

    await fireEvent.press(screen.getByTestId('choose-wallet-to-send-from'));

    expect(screen.queryByTestId('wallet-modal')).toBeNull();
    expect(mockCaptured.walletModal).toBeUndefined();
  });
});

describe('SendBitcoinDetailsScreen amount', () => {
  it("caps the amount at the sending wallet's balance", async () => {
    await renderScreen();

    expect(mockCaptured.amountInput).toEqual(
      expect.objectContaining({
        walletCurrency: 'BTC',
        canSetAmount: false,
        isSendingMax: false,
        maxAmount: { amount: 100000, currency: 'BTC', currencyCode: 'BTC' },
        maxAmountIsBalance: true,
        minAmount: undefined,
        convertMoneyAmount: CONVERT,
      }),
    );
  });

  it("caps and floors an lnurl amount at the service's limits", async () => {
    seedWith({ paymentType: 'lnurl', lnurlParams: { max: 900, min: 10 } });

    await renderScreen();

    expect(mockCaptured.amountInput).toEqual(
      expect.objectContaining({
        maxAmount: { amount: 900, currency: 'BTC', currencyCode: 'BTC' },
        maxAmountIsBalance: false,
        minAmount: { amount: 10, currency: 'BTC', currencyCode: 'BTC' },
      }),
    );
  });

  it('ignores lnurl params on a payment that is not lnurl', async () => {
    seedWith({ paymentType: 'lightning', lnurlParams: { max: 900, min: 10 } });

    await renderScreen();

    expect(mockCaptured.amountInput.maxAmountIsBalance).toBe(true);
    expect(mockCaptured.amountInput.minAmount).toBeUndefined();
  });

  it('applies an amount typed into the input', async () => {
    await renderScreen();
    const typed = { amount: 42, currency: 'BTC', currencyCode: 'BTC' };

    await act(() => mockCaptured.amountInput.setAmount(typed));

    expect(mockSetAmount).toHaveBeenCalledWith(typed, undefined);
    expect(mockCaptured.amountInput.unitOfAccountAmount).toEqual(typed);
  });

  it('keeps the payment as is when it cannot take an amount', async () => {
    seedWith({ withoutSetAmount: true });
    await renderScreen();
    const before = mockCaptured.amountInput.unitOfAccountAmount;

    await act(() =>
      mockCaptured.amountInput.setAmount({
        amount: 42,
        currency: 'BTC',
        currencyCode: 'BTC',
      }),
    );

    expect(mockCaptured.amountInput.unitOfAccountAmount).toBe(before);
  });

  it('offers max only when the payment can send max and is not already', async () => {
    seedWith({ canSendMax: true, isSendingMax: true });
    await renderScreen();

    expect(screen.queryByText('SendBitcoinScreen.maxAmount')).toBeNull();
  });

  it('sends the whole bitcoin balance on max', async () => {
    seedWith({ canSendMax: true });
    await renderScreen();

    await fireEvent.press(screen.getByText('SendBitcoinScreen.maxAmount'));

    expect(mockSetAmount).toHaveBeenCalledWith(
      { amount: 100000, currency: 'BTC', currencyCode: 'BTC' },
      true,
    );
    expect(screen.queryByText('SendBitcoinScreen.maxAmount')).toBeNull();
    expect(mockCaptured.amountInput.isSendingMax).toBe(true);
  });

  it('sends the whole dollar balance on max', async () => {
    seedWith({
      canSendMax: true,
      sendingWalletDescriptor: { id: USD_WALLET.id, currency: 'USD' },
    });
    await renderScreen();

    await fireEvent.press(screen.getByText('SendBitcoinScreen.maxAmount'));

    expect(mockSetAmount).toHaveBeenCalledWith(
      { amount: 5000, currency: 'USD', currencyCode: 'USD' },
      true,
    );
  });

  it('sends zero on max when the bitcoin wallet is missing', async () => {
    mockSendWallets.mockReturnValue({ ...WALLETS, btcWallet: undefined });
    seedWith({ canSendMax: true });
    await renderScreen();

    await fireEvent.press(screen.getByText('SendBitcoinScreen.maxAmount'));

    expect(mockSetAmount).toHaveBeenCalledWith(
      { amount: 0, currency: 'BTC', currencyCode: 'BTC' },
      true,
    );
  });

  it('sends zero on max when the dollar wallet is missing', async () => {
    mockSendWallets.mockReturnValue({ ...WALLETS, usdWallet: undefined });
    seedWith({
      canSendMax: true,
      sendingWalletDescriptor: { id: USD_WALLET.id, currency: 'USD' },
    });
    await renderScreen();

    await fireEvent.press(screen.getByText('SendBitcoinScreen.maxAmount'));

    expect(mockSetAmount).toHaveBeenCalledWith(
      { amount: 0, currency: 'USD', currencyCode: 'USD' },
      true,
    );
  });

  it('does nothing on max when the payment cannot take an amount', async () => {
    seedWith({ canSendMax: true, withoutSetAmount: true });
    await renderScreen();

    await fireEvent.press(screen.getByText('SendBitcoinScreen.maxAmount'));

    expect(mockSetAmount).not.toHaveBeenCalled();
    expect(screen.getByText('SendBitcoinScreen.maxAmount')).toBeTruthy();
  });
});

describe('SendBitcoinDetailsScreen fee tier', () => {
  it('hides the fee tier selector off-chain', async () => {
    await renderScreen();

    expect(screen.queryByText('fee-tier:SendBitcoinScreen.feeTier')).toBeNull();
  });

  it("shows the fee tier selector on-chain with the hook's options", async () => {
    mockFeeTier = { ...defaultFeeTier(), isOnchain: true, isQuotingFees: true };

    await renderScreen();

    expect(screen.getByText('fee-tier:SendBitcoinScreen.feeTier')).toBeTruthy();
    expect(mockCaptured.feeTierSelector).toEqual(
      expect.objectContaining({
        options: [{ value: 'medium' }],
        selected: 'medium',
        loading: true,
      }),
    );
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
    expect(screen.getByText('destination:rebuilt-for-fast')).toBeTruthy();
  });

  it('keeps the payment when the tier change rebuilds nothing', async () => {
    const setFeeTier = jest.fn(() => null);
    mockFeeTier = { ...defaultFeeTier(), isOnchain: true, setFeeTier };
    await renderScreen();

    await act(() => mockCaptured.feeTierSelector.onSelect('slow'));

    expect(setFeeTier).toHaveBeenCalledWith('slow', expect.anything());
    expect(screen.getByText('destination:alice')).toBeTruthy();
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

  it('ignores typing when the payment cannot take a memo', async () => {
    seedWith({ withoutSetMemo: true });
    await renderScreen();

    await act(() => mockCaptured.noteInput.onChangeText('dinner'));

    expect(mockSetMemo).not.toHaveBeenCalled();
    expect(mockCaptured.noteInput.value).toBe('lunch');
  });
});

describe('SendBitcoinDetailsScreen extra info and next button', () => {
  it('passes the amount status and level to the extra info', async () => {
    const amountStatus = { validAmount: false, invalidReason: 'NoAmount' };
    mockIsValidAmount.mockReturnValue(amountStatus);

    await renderScreen();

    expect(mockCaptured.extraInfo).toEqual({
      errorMessage: undefined,
      amountStatus,
      currentLevel: 'ONE',
    });
  });

  it('shows a fee error once the amount is valid', async () => {
    mockFeeTier = { ...defaultFeeTier(), feeTierErrorMessage: 'fee failed' };

    await renderScreen();

    expect(mockCaptured.extraInfo.errorMessage).toBe('fee failed');
  });

  it('withholds a non-blocking fee error while the amount is invalid', async () => {
    mockIsValidAmount.mockReturnValue({ validAmount: false });
    mockFeeTier = { ...defaultFeeTier(), feeTierErrorMessage: 'fee failed' };

    await renderScreen();

    expect(mockCaptured.extraInfo.errorMessage).toBeUndefined();
  });

  it('shows a blocking fee error even while the amount is invalid', async () => {
    mockIsValidAmount.mockReturnValue({ validAmount: false });
    mockFeeTier = {
      ...defaultFeeTier(),
      feeTierErrorMessage: 'fee failed',
      isFeeTierErrorBlocking: true,
    };

    await renderScreen();

    expect(mockCaptured.extraInfo.errorMessage).toBe('fee failed');
  });

  it('enables next for a valid payment that can be sent', async () => {
    await renderScreen();

    expect(screen.getByText('common.next')).toBeTruthy();
    expect(mockCaptured.nextButton.disabled).toBe(false);
    expect(mockCaptured.nextButton.loading).toBe(false);
    expect(typeof mockCaptured.nextButton.onPress).toBe('function');
  });

  it('disables next when there is nothing to send with', async () => {
    seedWith({ paymentType: 'lightning', sendPaymentMutation: undefined });

    await renderScreen();

    expect(mockCaptured.nextButton.disabled).toBe(true);
    expect(mockCaptured.nextButton.onPress).toBeUndefined();
  });

  it('disables next for an lnurl payment without an amount', async () => {
    seedWith({
      paymentType: 'lnurl',
      sendPaymentMutation: undefined,
      unitOfAccountAmount: undefined,
    });

    await renderScreen();

    expect(mockCaptured.nextButton.disabled).toBe(true);
    expect(mockCaptured.nextButton.onPress).toBeUndefined();
  });

  it('disables next for an invalid amount', async () => {
    mockIsValidAmount.mockReturnValue({ validAmount: false });

    await renderScreen();

    expect(mockCaptured.nextButton.disabled).toBe(true);
  });

  it('disables next while a fee error blocks the send', async () => {
    mockFeeTier = { ...defaultFeeTier(), isFeeTierErrorBlocking: true };

    await renderScreen();

    expect(mockCaptured.nextButton.disabled).toBe(true);
  });

  it('disables next while fees are being quoted', async () => {
    mockFeeTier = { ...defaultFeeTier(), isQuotingFees: true };

    await renderScreen();

    expect(mockCaptured.nextButton.disabled).toBe(true);
  });

  it('goes to confirmation with the payment when the fee is fine', async () => {
    await renderScreen();

    await pressNext();

    expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinConfirmation', {
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
    });
    expect(mockCaptured.confirmFees.isVisible).toBe(false);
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

    await act(() => mockCaptured.confirmFees.action());

    expect(mockCaptured.confirmFees.isVisible).toBe(false);
    expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinConfirmation', {
      paymentDetail: expect.objectContaining({ destination: 'alice' }),
    });
  });

  it('stays put when the high fee is declined', async () => {
    mockShouldWarn.mockReturnValue(true);
    await renderScreen();
    await pressNext();

    await act(() => mockCaptured.confirmFees.cancel());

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
    expect(mockCaptured.extraInfo.errorMessage).toBe('SendBitcoinScreen.failedToFetchLnurlInvoice');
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
    await act(() => {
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
    expect(mockCaptured.extraInfo.errorMessage).toBe(
      'SendBitcoinScreen.lnurlInvoiceIncorrectAmount',
    );
  });

  it('reports and shows a failed invoice request', async () => {
    const failure = new Error('service down');
    mockRequestInvoiceWithServiceParams.mockRejectedValue(failure);
    seedLnurl();
    await renderScreen();

    await pressNext();

    expect(mockReportError).toHaveBeenCalledWith('send-bitcoin-details', failure);
    expect(mockCaptured.extraInfo.errorMessage).toBe('SendBitcoinScreen.failedToFetchLnurlInvoice');
    expect(mockCaptured.nextButton.loading).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows the fetch error ahead of any fee error', async () => {
    mockFeeTier = { ...defaultFeeTier(), feeTierErrorMessage: 'fee failed' };
    seedLnurl({ lnurlParams: undefined });
    await renderScreen();
    expect(mockCaptured.extraInfo.errorMessage).toBe('fee failed');

    await pressNext();

    expect(mockCaptured.extraInfo.errorMessage).toBe('SendBitcoinScreen.failedToFetchLnurlInvoice');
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
    });
  });
});
