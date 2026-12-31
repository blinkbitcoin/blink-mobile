import {
  SLIDER_PAN_TEST_ID,
  SLIDER_TRACK_TEST_ID,
} from '@app/components/atomic/blink-slider-button/blink-slider-button';
import { HomeAuthedDocument, WalletCurrency } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { resumeLockDecision } from '@app/navigation/resume-lock-decision';
import { ConversionConfirmationScreen } from '@app/screens/conversion-flow';
import { useNavigation } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { AppState, type AppStateStatus, Text, TouchableOpacity } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const conversionQueryMock = jest.fn(() => ({
  data: {
    me: {
      id: 'user-id',
      defaultAccount: {
        id: 'account-id',
        wallets: [
          {
            id: 'btc-wallet-id',
            walletCurrency: 'BTC',
            balance: 100000,
            __typename: 'BTCWallet',
          },
          {
            id: 'usd-wallet-id',
            walletCurrency: 'USD',
            balance: 5000,
            __typename: 'UsdWallet',
          },
        ],
        __typename: 'ConsumerAccount',
      },
      __typename: 'User',
    },
  },
}));

const intraLedgerMutationMock = jest.fn(() =>
  Promise.resolve({
    data: {
      intraLedgerPaymentSend: {
        status: 'SUCCESS',
        errors: [],
      },
    },
  }),
);

const intraLedgerUsdMutationMock = jest.fn(() =>
  Promise.resolve({
    data: {
      intraLedgerUsdPaymentSend: {
        status: 'SUCCESS',
        errors: [],
      },
    },
  }),
);

jest.mock('@app/graphql/generated', () => {
  const actual = jest.requireActual('@app/graphql/generated');
  return {
    ...actual,
    useConversionScreenQuery: () => conversionQueryMock(),
    useIntraLedgerPaymentSendMutation: () => [intraLedgerMutationMock, { loading: false }],
    useIntraLedgerUsdPaymentSendMutation: () => [intraLedgerUsdMutationMock, { loading: false }],
  };
});

const priceConversionMock = jest.fn(() => ({
  convertMoneyAmount: (
    moneyAmount: { amount: number; currency: string; currencyCode?: string },
    toCurrency: WalletCurrency,
  ) => ({
    amount: moneyAmount.amount,
    currency: toCurrency,
    currencyCode: toCurrency,
  }),
  displayCurrency: 'USD',
  toDisplayMoneyAmount: () => ({ amount: 1, currency: 'USD' }),
  usdPerSat: '0.00000001',
}));

jest.mock('@app/hooks', () => {
  const actual = jest.requireActual('@app/hooks');
  return {
    ...actual,
    usePriceConversion: () => priceConversionMock(),
    SATS_PER_BTC: 100000000,
  };
});

const displayCurrencyMock = jest.fn(() => ({
  displayCurrency: 'USD',
  formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
    `$${moneyAmount.amount}`,
  moneyAmountToDisplayCurrencyString: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
    `$${moneyAmount.amount}`,
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => displayCurrencyMock(),
}));

const mockIsScreenFocused = jest.fn(() => true);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: jest.fn(),
  useIsFocused: () => mockIsScreenFocused(),
}));

jest.mock('react-native-haptic-feedback', () => ({
  trigger: jest.fn(),
}));

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: jest.fn(),
    log: jest.fn(),
  })),
);

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

jest.mock('@app/utils/analytics', () => ({
  logConversionAttempt: jest.fn(),
  logConversionResult: jest.fn(),
}));

const mockUseActiveWallet: jest.Mock<{
  isSelfCustodial: boolean;
  wallets: unknown[];
}> = jest.fn(() => ({ isSelfCustodial: false, wallets: [] }));

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockUseActiveWallet(),
}));

/** Whether the confirmation is the screen the member is on. */
const isFocusedMock = jest.fn(() => true);

/** The screen's focus listeners, as navigation holds them while it's mounted. */
const focusListeners = new Set<() => void>();
const addListenerMock = jest.fn((_event: string, listener: () => void) => {
  focusListeners.add(listener);
  return () => focusListeners.delete(listener);
});
const focusAgain = () => {
  for (const listener of focusListeners) listener();
};

const mockSelfCustodialConversion = jest.fn();

const mockCardTopUpExecute = jest.fn();
const mockCardTopUp = jest.fn();
jest.mock('@app/screens/conversion-flow/hooks/use-card-top-up', () => ({
  useCardTopUp: (...args: unknown[]) => mockCardTopUp(...args),
}));

const mockCardWithdrawalExecute = jest.fn();
const mockCardWithdrawal = jest.fn();
jest.mock('@app/screens/conversion-flow/hooks/use-card-withdrawal', () => ({
  useCardWithdrawal: (...args: unknown[]) => mockCardWithdrawal(...args),
}));

jest.mock('@app/screens/conversion-flow/hooks/self-custodial/use-conversion', () => ({
  useSelfCustodialConversion: (...args: unknown[]) => mockSelfCustodialConversion(...args),
}));

/** Set by the one case that needs the real slider: the requote swipe, whose onSwipe
 *  settles at once. */
let mockUseRealSlider = false;

/** Ends every lock decision a case started, so none outlives it. */
const openDecisions: (() => void)[] = [];
const startLockDecision = () => {
  const endDecision = resumeLockDecision.start();
  openDecisions.push(endDecision);
  return endDecision;
};
afterEach(() => {
  for (const endDecision of openDecisions.splice(0)) endDecision();
});

/** The mocked slider's latest props, so a case can swipe even where a disabled slider
 *  takes no press: the screen's own guard is then the one under test. */
const mockSliderProps: { current?: { onSwipe: () => void; disabled?: boolean } } = {};

jest.mock('@app/components/atomic/blink-slider-button/blink-slider-button', () => {
  type Props = { onSwipe: () => void; initialText: string; disabled?: boolean };
  const actual = jest.requireActual(
    '@app/components/atomic/blink-slider-button/blink-slider-button',
  );
  const RealBlinkSliderButton = actual.default as React.ComponentType<Props>;

  const MockBlinkSliderButton = (props: Props) => {
    mockSliderProps.current = props;
    return mockUseRealSlider ? (
      <RealBlinkSliderButton {...props} />
    ) : (
      <TouchableOpacity onPress={props.onSwipe} disabled={props.disabled}>
        <Text>{props.initialText}</Text>
      </TouchableOpacity>
    );
  };

  return { ...actual, __esModule: true, default: MockBlinkSliderButton };
});

// The real slider's busy border runs a frame loop; the arc is not under test here.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-reanimated'),
  useFrameCallback: jest.fn(),
}));

describe('conversion-confirmation-screen', () => {
  let LL: ReturnType<typeof i18nObject>;
  const dispatchMock = jest.fn();

  beforeAll(() => {
    loadLocale('en');
  });

  beforeEach(() => {
    LL = i18nObject('en');
    jest.clearAllMocks();
    (useNavigation as jest.Mock).mockReturnValue({
      dispatch: dispatchMock,
      isFocused: isFocusedMock,
      addListener: addListenerMock,
    });
    mockUseActiveWallet.mockReturnValue({ isSelfCustodial: false, wallets: [] });
    mockCardTopUp.mockReturnValue({ execute: mockCardTopUpExecute, loading: false });
    mockCardWithdrawal.mockReturnValue({
      execute: mockCardWithdrawalExecute,
      loading: false,
    });
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: false,
      hasQuoteError: false,
      feeText: '',
      adjustmentText: null,
      canExecute: false,
      loading: false,
      execute: jest.fn(),
    });
  });

  it('renders BTC to USD texts', async () => {
    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    const transferText = LL.ConversionConfirmationScreen.transferButtonText({
      fromWallet: LL.common.bitcoin(),
      toWallet: LL.common.dollar(),
    });
    const infoText = LL.ConversionConfirmationScreen.infoDollar();

    expect(conversionQueryMock).toHaveBeenCalled();
    expect(priceConversionMock).toHaveBeenCalled();
    expect(displayCurrencyMock).toHaveBeenCalled();

    expect(screen.getByText(transferText)).toBeTruthy();
    expect(screen.getByText(infoText)).toBeTruthy();
  });

  it('renders USD to BTC texts', async () => {
    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Usd,
        toBalance: WalletCurrency.Btc,
        moneyAmount: {
          amount: 5000,
          currency: WalletCurrency.Usd,
          currencyCode: WalletCurrency.Usd,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    const transferText = LL.ConversionConfirmationScreen.transferButtonText({
      fromWallet: LL.common.dollar(),
      toWallet: LL.common.bitcoin(),
    });
    const infoText = LL.ConversionConfirmationScreen.infoBitcoin();

    expect(screen.getByText(transferText)).toBeTruthy();
    expect(screen.getByText(infoText)).toBeTruthy();
  });

  it('shows conversion rate', async () => {
    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    expect(screen.getByText('1 BTC = $100000000')).toBeTruthy();
  });

  it('shows from and to amounts for BTC to USD', async () => {
    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    expect(screen.getAllByText('$10000').length).toBeGreaterThanOrEqual(2);
  });

  it('sends BTC conversion on swipe', async () => {
    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.bitcoin(),
          toWallet: LL.common.dollar(),
        }),
      ),
    );

    await waitFor(() => {
      expect(intraLedgerMutationMock).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'btc-wallet-id',
            recipientWalletId: 'usd-wallet-id',
            amount: 10000,
          },
        },
        refetchQueries: [HomeAuthedDocument],
      });
    });

    expect(dispatchMock).toHaveBeenCalled();
    const resetAction = dispatchMock.mock.calls[0][0]({ routes: [], index: 0 });
    expect(resetAction.payload.routes).toEqual([
      { name: 'Primary' },
      { name: 'conversionSuccess' },
    ]);
  });

  it('sends USD conversion on swipe', async () => {
    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Usd,
        toBalance: WalletCurrency.Btc,
        moneyAmount: {
          amount: 5000,
          currency: WalletCurrency.Usd,
          currencyCode: WalletCurrency.Usd,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.dollar(),
          toWallet: LL.common.bitcoin(),
        }),
      ),
    );

    await waitFor(() => {
      expect(intraLedgerUsdMutationMock).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'usd-wallet-id',
            recipientWalletId: 'btc-wallet-id',
            amount: 5000,
          },
        },
        refetchQueries: [HomeAuthedDocument],
      });
    });

    expect(dispatchMock).toHaveBeenCalled();
  });

  it('hands off to the migration entry after a migration conversion', async () => {
    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Usd,
        toBalance: WalletCurrency.Btc,
        moneyAmount: {
          amount: 5000,
          currency: WalletCurrency.Usd,
          currencyCode: WalletCurrency.Usd,
        },
        drainConversion: 'migration',
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.dollar(),
          toWallet: LL.common.bitcoin(),
        }),
      ),
    );

    await waitFor(() => {
      expect(dispatchMock).toHaveBeenCalled();
    });
    const resetAction = dispatchMock.mock.calls[0][0]({ routes: [], index: 0 });
    expect(resetAction.payload.routes).toEqual([
      { name: 'Primary' },
      { name: 'conversionSuccess', params: { returnTo: 'migration' } },
    ]);
  });
});

describe('conversion-confirmation-screen — prices not loaded', () => {
  beforeAll(() => {
    loadLocale('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (useNavigation as jest.Mock).mockReturnValue({
      dispatch: jest.fn(),
      isFocused: isFocusedMock,
      addListener: addListenerMock,
    });
    mockUseActiveWallet.mockReturnValue({ isSelfCustodial: false, wallets: [] });
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: false,
      hasQuoteError: false,
      feeText: '',
      adjustmentText: null,
      canExecute: false,
      loading: false,
      execute: jest.fn(),
    });
  });

  it('renders nothing while no price converter is available', async () => {
    const defaultPriceConversion = priceConversionMock();
    priceConversionMock.mockReturnValue({
      ...defaultPriceConversion,
      convertMoneyAmount: undefined as never,
    });
    const LL = i18nObject('en');
    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    try {
      await render(
        <ContextForScreen>
          <ConversionConfirmationScreen route={route} />
        </ContextForScreen>,
      );

      expect(screen.queryByText(/1 BTC =/)).toBeNull();
      expect(
        screen.queryByText(
          LL.ConversionConfirmationScreen.transferButtonText({
            fromWallet: LL.common.bitcoin(),
            toWallet: LL.common.dollar(),
          }),
        ),
      ).toBeNull();
    } finally {
      priceConversionMock.mockReturnValue(defaultPriceConversion);
    }
  });
});

describe('conversion-confirmation-screen — self-custodial submit path', () => {
  let LL: ReturnType<typeof i18nObject>;
  const dispatchMock = jest.fn();
  const selfCustodialWallets = [
    {
      id: 'self-custodial-btc-wallet',
      walletCurrency: WalletCurrency.Btc,
      balance: { amount: 100000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      transactions: [],
    },
    {
      id: 'self-custodial-usd-wallet',
      walletCurrency: WalletCurrency.Usd,
      balance: { amount: 50000, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      transactions: [],
    },
  ];

  beforeAll(() => {
    loadLocale('en');
  });

  beforeEach(() => {
    LL = i18nObject('en');
    jest.clearAllMocks();
    (useNavigation as jest.Mock).mockReturnValue({
      dispatch: dispatchMock,
      isFocused: isFocusedMock,
      addListener: addListenerMock,
    });
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      wallets: selfCustodialWallets,
    });
  });

  it('renders the self-custodial fee row with the feeText returned by useSelfCustodialConversion', async () => {
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: false,
      hasQuoteError: false,
      feeText: '$0.05',
      adjustmentText: null,
      canExecute: true,
      loading: false,
      execute: jest.fn(),
    });

    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    expect(screen.getByText('$0.05')).toBeTruthy();
  });

  /** From 0.32 the provider rounds dollars down to the cent: the quote can deliver a cent
   *  under the amount at the price, and the confirm shows what it delivers. */
  it('shows what the self-custodial quote delivers, not the amount at the price', async () => {
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: false,
      hasQuoteError: false,
      feeText: '',
      toAmount: { amount: 9990, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      adjustmentText: null,
      canExecute: true,
      loading: false,
      execute: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen
          route={{
            key: 'conversionConfirmation',
            name: 'conversionConfirmation',
            params: {
              fromBalance: WalletCurrency.Btc,
              toBalance: WalletCurrency.Usd,
              moneyAmount: {
                amount: 10000,
                currency: WalletCurrency.Btc,
                currencyCode: WalletCurrency.Btc,
              },
            },
          }}
        />
      </ContextForScreen>,
    );

    expect(screen.getByText('$9990')).toBeTruthy();
  });

  it('invokes nonCustodialConversion.execute and resets navigation to conversionSuccess on success', async () => {
    const executeMock = jest.fn();
    mockSelfCustodialConversion.mockImplementation((params: { onSuccess: () => void }) => {
      executeMock.mockImplementation(async () => {
        params.onSuccess();
      });
      return {
        isQuoting: false,
        hasQuoteError: false,
        feeText: '$0.05',
        adjustmentText: null,
        canExecute: true,
        loading: false,
        errorMessage: undefined,
        execute: executeMock,
      };
    });

    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.bitcoin(),
          toWallet: LL.common.dollar(),
        }),
      ),
    );

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledTimes(1);
    });
    expect(dispatchMock).toHaveBeenCalled();
    expect(intraLedgerMutationMock).not.toHaveBeenCalled();
    expect(intraLedgerUsdMutationMock).not.toHaveBeenCalled();
  });

  it('does not navigate when nonCustodialConversion.execute reports failure', async () => {
    const executeMock = jest.fn().mockResolvedValue({
      status: 'failed',
      message: 'SDK rejected',
    });
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: false,
      hasQuoteError: false,
      feeText: '$0.05',
      adjustmentText: null,
      canExecute: true,
      loading: false,
      execute: executeMock,
    });

    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Usd,
        toBalance: WalletCurrency.Btc,
        moneyAmount: {
          amount: 5000,
          currency: WalletCurrency.Usd,
          currencyCode: WalletCurrency.Usd,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.dollar(),
          toWallet: LL.common.bitcoin(),
        }),
      ),
    );

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledTimes(1);
    });
    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it('retries the quote on swipe after a quote error instead of executing', async () => {
    const executeMock = jest.fn();
    const requoteMock = jest.fn();
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: false,
      hasQuoteError: true,
      feeText: '',
      adjustmentText: null,
      canExecute: false,
      loading: false,
      execute: executeMock,
      requote: requoteMock,
    });

    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.bitcoin(),
          toWallet: LL.common.dollar(),
        }),
      ),
    );

    await waitFor(() => {
      expect(requoteMock).toHaveBeenCalledTimes(1);
    });
    expect(executeMock).not.toHaveBeenCalled();
  });

  describe('with the real slider', () => {
    beforeEach(() => {
      mockUseRealSlider = true;
    });

    afterEach(() => {
      mockUseRealSlider = false;
    });

    // requote() returns at once, so isLoading never turns on between the two swipes.
    const renderRequoting = async () => {
      const requoteMock = jest.fn();
      mockSelfCustodialConversion.mockReturnValue({
        isQuoting: false,
        hasQuoteError: true,
        feeText: '',
        adjustmentText: null,
        canExecute: false,
        loading: false,
        execute: jest.fn(),
        requote: requoteMock,
      });

      await render(
        <ContextForScreen>
          <ConversionConfirmationScreen
            route={{
              key: 'conversionConfirmation',
              name: 'conversionConfirmation',
              params: {
                fromBalance: WalletCurrency.Btc,
                toBalance: WalletCurrency.Usd,
                moneyAmount: {
                  amount: 10000,
                  currency: WalletCurrency.Btc,
                  currencyCode: WalletCurrency.Btc,
                },
              },
            }}
          />
        </ContextForScreen>,
      );
      return requoteMock;
    };

    it('re-quotes again on a second drag after a requote', async () => {
      const requoteMock = await renderRequoting();
      await fireEvent(screen.getByTestId(SLIDER_TRACK_TEST_ID), 'layout', {
        nativeEvent: { layout: { width: 350, height: 60, x: 0, y: 0 } },
      });
      // Gesture handler applies the new width on its next setImmediate.
      await act(
        () =>
          new Promise((resolve) => {
            setImmediate(resolve);
          }),
      );

      const drag = async () =>
        await act(async () => {
          fireGestureHandler(getByGestureTestId(SLIDER_PAN_TEST_ID), [
            { state: State.BEGAN, translationX: 0 },
            { state: State.ACTIVE, translationX: 0 },
            { state: State.ACTIVE, translationX: 290 },
            { state: State.END, translationX: 290 },
          ]);
        });

      await drag();
      await drag();

      expect(requoteMock).toHaveBeenCalledTimes(2);
    });

    it('re-quotes again on a second activate after a requote', async () => {
      const requoteMock = await renderRequoting();

      // A screen reader's activate commits the same way a full slide does.
      const activate = async () =>
        await act(async () => {
          await fireEvent(screen.getByTestId('slider'), 'accessibilityAction', {
            nativeEvent: { actionName: 'activate' },
          });
        });

      await activate();
      await activate();

      expect(requoteMock).toHaveBeenCalledTimes(2);
    });
  });

  it('keeps the slider disabled while the quote is still pending', async () => {
    const executeMock = jest.fn();
    const requoteMock = jest.fn();
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: true,
      hasQuoteError: false,
      feeText: '',
      adjustmentText: null,
      canExecute: false,
      loading: false,
      execute: executeMock,
      requote: requoteMock,
    });

    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.bitcoin(),
          toWallet: LL.common.dollar(),
        }),
      ),
    );

    expect(executeMock).not.toHaveBeenCalled();
    expect(requoteMock).not.toHaveBeenCalled();
  });

  it('renders nothing while the wallets are unavailable', async () => {
    mockUseActiveWallet.mockReturnValue({ isSelfCustodial: true, wallets: [] });

    const route = {
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance: WalletCurrency.Btc,
        toBalance: WalletCurrency.Usd,
        moneyAmount: {
          amount: 10000,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    } as const;

    await render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

    expect(
      screen.queryByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.bitcoin(),
          toWallet: LL.common.dollar(),
        }),
      ),
    ).toBeNull();
  });
});

describe('conversion-confirmation-screen with the Card Balance', () => {
  let LL: ReturnType<typeof i18nObject>;
  const dispatchMock = jest.fn();
  const plainDisplayCurrency = displayCurrencyMock.getMockImplementation();

  afterEach(() => {
    if (plainDisplayCurrency) displayCurrencyMock.mockImplementation(plainDisplayCurrency);
  });

  beforeAll(() => {
    loadLocale('en');
  });

  beforeEach(() => {
    LL = i18nObject('en');
    jest.clearAllMocks();
    isFocusedMock.mockReturnValue(true);
    mockIsScreenFocused.mockReturnValue(true);
    focusListeners.clear();
    (useNavigation as jest.Mock).mockReturnValue({
      dispatch: dispatchMock,
      isFocused: isFocusedMock,
      addListener: addListenerMock,
    });
    mockUseActiveWallet.mockReturnValue({ isSelfCustodial: false, wallets: [] });
    mockCardTopUp.mockReturnValue({ execute: mockCardTopUpExecute, loading: false });
    mockCardWithdrawal.mockReturnValue({
      execute: mockCardWithdrawalExecute,
      loading: false,
    });
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: false,
      hasQuoteError: false,
      feeText: '',
      adjustmentText: null,
      canExecute: false,
      loading: false,
      execute: jest.fn(),
    });
  });

  const routeFor = (
    fromBalance: 'BTC' | 'USD' | 'CARD',
    toBalance: 'BTC' | 'USD' | 'CARD',
    amount = 21420,
  ) =>
    ({
      key: 'conversionConfirmation',
      name: 'conversionConfirmation',
      params: {
        fromBalance,
        toBalance,
        moneyAmount: {
          amount,
          currency: WalletCurrency.Btc,
          currencyCode: WalletCurrency.Btc,
        },
      },
    }) as const;

  const renderWith = (route: React.ComponentProps<typeof ConversionConfirmationScreen>['route']) =>
    render(
      <ContextForScreen>
        <ConversionConfirmationScreen route={route} />
      </ContextForScreen>,
    );

  it('moves sats into the Card Balance as they are, with no estimate', async () => {
    const marksEstimates = ({
      moneyAmount,
      isApproximate,
    }: {
      moneyAmount: { amount: number };
      isApproximate?: boolean;
    }) => `${isApproximate ? '~ ' : ''}$${moneyAmount.amount}`;
    displayCurrencyMock.mockImplementation(() => ({
      displayCurrency: 'USD',
      formatMoneyAmount: marksEstimates,
      moneyAmountToDisplayCurrencyString: marksEstimates,
    }));
    await renderWith(routeFor('BTC', 'CARD'));

    expect(screen.getByText(LL.common.card())).toBeTruthy();
    expect(screen.getAllByText('$21420')).toHaveLength(2);
    expect(screen.getAllByText('~ $21420')).toHaveLength(1);
    expect(screen.queryByText(LL.ConversionConfirmationScreen.infoBitcoin())).toBeNull();
    expect(screen.queryByText(LL.ConversionConfirmationScreen.infoDollar())).toBeNull();
    expect(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.bitcoin(),
          toWallet: LL.common.card(),
        }),
      ),
    ).toBeTruthy();
  });

  it('tops the card up from the Bitcoin wallet on swipe', async () => {
    await renderWith(routeFor('BTC', 'CARD'));

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.bitcoin(),
          toWallet: LL.common.card(),
        }),
      ),
    );

    await waitFor(() => {
      expect(mockCardTopUpExecute).toHaveBeenCalledWith({
        walletId: 'btc-wallet-id',
        amountSats: 21420,
      });
    });
    expect(intraLedgerMutationMock).not.toHaveBeenCalled();
  });

  /** A card move is custodial: a self-custodial quote still held from another session
   *  never sets the sats it sends. */
  it('tops the card up with its own sats while a self-custodial quote is still held', async () => {
    mockSelfCustodialConversion.mockReturnValue({
      isQuoting: false,
      hasQuoteError: false,
      feeText: '',
      toAmount: { amount: 9990, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      adjustmentText: null,
      canExecute: false,
      loading: false,
      execute: jest.fn(),
    });
    await renderWith(routeFor('BTC', 'CARD'));

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.bitcoin(),
          toWallet: LL.common.card(),
        }),
      ),
    );

    await waitFor(() => {
      expect(mockCardTopUpExecute).toHaveBeenCalledWith({
        walletId: 'btc-wallet-id',
        amountSats: 21420,
      });
    });
  });

  const successRouteAfter = (outcome?: 'done' | 'onItsWay') => {
    const [{ onSuccess }] = mockCardTopUp.mock.calls[0] as [
      { onSuccess: (outcome?: 'done' | 'onItsWay') => void },
    ];
    onSuccess(outcome);
    const reset = dispatchMock.mock.calls[0][0]({ routes: [], index: 0 });
    return reset.payload.routes[1];
  };

  it('shows a card move blink-card still has to finish on its way', async () => {
    await renderWith(routeFor('BTC', 'CARD'));

    expect(successRouteAfter('onItsWay')).toEqual({
      name: 'conversionSuccess',
      params: { isOnItsWay: true },
    });
  });

  it("shows a card move that's done as the usual success", async () => {
    await renderWith(routeFor('BTC', 'CARD'));

    expect(successRouteAfter('done')).toEqual({ name: 'conversionSuccess' });
  });

  it('tops the card up from the Dollar wallet with the sats the amount buys', async () => {
    await renderWith(routeFor('USD', 'CARD'));

    expect(screen.getByText(LL.ConversionConfirmationScreen.infoDollar())).toBeTruthy();
    expect(screen.queryByText(LL.ConversionConfirmationScreen.infoBitcoin())).toBeNull();
    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.dollar(),
          toWallet: LL.common.card(),
        }),
      ),
    );

    await waitFor(() => {
      expect(mockCardTopUpExecute).toHaveBeenCalledWith({
        walletId: 'usd-wallet-id',
        amountSats: 21420,
      });
    });
  });

  it('marks the dollars a top-up takes as the estimate, and its sats as exact', async () => {
    const marksEstimates = ({
      moneyAmount,
      isApproximate,
    }: {
      moneyAmount: { amount: number; currency?: string };
      isApproximate?: boolean;
    }) => `${isApproximate ? '~ ' : ''}${moneyAmount.currency} ${moneyAmount.amount}`;
    displayCurrencyMock.mockImplementation(() => ({
      displayCurrency: 'USD',
      formatMoneyAmount: marksEstimates,
      moneyAmountToDisplayCurrencyString: marksEstimates,
    }));
    await renderWith(routeFor('USD', 'CARD'));

    expect(screen.getByText('~ USD 21420')).toBeTruthy();
    expect(screen.getByText('BTC 21420')).toBeTruthy();
  });

  describe('when the price moves while the confirmation is open', () => {
    const plainPriceConversion = priceConversionMock.getMockImplementation();
    let satsPerCent = 10;

    beforeEach(() => {
      satsPerCent = 10;
      priceConversionMock.mockImplementation(() => ({
        convertMoneyAmount: (
          moneyAmount: { amount: number; currency: string; currencyCode?: string },
          toCurrency: WalletCurrency,
        ) => {
          const isCentsToSats =
            moneyAmount.currency === WalletCurrency.Usd && toCurrency === WalletCurrency.Btc;
          const amount = isCentsToSats ? moneyAmount.amount * satsPerCent : moneyAmount.amount;
          return { amount, currency: toCurrency, currencyCode: toCurrency };
        },
        displayCurrency: 'USD',
        toDisplayMoneyAmount: () => ({ amount: 1, currency: 'USD' }),
        usdPerSat: '0.00000001',
      }));
    });

    afterEach(() => {
      if (plainPriceConversion) priceConversionMock.mockImplementation(plainPriceConversion);
    });

    const dollarRoute = (toBalance: 'CARD' | 'BTC', fromBalance: 'USD' | 'CARD') =>
      ({
        key: 'conversionConfirmation',
        name: 'conversionConfirmation',
        params: {
          fromBalance,
          toBalance,
          moneyAmount: {
            amount: 500,
            currency: WalletCurrency.Usd,
            currencyCode: WalletCurrency.Usd,
          },
        },
      }) as const;

    const swipe = (fromWallet: string, toWallet: string) =>
      fireEvent.press(
        screen.getByText(
          LL.ConversionConfirmationScreen.transferButtonText({ fromWallet, toWallet }),
        ),
      );

    it('retries a top-up with the sats priced when it opened', async () => {
      const route = dollarRoute('CARD', 'USD');
      await renderWith(route);
      await swipe(LL.common.dollar(), LL.common.card());
      await waitFor(() => {
        expect(mockCardTopUpExecute).toHaveBeenCalledTimes(1);
      });

      satsPerCent = 12;
      await screen.rerender(
        <ContextForScreen>
          <ConversionConfirmationScreen route={route} />
        </ContextForScreen>,
      );
      await swipe(LL.common.dollar(), LL.common.card());

      await waitFor(() => {
        expect(mockCardTopUpExecute).toHaveBeenCalledTimes(2);
      });
      expect(mockCardTopUpExecute).toHaveBeenNthCalledWith(1, {
        walletId: 'usd-wallet-id',
        amountSats: 5000,
      });
      expect(mockCardTopUpExecute).toHaveBeenNthCalledWith(2, {
        walletId: 'usd-wallet-id',
        amountSats: 5000,
      });
    });

    it('waits for a price that converts the amount before the move can go out', async () => {
      satsPerCent = NaN;
      const route = dollarRoute('CARD', 'USD');
      await renderWith(route);
      await swipe(LL.common.dollar(), LL.common.card());
      expect(mockCardTopUpExecute).not.toHaveBeenCalled();

      satsPerCent = 10;
      await screen.rerender(
        <ContextForScreen>
          <ConversionConfirmationScreen route={route} />
        </ContextForScreen>,
      );
      await swipe(LL.common.dollar(), LL.common.card());

      await waitFor(() => {
        expect(mockCardTopUpExecute).toHaveBeenCalledWith({
          walletId: 'usd-wallet-id',
          amountSats: 5000,
        });
      });
    });

    it('retries a move off the card with the sats priced when it opened', async () => {
      const route = dollarRoute('BTC', 'CARD');
      await renderWith(route);
      await swipe(LL.common.card(), LL.common.bitcoin());
      await waitFor(() => {
        expect(mockCardWithdrawalExecute).toHaveBeenCalledTimes(1);
      });

      satsPerCent = 12;
      await screen.rerender(
        <ContextForScreen>
          <ConversionConfirmationScreen route={route} />
        </ContextForScreen>,
      );
      await swipe(LL.common.card(), LL.common.bitcoin());

      await waitFor(() => {
        expect(mockCardWithdrawalExecute).toHaveBeenCalledTimes(2);
      });
      expect(mockCardWithdrawalExecute).toHaveBeenNthCalledWith(1, { amountSats: 5000 });
      expect(mockCardWithdrawalExecute).toHaveBeenNthCalledWith(2, { amountSats: 5000 });
    });
  });

  it('moves sats off the Card Balance on swipe', async () => {
    await renderWith(routeFor('CARD', 'BTC'));

    await fireEvent.press(
      screen.getByText(
        LL.ConversionConfirmationScreen.transferButtonText({
          fromWallet: LL.common.card(),
          toWallet: LL.common.bitcoin(),
        }),
      ),
    );

    await waitFor(() => {
      expect(mockCardWithdrawalExecute).toHaveBeenCalledWith({ amountSats: 21420 });
    });
    expect(mockCardTopUpExecute).not.toHaveBeenCalled();
    expect(intraLedgerMutationMock).not.toHaveBeenCalled();
  });

  it('shows why a top-up failed', async () => {
    mockCardTopUp.mockReturnValue({
      execute: mockCardTopUpExecute,
      loading: false,
      errorMessage: 'Please wait 22 seconds and try again.',
    });
    await renderWith(routeFor('BTC', 'CARD'));

    expect(screen.getByText('Please wait 22 seconds and try again.')).toBeTruthy();
  });

  it('shows why a move off the card failed', async () => {
    mockCardWithdrawal.mockReturnValue({
      execute: mockCardWithdrawalExecute,
      loading: false,
      errorMessage: "Your Card Balance doesn't cover this amount.",
    });
    await renderWith(routeFor('CARD', 'BTC'));

    expect(screen.getByText("Your Card Balance doesn't cover this amount.")).toBeTruthy();
  });

  it('goes to the success screen once the move is done', async () => {
    await renderWith(routeFor('BTC', 'CARD'));

    const { onSuccess } = mockCardTopUp.mock.calls[0][0] as { onSuccess: () => void };
    await act(() => onSuccess());

    const resetAction = dispatchMock.mock.calls[0][0]({ routes: [], index: 0 });
    expect(resetAction.payload.routes.map((r: { name: string }) => r.name)).toEqual([
      'Primary',
      'conversionSuccess',
    ]);
  });

  it("shows a success that lands while another screen covers the confirmation once it's back", async () => {
    await renderWith(routeFor('BTC', 'CARD'));
    isFocusedMock.mockReturnValue(false);

    const { onSuccess } = mockCardTopUp.mock.calls[0][0] as { onSuccess: () => void };
    await act(() => onSuccess());
    expect(dispatchMock).not.toHaveBeenCalled();

    isFocusedMock.mockReturnValue(true);
    await act(() => focusAgain());

    const resetAction = dispatchMock.mock.calls[0][0]({ routes: [], index: 0 });
    expect(resetAction.payload.routes.map((r: { name: string }) => r.name)).toEqual([
      'Primary',
      'conversionSuccess',
    ]);
  });

  it('leaves the member where they are when a move ends after they left the confirmation', async () => {
    const { unmount } = await renderWith(routeFor('BTC', 'CARD'));
    isFocusedMock.mockReturnValue(false);
    await unmount();

    const { onSuccess } = mockCardTopUp.mock.calls[0][0] as { onSuccess: () => void };
    await act(() => onSuccess());
    await act(() => focusAgain());

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  describe("a card move's outcome, seen", () => {
    const outcomeShown = jest.fn(() => Promise.resolve());
    const withSeen = () =>
      mockCardTopUp.mockReturnValue({
        execute: mockCardTopUpExecute,
        loading: false,
        outcomeShown,
      });
    const succeed = async () => {
      const { onSuccess } = mockCardTopUp.mock.calls[0][0] as { onSuccess: () => void };
      await act(() => onSuccess());
    };

    it('is kept once the success screen shows it', async () => {
      withSeen();
      await renderWith(routeFor('BTC', 'CARD'));

      await succeed();

      expect(outcomeShown).toHaveBeenCalledTimes(1);
      expect(dispatchMock).toHaveBeenCalledTimes(1);
    });

    it("waits while another screen covers the confirmation, and is kept once it's back", async () => {
      withSeen();
      await renderWith(routeFor('BTC', 'CARD'));
      isFocusedMock.mockReturnValue(false);

      await succeed();
      expect(outcomeShown).not.toHaveBeenCalled();

      isFocusedMock.mockReturnValue(true);
      await act(() => focusAgain());
      expect(outcomeShown).toHaveBeenCalledTimes(1);
    });

    /** The app in the background as the move ends, and maybe closed before the member
     *  comes back: nothing counts as seen until they do. */
    describe('with the app in the background', () => {
      let appState: AppStateStatus = 'background';
      let onAppStateChange: (state: AppStateStatus) => void = () => undefined;
      const originalCurrentState = Object.getOwnPropertyDescriptor(AppState, 'currentState');
      beforeEach(() => {
        jest.useFakeTimers();
        appState = 'background';
        Object.defineProperty(AppState, 'currentState', {
          get: () => appState,
          configurable: true,
        });
        jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
          onAppStateChange = listener;
          return { remove: jest.fn() };
        });
      });
      afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        if (originalCurrentState) {
          Object.defineProperty(AppState, 'currentState', originalCurrentState);
        }
      });

      /** The wrapper hears of the return first, and starts deciding whether to lock. */
      const returnDeciding = async () => {
        appState = 'active';
        const endDecision = startLockDecision();
        await act(() => onAppStateChange('active'));
        return endDecision;
      };
      const nextTick = () =>
        act(() => {
          jest.advanceTimersByTime(0);
        });

      it('waits, and is kept once the app is back in the foreground', async () => {
        withSeen();
        await renderWith(routeFor('BTC', 'CARD'));

        await succeed();
        expect(outcomeShown).not.toHaveBeenCalled();
        expect(dispatchMock).not.toHaveBeenCalled();

        appState = 'active';
        await act(() => onAppStateChange('active'));
        expect(outcomeShown).not.toHaveBeenCalled();
        await nextTick();

        expect(outcomeShown).toHaveBeenCalledTimes(1);
        expect(dispatchMock).toHaveBeenCalledTimes(1);
      });

      it('waits for the app lock however long it takes to decide, and is kept once it let the app be', async () => {
        withSeen();
        await renderWith(routeFor('BTC', 'CARD'));
        await succeed();

        const endDecision = await returnDeciding();
        await act(() => {
          jest.advanceTimersByTime(5000);
        });
        expect(outcomeShown).not.toHaveBeenCalled();

        await act(() => endDecision());
        await nextTick();

        expect(outcomeShown).toHaveBeenCalledTimes(1);
        expect(dispatchMock).toHaveBeenCalledTimes(1);
      });

      /** Past the grace period, the app lock covers the confirmation on its return. */
      it('waits for the app lock, and is kept once the confirmation is back after the unlock', async () => {
        withSeen();
        await renderWith(routeFor('BTC', 'CARD'));
        await succeed();

        const endDecision = await returnDeciding();
        isFocusedMock.mockReturnValue(false);
        await act(() => endDecision());
        await nextTick();
        expect(outcomeShown).not.toHaveBeenCalled();
        expect(dispatchMock).not.toHaveBeenCalled();

        isFocusedMock.mockReturnValue(true);
        await act(() => focusAgain());

        expect(outcomeShown).toHaveBeenCalledTimes(1);
        expect(dispatchMock).toHaveBeenCalledTimes(1);
      });

      it('shows it once the lock let the app be, even when the clock was set back meanwhile', async () => {
        withSeen();
        await renderWith(routeFor('BTC', 'CARD'));
        await succeed();

        const endDecision = await returnDeciding();
        jest.setSystemTime(Date.now() - 60 * 60 * 1000);
        await act(() => endDecision());
        await nextTick();

        expect(outcomeShown).toHaveBeenCalledTimes(1);
      });

      it("tells the card move it's out of view, so a message keeps nothing as told", async () => {
        withSeen();
        await renderWith(routeFor('BTC', 'CARD'));
        const { isInFront } = mockCardTopUp.mock.calls[0][0] as {
          isInFront: () => Promise<boolean>;
        };

        await expect(isInFront()).resolves.toBe(false);
        appState = 'active';
        await expect(isInFront()).resolves.toBe(true);
      });

      /** A card move's message or question waits out the lock's decision: it reaches the
       *  confirmation if the lock let it be, and nobody if the lock covered it. */
      describe("a card move's message while the app lock decides", () => {
        const askIsInFront = () => {
          const { isInFront } = mockCardTopUp.mock.calls[0][0] as {
            isInFront: () => Promise<boolean>;
          };
          const answer = jest.fn();
          isInFront().then(answer);
          return answer;
        };

        it('is told once the lock let the app be', async () => {
          await renderWith(routeFor('BTC', 'CARD'));
          const endDecision = await returnDeciding();

          const answer = askIsInFront();
          await act(() => {
            jest.advanceTimersByTime(5000);
          });
          expect(answer).not.toHaveBeenCalled();

          await act(() => endDecision());
          await nextTick();

          expect(answer).toHaveBeenCalledWith(true);
        });

        it('reaches nobody when the lock covered the confirmation', async () => {
          await renderWith(routeFor('BTC', 'CARD'));
          const endDecision = await returnDeciding();

          const answer = askIsInFront();
          isFocusedMock.mockReturnValue(false);
          await act(() => endDecision());
          await nextTick();

          expect(answer).toHaveBeenCalledWith(false);
        });
      });
    });

    it("isn't kept when the member left the confirmation first", async () => {
      withSeen();
      const { unmount } = await renderWith(routeFor('BTC', 'CARD'));
      isFocusedMock.mockReturnValue(false);
      await unmount();

      await succeed();
      await act(() => focusAgain());

      expect(outcomeShown).not.toHaveBeenCalled();
    });
  });

  /** The app went to the background mid-move, or just came back from it, as the move
   *  ended: back in the foreground, the app lock decides first whether to cover it. */
  describe('a success around the app coming back', () => {
    let appState: AppStateStatus = 'active';
    let onAppStateChange: (state: AppStateStatus) => void = () => undefined;
    const originalCurrentState = Object.getOwnPropertyDescriptor(AppState, 'currentState');
    const outcomeShown = jest.fn(() => Promise.resolve());
    const goTo = async (state: AppStateStatus) => {
      appState = state;
      await act(() => onAppStateChange(state));
    };
    const succeedCardMove = async () => {
      const { onSuccess } = mockCardTopUp.mock.calls[0][0] as { onSuccess: () => void };
      await act(() => onSuccess());
    };
    const btcToDollarText = () =>
      LL.ConversionConfirmationScreen.transferButtonText({
        fromWallet: LL.common.bitcoin(),
        toWallet: LL.common.dollar(),
      });
    beforeEach(() => {
      jest.useFakeTimers();
      appState = 'active';
      Object.defineProperty(AppState, 'currentState', {
        get: () => appState,
        configurable: true,
      });
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
        onAppStateChange = listener;
        return { remove: jest.fn() };
      });
      mockCardTopUp.mockReturnValue({
        execute: mockCardTopUpExecute,
        loading: false,
        outcomeShown,
      });
    });
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
      if (originalCurrentState) {
        Object.defineProperty(AppState, 'currentState', originalCurrentState);
      }
    });

    /** The wrapper hears of the return first, and starts deciding whether to lock. */
    const returnDeciding = async () => {
      await goTo('background');
      appState = 'active';
      const endDecision = startLockDecision();
      await act(() => onAppStateChange('active'));
      return endDecision;
    };
    const nextTick = () =>
      act(() => {
        jest.advanceTimersByTime(0);
      });
    /** A conversion that answers with the app in the background, so its success waits. */
    const convertInTheBackground = async () => {
      await renderWith(routeFor('BTC', 'USD'));
      await goTo('background');
      await fireEvent.press(screen.getByText(btcToDollarText()));
      expect(dispatchMock).not.toHaveBeenCalled();
    };

    it('takes no second swipe while a conversion that ended in the background waits to show', async () => {
      await convertInTheBackground();
      const endDecision = await returnDeciding();

      await fireEvent.press(screen.getByText(btcToDollarText()));
      await act(() => endDecision());
      await nextTick();

      expect(intraLedgerMutationMock).toHaveBeenCalledTimes(1);
      expect(dispatchMock).toHaveBeenCalledTimes(1);
    });

    it('keeps the slider busy while a conversion that ended in the background waits to show', async () => {
      await convertInTheBackground();
      await returnDeciding();

      expect(mockSliderProps.current?.disabled).toBe(true);
    });

    it('sends nothing more on a swipe that reaches the screen while the success waits to show', async () => {
      await convertInTheBackground();
      const endDecision = await returnDeciding();

      await act(() => mockSliderProps.current?.onSwipe());
      await act(() => endDecision());
      await nextTick();

      expect(intraLedgerMutationMock).toHaveBeenCalledTimes(1);
      expect(dispatchMock).toHaveBeenCalledTimes(1);
    });

    it('waits for the app lock before a success that lands right after the app is back', async () => {
      await renderWith(routeFor('BTC', 'CARD'));
      const endDecision = await returnDeciding();

      await succeedCardMove();
      await act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(outcomeShown).not.toHaveBeenCalled();
      expect(dispatchMock).not.toHaveBeenCalled();
      await act(() => endDecision());
      await nextTick();

      expect(outcomeShown).toHaveBeenCalledTimes(1);
      expect(dispatchMock).toHaveBeenCalledTimes(1);
    });

    it('keeps a success that lands right after the app is back until the confirmation is back after the unlock', async () => {
      await renderWith(routeFor('BTC', 'CARD'));
      const endDecision = await returnDeciding();
      await succeedCardMove();
      isFocusedMock.mockReturnValue(false);
      await act(() => endDecision());
      await nextTick();
      expect(outcomeShown).not.toHaveBeenCalled();

      isFocusedMock.mockReturnValue(true);
      await act(() => focusAgain());

      expect(outcomeShown).toHaveBeenCalledTimes(1);
      expect(dispatchMock).toHaveBeenCalledTimes(1);
    });

    it('shows at once a success that lands once the app lock had its say', async () => {
      await renderWith(routeFor('BTC', 'CARD'));
      const endDecision = await returnDeciding();
      await act(() => endDecision());
      await nextTick();

      await succeedCardMove();

      expect(outcomeShown).toHaveBeenCalledTimes(1);
      expect(dispatchMock).toHaveBeenCalledTimes(1);
    });

    /** Only a return from the background raises the lock: a call dismissed or the control
     *  centre closed leaves nothing to decide. */
    it('shows at once a success that lands as the app comes back from a dismissed call', async () => {
      await renderWith(routeFor('BTC', 'CARD'));
      await goTo('inactive');
      await goTo('active');

      await succeedCardMove();

      expect(outcomeShown).toHaveBeenCalledTimes(1);
      expect(dispatchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('shows no question while no card move is held', async () => {
    await renderWith(routeFor('BTC', 'CARD'));

    expect(screen.queryByText(LL.CardFlow.CardBalanceTransfer.sendAnywayTitle())).toBeNull();
  });

  describe("a card move held for the member's go-ahead", () => {
    const confirm = jest.fn();
    const dismiss = jest.fn();

    const holdTopUp = () =>
      mockCardTopUp.mockReturnValue({
        execute: mockCardTopUpExecute,
        loading: false,
        confirmation: { pendingAmountSats: 5000 },
        confirm,
        dismiss,
      });

    it('asks about a top-up while the last one is with support, with its amount', async () => {
      holdTopUp();
      await renderWith(routeFor('BTC', 'CARD'));

      expect(screen.getByText(LL.CardFlow.CardBalanceTransfer.sendAnywayTitle())).toBeTruthy();
      expect(
        screen.getByText(
          LL.CardFlow.CardBalanceTransfer.earlierTopUpWithSupport({ amount: '$5000' }),
        ),
      ).toBeTruthy();
    });

    it('sends the held move on Send anyway', async () => {
      holdTopUp();
      await renderWith(routeFor('BTC', 'CARD'));

      await fireEvent.press(screen.getByText(LL.CardFlow.CardBalanceTransfer.sendAnyway()));

      expect(confirm).toHaveBeenCalledTimes(1);
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('drops the held move on Cancel, sending nothing', async () => {
      holdTopUp();
      await renderWith(routeFor('BTC', 'CARD'));

      await fireEvent.press(screen.getByText(LL.common.cancel()));

      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(confirm).not.toHaveBeenCalled();
      expect(mockCardTopUpExecute).not.toHaveBeenCalled();
    });

    it("doesn't ask over another screen, such as the lock screen", async () => {
      holdTopUp();
      mockIsScreenFocused.mockReturnValue(false);
      await renderWith(routeFor('BTC', 'CARD'));

      expect(screen.queryByText(LL.CardFlow.CardBalanceTransfer.sendAnywayTitle())).toBeNull();
    });

    it("asks about a move off the card when the last one can't be checked", async () => {
      mockCardWithdrawal.mockReturnValue({
        execute: mockCardWithdrawalExecute,
        loading: false,
        confirmation: {},
        confirm,
        dismiss,
      });
      await renderWith(routeFor('CARD', 'BTC'));

      expect(
        screen.getByText(LL.CardFlow.CardBalanceTransfer.earlierTransferUnreadable()),
      ).toBeTruthy();
    });

    describe('for a move off the card the last one of which got no answer', () => {
      const retryEarlier = jest.fn();
      const holdWithdrawal = () =>
        mockCardWithdrawal.mockReturnValue({
          execute: mockCardWithdrawalExecute,
          loading: false,
          confirmation: { earlierAmountSats: 21420 },
          confirm,
          retryEarlier,
          dismiss,
        });

      it('names the last one by its amount and says both may go through', async () => {
        holdWithdrawal();
        await renderWith(routeFor('CARD', 'BTC'));

        expect(
          screen.getByText(LL.CardFlow.CardBalanceTransfer.earlierTransferUnansweredTitle()),
        ).toBeTruthy();
        expect(
          screen.getByText(
            LL.CardFlow.CardBalanceTransfer.earlierTransferUnanswered({
              amount: '$21420',
            }),
          ),
        ).toBeTruthy();
      });

      it('sends the last one again, and not this one, on Try the last one again', async () => {
        holdWithdrawal();
        await renderWith(routeFor('CARD', 'BTC'));

        await fireEvent.press(
          screen.getByText(LL.CardFlow.CardBalanceTransfer.retryEarlierTransfer()),
        );

        expect(retryEarlier).toHaveBeenCalledTimes(1);
        expect(confirm).not.toHaveBeenCalled();
      });

      it('sends this one in its place on Send this one instead', async () => {
        holdWithdrawal();
        await renderWith(routeFor('CARD', 'BTC'));

        await fireEvent.press(
          screen.getByText(LL.CardFlow.CardBalanceTransfer.sendThisOneInstead()),
        );

        expect(confirm).toHaveBeenCalledTimes(1);
        expect(retryEarlier).not.toHaveBeenCalled();
      });
    });
  });
});
