import { WalletCurrency } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import {
  Invoice,
  PaymentRequestState,
} from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { CARD } from '@app/types/amounts';
import { ActiveWalletStatus } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

const mockUseActiveWallet = jest.fn();
const mockUsePaymentRequest = jest.fn();
const mockUseSelfCustodialPaymentRequest = jest.fn();
const mockQRView = jest.fn();
const mockTrialModal = jest.fn();
const mockLightningAddressModal = jest.fn();
const mockReceiveAmountRow = jest.fn();
const mockContextualInfo = jest.fn();
const mockActionButton = jest.fn();
const mockUseReceiveCarousel = jest.fn();
const mockUseOnchainResolver = jest.fn();
const mockUseDisplayPaymentRequest = jest.fn();
const mockUseReceiveFlow = jest.fn();
const mockUsePaidDismiss = jest.fn();
const mockUseCardDepositRequest = jest.fn();
const mockNoteInput = jest.fn();
let mockRouteParams: { destination?: typeof CARD } | undefined;
const mockNavigation = { navigate: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() };
let mockFocusEffect: (() => void) | undefined;
let mockDollarBalanceGated = false;

/** Child components reduced to prop recorders: the screen is what is under test. */
const recordingMock = (recorder: jest.Mock) => (props: unknown) => {
  recorder(props);
  return null;
};

jest.mock('react-native-bootsplash', () => ({
  __esModule: true,
  default: { hide: jest.fn() },
}));

jest.mock('react-native-nfc-manager', () => ({
  __esModule: true,
  default: {
    start: jest.fn(),
    stop: jest.fn(),
    isSupported: () => Promise.resolve(false),
  },
  Ndef: {},
  NdefRecord: {},
  NfcTech: {},
}));

jest.mock('@app/components/modal-nfc', () => ({
  ModalNfc: () => null,
}));

jest.mock('@app/components/upgrade-account-modal', () => ({
  TrialAccountLimitsModal: (props: unknown) => recordingMock(mockTrialModal)(props),
}));

jest.mock('@app/components/set-lightning-address-modal', () => ({
  SetLightningAddressModal: (props: unknown) => recordingMock(mockLightningAddressModal)(props),
}));

jest.mock('@app/components/qr-carousel', () => {
  const ReactActual = jest.requireActual('react');
  return {
    QRCarousel: ({ page0, page1 }: { page0: React.ReactNode; page1: React.ReactNode }) =>
      ReactActual.createElement(ReactActual.Fragment, null, page0, page1),
  };
});

jest.mock('@app/components/receive-amount-row', () => ({
  ReceiveAmountRow: (props: unknown) => recordingMock(mockReceiveAmountRow)(props),
}));

jest.mock('@app/components/contextual-info', () => ({
  ContextualInfo: (props: unknown) => recordingMock(mockContextualInfo)(props),
}));

jest.mock('@app/components/action-button', () => ({
  ActionButton: (props: unknown) => recordingMock(mockActionButton)(props),
}));

jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    Screen: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(View, null, children),
  };
});

jest.mock('@app/components/note-input', () => ({
  NoteInput: (props: unknown) => recordingMock(mockNoteInput)(props),
}));

jest.mock('@app/components/amount-input/amount-input-modal', () => ({
  AmountInputModal: () => null,
}));

jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceGated: () => mockDollarBalanceGated,
}));

jest.mock('@react-native-firebase/app-check', () => ({
  __esModule: true,
  default: () => ({
    newReactNativeFirebaseAppCheckProvider: () => ({ configure: jest.fn() }),
    initializeAppCheck: jest.fn(),
  }),
}));

jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', () => ({
    logScreenView: jest.fn(),
  })),
);

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useFocusEffect: (cb: () => void) => {
    mockFocusEffect = cb;
  },
  useRoute: () => ({ params: mockRouteParams }),
}));

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockUseActiveWallet(),
}));

jest.mock('@app/screens/receive-bitcoin-screen/hooks', () => ({
  useCardDepositRequest: () => mockUseCardDepositRequest(),
  useDisplayPaymentRequest: () => mockUseDisplayPaymentRequest(),
  useNfcReceive: jest.fn(() => ({})),
  useOnchainResolver: () => mockUseOnchainResolver(),
  usePaidDismiss: (...args: unknown[]) => mockUsePaidDismiss(...args),
  usePaymentRequest: () => mockUsePaymentRequest(),
  useReceiveCarousel: (...args: unknown[]) => mockUseReceiveCarousel(...args),
  useReceiveFlow: () => mockUseReceiveFlow(),
}));

jest.mock('@app/self-custodial/hooks', () => ({
  usePaymentRequest: () => mockUseSelfCustodialPaymentRequest(),
}));

// eslint-disable-next-line prefer-const
let mockPriceConversionOverride: { convertMoneyAmount?: unknown } | null = null;

jest.mock('@app/hooks', () => ({
  useNotificationPermission: jest.fn(),
  usePriceConversion: () =>
    mockPriceConversionOverride ?? {
      convertMoneyAmount: (
        moneyAmount: { amount: number; currency: string },
        toCurrency: string,
      ) => ({
        amount: moneyAmount.amount,
        currency: toCurrency,
        currencyCode: toCurrency,
      }),
    },
}));

jest.mock('@app/screens/receive-bitcoin-screen/qr-view', () => ({
  QRView: (props: unknown) => recordingMock(mockQRView)(props),
}));

jest.mock('@app/screens/receive-bitcoin-screen/nfc-header-button', () => ({
  NfcHeaderButton: () => null,
}));

/** Every translation returns its own key path, so a test can tell which string was used. */
jest.mock('@app/i18n/i18n-react', () => {
  const translation = (path: string): object =>
    new Proxy(() => path, {
      get: (_, key) => translation(path ? `${path}.${String(key)}` : String(key)),
    });
  const LL = translation('');
  return {
    useI18nContext: () => ({ LL, locale: 'en' }),
  };
});

import ReceiveScreen from '@app/screens/receive-bitcoin-screen/receive-screen';

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <ReceiveScreen />
    </ThemeProvider>,
  );

describe('ReceiveScreen — routing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = undefined;
    mockPriceConversionOverride = null;
    mockUsePaidDismiss.mockReturnValue({ completed: false, converting: false });
    mockUseReceiveCarousel.mockReturnValue({ items: [], setIndex: jest.fn() });
    mockUseOnchainResolver.mockReturnValue({});
    mockUseDisplayPaymentRequest.mockReturnValue({});
    mockUseReceiveFlow.mockReturnValue({});
    mockUsePaymentRequest.mockReturnValue({ state: 'ready' });
    mockUseSelfCustodialPaymentRequest.mockReturnValue({ state: 'ready' });
  });

  it('renders a loader while price conversion is bootstrapping after an account switch', async () => {
    mockPriceConversionOverride = { convertMoneyAmount: undefined };
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      status: ActiveWalletStatus.Ready,
    });

    const { getByTestId } = await renderScreen();

    expect(getByTestId('receive-loading')).toBeTruthy();
  });

  it('renders nothing when self-custodial wallet is in Error status', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      status: ActiveWalletStatus.Error,
    });

    const { toJSON } = await renderScreen();

    expect(toJSON()).toBeNull();
  });

  it('renders nothing when self-custodial wallet is in Unavailable status', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      status: ActiveWalletStatus.Unavailable,
    });

    const { toJSON } = await renderScreen();

    expect(toJSON()).toBeNull();
  });

  it('renders nothing when the picked request returns null/undefined', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      status: ActiveWalletStatus.Ready,
    });
    mockUsePaymentRequest.mockReturnValue(null);

    const { toJSON } = await renderScreen();

    expect(toJSON()).toBeNull();
  });

  it('invokes BOTH custodial and self-custodial payment-request hooks regardless of mode (current behaviour, related to)', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      status: ActiveWalletStatus.Ready,
    });
    // Force null so we never reach the heavy ReceiveScreenContent render but
    // both hooks still execute on the outer ReceiveScreen call.
    mockUsePaymentRequest.mockReturnValue(null);
    mockUseSelfCustodialPaymentRequest.mockReturnValue(null);

    await renderScreen();

    expect(mockUsePaymentRequest).toHaveBeenCalled();
    expect(mockUseSelfCustodialPaymentRequest).toHaveBeenCalled();
  });

  it('invokes both hooks even when running as custodial', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      status: ActiveWalletStatus.Ready,
    });
    mockUsePaymentRequest.mockReturnValue(null);
    mockUseSelfCustodialPaymentRequest.mockReturnValue(null);

    await renderScreen();

    expect(mockUsePaymentRequest).toHaveBeenCalled();
    expect(mockUseSelfCustodialPaymentRequest).toHaveBeenCalled();
  });
});

describe('ReceiveScreen — content', () => {
  const mockHandleCopy = jest.fn();
  const mockHandleShare = jest.fn();
  const mockRegenerate = jest.fn();
  const mockGetFullUri = jest.fn(() => 'LNBC1');
  const mockOnchainUri = jest.fn(() => 'BITCOIN:BC1Q');

  type QRViewProps = {
    type: string;
    getFullUri: unknown;
    loading: boolean;
    completed: boolean;
    converting: boolean;
    err: string;
    expired: boolean;
    regenerateInvoiceFn: unknown;
    copyToClipboard: unknown;
    isPayCode: boolean;
    canUsePayCode: boolean;
    toggleIsSetLightningAddressModalVisible: () => void;
  };

  const buildRequest = (overrides: Record<string, unknown> = {}) => ({
    type: Invoice.Lightning,
    state: PaymentRequestState.Created,
    receivingWalletDescriptor: { id: 'btc-wallet', currency: WalletCurrency.Btc },
    info: { data: { invoiceType: Invoice.Lightning, getFullUriFn: mockGetFullUri } },
    regenerateInvoice: mockRegenerate,
    canUsePaycode: true,
    canSetAmount: true,
    canSetMemo: true,
    canSetExpirationTime: true,
    memoChangeText: null,
    setMemoChangeText: jest.fn(),
    setExpirationTime: jest.fn(),
    feesInformation: undefined,
    ...overrides,
  });

  const lastProps = <T,>(recorder: jest.Mock): T =>
    recorder.mock.calls[recorder.mock.calls.length - 1][0];
  const qrPages = (): { page0: QRViewProps; page1: QRViewProps } => {
    const calls = mockQRView.mock.calls;
    return { page0: calls[calls.length - 2][0], page1: calls[calls.length - 1][0] };
  };
  const trialModalVisible = () => lastProps<{ isVisible: boolean }>(mockTrialModal).isVisible;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockFocusEffect = undefined;
    mockDollarBalanceGated = false;
    mockUsePaidDismiss.mockReturnValue({ completed: false, converting: false });
    mockPriceConversionOverride = null;
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      status: ActiveWalletStatus.Ready,
    });
    mockUseReceiveCarousel.mockReturnValue({
      isOnChainPage: false,
      onchainWalletCurrency: WalletCurrency.Btc,
    });
    mockUseOnchainResolver.mockReturnValue({
      address: 'bc1q',
      getFullUriFn: mockOnchainUri,
      loading: false,
    });
    mockUseDisplayPaymentRequest.mockReturnValue({
      displayPaymentRequest: 'lnbc1...xyz',
      showActions: true,
    });
    mockUseReceiveFlow.mockReturnValue({
      handleCopy: mockHandleCopy,
      handleShare: mockHandleShare,
    });
    mockUsePaymentRequest.mockReturnValue(buildRequest());
    mockUseSelfCustodialPaymentRequest.mockReturnValue(null);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('feeds the lightning page and the onchain page their own requests', async () => {
    await renderScreen();

    const { page0, page1 } = qrPages();
    expect(page0).toEqual(
      expect.objectContaining({
        type: Invoice.Lightning,
        getFullUri: mockGetFullUri,
        loading: false,
        completed: false,
        converting: false,
        err: '',
        expired: false,
        regenerateInvoiceFn: mockRegenerate,
        copyToClipboard: mockHandleCopy,
        isPayCode: false,
        canUsePayCode: true,
      }),
    );
    expect(page1).toEqual(
      expect.objectContaining({
        type: Invoice.OnChain,
        getFullUri: mockOnchainUri,
        err: '',
        expired: false,
        isPayCode: false,
        canUsePayCode: false,
      }),
    );
  });

  it('titles the screen after the active invoice type', async () => {
    await renderScreen();

    expect(mockNavigation.setOptions).toHaveBeenCalledWith({
      title: 'ReceiveScreen.lightningInvoice',
    });
  });

  it('copies when the readable payment request is pressed', async () => {
    const { getByTestId, getByText } = await renderScreen();

    expect(getByText('lnbc1...xyz')).toBeTruthy();
    await fireEvent.press(getByTestId('readable-payment-request'));

    expect(mockHandleCopy).toHaveBeenCalledTimes(1);
  });

  it('wires the copy and share actions to the flow', async () => {
    await renderScreen();

    expect(mockActionButton).toHaveBeenCalledWith(
      expect.objectContaining({ icon: 'copy-paste', onPress: mockHandleCopy }),
    );
    expect(mockActionButton).toHaveBeenCalledWith(
      expect.objectContaining({ icon: 'share', onPress: mockHandleShare }),
    );
    expect(lastProps<{ canToggleWallet: boolean }>(mockReceiveAmountRow)).toEqual(
      expect.objectContaining({ canToggleWallet: true, disabled: false }),
    );
  });

  it('hides the copy and share actions when the flow says so', async () => {
    mockUseDisplayPaymentRequest.mockReturnValue({
      displayPaymentRequest: '',
      showActions: false,
    });

    await renderScreen();

    expect(mockActionButton).not.toHaveBeenCalled();
  });

  it('locks the wallet toggle for a custodial account whose dollar balance is gated', async () => {
    mockDollarBalanceGated = true;

    await renderScreen();

    expect(lastProps<{ canToggleWallet: boolean }>(mockReceiveAmountRow).canToggleWallet).toBe(
      false,
    );
  });

  it('disables the amount row on the custodial onchain page of the dollar wallet', async () => {
    mockUseReceiveCarousel.mockReturnValue({
      isOnChainPage: true,
      onchainWalletCurrency: WalletCurrency.Usd,
    });

    await renderScreen();

    expect(lastProps<object>(mockReceiveAmountRow)).toEqual(
      expect.objectContaining({ walletCurrency: WalletCurrency.Usd, disabled: true }),
    );
    expect(lastProps<object>(mockContextualInfo)).toEqual(
      expect.objectContaining({
        type: Invoice.OnChain,
        shouldShowAutoConvertMinWarning: false,
      }),
    );
  });

  it('reports the error and the expiry to the lightning page', async () => {
    mockUsePaymentRequest.mockReturnValue(buildRequest({ state: PaymentRequestState.Error }));
    const { rerender } = await renderScreen();
    expect(qrPages().page0.err).toBe('ReceiveScreen.error');

    mockUsePaymentRequest.mockReturnValue(buildRequest({ state: PaymentRequestState.Expired }));
    await rerender(
      <ThemeProvider theme={theme}>
        <ReceiveScreen />
      </ThemeProvider>,
    );
    expect(qrPages().page0).toEqual(expect.objectContaining({ err: '', expired: true }));
  });

  it('shows the conversion on both pages while the paid dismissal says it converts', async () => {
    mockUsePaymentRequest.mockReturnValue(buildRequest({ state: PaymentRequestState.Converting }));
    mockUsePaidDismiss.mockReturnValue({ completed: false, converting: true });

    await renderScreen();

    expect(mockUsePaidDismiss).toHaveBeenLastCalledWith(PaymentRequestState.Converting, {
      isConversion: true,
    });
    const { page0, page1 } = qrPages();
    expect(page0.converting).toBe(true);
    expect(page1.converting).toBe(true);
  });

  it('toggles the lightning address modal from the paycode prompt', async () => {
    mockUsePaymentRequest.mockReturnValue(
      buildRequest({ type: Invoice.PayCode, info: undefined, canUsePaycode: false }),
    );

    await renderScreen();

    const { page0 } = qrPages();
    expect(page0).toEqual(
      expect.objectContaining({
        type: Invoice.PayCode,
        isPayCode: true,
        canUsePayCode: false,
      }),
    );
    expect(lastProps<{ isVisible: boolean }>(mockLightningAddressModal).isVisible).toBe(false);

    await act(() => page0.toggleIsSetLightningAddressModalVisible());
    expect(lastProps<{ isVisible: boolean }>(mockLightningAddressModal).isVisible).toBe(true);

    await act(() =>
      lastProps<{ toggleModal: () => void }>(mockLightningAddressModal).toggleModal(),
    );
    expect(lastProps<{ isVisible: boolean }>(mockLightningAddressModal).isVisible).toBe(false);
  });

  describe('trial limits modal', () => {
    /** The carousel hook is handed the modal opener as its second argument. */
    const openTrialModal = async () => {
      const openTrial = mockUseReceiveCarousel.mock.calls[0][1] as () => void;
      await act(() => openTrial());
    };

    it('does nothing on focus when no upgrade was started', async () => {
      await renderScreen();

      await act(() => mockFocusEffect?.());

      expect(trialModalVisible()).toBe(false);
    });

    it('reopens once on the next focus after the user went to upgrade', async () => {
      await renderScreen();
      await openTrialModal();
      expect(trialModalVisible()).toBe(true);

      await act(() => {
        lastProps<{ beforeSubmit: () => void }>(mockTrialModal).beforeSubmit();
        lastProps<{ closeModal: () => void }>(mockTrialModal).closeModal();
      });
      expect(trialModalVisible()).toBe(false);

      await act(() => mockFocusEffect?.());
      expect(trialModalVisible()).toBe(true);

      await act(() => lastProps<{ closeModal: () => void }>(mockTrialModal).closeModal());
      await act(() => mockFocusEffect?.());
      expect(trialModalVisible()).toBe(false);
    });
  });

  it('hands the request state to the paid dismissal and shows its success on both pages', async () => {
    mockUsePaymentRequest.mockReturnValue(buildRequest({ state: PaymentRequestState.Paid }));
    mockUsePaidDismiss.mockReturnValue({ completed: true, converting: false });

    await renderScreen();

    expect(mockUsePaidDismiss).toHaveBeenLastCalledWith(PaymentRequestState.Paid, {
      isConversion: true,
    });
    const { page0, page1 } = qrPages();
    expect(page0.completed).toBe(true);
    expect(page1.completed).toBe(true);
  });

  it.each([
    [Invoice.PayCode, false, 'ReceiveScreen.lightningAddress'],
    [undefined, false, 'ReceiveScreen.lightningInvoice'],
    [Invoice.Lightning, true, 'ReceiveScreen.bitcoinOnchain'],
  ])('titles a %s request with onchain page %s as %s', async (type, isOnChainPage, title) => {
    mockUseReceiveCarousel.mockReturnValue({
      isOnChainPage,
      onchainWalletCurrency: WalletCurrency.Btc,
    });
    mockUsePaymentRequest.mockReturnValue(buildRequest({ type }));

    await renderScreen();

    expect(mockNavigation.setOptions).toHaveBeenLastCalledWith({ title });
  });

  describe('self-custodial account', () => {
    const selfCustodialRequest = (overrides: Record<string, unknown> = {}) =>
      buildRequest({
        isAssetToggleDisabled: false,
        shouldShowAutoConvertMinWarning: true,
        autoConvertMinSats: 1000,
        autoConvertMinFiat: '$1.00',
        ...overrides,
      });

    beforeEach(() => {
      mockUseActiveWallet.mockReturnValue({
        isSelfCustodial: true,
        status: ActiveWalletStatus.Ready,
      });
    });

    it('drives the screen from the self-custodial request and its auto-convert warning', async () => {
      mockUseSelfCustodialPaymentRequest.mockReturnValue(selfCustodialRequest());

      await renderScreen();

      expect(lastProps<object>(mockReceiveAmountRow)).toEqual(
        expect.objectContaining({ canToggleWallet: true, disabled: false }),
      );
      expect(lastProps<object>(mockContextualInfo)).toEqual(
        expect.objectContaining({
          shouldShowAutoConvertMinWarning: true,
          autoConvertMinSats: 1000,
          autoConvertMinFiat: '$1.00',
        }),
      );
    });

    it('locks the toggle when the request disables the asset toggle', async () => {
      mockUseSelfCustodialPaymentRequest.mockReturnValue(
        selfCustodialRequest({ isAssetToggleDisabled: true }),
      );

      await renderScreen();

      expect(lastProps<{ canToggleWallet: boolean }>(mockReceiveAmountRow).canToggleWallet).toBe(
        false,
      );
    });

    it('keeps bitcoin on the onchain page, never disables it, and locks the toggle there', async () => {
      mockDollarBalanceGated = true;
      mockUseReceiveCarousel.mockReturnValue({
        isOnChainPage: true,
        onchainWalletCurrency: WalletCurrency.Usd,
      });
      mockUseSelfCustodialPaymentRequest.mockReturnValue(selfCustodialRequest());

      await renderScreen();

      expect(lastProps<object>(mockReceiveAmountRow)).toEqual(
        expect.objectContaining({
          walletCurrency: WalletCurrency.Btc,
          canToggleWallet: false,
          disabled: false,
        }),
      );
      expect(
        lastProps<{ shouldShowAutoConvertMinWarning: boolean }>(mockContextualInfo)
          .shouldShowAutoConvertMinWarning,
      ).toBe(false);
    });
  });
});

const cardRequest = (overrides: Record<string, unknown> = {}) => ({
  type: Invoice.Lightning,
  state: PaymentRequestState.Idle,
  setType: jest.fn(),
  setMemo: jest.fn(),
  setAmount: jest.fn(),
  switchReceivingWallet: jest.fn(),
  setExpirationTime: jest.fn(),
  regenerateInvoice: jest.fn(),
  expiresInSeconds: null,
  canSetExpirationTime: false,
  memoChangeText: 'Card Balance Top-up',
  setMemoChangeText: jest.fn(),
  convertMoneyAmount: jest.fn(),
  receivingWalletDescriptor: { id: CARD, currency: WalletCurrency.Btc },
  canSetAmount: true,
  canSetMemo: false,
  canUsePaycode: false,
  lnAddressHostname: '',
  feesInformation: undefined,
  pr: null,
  destination: CARD,
  amountPrompt: 'Set an amount',
  convertingMessage: 'Adding to your Card Balance',
  onPageShown: jest.fn(),
  ...overrides,
});

const qrPropsFor = (type: string) =>
  mockQRView.mock.calls
    .map(([props]) => props)
    .filter((props) => props.type === type)
    .pop();

describe("ReceiveScreen — a wallet's on-chain page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = undefined;
    mockPriceConversionOverride = null;
    mockUseOnchainResolver.mockReturnValue({});
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      status: ActiveWalletStatus.Ready,
    });
    mockUseReceiveCarousel.mockReturnValue({
      isOnChainPage: false,
      onchainWalletCurrency: WalletCurrency.Btc,
      syncOnchainWallet: jest.fn(),
      handleSnap: jest.fn(),
    });
    mockUseDisplayPaymentRequest.mockReturnValue({
      displayPaymentRequest: '',
      showActions: true,
    });
  });

  it("never shows its address as expired when the wallet's invoice runs out", async () => {
    mockUsePaymentRequest.mockReturnValue(
      cardRequest({
        state: PaymentRequestState.Expired,
        destination: undefined,
        receivingWalletDescriptor: { id: 'btc-wallet', currency: WalletCurrency.Btc },
        amountPrompt: undefined,
        convertingMessage: undefined,
      }),
    );

    await renderScreen();

    expect(qrPropsFor(Invoice.Lightning)?.expired).toBe(true);
    expect(qrPropsFor(Invoice.OnChain)?.expired).toBe(false);
  });
});

describe('ReceiveScreen — Card Balance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = { destination: CARD };
    mockPriceConversionOverride = null;
    mockUsePaidDismiss.mockReturnValue({ completed: false, converting: false });
    mockUseReceiveFlow.mockReturnValue({});
    mockUseOnchainResolver.mockReturnValue({});
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      status: ActiveWalletStatus.Ready,
    });
    mockUseReceiveCarousel.mockReturnValue({
      isOnChainPage: false,
      onchainWalletCurrency: WalletCurrency.Btc,
      syncOnchainWallet: jest.fn(),
      handleSnap: jest.fn(),
    });
    mockUseDisplayPaymentRequest.mockReturnValue({
      displayPaymentRequest: '',
      showActions: true,
    });
    mockUseCardDepositRequest.mockReturnValue(cardRequest());
  });

  it('mints nothing on the wallets, since the payment lands in the Card Balance', async () => {
    await renderScreen();

    expect(mockUseCardDepositRequest).toHaveBeenCalled();
    expect(mockUsePaymentRequest).not.toHaveBeenCalled();
    expect(mockUseSelfCustodialPaymentRequest).not.toHaveBeenCalled();
  });

  it('shows a loader until the card deposit can count an amount', async () => {
    mockUseCardDepositRequest.mockReturnValue(null);

    const { getByTestId } = await renderScreen();

    expect(getByTestId('receive-loading')).toBeTruthy();
  });

  it('names the Card Balance in the pill, with no wallet to switch to', async () => {
    await renderScreen();

    expect(mockReceiveAmountRow).toHaveBeenLastCalledWith(
      expect.objectContaining({ destination: CARD, canToggleWallet: false }),
    );
  });

  it('prefills the note and keeps it fixed', async () => {
    await renderScreen();

    expect(mockNoteInput).toHaveBeenLastCalledWith(
      expect.objectContaining({ value: 'Card Balance Top-up', editable: false }),
    );
  });

  it('asks for an amount on both pages, and names the crediting wait', async () => {
    await renderScreen();

    expect(qrPropsFor(Invoice.Lightning)).toMatchObject({
      prompt: 'Set an amount',
      convertingMessage: 'Adding to your Card Balance',
    });
    expect(qrPropsFor(Invoice.OnChain)).toMatchObject({
      prompt: 'Set an amount',
      convertingMessage: 'Adding to your Card Balance',
    });
  });

  it('says why the invoice failed when the deposit names it', async () => {
    mockUseCardDepositRequest.mockReturnValue(
      cardRequest({ state: PaymentRequestState.Error, errorMessage: 'Too many top-ups' }),
    );

    await renderScreen();

    expect(qrPropsFor(Invoice.Lightning)?.err).toBe('Too many top-ups');
  });

  it('says why the address failed when the deposit names it', async () => {
    mockUseOnchainResolver.mockReturnValue({ failed: true, address: null });
    mockUseCardDepositRequest.mockReturnValue(
      cardRequest({ onchainErrorMessage: 'Could not load the address' }),
    );

    await renderScreen();

    expect(qrPropsFor(Invoice.OnChain)?.err).toBe('Could not load the address');
  });

  it('tells the card request which page the member is on', async () => {
    const onPageShown = jest.fn();
    mockUseCardDepositRequest.mockReturnValue(cardRequest({ onPageShown }));

    const { rerender } = await renderScreen();
    expect(onPageShown).toHaveBeenLastCalledWith(false);

    mockUseReceiveCarousel.mockReturnValue({
      isOnChainPage: true,
      onchainWalletCurrency: WalletCurrency.Btc,
      syncOnchainWallet: jest.fn(),
      handleSnap: jest.fn(),
    });
    await rerender(
      <ThemeProvider theme={theme}>
        <ReceiveScreen />
      </ThemeProvider>,
    );

    expect(onPageShown).toHaveBeenLastCalledWith(true);
    expect(onPageShown).toHaveBeenCalledTimes(2);
  });

  it('never opens the Card Balance for a self-custodial session, whatever a link asks', async () => {
    mockUseActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      status: ActiveWalletStatus.Ready,
    });
    mockUseSelfCustodialPaymentRequest.mockReturnValue(null);

    await renderScreen();

    expect(mockUseCardDepositRequest).not.toHaveBeenCalled();
    expect(mockUseSelfCustodialPaymentRequest).toHaveBeenCalled();
  });

  it('offers no new address, since blink-card keeps one for the card', async () => {
    mockUseReceiveCarousel.mockReturnValue({
      isOnChainPage: true,
      onchainWalletCurrency: WalletCurrency.Btc,
      syncOnchainWallet: jest.fn(),
      handleSnap: jest.fn(),
    });

    await renderScreen();

    const icons = mockActionButton.mock.calls.map(([props]) => props.icon);
    expect(icons).toContain('copy-paste');
    expect(icons).not.toContain('refresh');
  });

  const lastActionFor = (icon: string) =>
    mockActionButton.mock.calls
      .map(([props]) => props)
      .filter((props) => props.icon === icon)
      .pop();

  it('keeps copy and share off until blink-card mints the invoice', async () => {
    await renderScreen();

    expect(lastActionFor('copy-paste')?.disabled).toBe(true);
    expect(lastActionFor('share')?.disabled).toBe(true);
  });

  it('offers copy and share once the invoice is minted', async () => {
    const info = {
      data: {
        invoiceType: Invoice.Lightning,
        paymentRequest: 'lnbc100',
        getFullUriFn: () => 'lnbc100',
        getCopyableInvoiceFn: () => 'lnbc100',
      },
    };
    mockUseCardDepositRequest.mockReturnValue(
      cardRequest({ state: PaymentRequestState.Created, amountPrompt: undefined, info }),
    );

    await renderScreen();

    expect(lastActionFor('copy-paste')?.disabled).toBe(false);
    expect(lastActionFor('share')?.disabled).toBe(false);
  });
});
