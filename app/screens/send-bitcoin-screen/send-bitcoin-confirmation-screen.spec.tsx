import { INFO_SECTION_OUTLINE_TEST_ID } from '@app/components/card-screen/info-section';
import { PreferredAmountCurrency } from '@app/graphql/client-only-query';
import { PayoutSpeed, WalletCurrency } from '@app/graphql/generated';
import { HideAmountContextProvider } from '@app/graphql/hide-amount-context';
import * as InitialAccessibilityFocus from '@app/hooks/use-initial-accessibility-focus';
import { INITIAL_FOCUS_DELAY_MS } from '@app/hooks/use-initial-accessibility-focus';
import * as PriceConversion from '@app/hooks/use-price-conversion';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import * as colors from '@app/rne-theme/colors';
import { light } from '@app/rne-theme/colors';
import type { ConvertMoneyAmount } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import * as PaymentDetails from '@app/screens/send-bitcoin-screen/payment-details/intraledger';
import * as PaymentDetailsLightning from '@app/screens/send-bitcoin-screen/payment-details/lightning';
import * as PaymentDetailsOnchain from '@app/screens/send-bitcoin-screen/payment-details/onchain';
import {
  SEND_REVIEW_COPY_TEST_ID,
  SEND_REVIEW_DESTINATION_TEST_ID,
} from '@app/screens/send-bitcoin-screen/review/send-review-destination';
import {
  SENT_HOLD_MS,
  SENT_TIMELINE_MS,
} from '@app/screens/send-bitcoin-screen/review/use-sent-transition';
import { SendBitcoinConfirmationGated } from '@app/screens/send-bitcoin-screen/send-bitcoin-confirmation-gated';
import SendBitcoinConfirmationScreen from '@app/screens/send-bitcoin-screen/send-bitcoin-confirmation-screen';
import {
  SEND_HERO_CAPTION_TEST_ID,
  SEND_HERO_PRIMARY_TEST_ID,
  SEND_HERO_SECONDARY_TEST_ID,
} from '@app/screens/send-bitcoin-screen/send-hero';
import { IDEMPOTENCY_KEY_UNAVAILABLE } from '@app/screens/send-bitcoin-screen/use-send-payment';
import type { useNonCustodialConversionLimits } from '@app/self-custodial/hooks/use-non-custodial-conversion-limits';
import { createSelfCustodialSparkPaymentDetails } from '@app/self-custodial/payment-details/spark';
import { SelfCustodialErrorCode } from '@app/self-custodial/sdk-error';
import { DisplayCurrency, toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { FeeTierOption } from '@app/types/fee-tiers';
import { ConvertAmountAdjustment } from '@app/types/payment';
import { ActiveWalletStatus } from '@app/types/wallet';
import type { RouteProp } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { Satoshis } from 'lnurl-pay';
import type React from 'react';
import { AccessibilityInfo, AppState, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { trigger as triggerHapticFeedback } from 'react-native-haptic-feedback';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { measurableNativeViews } from '../../../__tests__/helpers/native-view-refs';
import { surfaceColor } from '../../../__tests__/helpers/surface-color';
import { waitForStableRender } from '../../../__tests__/helpers/wait-for-stable-render';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const Intraledger = ({
  route,
}: {
  route: RouteProp<RootStackParamList, 'sendBitcoinConfirmation'>;
}) => <SendBitcoinConfirmationScreen route={route} />;

const LightningLnURL = ({
  route,
}: {
  route: RouteProp<RootStackParamList, 'sendBitcoinConfirmation'>;
}) => <SendBitcoinConfirmationScreen route={route} />;

/** An __esModule copy of the hook's module, so a describe can stand a price in: the real
 *  module's namespace is not writable, so jest.spyOn cannot replace the hook on it. */
const mockUsePriceConversionOverride: { current?: () => unknown } = {};
jest.mock('@app/hooks/use-price-conversion', () => {
  const actual = jest.requireActual('@app/hooks/use-price-conversion');
  return {
    ...actual,
    __esModule: true,
    usePriceConversion: (...args: unknown[]) =>
      mockUsePriceConversionOverride.current
        ? mockUsePriceConversionOverride.current()
        : actual.usePriceConversion(...args),
  };
});

jest.mock('@app/store/persistent-state', () => ({
  ...jest.requireActual('@app/store/persistent-state'),
  usePersistentStateContext: () => ({
    persistentState: {
      schemaVersion: 12,
      blinkInstance: { id: 'Main' },
      blinkAuthToken: '',
    },
    updateState: jest.fn(),
    resetState: jest.fn(),
  }),
}));

jest.mock('@app/self-custodial/components/payment-offline-notice', () => ({
  PaymentOfflineNotice: () => {
    const { Text } = jest.requireActual('react-native');
    return <Text testID="payment-offline-notice">offline</Text>;
  },
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  ...jest.requireActual('@app/hooks/use-account-registry'),
  useAccountRegistry: () => ({
    accounts: [],
    activeAccount: undefined,
    selfCustodialEntries: [],
    setActiveAccountId: jest.fn(),
    reloadSelfCustodialAccounts: jest.fn(),
  }),
}));

jest.mock('@app/hooks/use-effective-display-currency', () => ({
  useEffectiveDisplayCurrency: () => ({
    displayCurrency: 'NGN',
    setDisplayCurrency: jest.fn(),
    loading: false,
  }),
}));

/** The currency the sender last swapped the amount-entry keypad to; unset leads with the
 *  display currency. */
const mockPreferredAmountCurrency: { current?: string } = {};

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  usePreferredAmountCurrencyQuery: () => ({
    data: mockPreferredAmountCurrency.current
      ? { preferredAmountCurrency: mockPreferredAmountCurrency.current }
      : undefined,
  }),
  useSendBitcoinConfirmationScreenQuery: jest.fn(() => ({
    data: {
      me: {
        id: 'mocked-user-id',
        defaultAccount: {
          id: 'mocked-account-id',
          wallets: [
            {
              id: 'btc-wallet-id',
              balance: 500000,
              walletCurrency: 'BTC',
            },
            {
              id: 'usd-wallet-id',
              balance: 10000,
              walletCurrency: 'USD',
            },
          ],
        },
      },
    },
  })),
}));

const btcSendingWalletDescriptor = {
  currency: WalletCurrency.Usd,
  id: 'testwallet',
};

const convertMoneyAmountMock: ConvertMoneyAmount = (amount, currency) => {
  return {
    amount: amount.amount,
    currency,
    currencyCode: currency === DisplayCurrency ? 'NGN' : currency,
  };
};

const testAmount = toUsdMoneyAmount(100);

const defaultParams: PaymentDetails.CreateIntraledgerPaymentDetailsParams<WalletCurrency> = {
  handle: 'test',
  recipientWalletId: 'testid',
  convertMoneyAmount: convertMoneyAmountMock,
  sendingWalletDescriptor: btcSendingWalletDescriptor,
  unitOfAccountAmount: testAmount,
};

const { createIntraledgerPaymentDetails } = PaymentDetails;
const paymentDetail = createIntraledgerPaymentDetails(defaultParams);

const route = {
  key: 'sendBitcoinConfirmationScreen',
  name: 'sendBitcoinConfirmation',
  params: {
    paymentDetail,
  },
} as const;

const successActionMessageMock = {
  tag: 'message',
  message: 'Thank you for your support.',
  description: null,
  url: null,
  ciphertext: null,
  iv: null,
  decipher: () => null,
};

const lnUrlMock = {
  callback: 'https://example.com/lnurl/callback',
  metadata: [['text/plain', 'Pay to user@example.com']],
  min: 1000 as Satoshis,
  max: 1000000 as Satoshis,
  fixed: false,
  metadataHash: '',
  identifier: 'user@example.com',
  description: 'Payment for services',
  image: 'https://example.com/image.png',
  commentAllowed: 0,
  rawData: {},
};

const defaultLightningParams: PaymentDetailsLightning.CreateLnurlPaymentDetailsParams<WalletCurrency> =
  {
    lnurl: 'lnurl1dp68gurn8ghj7mr...',
    lnurlParams: lnUrlMock,
    paymentRequest: 'lnbc1m1psh8d8zpp5qk3z7t...',
    paymentRequestAmount: {
      currency: 'BTC',
      currencyCode: 'BTC',
      amount: 10000,
    },
    unitOfAccountAmount: {
      currency: 'USD',
      amount: 5.0,
      currencyCode: 'USD',
    },
    successAction: successActionMessageMock,
    convertMoneyAmount: convertMoneyAmountMock,
    sendingWalletDescriptor: btcSendingWalletDescriptor,
    isMerchant: false,
  };

const saveLnAddressContactMock = jest.fn(({ isMerchant }) => {
  if (isMerchant) {
    return Promise.resolve({ saved: false });
  }
  return Promise.resolve({ saved: true, handle: 'user@example.com' });
});
jest.mock('@app/screens/send-bitcoin-screen/use-save-lnaddress-contact', () => ({
  useSaveLnAddressContact: () => saveLnAddressContactMock,
}));

// The shared __mocks__ file only provides the default export; the screen imports the
// named `trigger`, so expose it (and keep the default pointing at the same mock).
jest.mock('react-native-haptic-feedback', () => {
  const trigger = jest.fn();
  return { __esModule: true, default: { trigger }, trigger };
});

const sendPaymentMock = jest.fn();
const mockUseSendPayment = jest.fn();
// Spread the real module: the screen also imports IDEMPOTENCY_KEY_UNAVAILABLE from here,
// and a wholesale mock would make that constant undefined, silently disabling the
// comparison the error-mapping test exercises.
jest.mock('@app/screens/send-bitcoin-screen/use-send-payment', () => ({
  ...jest.requireActual('@app/screens/send-bitcoin-screen/use-send-payment'),
  useSendPayment: () => mockUseSendPayment(),
}));

const mockUseFee = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/use-fee', () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockUseFee(...args),
}));

const verifyPaymentSettledMock = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/use-verify-payment-settled', () => ({
  useVerifyPaymentSettled: () => verifyPaymentSettledMock,
}));

const mockUseSendBalances = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/use-send-wallets', () => ({
  ...jest.requireActual('@app/screens/send-bitcoin-screen/hooks/use-send-wallets'),
  useSendBalances: () => mockUseSendBalances(),
}));

type ConversionLimitsResult = ReturnType<typeof useNonCustodialConversionLimits>;

const defaultConversionLimits: ConversionLimitsResult = {
  limits: { minFromAmount: 800, minToAmount: null },
  loading: false,
  error: null,
};
const mockUseNonCustodialConversionLimits = jest.fn(
  (): ConversionLimitsResult => defaultConversionLimits,
);
jest.mock('@app/self-custodial/hooks/use-non-custodial-conversion-limits', () => ({
  useNonCustodialConversionLimits: () =>
    mockUseNonCustodialConversionLimits() ?? defaultConversionLimits,
}));

const useActiveWalletMock = jest.fn(() => ({
  isSelfCustodial: false,
  isReady: true,
  needsBackendAuth: false,
  wallets: [],
  status: 'ready',
  accountType: 'Custodial',
}));
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => useActiveWalletMock(),
}));

type BeforeRemoveListener = (event: {
  data: { action: { type: string } };
  preventDefault: () => void;
}) => void;

/** An __esModule copy, so a case can spy on the focus hook: the real module's namespace is
 *  not writable. */
jest.mock('@app/hooks/use-initial-accessibility-focus', () => ({
  __esModule: true,
  ...jest.requireActual('@app/hooks/use-initial-accessibility-focus'),
}));

const navigationDispatchMock = jest.fn();

/** Sent measures the screen before it plays, and jest's native views never answer a
 *  measurement on their own. Answering them lets Sent play, so the test can open the
 *  receipt the way a sender does instead of waiting out the hold. */
const answerMeasurements = () => {
  for (const { ref } of measurableNativeViews()) {
    ref.measureInWindow.mockImplementation((callback) => callback(0, 0, 360, 780));
  }
};

/** Receipt and Close sit over the slot the slider left. They take presses and focus
 *  only once they start to fade in, not while still invisible. */
const sentActions = () => screen.getByTestId('sent-actions', { includeHiddenElements: true });

const waitForSentActions = () =>
  waitFor(() => {
    expect(sentActions().props.pointerEvents).toBe('auto');
  });

const pressSentAction = async (label: string) => {
  await waitForSentActions();
  await act(async () => {
    await fireEvent.press(screen.getByText(label));
  });
};

/** Sent plays only while the app is in front, and React Native's jest mock never reports
 *  "active", so the sender is put in front of review for the slide and the tap. */
const slideAndOpenReceipt = async () => {
  const appState = AppState as { currentState: unknown };
  const previousState = appState.currentState;
  appState.currentState = 'active';
  try {
    answerMeasurements();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });
    await pressSentAction(i18nObject('en').SendBitcoinConfirmationScreen.receipt());
  } finally {
    appState.currentState = previousState;
  }
};

/** The screen's text in render order. `JSON.stringify` can't be used on the tree: review
 *  hands a view a `forwardedRef` prop, and the instance it points at refers back up the
 *  tree. */
const renderedTexts = (): string[] => {
  const texts: string[] = [];
  const walk = (node: unknown): void => {
    if (node === null || node === undefined) return;
    if (typeof node === 'string') {
      texts.push(node);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    walk((node as { children?: unknown }).children);
  };
  walk(screen.toJSON());
  return texts;
};

const textPosition = (prefix: string) =>
  renderedTexts().findIndex((text) => text.startsWith(prefix));
const navigationGoBackMock = jest.fn();
const navigationPopToTopMock = jest.fn();
const navigationSetOptionsMock = jest.fn();
const mockBeforeRemoveListeners: BeforeRemoveListener[] = [];
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    dispatch: navigationDispatchMock,
    navigate: jest.fn(),
    goBack: navigationGoBackMock,
    popToTop: navigationPopToTopMock,
    setOptions: navigationSetOptionsMock,
    isFocused: () => true,
    addListener: (event: string, listener: BeforeRemoveListener) => {
      if (event !== 'beforeRemove') return () => undefined;
      mockBeforeRemoveListeners.push(listener);
      return () => mockBeforeRemoveListeners.splice(mockBeforeRemoveListeners.indexOf(listener), 1);
    },
  }),
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(callback, [callback]);
  },
}));

// The placeholder renders bare Views without a testID; stub it so the specs
// can query for it. hideAmount defaults to false, so the other specs in this
// file never render it.
jest.mock('@app/components/hidden-balance-placeholder/hidden-balance-placeholder', () => {
  const { View } = jest.requireActual('react-native');
  const MockHiddenBalancePlaceholder = () => <View testID="hidden-balance-placeholder" />;
  return { HiddenBalancePlaceholder: MockHiddenBalancePlaceholder };
});

/** The slider's `disabled` at every render, first render first. RNTL 14's awaited render
 *  has already settled the screen's mocked queries, so a state that only lasts until they
 *  land can be read here and nowhere else. */
const mockSliderDisabledRenders: boolean[] = [];

const copyToClipboardMock = jest.fn();
jest.mock('@app/hooks/use-clipboard', () => ({
  useClipboard: () => ({ copyToClipboard: copyToClipboardMock }),
}));

const mockSliderProps = jest.fn();
jest.mock('@app/components/atomic/blink-slider-button/blink-slider-button', () => {
  type Props = {
    onSwipe: () => void;
    testID?: string;
    initialText?: string;
    disabledText?: string;
    disabled?: boolean;
    handleRef?: React.Ref<React.ElementRef<typeof TouchableOpacity>>;
  };

  /**
   * `disabled` is wired to the prop as well as to accessibilityState: without it a press
   * still fires onSwipe, so a regression that disabled the slider outright would slip
   * past every case that swipes and only be caught by the ones that read the state.
   */
  const MockBlinkSliderButton = (props: Props) => {
    mockSliderProps(props);
    mockSliderDisabledRenders.push(props.disabled ?? false);
    const {
      onSwipe,
      testID = 'slider',
      initialText = 'Slide',
      disabledText,
      disabled = false,
      handleRef,
    } = props;
    return (
      <TouchableOpacity
        ref={handleRef}
        testID={testID}
        onPress={onSwipe}
        disabled={disabled}
        accessibilityState={{ disabled }}
      >
        <Text>{disabled ? (disabledText ?? initialText) : initialText}</Text>
      </TouchableOpacity>
    );
  };

  return { __esModule: true, default: MockBlinkSliderButton };
});

const lastSliderProps = () => mockSliderProps.mock.calls.at(-1)?.[0];

/**
 * Every describe in this file renders the screen, so the mocks that render reads are
 * defaulted here rather than inside the one describe that happens to run first. Left
 * there, the later describes only worked because the first one's values leaked into
 * them: none of them could be run on its own, and a case that re-pointed a mock changed
 * what its neighbours saw.
 */
beforeEach(() => {
  jest.clearAllMocks();
  loadLocale('en');

  mockUseNonCustodialConversionLimits.mockReturnValue(defaultConversionLimits);
  useActiveWalletMock.mockReturnValue({
    isSelfCustodial: false,
    isReady: true,
    needsBackendAuth: false,
    wallets: [],
    status: 'ready',
    accountType: 'Custodial',
  });
  mockUseSendPayment.mockReturnValue({
    loading: false,
    hasAttemptedSend: false,
    sendPayment: sendPaymentMock,
  });
  mockUseFee.mockReturnValue({
    status: 'set',
    amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
  });
  mockUseSendBalances.mockReturnValue({
    btcWallet: {
      id: 'btc-wallet-id',
      balance: 500000,
      walletCurrency: WalletCurrency.Btc,
    },
    usdWallet: {
      id: 'usd-wallet-id',
      balance: 10000,
      walletCurrency: WalletCurrency.Usd,
    },
  });
});

/**
 * A settled fee reads like "₦0 ($0.00)", and both halves of that shape are load-bearing.
 * The ₦ symbol arrives with the currency list; the whole-number NGN amount arrives only
 * once the realtime price has, because until then useDisplayCurrency assumes the minor
 * unit is significant and prints "₦0.00" instead. The dust check reads that same price,
 * so matching this is what proves its verdict is final rather than still `pending`.
 */
const settledFeeMatcher = /₦[\d,]+ \(/;

/**
 * Scoped to the cell rather than read off `.children`, so the assertion survives the fee
 * cell gaining a nested element such as the max-fee marker. By testID, since `testProps`
 * sets no accessibility label here; and its container, since `within` searches below the
 * element it is given and the testID sits on the fee text itself.
 */
const feeRow = () => {
  const fee = screen.getByTestId('Successful Fee');
  return within(fee.parent ?? fee);
};

/**
 * waitFor's own default is 1s, well under the 20s testTimeout this repo raised for
 * CPU-starved runners (issue #3815). Left at the default, a slow runner would fail
 * inside the helper rather than at the assertion the case is actually about.
 */
const SETTLE_TIMEOUT_MS = 10_000;

/**
 * Render and wait until the display-currency conversion has landed.
 *
 * That conversion is the screen's last async read: until it arrives the fee cell shows a
 * sync-issue notice rather than an amount, and the dust check reports `pending`. Waiting
 * on the converted fee is therefore the one signal that every row has settled, which is
 * what lets a case assert an absence ("no warning", "no second placeholder") and have it
 * mean "never" rather than "not yet".
 */
const renderSettled = async (ui: React.ReactElement): Promise<void> => {
  await render(ui);

  await waitFor(
    () => {
      expect(feeRow().getByText(settledFeeMatcher)).toBeTruthy();
    },
    { timeout: SETTLE_TIMEOUT_MS },
  );
};

describe('SendBitcoinConfirmationScreen', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    LL = i18nObject('en');
  });

  it('Send Screen Confirmation - Intraledger Payment', async () => {
    await renderSettled(
      <ContextForScreen>
        <Intraledger route={route} />
      </ContextForScreen>,
    );

    expect(feeRow().getByText('₦0 ($0.00)')).toBeTruthy();
  });

  it('paints the review fields static and keeps the copyable destination interactive', async () => {
    const note = 'Dinner split';
    const routeWithNote = {
      ...route,
      params: {
        paymentDetail: createIntraledgerPaymentDetails({
          ...defaultParams,
          senderSpecifiedMemo: note,
        }),
      },
    } as const;

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={routeWithNote} />
      </ContextForScreen>,
    );

    // The destination is review's one press target: it copies.
    const destination = screen.getByTestId(SEND_REVIEW_DESTINATION_TEST_ID);
    expect(surfaceColor(destination)).toBe(light.surfaceInteractive);

    // One value per card, so dropping the static style from any one of them fails here:
    // the file-level guard only counts the style, not the cards that use it.
    const from = screen.getByTestId(`${WalletCurrency.Usd} Wallet Balance`);
    const fee = screen.getByTestId('Successful Fee');
    for (const value of [from, screen.getByText(note), fee]) {
      expect(surfaceColor(value)).toBe(light.surfaceStatic);
    }
  });

  it('Send Screen Confirmation - Lightning lnurl Payment', async () => {
    const { createLnurlPaymentDetails } = PaymentDetailsLightning;
    const paymentDetailLightning = createLnurlPaymentDetails(defaultLightningParams);

    const route = {
      key: 'sendBitcoinConfirmationScreen',
      name: 'sendBitcoinConfirmation',
      params: {
        paymentDetail: paymentDetailLightning,
      },
    } as const;

    const lnurl = 'lnurl1dp68gurn8ghj7mr...';

    await renderSettled(
      <ContextForScreen>
        <LightningLnURL route={route} />
      </ContextForScreen>,
    );

    expect(screen.getByText(lnurl)).toBeTruthy();
    expect(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID).props.children).toBe('₦100');
    expect(screen.getByTestId('slider')).toBeTruthy();
    expect(screen.getByText(LL.SendBitcoinConfirmationScreen.slideToSend())).toBeTruthy();
  });

  it('Calls saveLnAddressContact when LNURL payment is SUCCESS', async () => {
    const { createLnurlPaymentDetails } = PaymentDetailsLightning;
    const paymentDetailLightning = createLnurlPaymentDetails(defaultLightningParams);
    const routeLnurl = {
      key: 'sendBitcoinConfirmationScreen',
      name: 'sendBitcoinConfirmation',
      params: { paymentDetail: paymentDetailLightning },
    } as const;

    sendPaymentMock.mockResolvedValueOnce({
      status: 'SUCCESS',
      extraInfo: { preimage: 'preimagetest' },
    });

    await render(
      <ContextForScreen>
        <LightningLnURL route={routeLnurl} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(sendPaymentMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledWith({
      paymentType: 'lnurl',
      destination: defaultLightningParams.lnurl,
      isMerchant: false,
    });
  });

  it('Call saveLnAddressContact when LNURL payment is PENDING', async () => {
    const { createLnurlPaymentDetails } = PaymentDetailsLightning;
    const paymentDetailLightning = createLnurlPaymentDetails(defaultLightningParams);
    const routeLnurl = {
      key: 'sendBitcoinConfirmationScreen',
      name: 'sendBitcoinConfirmation',
      params: { paymentDetail: paymentDetailLightning },
    } as const;

    sendPaymentMock.mockResolvedValueOnce({
      status: 'PENDING',
      extraInfo: {},
    });

    await render(
      <ContextForScreen>
        <LightningLnURL route={routeLnurl} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(sendPaymentMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledWith({
      paymentType: 'lnurl',
      destination: defaultLightningParams.lnurl,
      isMerchant: false,
    });
  });

  describe('a pending payment', () => {
    const sendPending = async () => {
      const { createLnurlPaymentDetails } = PaymentDetailsLightning;
      sendPaymentMock.mockResolvedValueOnce({ status: 'PENDING', extraInfo: {} });

      await render(
        <ContextForScreen>
          <LightningLnURL
            route={{
              key: 'sendBitcoinConfirmationScreen',
              name: 'sendBitcoinConfirmation',
              params: {
                paymentDetail: createLnurlPaymentDetails(defaultLightningParams),
              },
            }}
          />
        </ContextForScreen>,
      );

      await act(async () => {
        await fireEvent.press(screen.getByTestId('slider'));
      });
    };

    beforeEach(() => {
      jest.mocked(triggerHapticFeedback).mockClear();
      navigationDispatchMock.mockClear();
    });

    it('plays no success haptic, since it may still fail', async () => {
      await sendPending();

      expect(triggerHapticFeedback).not.toHaveBeenCalledWith(
        'notificationSuccess',
        expect.anything(),
      );
      expect(navigationDispatchMock).toHaveBeenCalled();
    });

    it('goes straight to the receipt, with no Sent on review', async () => {
      await sendPending();

      expect(
        screen.queryByText(i18nObject('en').SendBitcoinConfirmationScreen.receipt()),
      ).toBeNull();
      expect(screen.getByTestId(SEND_HERO_CAPTION_TEST_ID).props.children).toBe(
        i18nObject('en').SendBitcoinConfirmationScreen.sending(),
      );
      expect(navigationDispatchMock).toHaveBeenCalledTimes(1);
    });

    it('still reaches its outcome when saving the contact fails', async () => {
      saveLnAddressContactMock.mockRejectedValueOnce(new Error('contact boom'));

      await sendPending();

      expect(sendPaymentMock).toHaveBeenCalledTimes(1);
      expect(navigationDispatchMock).toHaveBeenCalled();
      expect(screen.queryByText('contact boom')).toBeNull();
    });
  });

  it('Calls saveLnAddressContact when the active wallet is self-custodial (hook routes internally)', async () => {
    useActiveWalletMock.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      needsBackendAuth: false,
      wallets: [],
      status: 'ready',
      accountType: 'SelfCustodial',
    });

    const { createLnurlPaymentDetails } = PaymentDetailsLightning;
    const paymentDetailLightning = createLnurlPaymentDetails(defaultLightningParams);
    const routeLnurl = {
      key: 'sendBitcoinConfirmationScreen',
      name: 'sendBitcoinConfirmation',
      params: { paymentDetail: paymentDetailLightning },
    } as const;

    sendPaymentMock.mockResolvedValueOnce({
      status: 'SUCCESS',
      extraInfo: { preimage: 'preimagetest' },
    });

    await render(
      <ContextForScreen>
        <LightningLnURL route={routeLnurl} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(sendPaymentMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledWith({
      paymentType: 'lnurl',
      destination: defaultLightningParams.lnurl,
      isMerchant: false,
    });
  });

  it('Does not call saveLnAddressContact when LNURL payment is to a merchant', async () => {
    const merchantParams = {
      ...defaultLightningParams,
      isMerchant: true,
    };

    const { createLnurlPaymentDetails } = PaymentDetailsLightning;
    const paymentDetailMerchant = createLnurlPaymentDetails(merchantParams);
    const routeMerchant = {
      key: 'sendBitcoinConfirmationScreen',
      name: 'sendBitcoinConfirmation',
      params: { paymentDetail: paymentDetailMerchant },
    } as const;

    sendPaymentMock.mockResolvedValueOnce({
      status: 'SUCCESS',
      extraInfo: { preimage: 'preimagetest' },
    });

    await render(
      <ContextForScreen>
        <LightningLnURL route={routeMerchant} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(sendPaymentMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledWith({
      paymentType: 'lnurl',
      destination: merchantParams.lnurl,
      isMerchant: true,
    });
  });

  describe('successAction precedence on completion-screen navigation', () => {
    const findCompletedRouteParams = () => {
      const reducerCalls = navigationDispatchMock.mock.calls
        .map(([reducer]) => reducer)
        .filter((reducer): reducer is (state: unknown) => unknown => typeof reducer === 'function');
      for (const reducer of reducerCalls) {
        const action = reducer({ index: 0, routes: [] }) as {
          payload?: { routes?: { name: string; params?: unknown }[] };
          routes?: { name: string; params?: unknown }[];
        };
        const routes = action.payload?.routes ?? action.routes ?? [];
        const completed = routes.find((r) => r.name === 'sendBitcoinCompleted');
        if (completed)
          return completed.params as {
            successAction?: unknown;
            note?: unknown;
            destination?: unknown;
            paymentType?: unknown;
          };
      }
      throw new Error('sendBitcoinCompleted route was not dispatched');
    };

    it('forwards extraInfo.successAction to the completed screen when present', async () => {
      const extraInfoSuccessAction = {
        tag: 'message',
        message: 'extra-info wins',
        description: null,
        url: null,
        ciphertext: null,
        iv: null,
        decipher: () => null,
      };
      const { createLnurlPaymentDetails } = PaymentDetailsLightning;
      const paymentDetailLightning = createLnurlPaymentDetails(defaultLightningParams);
      const routeLnurl = {
        key: 'sendBitcoinConfirmationScreen',
        name: 'sendBitcoinConfirmation',
        params: { paymentDetail: paymentDetailLightning },
      } as const;

      sendPaymentMock.mockResolvedValueOnce({
        status: 'SUCCESS',
        extraInfo: { preimage: 'p', successAction: extraInfoSuccessAction },
      });

      await render(
        <ContextForScreen>
          <LightningLnURL route={routeLnurl} />
        </ContextForScreen>,
      );

      await slideAndOpenReceipt();

      const params = findCompletedRouteParams();
      expect(params.successAction).toEqual(extraInfoSuccessAction);
    });

    it('falls back to paymentDetail.successAction when extraInfo.successAction is undefined', async () => {
      const { createLnurlPaymentDetails } = PaymentDetailsLightning;
      const paymentDetailLightning = createLnurlPaymentDetails(defaultLightningParams);
      const routeLnurl = {
        key: 'sendBitcoinConfirmationScreen',
        name: 'sendBitcoinConfirmation',
        params: { paymentDetail: paymentDetailLightning },
      } as const;

      sendPaymentMock.mockResolvedValueOnce({
        status: 'SUCCESS',
        extraInfo: { preimage: 'p' },
      });

      await render(
        <ContextForScreen>
          <LightningLnURL route={routeLnurl} />
        </ContextForScreen>,
      );

      await slideAndOpenReceipt();

      const params = findCompletedRouteParams();
      expect(params.successAction).toEqual(successActionMessageMock);
    });

    it('forwards the payment memo as the note to the completed screen', async () => {
      const memo = 'Dinner split with Alice';
      const { createLnurlPaymentDetails } = PaymentDetailsLightning;
      const paymentDetailWithMemo = {
        ...createLnurlPaymentDetails(defaultLightningParams),
        memo,
      };
      const routeWithMemo = {
        key: 'sendBitcoinConfirmationScreen',
        name: 'sendBitcoinConfirmation',
        params: { paymentDetail: paymentDetailWithMemo },
      } as const;

      sendPaymentMock.mockResolvedValueOnce({
        status: 'SUCCESS',
        extraInfo: { preimage: 'p' },
      });

      await render(
        <ContextForScreen>
          <LightningLnURL route={routeWithMemo} />
        </ContextForScreen>,
      );

      await slideAndOpenReceipt();

      const params = findCompletedRouteParams();
      expect(params.note).toBe(memo);
    });

    // The receipt decides how to print a recipient (receipt-destination.ts), so every
    // rail hands it the destination untouched.
    it.each([
      {
        rail: 'an on-chain',
        build: () =>
          PaymentDetailsOnchain.createAmountOnchainPaymentDetails<WalletCurrency>({
            address: 'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297',
            destinationSpecifiedAmount: toBtcMoneyAmount(10000),
            convertMoneyAmount: convertMoneyAmountMock,
            sendingWalletDescriptor: btcSendingWalletDescriptor,
          }),
      },
      {
        rail: 'an LNURL',
        build: () =>
          PaymentDetailsLightning.createLnurlPaymentDetails({
            ...defaultLightningParams,
            lnurl:
              'LNURL1DP68GURN8GHJ7CN5VDCXZ7FWV4UXZMTSD3JJUCM0D5H5Y4ZR9A25JNZW24FYCTMSV9UJ76F0XAYXKVJ3D5U4SCF52F6YCAELVD6HYUN9DE3HJ0242DZZVCTDDA6KUAPAX5S4RG46',
          }),
      },
      {
        rail: 'a Spark',
        build: () =>
          createSelfCustodialSparkPaymentDetails<WalletCurrency>({
            sdk: {} as never,
            address: `sp1${'pgss9qzk8dxs7ehvlwrjr3qyrmsy'.repeat(3)}`,
            unitOfAccountAmount: toBtcMoneyAmount(1000),
            convertMoneyAmount: convertMoneyAmountMock,
            sendingWalletDescriptor: btcSendingWalletDescriptor,
          }),
      },
      {
        rail: 'a Lightning invoice',
        build: () =>
          PaymentDetailsLightning.createAmountLightningPaymentDetails<WalletCurrency>({
            paymentRequest: `lnbc10u1p${'5qk3z7tpp5qk3z7t'.repeat(5)}`,
            paymentRequestAmount: toBtcMoneyAmount(1000),
            convertMoneyAmount: convertMoneyAmountMock,
            sendingWalletDescriptor: btcSendingWalletDescriptor,
          }),
      },
    ])('passes $rail recipient to the receipt untouched', async ({ build }) => {
      const paymentDetail = build();
      const route = {
        key: 'sendBitcoinConfirmationScreen',
        name: 'sendBitcoinConfirmation',
        params: { paymentDetail },
      } as const;

      sendPaymentMock.mockResolvedValueOnce({
        status: 'SUCCESS',
        extraInfo: { preimage: 'p' },
      });

      await render(
        <ContextForScreen>
          <SendBitcoinConfirmationScreen route={route} />
        </ContextForScreen>,
      );

      await slideAndOpenReceipt();

      const params = findCompletedRouteParams();
      expect(params.destination).toBe(paymentDetail.destination);
      expect(params.paymentType).toBe(paymentDetail.paymentType);
    });
  });
});

// 1 BTC at $20,000 → 50 sats per USD cent.
const SATS_PER_USD_CENT = 50;

const usdBtcConvert: ConvertMoneyAmount = (amount, currency) => {
  if (amount.currency === currency) {
    return { amount: amount.amount, currency, currencyCode: currency };
  }
  if (amount.currency === WalletCurrency.Btc && currency === WalletCurrency.Usd) {
    return {
      amount: Math.floor(amount.amount / SATS_PER_USD_CENT),
      currency,
      currencyCode: currency,
    };
  }
  if (amount.currency === WalletCurrency.Usd && currency === WalletCurrency.Btc) {
    return {
      amount: amount.amount * SATS_PER_USD_CENT,
      currency,
      currencyCode: currency,
    };
  }
  return {
    amount: amount.amount,
    currency,
    currencyCode: currency === DisplayCurrency ? 'NGN' : (currency as string),
  };
};

const buildUsdSettlementRoute = (
  unitOfAccountUsdCents: number,
  overrides?: { isSendingMax?: boolean },
) => {
  const usdDescriptor = { currency: WalletCurrency.Usd, id: 'usd-wallet-id' } as const;
  const params: PaymentDetails.CreateIntraledgerPaymentDetailsParams<WalletCurrency> = {
    handle: 'test',
    recipientWalletId: 'testid',
    convertMoneyAmount: usdBtcConvert,
    sendingWalletDescriptor: usdDescriptor,
    unitOfAccountAmount: toUsdMoneyAmount(unitOfAccountUsdCents),
  };
  const detail = PaymentDetails.createIntraledgerPaymentDetails(params);
  const merged = overrides ? { ...detail, ...overrides } : detail;
  return {
    key: 'sendBitcoinConfirmationScreen',
    name: 'sendBitcoinConfirmation',
    params: { paymentDetail: merged },
  } as const;
};

const buildBtcSettlementRoute = (unitOfAccountSats: number) => {
  const btcDescriptor = { currency: WalletCurrency.Btc, id: 'btc-wallet-id' } as const;
  const params: PaymentDetails.CreateIntraledgerPaymentDetailsParams<WalletCurrency> = {
    handle: 'test',
    recipientWalletId: 'testid',
    convertMoneyAmount: usdBtcConvert,
    sendingWalletDescriptor: btcDescriptor,
    unitOfAccountAmount: toBtcMoneyAmount(unitOfAccountSats),
  };
  return {
    key: 'sendBitcoinConfirmationScreen',
    name: 'sendBitcoinConfirmation',
    params: { paymentDetail: PaymentDetails.createIntraledgerPaymentDetails(params) },
  } as const;
};

describe('SendBitcoinConfirmationScreen — screen reader focus on open', () => {
  // react-native's jest mocks: no screen reader by default, and no focus sent.
  const isScreenReaderEnabled = jest.mocked(AccessibilityInfo.isScreenReaderEnabled);
  const sendAccessibilityEvent = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);

  afterEach(() => {
    isScreenReaderEnabled.mockResolvedValue(false);
  });

  it('lands on the slide-to-send handle, the step review leads to', async () => {
    isScreenReaderEnabled.mockResolvedValue(true);
    sendAccessibilityEvent.mockClear();

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={route} />
      </ContextForScreen>,
    );
    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, INITIAL_FOCUS_DELAY_MS + 50);
        }),
    );

    const focused = sendAccessibilityEvent.mock.calls.map(
      ([node, event]) =>
        event === 'focus' && (node as unknown as { props: { testID?: string } }).props.testID,
    );
    expect(focused).toEqual(['slider']);
  });
});

describe('SendBitcoinConfirmationScreen — fee-currency conversion', () => {
  beforeEach(() => {
    // Balance: $10.00 = 1000 cents.
    mockUseSendBalances.mockReturnValue({
      btcWallet: {
        id: 'btc-wallet-id',
        balance: 0,
        walletCurrency: WalletCurrency.Btc,
      },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 1000,
        walletCurrency: WalletCurrency.Usd,
      },
    });
  });

  it('USD($9.99) settlement + BTC(50 sats) fee at $10.00 balance — does not show amountExceed', async () => {
    // 50 sats / 50 = 1 cent. Total = 999 + 1 = 1000 ≤ 1000 (balance) → valid.
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 50, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(999)} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(/exceeds your balance/i)).toBeNull();
  });

  it('USD($9.99) settlement + BTC(500 sats) fee at $10.00 balance — renders amountExceed', async () => {
    // 500 sats / 50 = 10 cents. Total = 999 + 10 = 1009 > 1000 (balance) → invalid.
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 500, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(999)} />
      </ContextForScreen>,
    );

    expect(screen.getByText(/exceeds your balance/i)).toBeTruthy();
  });
});

describe('SendBitcoinConfirmationScreen — USD remainder sweep warning', () => {
  const usdRemainderSweepMatcher = /will be converted to Bitcoin\. USD minimum:/i;

  beforeEach(() => {
    mockUseSendBalances.mockReturnValue({
      btcWallet: {
        id: 'btc-wallet-id',
        balance: 0,
        walletCurrency: WalletCurrency.Btc,
      },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 1000,
        walletCurrency: WalletCurrency.Usd,
      },
    });
  });

  it('renders the warning when fee quote reports IncreasedToAvoidDust and user is not draining balance', async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      amountAdjustment: ConvertAmountAdjustment.IncreasedToAvoidDust,
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );

    expect(screen.getByText(usdRemainderSweepMatcher)).toBeTruthy();
  });

  it('does NOT render the warning when there is no amountAdjustment in the fee quote', async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(usdRemainderSweepMatcher)).toBeNull();
  });

  it('does NOT render the warning when the user is already draining the full USD balance', async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      amountAdjustment: ConvertAmountAdjustment.IncreasedToAvoidDust,
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(1000)} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(usdRemainderSweepMatcher)).toBeNull();
  });

  it('does NOT render the warning for FlooredToMin (benign SDK floor)', async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      amountAdjustment: ConvertAmountAdjustment.FlooredToMin,
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(usdRemainderSweepMatcher)).toBeNull();
  });

  it('does NOT render the warning for a BTC source wallet even when the fee quote reports IncreasedToAvoidDust (false-positive guard)', async () => {
    mockUseSendBalances.mockReturnValue({
      btcWallet: {
        id: 'btc-wallet-id',
        balance: 1_000_000,
        walletCurrency: WalletCurrency.Btc,
      },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 1000,
        walletCurrency: WalletCurrency.Usd,
      },
    });
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      amountAdjustment: ConvertAmountAdjustment.IncreasedToAvoidDust,
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildBtcSettlementRoute(200)} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(usdRemainderSweepMatcher)).toBeNull();
  });

  it('disables the slider until the dust check resolves, so the user cannot sweep unwarned', async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      amountAdjustment: ConvertAmountAdjustment.IncreasedToAvoidDust,
    });
    mockSliderDisabledRenders.length = 0;

    await render(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );

    /**
     * Read as first rendered on purpose: the price conversion the dust check needs had not
     * landed yet, so the warning could not be computed and the screen had to fail closed
     * rather than offer a swipe it was unable to warn about. The read after settling
     * proves the gate is that pending state and not a permanent condition of this input.
     */
    expect(mockSliderDisabledRenders[0]).toBe(true);

    await waitFor(
      () => {
        expect(screen.getByText(usdRemainderSweepMatcher)).toBeTruthy();
      },
      { timeout: SETTLE_TIMEOUT_MS },
    );

    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(false);
  });

  it('keeps the slider disabled when the conversion limits cannot be read, rather than sending unwarned', async () => {
    mockUseNonCustodialConversionLimits.mockReturnValue({
      limits: null,
      loading: false,
      error: new Error('conversion limits unavailable'),
    });
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      amountAdjustment: ConvertAmountAdjustment.IncreasedToAvoidDust,
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(usdRemainderSweepMatcher)).toBeNull();
    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(true);
  });
});

describe('SendBitcoinConfirmationScreen — skipBalanceCheck matrix', () => {
  beforeEach(() => {
    // Settlement $11.00 (1100 cents) is always over the $10.00 (1000 cents) balance.
    mockUseSendBalances.mockReturnValue({
      btcWallet: {
        id: 'btc-wallet-id',
        balance: 0,
        walletCurrency: WalletCurrency.Btc,
      },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 1000,
        walletCurrency: WalletCurrency.Usd,
      },
    });
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });
  });

  it('(isSendingMax=false, hasAttemptedSend=false) over balance — slider disabled + amountExceed shown', async () => {
    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(1100)} />
      </ContextForScreen>,
    );

    expect(screen.getByText(/exceeds your balance/i)).toBeTruthy();
    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(true);
  });

  it('(isSendingMax=true, hasAttemptedSend=false) over balance — slider enabled + no error', async () => {
    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(1100, { isSendingMax: true })} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(/exceeds your balance/i)).toBeNull();
    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(false);
  });

  it('(isSendingMax=false, hasAttemptedSend=true) over balance — no error, and a retry is still offered', async () => {
    // hasAttemptedSend is sticky: it suppresses the balance check because the backend may
    // already have debited the wallet. It no longer gates the slider — whether another
    // attempt is allowed is expressed solely by sendPayment, so an ambiguous failure can
    // be retried under the same idempotency key.
    mockUseSendPayment.mockReturnValue({
      loading: false,
      hasAttemptedSend: true,
      sendPayment: sendPaymentMock,
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(1100)} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(/exceeds your balance/i)).toBeNull();
    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(false);
  });

  it('(hasAttemptedSend=true, sendPayment withheld) over balance — slider disabled + no error', async () => {
    // The hook withholds sendPayment while a send is in flight or terminally settled.
    mockUseSendPayment.mockReturnValue({
      loading: false,
      hasAttemptedSend: true,
      sendPayment: undefined,
    });

    await renderSettled(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(1100)} />
      </ContextForScreen>,
    );

    expect(screen.queryByText(/exceeds your balance/i)).toBeNull();
    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(true);
  });

  it('disables the slider when the fee quote errors so the user cannot sweep unwarned (C1)', async () => {
    mockUseFee.mockReturnValue({ status: 'error' });

    const view = await render(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );

    await waitForStableRender(view);

    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(true);
  });

  it('disables the slider while the fee quote is loading', async () => {
    mockUseFee.mockReturnValue({ status: 'loading' });

    const view = await render(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );

    await waitForStableRender(view);

    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(true);
  });

  it('keeps the slider enabled on a fee error that still carries an amount (max-fee fallback, #559)', async () => {
    mockUseSendPayment.mockReturnValue({
      loading: false,
      hasAttemptedSend: false,
      sendPayment: sendPaymentMock,
    });
    mockUseFee.mockReturnValue({
      status: 'error',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });

    const view = await render(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );

    await waitForStableRender(view);

    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(false);
  });
});

// A failed self-custodial quote used to render only the generic "Unable to calculate fee"
// with the slider disabled, naming no cause. The classified SDK code now picks the message.
describe('SendBitcoinConfirmationScreen — fee error messages', () => {
  const genericFeeError = /Unable to calculate fee/i;
  const insufficientFunds = /Not enough funds to cover the amount and network fees/i;

  /** The fee row's matches. A failed quote also dims the slider to the generic string. */
  const inFeeRow = (matcher: RegExp) => {
    const inSlider = within(screen.getByTestId('slider')).queryAllByText(matcher);
    return screen.queryAllByText(matcher).filter((node) => !inSlider.includes(node));
  };

  const renderWithFee = async (fee: Record<string, unknown>) => {
    mockUseFee.mockReturnValue(fee);
    const view = await render(
      <ContextForScreen>
        <Intraledger route={buildUsdSettlementRoute(200)} />
      </ContextForScreen>,
    );
    await waitForStableRender(view);
  };

  it('names the cause when the quote carries a classified self-custodial code', async () => {
    await renderWithFee({
      status: 'error',
      errors: [
        {
          __typename: 'GraphQLApplicationError',
          message: SelfCustodialErrorCode.InsufficientFunds,
        },
      ],
    });

    expect(screen.getByText(insufficientFunds)).toBeTruthy();
    expect(inFeeRow(genericFeeError)).toHaveLength(0);
  });

  it('translates the network-error code too', async () => {
    await renderWithFee({
      status: 'error',
      errors: [
        {
          __typename: 'GraphQLApplicationError',
          message: SelfCustodialErrorCode.NetworkError,
        },
      ],
    });

    expect(screen.getByText(/Network connection problem/i)).toBeTruthy();
  });

  it('falls back to the generic string when the quote carries no code', async () => {
    await renderWithFee({ status: 'error' });

    expect(inFeeRow(genericFeeError)).toHaveLength(1);
  });

  // Custodial errors are raw GraphQL text, not something to put in front of a user, and
  // useTranslateSdkError passes unknown input straight through — hence the code guard.
  it('keeps the generic string for a custodial GraphQL error message', async () => {
    await renderWithFee({
      status: 'error',
      errors: [
        {
          __typename: 'GraphQLApplicationError',
          message: 'Unbalanced transaction: ledger entry rejected',
        },
      ],
    });

    expect(inFeeRow(genericFeeError)).toHaveLength(1);
    expect(screen.queryByText(/Unbalanced transaction/i)).toBeNull();
  });

  it('shows no fee error at all once the quote succeeds', async () => {
    await renderWithFee({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });

    expect(inFeeRow(genericFeeError)).toHaveLength(0);
    expect(screen.queryByText(insufficientFunds)).toBeNull();
  });
});

describe('SendBitcoinConfirmationScreen — 409 idempotency conflict recovery', () => {
  const conflictError = Object.assign(new Error("HTTP fetch failed from 'blink': 409: Conflict"), {
    statusCode: 409,
  });

  const buildLnurlRoute = () => {
    const { createLnurlPaymentDetails } = PaymentDetailsLightning;
    return {
      key: 'sendBitcoinConfirmationScreen',
      name: 'sendBitcoinConfirmation',
      params: { paymentDetail: createLnurlPaymentDetails(defaultLightningParams) },
    } as const;
  };

  const findCompletedRouteParams = () => {
    const reducerCalls = navigationDispatchMock.mock.calls
      .map(([reducer]) => reducer)
      .filter((reducer): reducer is (state: unknown) => unknown => typeof reducer === 'function');
    for (const reducer of reducerCalls) {
      const action = reducer({ index: 0, routes: [] }) as {
        payload?: { routes?: { name: string; params?: unknown }[] };
        routes?: { name: string; params?: unknown }[];
      };
      const routes = action.payload?.routes ?? action.routes ?? [];
      const completed = routes.find((r) => r.name === 'sendBitcoinCompleted');
      if (completed) return completed.params as { status?: unknown; createdAt?: unknown };
    }
    throw new Error('sendBitcoinCompleted route was not dispatched');
  };

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    mockUseSendPayment.mockReturnValue({
      loading: false,
      hasAttemptedSend: false,
      sendPayment: sendPaymentMock,
    });
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });
    mockUseSendBalances.mockReturnValue({
      btcWallet: {
        id: 'btc-wallet-id',
        balance: 500000,
        walletCurrency: WalletCurrency.Btc,
      },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 10000,
        walletCurrency: WalletCurrency.Usd,
      },
    });
  });

  it('navigates to the completed screen when the ledger confirms the payment settled', async () => {
    sendPaymentMock.mockRejectedValueOnce(conflictError);
    verifyPaymentSettledMock.mockResolvedValueOnce({
      status: 'SUCCESS',
      createdAt: 1700000000,
    });

    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );

    await slideAndOpenReceipt();

    expect(verifyPaymentSettledMock).toHaveBeenCalledWith({
      walletId: btcSendingWalletDescriptor.id,
      paymentRequest: defaultLightningParams.paymentRequest,
    });
    const params = findCompletedRouteParams();
    expect(params.status).toBe('SUCCESS');
    expect(params.createdAt).toBe(1700000000);
    expect(screen.queryByText(/Payment already attempted/i)).toBeNull();
  });

  it('keeps the slider busy while the 409 is verified, with no sheet or error (S6)', async () => {
    let settleVerify: (value: undefined) => void = () => {};
    sendPaymentMock.mockRejectedValueOnce(conflictError);
    verifyPaymentSettledMock.mockReturnValueOnce(
      new Promise((resolve) => {
        settleVerify = resolve;
      }),
    );

    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );

    // The slider's own swipe, not awaited inside the act: its promise is the send, which
    // holds until the 409 is verified (an awaited press would wait on it forever).
    let swipe: Promise<void> = Promise.resolve();
    await act(async () => {
      swipe = mockSliderProps.mock.calls.at(-1)?.[0].onSwipe();
    });

    expect(verifyPaymentSettledMock).toHaveBeenCalledTimes(1);
    expect(mockSliderProps.mock.calls.at(-1)?.[0].isLoading).toBe(true);
    expect(screen.queryByText(/Payment already attempted/i)).toBeNull();

    await act(async () => {
      settleVerify(undefined);
      await swipe;
    });

    expect(mockSliderProps.mock.calls.at(-1)?.[0].isLoading).toBe(false);
  });

  it('falls back to the already-attempted message when settlement cannot be confirmed', async () => {
    sendPaymentMock.mockRejectedValueOnce(conflictError);
    verifyPaymentSettledMock.mockResolvedValueOnce(undefined);

    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(verifyPaymentSettledMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Payment already attempted/i)).toBeTruthy();
    expect(navigationDispatchMock).not.toHaveBeenCalled();
  });

  it('does not attempt verification for an intraledger payment', async () => {
    sendPaymentMock.mockRejectedValueOnce(conflictError);

    await render(
      <ContextForScreen>
        <Intraledger route={route} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(verifyPaymentSettledMock).not.toHaveBeenCalled();
    expect(screen.getByText(/Payment already attempted/i)).toBeTruthy();
    expect(navigationDispatchMock).not.toHaveBeenCalled();
  });

  it('still surfaces non-conflict errors unchanged', async () => {
    sendPaymentMock.mockRejectedValueOnce(new Error('insufficient balance'));

    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(verifyPaymentSettledMock).not.toHaveBeenCalled();
    expect(screen.getByText('insufficient balance')).toBeTruthy();
  });

  it('shows a generic error when the CSPRNG cannot mint an idempotency key', async () => {
    // The hook rejects with a sentinel rather than a raw Nitro string; the screen must
    // translate it instead of showing the user "idempotency-key-unavailable".
    sendPaymentMock.mockRejectedValueOnce(new Error(IDEMPOTENCY_KEY_UNAVAILABLE));

    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(screen.queryByText(IDEMPOTENCY_KEY_UNAVAILABLE)).toBeNull();
    expect(verifyPaymentSettledMock).not.toHaveBeenCalled();
  });

  it('keeps the slider armed after an ambiguous throw, so the user can retry', async () => {
    // A non-409 throw is the ambiguous case: the request may have landed. The hook
    // reopens sendPayment under the same key (pinned in the hook spec); the screen's half
    // of the contract is that the slider is gated by sendPayment alone, never by
    // hasAttemptedSend, so a second swipe actually fires.
    sendPaymentMock
      .mockRejectedValueOnce(new Error('network died'))
      .mockResolvedValueOnce({ status: 'SUCCESS', extraInfo: {} });

    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(screen.getByText('network died')).toBeTruthy();
    expect(verifyPaymentSettledMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(false);

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(sendPaymentMock).toHaveBeenCalledTimes(2);
  });
});

describe('SendBitcoinConfirmationScreen — back after a send attempt', () => {
  const buildLnurlRoute = () => {
    const { createLnurlPaymentDetails } = PaymentDetailsLightning;
    return {
      key: 'sendBitcoinConfirmationScreen',
      name: 'sendBitcoinConfirmation',
      params: { paymentDetail: createLnurlPaymentDetails(defaultLightningParams) },
    } as const;
  };

  /** What a sender's back does: the header arrow, the hardware back or the swipe. */
  const pressBack = (type = 'GO_BACK') => {
    const preventDefault = jest.fn();
    for (const listener of mockBeforeRemoveListeners) {
      listener({ data: { action: { type } }, preventDefault });
    }
    return preventDefault;
  };

  /** Home is the Home tab: `Primary` with Home selected, not whichever tab the send
   *  started from. */
  const wentHome = () =>
    navigationDispatchMock.mock.calls.some(([action]) => {
      const { type, payload } = action as {
        type?: string;
        payload?: { name?: string; params?: { screen?: string } };
      };
      return type === 'POP_TO' && payload?.name === 'Primary' && payload.params?.screen === 'Home';
    });

  /** The real hook's contract: once the mutation fires, hasAttemptedSend stays true. */
  let hasAttemptedSend = false;

  beforeEach(() => {
    jest.clearAllMocks();
    mockBeforeRemoveListeners.length = 0;
    loadLocale('en');
    hasAttemptedSend = false;
    mockUseSendPayment.mockImplementation(() => ({
      loading: false,
      hasAttemptedSend,
      sendPayment: sendPaymentMock,
    }));
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });
    mockUseSendBalances.mockReturnValue({
      btcWallet: {
        id: 'btc-wallet-id',
        balance: 500000,
        walletCurrency: WalletCurrency.Btc,
      },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 10000,
        walletCurrency: WalletCurrency.Usd,
      },
    });
  });

  afterEach(() => {
    mockUseSendPayment.mockReset();
    sendPaymentMock.mockReset();
  });

  it('leaves back alone before the first slide', async () => {
    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );

    expect(pressBack()).not.toHaveBeenCalled();
    expect(wentHome()).toBe(false);
  });

  const attempts = [
    ['a send that threw', () => Promise.reject(new Error('network died'))],
    [
      'a send that answered FAILURE',
      () => Promise.resolve({ status: 'FAILURE', errorsMessage: 'route not found' }),
    ],
  ] as const;

  attempts.forEach(([name, outcome]) => {
    ['GO_BACK', 'POP'].forEach((type) => {
      it(`sends ${type} Home after ${name}, so no new payment can be built`, async () => {
        sendPaymentMock.mockImplementationOnce(() => {
          hasAttemptedSend = true;
          return outcome();
        });

        await render(
          <ContextForScreen>
            <LightningLnURL route={buildLnurlRoute()} />
          </ContextForScreen>,
        );
        await act(async () => {
          await fireEvent.press(screen.getByTestId('slider'));
        });

        expect(pressBack(type)).toHaveBeenCalled();
        expect(wentHome()).toBe(true);
        expect(navigationSetOptionsMock).toHaveBeenCalledWith({ gestureEnabled: false });
      });
    });
  });

  it("leaves back to Sent's own hold once the payment lands, not Home", async () => {
    sendPaymentMock.mockImplementationOnce(() => {
      hasAttemptedSend = true;
      return Promise.resolve({ status: 'SUCCESS', extraInfo: {} });
    });

    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(pressBack()).toHaveBeenCalled();
    expect(wentHome()).toBe(false);
  });

  it('still lets the sender slide again on review, under the same payment', async () => {
    sendPaymentMock.mockImplementationOnce(() => {
      hasAttemptedSend = true;
      return Promise.reject(new Error('network died'));
    });

    await render(
      <ContextForScreen>
        <LightningLnURL route={buildLnurlRoute()} />
      </ContextForScreen>,
    );
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(false);
  });
});

// The confirmation screen is a resting screen, not a picker: nothing on it
// has to be compared against a balance, so hide-balance applies here the way
// it does on the home screen. The amount being authorised stays readable.
describe('hide balance', () => {
  const renderSettledWithHideAmount = (hideAmount: boolean) =>
    renderSettled(
      <ContextForScreen>
        <HideAmountContextProvider value={{ hideAmount, toggleHideAmount: jest.fn() }}>
          <Intraledger route={route} />
        </HideAmountContextProvider>
      </ContextForScreen>,
    );

  it('masks the From balance while hide-balance is on', async () => {
    await renderSettledWithHideAmount(true);

    /**
     * Exactly one placeholder: the From block. A second would mean the amount or fee
     * field had been masked too, which is not the intent. Counted on the settled tree so
     * that a placeholder leaking in once the display currency resolves still fails here.
     */
    expect(screen.queryAllByTestId('hidden-balance-placeholder')).toHaveLength(1);
  });

  it('leaves the amount and fee readable while hide-balance is on', async () => {
    await renderSettledWithHideAmount(true);

    expect(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID).props.children).toBe('₦1');
    expect(screen.getByTestId(SEND_HERO_SECONDARY_TEST_ID).props.children).toBe('$1.00');
    expect(feeRow().getByText('₦0 ($0.00)')).toBeTruthy();
  });

  it('shows the From balance when balances are visible', async () => {
    await renderSettledWithHideAmount(false);

    expect(screen.queryAllByTestId('hidden-balance-placeholder')).toHaveLength(0);
  });
});

describe('SendBitcoinConfirmationScreen — outcomes and labels', () => {
  // Loaded here rather than in beforeEach because the it.each table reads strings at definition time.
  loadLocale('en');
  const LL = i18nObject('en');

  type Detail = ReturnType<typeof PaymentDetails.createIntraledgerPaymentDetails>;

  const intraledgerDetail = (overrides: Partial<Detail> = {}) =>
    ({
      ...PaymentDetails.createIntraledgerPaymentDetails({
        handle: 'bob',
        recipientWalletId: 'recipient-wallet',
        convertMoneyAmount: convertMoneyAmountMock,
        sendingWalletDescriptor: { currency: WalletCurrency.Usd, id: 'usd-wallet-id' },
        unitOfAccountAmount: toUsdMoneyAmount(100),
      }),
      ...overrides,
    }) as Detail;

  const routeFor = (paymentDetail: Detail) =>
    ({
      key: 'sendBitcoinConfirmationScreen',
      name: 'sendBitcoinConfirmation',
      params: { paymentDetail },
    }) as const;

  const renderDetail = async (paymentDetail: Detail) => {
    await render(
      <ContextForScreen>
        <Intraledger route={routeFor(paymentDetail)} />
      </ContextForScreen>,
    );
    await flushEffects();
  };

  const swipe = async () => {
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });
  };

  const completedParams = () => {
    const reducer = navigationDispatchMock.mock.calls[0][0] as (state: unknown) => {
      payload: { routes: { name: string; params: Record<string, unknown> }[] };
    };
    const action = reducer({ index: 0, routes: [] });
    return action.payload.routes[1].params;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    mockUseSendPayment.mockReturnValue({
      loading: false,
      hasAttemptedSend: false,
      sendPayment: sendPaymentMock,
    });
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });
    mockUseSendBalances.mockReturnValue({
      btcWallet: {
        id: 'btc-wallet-id',
        balance: 500000,
        walletCurrency: WalletCurrency.Btc,
      },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 10000,
        walletCurrency: WalletCurrency.Usd,
      },
    });
  });

  describe('destination label', () => {
    it.each([
      ['intraledger', LL.common.intraledger()],
      ['onchain', LL.common.onchain()],
      ['lightning', LL.common.lightning()],
      ['lnurl', LL.common.lightning()],
      ['spark', LL.common.spark()],
    ] as const)('names a %s payment', async (paymentType, label) => {
      await renderDetail(intraledgerDetail({ paymentType } as Partial<Detail>));

      expect(screen.getByText(`${LL.SendBitcoinScreen.destination()} - ${label}`)).toBeTruthy();
    });

    it('leaves the label empty for a payment type it does not know', async () => {
      await renderDetail(intraledgerDetail({ paymentType: 'unknown' } as never));

      expect(screen.getByText(`${LL.SendBitcoinScreen.destination()} - `)).toBeTruthy();
    });
  });

  it('copies the destination, as the field shows it, to the clipboard', async () => {
    await renderDetail(intraledgerDetail());

    await fireEvent.press(screen.getByTestId(SEND_REVIEW_COPY_TEST_ID));

    expect(copyToClipboardMock).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringMatching(/^bob@/) }),
    );
  });

  it('shows the note when the payment carries a memo', async () => {
    await renderDetail(intraledgerDetail({ memo: 'for lunch' }));

    expect(screen.getByText(LL.common.note())).toBeTruthy();
    expect(screen.getByText('for lunch')).toBeTruthy();
  });

  it('shows the max-fee fallback when the fee errored with an amount', async () => {
    mockUseFee.mockReturnValue({
      status: 'error',
      amount: { amount: 5, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });
    await renderDetail(intraledgerDetail());

    expect(screen.getByText(/ \*$/)).toBeTruthy();
    expect(screen.getByText(`*${LL.SendBitcoinConfirmationScreen.maxFeeSelected()}`)).toBeTruthy();
  });

  it('rejects a btc settlement over the btc balance', async () => {
    mockUseSendBalances.mockReturnValue({
      btcWallet: { id: 'btc-wallet-id', balance: 50, walletCurrency: WalletCurrency.Btc },
      usdWallet: { id: 'usd-wallet-id', balance: 0, walletCurrency: WalletCurrency.Usd },
    });
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
    });
    await renderDetail(
      intraledgerDetail({
        sendingWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-wallet-id' },
        settlementAmount: toBtcMoneyAmount(100),
      } as Partial<Detail>),
    );

    expect(screen.getByText(/Total exceeds your balance of/)).toBeTruthy();
    expect(screen.getByTestId('slider').props.accessibilityState.disabled).toBe(true);
  });

  describe('lightning recommendation', () => {
    it('recommends lightning when the onchain fee is over 2% of the total', async () => {
      mockUseFee.mockReturnValue({
        status: 'set',
        amount: { amount: 10, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      });
      await renderDetail(intraledgerDetail({ paymentType: 'onchain' } as Partial<Detail>));

      expect(
        screen.getByText(LL.SendBitcoinConfirmationScreen.lightningRecommended()),
      ).toBeTruthy();
    });

    it('does not recommend lightning for a cheap onchain fee', async () => {
      mockUseFee.mockReturnValue({
        status: 'set',
        amount: { amount: 1, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      });
      await renderDetail(intraledgerDetail({ paymentType: 'onchain' } as Partial<Detail>));

      expect(
        screen.queryByText(LL.SendBitcoinConfirmationScreen.lightningRecommended()),
      ).toBeNull();
    });

    it('does not recommend lightning for a non-onchain payment with a high fee', async () => {
      mockUseFee.mockReturnValue({
        status: 'set',
        amount: { amount: 50, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      });
      await renderDetail(intraledgerDetail());

      expect(
        screen.queryByText(LL.SendBitcoinConfirmationScreen.lightningRecommended()),
      ).toBeNull();
    });
  });

  describe('sending', () => {
    it('does nothing when swiped with no send available', async () => {
      mockUseSendPayment.mockReturnValue({
        loading: false,
        hasAttemptedSend: false,
        sendPayment: undefined,
      });
      await renderDetail(intraledgerDetail());
      await swipe();

      expect(navigationDispatchMock).not.toHaveBeenCalled();
      expect(saveLnAddressContactMock).not.toHaveBeenCalled();
    });

    it('completes an intraledger payment with the full destination and display amounts', async () => {
      sendPaymentMock.mockResolvedValueOnce({
        status: 'SUCCESS',
        transaction: { createdAt: 1700000001 },
      });
      await renderDetail(intraledgerDetail());
      // A landed payment plays Sent first; the receipt opens from it.
      await slideAndOpenReceipt();

      expect(saveLnAddressContactMock).toHaveBeenCalledWith({
        paymentType: 'intraledger',
        destination: 'bob',
        isMerchant: undefined,
      });
      expect(completedParams()).toEqual(
        expect.objectContaining({
          status: 'SUCCESS',
          destination: 'bob',
          paymentType: 'intraledger',
          createdAt: 1700000001,
          arrivalAtMempoolEstimate: undefined,
          preimage: undefined,
        }),
      );
      expect(triggerHapticFeedback).toHaveBeenCalledWith('notificationSuccess', {
        ignoreAndroidSystemSettings: true,
      });
    });

    // The receipt prints the recipient in full; it wraps rather than being cut.
    it('hands a long non-intraledger destination to the receipt in full', async () => {
      const destination = `bc1q${'a'.repeat(60)}`;
      sendPaymentMock.mockResolvedValueOnce({ status: 'PENDING' });
      await renderDetail(
        intraledgerDetail({ paymentType: 'onchain', destination } as Partial<Detail>),
      );
      await swipe();

      expect(completedParams().destination).toBe(destination);
    });

    it('falls back to zero amounts when the display currency matches the wallet', async () => {
      // Display conversions report a BTC code, so no secondary amount differs from the wallet.
      const btcCodedConvert: ConvertMoneyAmount = (amount, currency) => ({
        amount: amount.amount,
        currency,
        currencyCode: WalletCurrency.Btc,
      });
      sendPaymentMock.mockResolvedValueOnce({ status: 'SUCCESS' });
      await renderDetail(
        intraledgerDetail({
          convertMoneyAmount: btcCodedConvert,
          settlementAmount: toBtcMoneyAmount(100),
          sendingWalletDescriptor: { currency: WalletCurrency.Btc, id: 'btc-wallet-id' },
        } as Partial<Detail>),
      );
      await slideAndOpenReceipt();

      const params = completedParams();
      expect(params.satAmount).toBe('$0.00');
      expect(params.satFeeAmount).toBe('$0.00');
    });

    it('reports an invoice that was already paid', async () => {
      sendPaymentMock.mockResolvedValueOnce({ status: 'ALREADY_PAID' });
      await renderDetail(intraledgerDetail());
      await swipe();

      expect(screen.getByText(LL.SendBitcoinConfirmationScreen.invoiceAlreadyPaid())).toBeTruthy();
      expect(triggerHapticFeedback).toHaveBeenCalledWith('notificationError', {
        ignoreAndroidSystemSettings: true,
      });
      expect(navigationDispatchMock).not.toHaveBeenCalled();
    });

    it('translates a classified failure message', async () => {
      sendPaymentMock.mockResolvedValueOnce({
        status: 'FAILURE',
        errorsMessage: SelfCustodialErrorCode.InsufficientFunds,
      });
      await renderDetail(intraledgerDetail());
      await swipe();

      expect(screen.getByText(LL.SelfCustodialError.insufficientFunds())).toBeTruthy();
    });

    it('shows a generic message for a failure with no message', async () => {
      sendPaymentMock.mockResolvedValueOnce({ status: 'FAILURE' });
      await renderDetail(intraledgerDetail());
      await swipe();

      expect(screen.getByText(LL.SendBitcoinConfirmationScreen.somethingWentWrong())).toBeTruthy();
      expect(triggerHapticFeedback).toHaveBeenCalledWith('notificationError', {
        ignoreAndroidSystemSettings: true,
      });
    });

    it('shows the error name when a thrown error has no message', async () => {
      sendPaymentMock.mockRejectedValueOnce(new Error(''));
      await renderDetail(intraledgerDetail());
      await swipe();

      expect(screen.getByText('Error')).toBeTruthy();
    });

    it('ignores a thrown value that is not an Error', async () => {
      sendPaymentMock.mockRejectedValueOnce('boom');
      await renderDetail(intraledgerDetail());
      await swipe();

      expect(screen.queryByText('boom')).toBeNull();
      expect(navigationDispatchMock).not.toHaveBeenCalled();
    });

    describe('after an idempotency conflict', () => {
      const conflict = () => Object.assign(new Error('409: Conflict'), { statusCode: 409 });

      it('verifies a lightning payment by its invoice', async () => {
        sendPaymentMock.mockRejectedValueOnce(conflict());
        verifyPaymentSettledMock.mockResolvedValueOnce({
          status: 'PENDING',
          createdAt: 42,
        });
        await renderDetail(
          intraledgerDetail({
            paymentType: 'lightning',
            destination: 'lnbc1invoice',
          } as Partial<Detail>),
        );
        await swipe();

        expect(verifyPaymentSettledMock).toHaveBeenCalledWith({
          walletId: 'usd-wallet-id',
          paymentRequest: 'lnbc1invoice',
        });
        expect(completedParams()).toEqual(
          expect.objectContaining({ status: 'PENDING', createdAt: 42 }),
        );
      });

      it('cannot verify an onchain payment and says it was already attempted', async () => {
        sendPaymentMock.mockRejectedValueOnce(conflict());
        await renderDetail(intraledgerDetail({ paymentType: 'onchain' } as Partial<Detail>));
        await swipe();

        expect(verifyPaymentSettledMock).not.toHaveBeenCalled();
        expect(
          screen.getByText(LL.SendBitcoinConfirmationScreen.paymentAlreadyAttempted()),
        ).toBeTruthy();
      });
    });
  });
});

describe('SendBitcoinConfirmationScreen — slide to send', () => {
  let LL: ReturnType<typeof i18nObject>;
  const actualUsePriceConversion = jest.requireActual<typeof PriceConversion>(
    '@app/hooks/use-price-conversion',
  ).usePriceConversion;

  afterEach(() => {
    mockUsePriceConversionOverride.current = undefined;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseNonCustodialConversionLimits.mockReturnValue(defaultConversionLimits);
    // A price that is there from the first render: through MockLink it sometimes lands
    // after the flush, and the dust check reads pending or not depending on the race.
    mockUsePriceConversionOverride.current = () => ({
      ...actualUsePriceConversion(),
      convertMoneyAmount: convertMoneyAmountMock,
      priceStatus: PriceConversion.PriceStatus.Ready,
    });
    loadLocale('en');
    LL = i18nObject('en');
    mockUseSendPayment.mockReturnValue({
      loading: false,
      hasAttemptedSend: false,
      sendPayment: sendPaymentMock,
    });
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });
    mockUseSendBalances.mockReturnValue({
      btcWallet: {
        id: 'btc-wallet-id',
        balance: 500000,
        walletCurrency: WalletCurrency.Btc,
      },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 10000,
        walletCurrency: WalletCurrency.Usd,
      },
    });
  });

  const renderRoute = async (
    paymentRoute: ReturnType<typeof buildUsdSettlementRoute | typeof buildBtcSettlementRoute>,
  ) => {
    await render(
      <ContextForScreen>
        <Intraledger route={paymentRoute} />
      </ContextForScreen>,
    );
    await flushEffects();
  };

  it("reads 'Slide to send' once the fee has resolved", async () => {
    await renderRoute(buildUsdSettlementRoute(200));

    expect(screen.getByText(LL.SendBitcoinConfirmationScreen.slideToSend())).toBeTruthy();
    expect(lastSliderProps().disabled).toBe(false);
  });

  it("reads 'Calculating fee…' while the fee quote is loading", async () => {
    mockUseFee.mockReturnValue({ status: 'loading' });

    await renderRoute(buildUsdSettlementRoute(200));

    expect(screen.getByText(LL.SendBitcoinConfirmationScreen.calculatingFee())).toBeTruthy();
    expect(lastSliderProps().disabled).toBe(true);
  });

  it('says the fee failed, not that it is calculating, when the quote failed without an amount', async () => {
    mockUseFee.mockReturnValue({ status: 'error' });

    await renderRoute(buildUsdSettlementRoute(200));

    expect(lastSliderProps().disabled).toBe(true);
    expect(lastSliderProps().disabledText).toBe(LL.common.feeError());
    expect(screen.queryByText(LL.SendBitcoinConfirmationScreen.calculatingFee())).toBeNull();
  });

  it("reads 'Calculating fee…' while the dust check is pending", async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      amountAdjustment: ConvertAmountAdjustment.IncreasedToAvoidDust,
    });
    mockUseNonCustodialConversionLimits.mockReturnValue({
      limits: null,
      loading: true,
      error: null,
    });

    await renderRoute(buildUsdSettlementRoute(200));

    expect(screen.getByText(LL.SendBitcoinConfirmationScreen.calculatingFee())).toBeTruthy();
    expect(lastSliderProps().disabled).toBe(true);
  });

  it('stays disabled without claiming to calculate when the dust check is blocked (N1 deferred)', async () => {
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      amountAdjustment: ConvertAmountAdjustment.IncreasedToAvoidDust,
    });
    mockUseNonCustodialConversionLimits.mockReturnValue({
      limits: null,
      loading: false,
      error: new Error('limits failed'),
    });

    await renderRoute(buildUsdSettlementRoute(200));

    expect(lastSliderProps().disabled).toBe(true);
    expect(lastSliderProps().disabledText).toBeUndefined();
    expect(screen.getByText(LL.SendBitcoinConfirmationScreen.slideToSend())).toBeTruthy();
  });

  it('does not claim to calculate when the amount is over balance', async () => {
    await renderRoute(buildUsdSettlementRoute(11000));

    expect(lastSliderProps().disabled).toBe(true);
    expect(screen.queryByText(LL.SendBitcoinConfirmationScreen.calculatingFee())).toBeNull();
  });

  it('uses the Dollar accent for a Dollar send', async () => {
    await renderRoute(buildUsdSettlementRoute(200));

    expect(lastSliderProps().accentColor).toBe(colors.dark.success);
  });

  it('uses the primary accent for a Bitcoin send', async () => {
    await renderRoute(buildBtcSettlementRoute(1000));

    expect([colors.light.primary, colors.dark.primary]).toContain(lastSliderProps().accentColor);
  });

  it("rotates the send progress labels in the ticket's order", async () => {
    await renderRoute(buildUsdSettlementRoute(200));

    const progress = LL.SendBitcoinConfirmationScreen.sendProgress;
    expect(lastSliderProps().busyLabels).toEqual([
      progress.reviewing(),
      progress.signing(),
      progress.findingRoute(),
      progress.broadcasting(),
      progress.checkingDelivery(),
      progress.almostThere(),
      progress.anyTimeNow(),
      progress.hangTight(),
      progress.stillOnItsWay(),
    ]);
  });
});

describe('SendBitcoinConfirmationScreen — review layout', () => {
  let LL: ReturnType<typeof i18nObject>;

  const btcBalance = (balance: number) =>
    mockUseSendBalances.mockReturnValue({
      btcWallet: { id: 'btc-wallet-id', balance, walletCurrency: WalletCurrency.Btc },
      usdWallet: {
        id: 'usd-wallet-id',
        balance: 10000,
        walletCurrency: WalletCurrency.Usd,
      },
    });

  const btcFee = (amount: number) =>
    mockUseFee.mockReturnValue({
      status: 'set',
      amount: { amount, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
    });

  /** An on-chain send built on the intraledger detail: review only reads these fields. */
  const buildOnchainRoute = (
    sats: number,
    extra: { payoutSpeed?: PayoutSpeed; feeTier?: FeeTierOption } = {},
  ) => {
    const base = buildBtcSettlementRoute(sats);
    return {
      ...base,
      params: {
        paymentDetail: {
          ...base.params.paymentDetail,
          paymentType: 'onchain',
          destination: 'bc1q6pwejxkd0gfr2m7fvs4yh3nh5ul7zc8smg9fq4aw',
          ...extra,
        },
      },
    } as unknown as ReturnType<typeof buildBtcSettlementRoute>;
  };

  const renderReview = async (
    paymentRoute: ReturnType<typeof buildBtcSettlementRoute>,
    hideAmount = false,
    toggleHideAmount = jest.fn(),
  ) => {
    const view = await render(
      <ContextForScreen>
        <HideAmountContextProvider value={{ hideAmount, toggleHideAmount }}>
          <Intraledger route={paymentRoute} />
        </HideAmountContextProvider>
      </ContextForScreen>,
    );
    // One flush did not always reach the price query, so the hero still read the
    // currency fallback on a loaded machine. Wait for the price, then for the tree to
    // go quiet.
    await waitFor(() =>
      expect(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID).props.children).not.toBe(
        LL.common.currencySyncIssue(),
      ),
    );
    await waitForStableRender(view);
  };

  const outlineColor = () => {
    const outline = screen.queryByTestId(INFO_SECTION_OUTLINE_TEST_ID);
    return outline ? StyleSheet.flatten(outline.props.style).borderColor : undefined;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseNonCustodialConversionLimits.mockReturnValue(defaultConversionLimits);
    loadLocale('en');
    LL = i18nObject('en');
    mockUseSendPayment.mockReturnValue({
      loading: false,
      hasAttemptedSend: false,
      sendPayment: sendPaymentMock,
    });
    btcBalance(500000);
    btcFee(0);
  });

  describe('sections', () => {
    it('renders the hero, Destination, From Balance and Details in that order', async () => {
      await renderReview(buildBtcSettlementRoute(1000));

      const positions = [
        LL.SendBitcoinConfirmationScreen.sending(),
        `${LL.SendBitcoinScreen.destination()}`,
        LL.SendBitcoinConfirmationScreen.fromBalance(),
        LL.SendBitcoinConfirmationScreen.details(),
        // The destination label carries its payment type ("Destination - Intraledger"), so
        // each section is found by the start of its string rather than the whole of it.
      ].map(textPosition);

      expect(positions.every((position) => position >= 0)).toBe(true);
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    });

    it('shows the same amounts in the hero that it hands to the completed screen', async () => {
      sendPaymentMock.mockResolvedValueOnce({ status: 'SUCCESS' });
      await renderReview(buildBtcSettlementRoute(1000));

      const primary = screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID).props.children;
      const secondary = screen.getByTestId(SEND_HERO_SECONDARY_TEST_ID).props.children;

      await slideAndOpenReceipt();

      const reducer = navigationDispatchMock.mock.calls
        .map(([action]) => action)
        .find((action) => typeof action === 'function');
      const reset = reducer({ index: 0, routes: [] }) as {
        payload: { routes: { name: string; params: Record<string, unknown> }[] };
      };
      const completed = reset.payload.routes.find((entry) => entry.name === 'sendBitcoinCompleted');
      expect(completed?.params.currencyAmount).toBe(primary);
      expect(completed?.params.satAmount).toBe(secondary);
    });

    it('copies the destination as the Destination field shows it', async () => {
      await renderReview(buildBtcSettlementRoute(1000));
      const shown = screen.getByTestId(SEND_REVIEW_DESTINATION_TEST_ID).props.children;

      await fireEvent.press(screen.getByTestId('send-review-copy-destination'));

      expect(shown).toMatch(/^test@/);
      expect(copyToClipboardMock).toHaveBeenCalledWith(expect.objectContaining({ content: shown }));
    });

    it('paints the Details card on the static grey7 surface', async () => {
      await renderReview(buildBtcSettlementRoute(1000));

      const feeLabel = screen.getByText(LL.SendBitcoinConfirmationScreen.feeLabel());
      let node = feeLabel.parent;
      let background: string | undefined;
      while (node && !background) {
        background = StyleSheet.flatten(node.props.style)?.backgroundColor;
        node = node.parent;
      }
      expect(background).toBe(colors.light.grey7);
    });
  });

  describe('Details rows', () => {
    it('shows a spinner in the Fee row while the fee loads', async () => {
      mockUseFee.mockReturnValue({ status: 'loading' });
      await renderReview(buildBtcSettlementRoute(1000));

      expect(
        screen.getByTestId(`${LL.SendBitcoinConfirmationScreen.feeLabel()} loading`),
      ).toBeTruthy();
      expect(screen.queryByTestId('Successful Fee')).toBeNull();
    });

    it('shows the fee error under the card, not in the Fee row, and outlines the card red when the quote fails', async () => {
      mockUseFee.mockReturnValue({ status: 'error' });
      await renderReview(buildBtcSettlementRoute(1000));

      expect(await textPosition(LL.common.feeError())).toBeGreaterThan(
        await textPosition(LL.SendBitcoinConfirmationScreen.feeLabel()),
      );
      expect(screen.getByText('—')).toBeTruthy();
      expect(outlineColor()).toBe(colors.light.error);
    });

    it('marks a maximum fee with * and explains it under the card, in grey', async () => {
      mockUseFee.mockReturnValue({
        status: 'error',
        amount: { amount: 10, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      });
      await renderReview(buildBtcSettlementRoute(1000));

      expect(screen.getByText(/ \*$/)).toBeTruthy();
      const footnote = screen.getByText(`*${LL.SendBitcoinConfirmationScreen.maxFeeSelected()}`);
      expect(StyleSheet.flatten(footnote.props.style).color).toBe(colors.light.grey2);
      expect(outlineColor()).toBeUndefined();
    });

    it('adds a Note row only when the payment carries a note', async () => {
      const base = buildBtcSettlementRoute(1000);
      await renderReview({
        ...base,
        params: { paymentDetail: { ...base.params.paymentDetail, memo: 'Dinner' } },
      });

      expect(screen.getByText(LL.common.note())).toBeTruthy();
      expect(screen.getByText('Dinner')).toBeTruthy();
    });

    it('has no Note row without a note', async () => {
      await renderReview(buildBtcSettlementRoute(1000));

      expect(screen.queryByText(LL.common.note())).toBeNull();
    });

    it('shows the custodial payout speed as the Transaction priority on-chain', async () => {
      await renderReview(buildOnchainRoute(1000, { payoutSpeed: PayoutSpeed.Slow }));

      expect(screen.getByText(LL.SendBitcoinScreen.feeTier())).toBeTruthy();
      expect(screen.getByText(`${LL.SendBitcoinScreen.slow()} ~ 24h`)).toBeTruthy();
    });

    it("gives custodial Standard the payout queue's ~ 4h, not the mempool ~ 30m", async () => {
      await renderReview(buildOnchainRoute(1000, { payoutSpeed: PayoutSpeed.Medium }));

      expect(screen.getByText(`${LL.SendBitcoinScreen.medium()} ~ 4h`)).toBeTruthy();
      expect(screen.queryByText(`${LL.SendBitcoinScreen.medium()} ~ 30m`)).toBeNull();
    });

    it('shows the self-custodial fee tier as the Transaction priority on-chain', async () => {
      await renderReview(buildOnchainRoute(1000, { feeTier: FeeTierOption.Medium }));

      expect(screen.getByText(`${LL.SendBitcoinScreen.medium()} ~ 30m`)).toBeTruthy();
    });

    it('has no Transaction priority row off-chain', async () => {
      await renderReview(buildBtcSettlementRoute(1000));

      expect(screen.queryByText(LL.SendBitcoinScreen.feeTier())).toBeNull();
    });
  });

  describe('notices under Details', () => {
    it('outlines the card red, explains the shortfall and offers Change amount when the total exceeds the balance', async () => {
      btcBalance(1050);
      btcFee(100);
      await renderReview(buildBtcSettlementRoute(1000));

      expect(outlineColor()).toBe(colors.light.error);
      expect(screen.getByText(/Total exceeds your balance/)).toBeTruthy();
      expect(lastSliderProps().disabled).toBe(true);

      await fireEvent.press(screen.getByText(LL.SendBitcoinConfirmationScreen.changeAmount()));
      expect(navigationGoBackMock).toHaveBeenCalledTimes(1);
    });

    it('outlines the card in the warning colour and wraps the high-fee advice on-chain', async () => {
      btcFee(100);
      await renderReview(buildOnchainRoute(1000, { payoutSpeed: PayoutSpeed.Fast }));

      expect(outlineColor()).toBe(colors.light.warning);
      const advice = screen.getByText(LL.SendBitcoinConfirmationScreen.lightningRecommended());
      expect(advice.props.numberOfLines).toBeUndefined();
      expect(lastSliderProps().disabled).toBe(false);
    });

    it('lets the blocking low-funds error win over the high-fee advice', async () => {
      btcBalance(1050);
      btcFee(100);
      await renderReview(buildOnchainRoute(1000, { payoutSpeed: PayoutSpeed.Fast }));

      expect(outlineColor()).toBe(colors.light.error);
      expect(screen.getByText(/Total exceeds your balance/)).toBeTruthy();
      expect(
        screen.queryByText(LL.SendBitcoinConfirmationScreen.lightningRecommended()),
      ).toBeNull();
    });

    it('shows a send failure under the card without outlining it or offering Change amount', async () => {
      sendPaymentMock.mockRejectedValueOnce(new Error('route not found'));
      await renderReview(buildBtcSettlementRoute(1000));

      await act(async () => {
        await fireEvent.press(screen.getByTestId('slider'));
      });

      expect(screen.getByText('route not found')).toBeTruthy();
      expect(outlineColor()).toBeUndefined();
      expect(screen.queryByText(LL.SendBitcoinConfirmationScreen.changeAmount())).toBeNull();
    });

    it('offers Change amount when the fee quote fails because the amount is below the minimum', async () => {
      mockUseFee.mockReturnValue({
        status: 'error',
        errors: [
          {
            __typename: 'GraphQLApplicationError',
            message: SelfCustodialErrorCode.BelowMinimum,
          },
        ],
      });
      await renderReview(buildBtcSettlementRoute(1000));

      expect(screen.getByText(LL.SelfCustodialError.belowMinimum())).toBeTruthy();
      await fireEvent.press(screen.getByText(LL.SendBitcoinConfirmationScreen.changeAmount()));
      expect(navigationGoBackMock).toHaveBeenCalledTimes(1);
    });

    it('does not offer Change amount for a below-minimum fee quote once a send was attempted', async () => {
      mockUseSendPayment.mockReturnValue({
        loading: false,
        hasAttemptedSend: true,
        sendPayment: sendPaymentMock,
      });
      mockUseFee.mockReturnValue({
        status: 'error',
        errors: [
          {
            __typename: 'GraphQLApplicationError',
            message: SelfCustodialErrorCode.BelowMinimum,
          },
        ],
      });
      await renderReview(buildBtcSettlementRoute(1000));

      expect(screen.getByText(LL.SelfCustodialError.belowMinimum())).toBeTruthy();
      expect(screen.queryByText(LL.SendBitcoinConfirmationScreen.changeAmount())).toBeNull();
    });

    it('does not offer Change amount when the fee quote fails on the network', async () => {
      mockUseFee.mockReturnValue({
        status: 'error',
        errors: [
          {
            __typename: 'GraphQLApplicationError',
            message: SelfCustodialErrorCode.NetworkError,
          },
        ],
      });
      await renderReview(buildBtcSettlementRoute(1000));

      expect(screen.getByText(LL.SelfCustodialError.networkError())).toBeTruthy();
      expect(screen.queryByText(LL.SendBitcoinConfirmationScreen.changeAmount())).toBeNull();
    });

    it('does not offer Change amount when a send fails, whatever the server text says', async () => {
      sendPaymentMock.mockResolvedValueOnce({
        status: 'FAILURE',
        errorsMessage: 'Cannot transfer more than $1000.00 in 24 hours',
      });
      await renderReview(buildBtcSettlementRoute(1000));

      await act(async () => {
        await fireEvent.press(screen.getByTestId('slider'));
      });

      expect(screen.getByText(/Cannot transfer more than/)).toBeTruthy();
      expect(screen.queryByText(LL.SendBitcoinConfirmationScreen.changeAmount())).toBeNull();
    });

    /** Once a send was attempted, back goes Home (useHomeOnBackAfterSend), so Change
     *  amount could only lead there. And an amount code on a send is the SDK's word that
     *  nothing went out, read partly from its error text: not certain enough to offer a
     *  way to build a new payment. */
    it.each([
      [
        'answers FAILURE',
        () =>
          sendPaymentMock.mockResolvedValueOnce({
            status: 'FAILURE',
            errorsMessage: SelfCustodialErrorCode.InsufficientFunds,
          }),
        () => LL.SelfCustodialError.insufficientFunds(),
      ],
      [
        'throws',
        () =>
          sendPaymentMock.mockRejectedValueOnce(
            new Error(SelfCustodialErrorCode.InsufficientFunds),
          ),
        () => SelfCustodialErrorCode.InsufficientFunds,
      ],
    ])(
      'does not offer Change amount when a send %s with an amount code',
      async (_, failSend, shownError) => {
        failSend();
        await renderReview(buildBtcSettlementRoute(1000));

        await act(async () => {
          await fireEvent.press(screen.getByTestId('slider'));
        });

        expect(screen.getByText(shownError())).toBeTruthy();
        expect(screen.queryByText(LL.SendBitcoinConfirmationScreen.changeAmount())).toBeNull();
      },
    );
  });

  describe('amount currency', () => {
    const heroLines = () => [
      screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID).props.children,
      screen.queryByTestId(SEND_HERO_SECONDARY_TEST_ID)?.props.children,
    ];
    const feeRow = () => [screen.getByTestId('Successful Fee').props.children].flat().join('');

    afterEach(() => {
      mockPreferredAmountCurrency.current = undefined;
    });

    it('leads the hero and Fee row with the display currency by default', async () => {
      btcFee(50);
      await renderReview(buildBtcSettlementRoute(1000));

      expect(heroLines()).toEqual(['₦10', '1,000 SAT']);
      expect(feeRow()).toBe('₦1 (50 SAT)');
    });

    it('leads the hero and Fee row with sats when the sender typed in sats', async () => {
      mockPreferredAmountCurrency.current = PreferredAmountCurrency.Default;
      btcFee(50);
      await renderReview(buildBtcSettlementRoute(1000));

      expect(heroLines()).toEqual(['1,000 SAT', '₦10']);
      expect(feeRow()).toBe('50 SAT (₦1)');
    });

    it('pairs the display currency with dollars, not sats, for a dollar wallet', async () => {
      mockUseSendBalances.mockReturnValue({
        btcWallet: {
          id: 'btc-wallet-id',
          balance: 0,
          walletCurrency: WalletCurrency.Btc,
        },
        usdWallet: {
          id: 'usd-wallet-id',
          balance: 10000,
          walletCurrency: WalletCurrency.Usd,
        },
      });
      mockPreferredAmountCurrency.current = PreferredAmountCurrency.Default;
      btcFee(50);
      await renderReview(buildUsdSettlementRoute(999));

      expect(heroLines()).toEqual(['$9.99', '₦10']);
      expect(feeRow()).toBe('$0.01 (₦1)');
    });

    it('leads a fixed amount with the display currency whatever the sender last typed in', async () => {
      mockPreferredAmountCurrency.current = PreferredAmountCurrency.Default;
      btcFee(50);
      const base = buildBtcSettlementRoute(1000);
      await renderReview({
        ...base,
        params: {
          paymentDetail: { ...base.params.paymentDetail, canSetAmount: false },
        },
      } as unknown as ReturnType<typeof buildBtcSettlementRoute>);

      expect(heroLines()).toEqual(['₦10', '1,000 SAT']);
      expect(feeRow()).toBe('₦1 (50 SAT)');
    });
  });

  describe('hidden balance', () => {
    it('reveals the From Balance on a tap without touching the hide-balance setting', async () => {
      const toggleHideAmount = jest.fn();
      await renderReview(buildBtcSettlementRoute(1000), true, toggleHideAmount);
      expect(screen.getByTestId('hidden-balance-placeholder')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('choose-wallet-to-send-from'));

      expect(screen.queryByTestId('hidden-balance-placeholder')).toBeNull();
      expect(screen.getByTestId(`${WalletCurrency.Btc} Wallet Balance`)).toBeTruthy();
      expect(toggleHideAmount).not.toHaveBeenCalled();
    });

    it('offers no tap on the wallet card while balances are visible', async () => {
      await renderReview(buildBtcSettlementRoute(1000));

      expect(
        screen.getByTestId('choose-wallet-to-send-from').props.accessibilityState?.disabled,
      ).toBe(true);
    });
  });
});

describe('SendBitcoinConfirmationScreen — Sent and the screen reader', () => {
  let LL: ReturnType<typeof i18nObject>;
  /** React Native's jest mock leaves `currentState` a function, never "active". */
  const mockedAppState = AppState as { currentState: unknown };
  const originalAppState = mockedAppState.currentState;

  beforeEach(() => {
    LL = i18nObject('en');
    // Sent only plays where it can be seen; elsewhere it waits for the sender to return.
    mockedAppState.currentState = 'active';
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
  });

  afterEach(() => {
    mockedAppState.currentState = originalAppState;
    jest.restoreAllMocks();
    // Jest 30's restoreAllMocks leaves jest.fn mocks as they are: put the custodial
    // wallet back for the describes after this one.
    useActiveWalletMock.mockReset();
  });

  /** Review turns into Sent in place: no new screen takes focus, and what dissolved is
   *  only invisible. */
  it('speaks Sent with the amount, and keeps a screen reader off what dissolved', async () => {
    sendPaymentMock.mockResolvedValueOnce({ status: 'SUCCESS' });
    await renderSettled(
      <ContextForScreen>
        <Intraledger route={route} />
      </ContextForScreen>,
    );
    const amount = screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID).props.children;

    answerMeasurements();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });
    expect(
      screen.getByText(LL.SendBitcoinConfirmationScreen.receipt(), {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    // The announcement goes out on the next tick.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      LL.SendBitcoinConfirmationScreen.sentAnnouncement({ amount }),
    );
    expect(screen.queryByTestId('slider')).toBeNull();
    expect(screen.getByTestId('slider', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('SendBitcoinConfirmationScreen — Sent', () => {
  let LL: ReturnType<typeof i18nObject>;
  /** React Native's jest mock leaves `currentState` a function, never "active". */
  const mockedAppState = AppState as { currentState: unknown };
  const originalAppState = mockedAppState.currentState;

  beforeEach(() => {
    LL = i18nObject('en');
    mockedAppState.currentState = 'active';
    sendPaymentMock.mockResolvedValue({ status: 'SUCCESS' });
  });

  afterEach(() => {
    mockedAppState.currentState = originalAppState;
    jest.restoreAllMocks();
    // Jest 30's restoreAllMocks leaves jest.fn mocks as they are: put the custodial
    // wallet back for the describes after this one.
    useActiveWalletMock.mockReset();
  });

  const renderReview = async () =>
    await renderSettled(
      <ContextForScreen>
        <Intraledger route={route} />
      </ContextForScreen>,
    );

  const slide = async () => {
    answerMeasurements();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });
  };

  /** The view that takes `goneWhenSent`: the first one above the node that sets either
   *  screen reader's hiding prop. */
  const hidingWrapper = (node: ReturnType<typeof screen.getByTestId>) => {
    let at: typeof node | null = node;
    while (at && at.props.importantForAccessibility === undefined) at = at.parent;
    if (!at) throw new Error('no view above the node hides it from a screen reader');
    return at;
  };

  /** The three things that dissolve into Sent: the back row, the details and the slider. */
  const dissolvingWrappers = () => [
    hidingWrapper(screen.getByLabelText('Go back', { includeHiddenElements: true })),
    hidingWrapper(
      screen.getByText(LL.SendBitcoinConfirmationScreen.fromBalance(), {
        includeHiddenElements: true,
      }),
    ),
    hidingWrapper(screen.getByTestId('slider', { includeHiddenElements: true })),
  ];

  const completedReset = () => {
    const reducer = navigationDispatchMock.mock.calls
      .map(([action]) => action)
      .find((action) => typeof action === 'function');
    if (!reducer) throw new Error('no reset was dispatched');
    return reducer({ key: 'root', index: 2, routes: [] }) as {
      type: string;
      payload: { index: number; routes: { name: string; params?: unknown }[] };
    };
  };

  it('keeps the back row, the details and the slider reachable on review', async () => {
    await renderReview();

    const wrappers = dissolvingWrappers();
    expect(wrappers).toHaveLength(3);
    wrappers.forEach((wrapper) => {
      expect(wrapper.props.accessibilityElementsHidden).toBe(false);
      expect(wrapper.props.importantForAccessibility).toBe('auto');
      expect(wrapper.props.pointerEvents).toBe('auto');
    });
  });

  /** VoiceOver reads `accessibilityElementsHidden`, TalkBack `importantForAccessibility`:
   *  each is checked by name, so dropping either one fails. */
  it('hides the back row, the details and the slider from both screen readers once sent', async () => {
    await renderReview();

    await slide();

    dissolvingWrappers().forEach((wrapper) => {
      expect(wrapper.props.accessibilityElementsHidden).toBe(true);
      expect(wrapper.props.importantForAccessibility).toBe('no-hide-descendants');
      expect(wrapper.props.pointerEvents).toBe('none');
    });
  });

  it('leaves the hero and the actions reachable once sent', async () => {
    await renderReview();

    await slide();
    await waitForSentActions();

    expect(screen.getByLabelText(LL.SendBitcoinConfirmationScreen.sent())).toBeTruthy();
    expect(screen.getByText(LL.SendBitcoinConfirmationScreen.receipt())).toBeTruthy();
    expect(screen.getByText(LL.common.close())).toBeTruthy();
  });

  it('shows no actions before the payment lands', async () => {
    await renderReview();

    expect(screen.queryByText(LL.SendBitcoinConfirmationScreen.receipt())).toBeNull();
    expect(screen.getByTestId(SEND_HERO_CAPTION_TEST_ID).props.children).toBe(
      LL.SendBitcoinConfirmationScreen.sending(),
    );
  });

  it('reads Sent in the hero and stays on review', async () => {
    await renderReview();

    await slide();

    expect(screen.getByTestId(SEND_HERO_CAPTION_TEST_ID).props.children).toBe(
      LL.SendBitcoinConfirmationScreen.sent(),
    );
    expect(navigationDispatchMock).not.toHaveBeenCalled();
    expect(navigationPopToTopMock).not.toHaveBeenCalled();
  });

  /** They mount with Sent but stay invisible for the first half second; a second touch
   *  near the slider must not open the receipt or leave before they appear. */
  it('keeps Receipt and Close out of reach until they start to appear', async () => {
    await renderReview();
    await slide();

    expect(sentActions().props.pointerEvents).toBe('none');
    expect(sentActions().props.accessibilityElementsHidden).toBe(true);
    expect(sentActions().props.importantForAccessibility).toBe('no-hide-descendants');
    await act(async () => {
      await fireEvent.press(
        screen.getByText(LL.SendBitcoinConfirmationScreen.receipt(), {
          includeHiddenElements: true,
        }),
      );
      await fireEvent.press(screen.getByText(LL.common.close(), { includeHiddenElements: true }));
    });
    expect(navigationDispatchMock).not.toHaveBeenCalled();
    expect(navigationPopToTopMock).not.toHaveBeenCalled();

    await waitForSentActions();
    expect(sentActions().props.accessibilityElementsHidden).toBe(false);
    expect(sentActions().props.importantForAccessibility).toBe('auto');
    await pressSentAction(LL.SendBitcoinConfirmationScreen.receipt());
    expect(navigationDispatchMock).toHaveBeenCalledTimes(1);
  });

  /** The slider is hidden once Sent plays, so a return to review (the lock screen
   *  lifting) must not send screen reader focus to it. */
  it('stops aiming screen reader focus at the slider once sent', async () => {
    const focusTarget = jest.spyOn(InitialAccessibilityFocus, 'useInitialAccessibilityFocus');
    await renderReview();
    expect(focusTarget.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ current: expect.anything() }),
    );

    await slide();

    expect(focusTarget.mock.calls.at(-1)?.[0]).toBeUndefined();
  });

  it('buzzes as Sent starts, before anything navigates', async () => {
    await renderReview();

    await slide();

    expect(triggerHapticFeedback).toHaveBeenCalledWith('notificationSuccess', {
      ignoreAndroidSystemSettings: true,
    });
    expect(navigationDispatchMock).not.toHaveBeenCalled();
  });

  it('opens the receipt from Receipt, over Home, skipping its success icon', async () => {
    await renderReview();
    await slide();

    await pressSentAction(LL.SendBitcoinConfirmationScreen.receipt());

    const reset = completedReset();
    expect(reset.type).toBe('RESET');
    expect(reset.payload.routes.map(({ name }) => name)).toEqual([
      'Primary',
      'sendBitcoinCompleted',
    ]);
    expect(reset.payload.index).toBe(1);
    expect(reset.payload.routes[1].params).toMatchObject({
      status: 'SUCCESS',
      hasShownSuccess: true,
    });
  });

  it('goes home from Close, with no receipt', async () => {
    await renderReview();
    await slide();

    await pressSentAction(LL.common.close());

    /** The Home tab by name: `popToTop` would keep the tab the send started from. */
    expect(navigationDispatchMock).toHaveBeenCalledTimes(1);
    expect(navigationDispatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'POP_TO',
        payload: expect.objectContaining({
          name: 'Primary',
          params: { screen: 'Home' },
        }),
      }),
    );
    expect(navigationPopToTopMock).not.toHaveBeenCalled();
  });

  /** The hold's own timing is the hook's spec; this is that its end opens the receipt. */
  it('opens the receipt by itself once Sent has held', async () => {
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    await renderReview();
    await slide();

    const hold = setTimeoutSpy.mock.calls.find(
      ([, delay]) =>
        typeof delay === 'number' &&
        delay > SENT_HOLD_MS &&
        delay <= SENT_TIMELINE_MS + SENT_HOLD_MS,
    );
    expect(hold).toBeDefined();
    expect(navigationDispatchMock).not.toHaveBeenCalled();

    await act(async () => {
      ((hold as NonNullable<typeof hold>)[0] as () => void)();
    });

    expect(completedReset().payload.routes.map(({ name }) => name)).toEqual([
      'Primary',
      'sendBitcoinCompleted',
    ]);
  });
});

describe('a settled self-custodial send under the offline gate', () => {
  let LL: ReturnType<typeof i18nObject>;
  const mockedAppState = AppState as { currentState: unknown };
  const originalAppState = mockedAppState.currentState;

  const selfCustodialWallet = (status: ActiveWalletStatus) => ({
    isSelfCustodial: true,
    isReady: status === ActiveWalletStatus.Ready,
    needsBackendAuth: false,
    wallets: [],
    status,
    accountType: 'self-custodial',
  });

  beforeEach(() => {
    LL = i18nObject('en');
    mockedAppState.currentState = 'active';
    sendPaymentMock.mockResolvedValue({ status: 'SUCCESS' });
    useActiveWalletMock.mockReturnValue(selfCustodialWallet(ActiveWalletStatus.Ready));
  });

  afterEach(() => {
    mockedAppState.currentState = originalAppState;
    jest.restoreAllMocks();
    // Jest 30's restoreAllMocks leaves jest.fn mocks as they are: put the custodial
    // wallet back for the describes after this one.
    useActiveWalletMock.mockReset();
  });

  const renderGated = async () => {
    const view = await render(
      <ContextForScreen>
        <SendBitcoinConfirmationGated route={route} />
      </ContextForScreen>,
    );
    await waitFor(
      () => {
        expect(feeRow().getByText(settledFeeMatcher)).toBeTruthy();
      },
      { timeout: SETTLE_TIMEOUT_MS },
    );
    return view;
  };

  const slide = async () => {
    answerMeasurements();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });
  };

  const goOffline = async (view: { rerender: (ui: React.ReactElement) => void }) => {
    useActiveWalletMock.mockReturnValue(selfCustodialWallet(ActiveWalletStatus.Offline));
    await view.rerender(
      <ContextForScreen>
        <SendBitcoinConfirmationGated route={route} />
      </ContextForScreen>,
    );
  };

  it('still shows the offline notice before the payment lands', async () => {
    useActiveWalletMock.mockReturnValue(selfCustodialWallet(ActiveWalletStatus.Offline));

    await render(
      <ContextForScreen>
        <SendBitcoinConfirmationGated route={route} />
      </ContextForScreen>,
    );

    expect(screen.getByTestId('payment-offline-notice')).toBeTruthy();
    expect(screen.queryByTestId('slider')).toBeNull();
  });

  it('keeps Sent, and still opens the receipt, when the wallet goes offline during the hold', async () => {
    const view = await renderGated();
    await slide();
    await goOffline(view);

    expect(screen.queryByTestId('payment-offline-notice')).toBeNull();
    expect(screen.getByTestId(SEND_HERO_CAPTION_TEST_ID).props.children).toBe(
      LL.SendBitcoinConfirmationScreen.sent(),
    );
    expect(
      screen.getByText(LL.SendBitcoinConfirmationScreen.receipt(), {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();

    await pressSentAction(LL.SendBitcoinConfirmationScreen.receipt());

    const reducer = navigationDispatchMock.mock.calls
      .map(([action]) => action)
      .find((action) => typeof action === 'function');
    const reset = reducer({ key: 'root', index: 2, routes: [] }) as {
      payload: { routes: { name: string; params?: { status?: string } }[] };
    };
    expect(reset.payload.routes.map(({ name }) => name)).toEqual([
      'Primary',
      'sendBitcoinCompleted',
    ]);
    expect(reset.payload.routes[1].params).toMatchObject({ status: 'SUCCESS' });
  });

  /** The gate can win the race: the refresh marks the wallet offline while the send is
   *  still answering. The payment landed either way, so the receipt opens, with its own
   *  success icon, since Sent never played. */
  it('opens the receipt with its success icon when the gate dropped review before success', async () => {
    let answer: (result: { status: string }) => void = () => {};
    sendPaymentMock.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const view = await renderGated();
    answerMeasurements();
    // The slider's own swipe, not awaited inside the act: its promise is the send, held
    // open here, which an awaited RNTL 14 press would wait on.
    await act(async () => {
      lastSliderProps().onSwipe();
    });
    await goOffline(view);
    expect(screen.getByTestId('payment-offline-notice')).toBeTruthy();

    await act(async () => {
      answer({ status: 'SUCCESS' });
    });

    const reducer = navigationDispatchMock.mock.calls
      .map(([action]) => action)
      .find((action) => typeof action === 'function');
    const reset = reducer({ key: 'root', index: 2, routes: [] }) as {
      payload: { routes: { name: string; params?: { hasShownSuccess?: boolean } }[] };
    };
    expect(reset.payload.routes.map(({ name }) => name)).toEqual([
      'Primary',
      'sendBitcoinCompleted',
    ]);
    expect(reset.payload.routes[1].params).toMatchObject({
      status: 'SUCCESS',
      hasShownSuccess: false,
    });
  });

  /** A Lightning-address send whose answer comes after review has gone, either because
   *  the gate dropped it or because the sender left. */
  const lnurlRoute = {
    key: 'sendBitcoinConfirmationScreen',
    name: 'sendBitcoinConfirmation',
    params: {
      paymentDetail: PaymentDetailsLightning.createLnurlPaymentDetails(defaultLightningParams),
    },
  } as const;

  const renderLnurlInFlight = async () => {
    let answer: (result: { status: string }) => void = () => {};
    sendPaymentMock.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const view = await render(
      <ContextForScreen>
        <SendBitcoinConfirmationGated route={lnurlRoute} />
      </ContextForScreen>,
    );
    answerMeasurements();
    // As above: the send stays open until the case answers it.
    await act(async () => {
      lastSliderProps().onSwipe();
    });
    expect(sendPaymentMock).toHaveBeenCalledTimes(1);
    return { view, answer: (result: { status: string }) => answer(result) };
  };

  it('saves the Lightning address when the gate dropped review before success', async () => {
    const { view, answer } = await renderLnurlInFlight();
    useActiveWalletMock.mockReturnValue(selfCustodialWallet(ActiveWalletStatus.Offline));
    await view.rerender(
      <ContextForScreen>
        <SendBitcoinConfirmationGated route={lnurlRoute} />
      </ContextForScreen>,
    );
    expect(screen.getByTestId('payment-offline-notice')).toBeTruthy();

    await act(async () => {
      answer({ status: 'SUCCESS' });
    });

    expect(saveLnAddressContactMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledWith({
      paymentType: 'lnurl',
      destination: defaultLightningParams.lnurl,
      isMerchant: false,
    });
    expect(navigationDispatchMock).toHaveBeenCalledTimes(1);
  });

  /** Back stays open while the send is answering. Once the sender has left, a late
   *  success must not reset the stack under whatever they opened next. */
  it('leaves navigation alone, and still saves the Lightning address, when the sender left before success', async () => {
    const { view, answer } = await renderLnurlInFlight();
    await view.unmount();

    await act(async () => {
      answer({ status: 'SUCCESS' });
    });

    expect(navigationDispatchMock).not.toHaveBeenCalled();
    expect(saveLnAddressContactMock).toHaveBeenCalledTimes(1);
    expect(saveLnAddressContactMock).toHaveBeenCalledWith({
      paymentType: 'lnurl',
      destination: defaultLightningParams.lnurl,
      isMerchant: false,
    });
  });

  it('keeps Sent when the wallet goes offline during a screen-reader hold', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const view = await renderGated();
    await act(async () => {});
    await slide();
    await goOffline(view);

    expect(screen.queryByTestId('payment-offline-notice')).toBeNull();
    expect(
      screen.getByText(LL.SendBitcoinConfirmationScreen.receipt(), {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(screen.getByText(LL.common.close(), { includeHiddenElements: true })).toBeTruthy();
    expect(navigationDispatchMock).not.toHaveBeenCalled();
  });
});

describe('SendBitcoinConfirmationScreen, a self-custodial send that did not go out', () => {
  const outcomeUnknownText = /This payment may already have gone through/i;
  const earlierPaymentText = /Your earlier payment to this destination already went through/i;
  const sendAnywayLabel = 'I checked my history, send anyway';

  const renderAndSlide = async () => {
    await renderSettled(
      <ContextForScreen>
        <Intraledger route={route} />
      </ContextForScreen>,
    );
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });
  };

  beforeEach(() => {
    loadLocale('en');
  });

  it('sends again once the sender chose to send anyway, after releasing the destination', async () => {
    const sendAnyway = jest.fn();
    sendPaymentMock
      .mockResolvedValueOnce({
        status: 'FAILURE',
        errorsMessage: SelfCustodialErrorCode.OutcomeUnknown,
        extraInfo: { checkHistory: true, sendAnyway },
      })
      .mockResolvedValueOnce({
        status: 'FAILURE',
        errorsMessage: SelfCustodialErrorCode.NetworkError,
      });

    await renderAndSlide();
    expect(screen.getByText(outcomeUnknownText)).toBeTruthy();

    await act(async () => {
      await fireEvent.press(screen.getByText(sendAnywayLabel));
    });

    expect(sendAnyway).toHaveBeenCalledTimes(1);
    expect(sendPaymentMock).toHaveBeenCalledTimes(2);
    expect(sendAnyway.mock.invocationCallOrder[0]).toBeLessThan(
      sendPaymentMock.mock.invocationCallOrder[1],
    );
    expect(screen.queryByText(outcomeUnknownText)).toBeNull();
    expect(screen.queryByText(sendAnywayLabel)).toBeNull();
  });

  it('offers to look at the earlier payment that went through for another amount', async () => {
    sendPaymentMock.mockResolvedValueOnce({
      status: 'FAILURE',
      errorsMessage: SelfCustodialErrorCode.EarlierPaymentFound,
      extraInfo: { earlierPaymentId: 'p-earlier' },
    });

    await renderAndSlide();

    expect(screen.getByText(earlierPaymentText)).toBeTruthy();
    expect(screen.getByText('View transaction')).toBeTruthy();
  });

  it('drops the offer once the next attempt starts', async () => {
    sendPaymentMock
      .mockResolvedValueOnce({
        status: 'FAILURE',
        errorsMessage: SelfCustodialErrorCode.OutcomeUnknown,
        extraInfo: { checkHistory: true, sendAnyway: jest.fn() },
      })
      .mockResolvedValueOnce({
        status: 'FAILURE',
        errorsMessage: SelfCustodialErrorCode.NetworkError,
      });

    await renderAndSlide();
    expect(screen.getByText(sendAnywayLabel)).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

    expect(screen.queryByText(sendAnywayLabel)).toBeNull();
    expect(screen.getByText(/Network connection problem/i)).toBeTruthy();
  });
});
