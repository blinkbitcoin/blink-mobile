import { WalletCurrency } from '@app/graphql/generated';
import { HideAmountContextProvider } from '@app/graphql/hide-amount-context';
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
import SendBitcoinConfirmationScreen from '@app/screens/send-bitcoin-screen/send-bitcoin-confirmation-screen';
import { IDEMPOTENCY_KEY_UNAVAILABLE } from '@app/screens/send-bitcoin-screen/use-send-payment';
import type { useNonCustodialConversionLimits } from '@app/self-custodial/hooks/use-non-custodial-conversion-limits';
import { createSelfCustodialSparkPaymentDetails } from '@app/self-custodial/payment-details/spark';
import { SelfCustodialErrorCode } from '@app/self-custodial/sdk-error';
import { DisplayCurrency, toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { ConvertAmountAdjustment } from '@app/types/payment';
import Clipboard from '@react-native-clipboard/clipboard';
import type { RouteProp } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { Satoshis } from 'lnurl-pay';
import type React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { trigger as triggerHapticFeedback } from 'react-native-haptic-feedback';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';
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

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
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
  default: () => mockUseFee(),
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

const navigationDispatchMock = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    dispatch: navigationDispatchMock,
    navigate: jest.fn(),
    goBack: jest.fn(),
    setOptions: jest.fn(),
  }),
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

const mockSliderProps = jest.fn();
jest.mock('@app/components/atomic/blink-slider-button/blink-slider-button', () => {
  type Props = {
    onSwipe: () => void;
    testID?: string;
    initialText?: string;
    disabledText?: string;
    disabled?: boolean;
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
    } = props;
    return (
      <TouchableOpacity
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

    // The copy button (the touchable around its icon, wider by its hitSlop).
    let copyDestination = screen.getAllByTestId('icon-copy-paste')[0].parent;
    while (copyDestination && copyDestination.props.hitSlop !== 30) {
      copyDestination = copyDestination.parent;
    }
    expect(copyDestination).not.toBeNull();
    expect(surfaceColor(copyDestination)).toBe(light.surfaceInteractive);

    // One value per field, so dropping the static style from any one of them fails here:
    // the file-level guard only counts the style, not the fields that use it.
    const from = screen.getByText('$100.00');
    const amount = screen.getByText('$1.00 (₦1)');
    const fee = screen.getByTestId('Successful Fee');
    for (const value of [from, amount, screen.getByText(note), fee]) {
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
    expect(screen.getByText('$0.05 (₦100)')).toBeTruthy();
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

      await act(async () => {
        await fireEvent.press(screen.getByTestId('slider'));
      });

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

      await act(async () => {
        await fireEvent.press(screen.getByTestId('slider'));
      });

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

      await act(async () => {
        await fireEvent.press(screen.getByTestId('slider'));
      });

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

      await act(async () => {
        await fireEvent.press(screen.getByTestId('slider'));
      });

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

    await act(async () => {
      await fireEvent.press(screen.getByTestId('slider'));
    });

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

    expect(screen.getByText('$1.00 (₦1)')).toBeTruthy();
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

  it('copies the destination to the clipboard', async () => {
    await renderDetail(intraledgerDetail());

    await fireEvent.press(screen.getAllByTestId('icon-copy-paste')[0]);

    expect(Clipboard.setString).toHaveBeenCalledWith('bob');
  });

  it('shows the note when the payment carries a memo', async () => {
    await renderDetail(intraledgerDetail({ memo: 'for lunch' }));

    expect(screen.getByText(LL.SendBitcoinScreen.note())).toBeTruthy();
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

    expect(screen.getByText(/Amount exceeds your balance of/)).toBeTruthy();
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

    it('does not send from a wallet with no currency', async () => {
      await renderDetail(
        intraledgerDetail({
          sendingWalletDescriptor: { id: 'x', currency: '' as WalletCurrency },
        } as Partial<Detail>),
      );
      await swipe();

      expect(sendPaymentMock).not.toHaveBeenCalled();
    });

    it('completes an intraledger payment with the full destination and display amounts', async () => {
      sendPaymentMock.mockResolvedValueOnce({
        status: 'SUCCESS',
        transaction: { createdAt: 1700000001 },
      });
      await renderDetail(intraledgerDetail());
      await swipe();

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
      await swipe();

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
