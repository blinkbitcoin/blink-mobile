import { WalletCurrency } from '@app/graphql/generated';
import { DestinationDirection } from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Alert } from 'react-native';
import { NfcError } from 'react-native-nfc-manager';

import { ModalNfc } from './modal-nfc';

const mockUseScanContext = jest.fn();
const mockAccountDefaultWalletQuery = jest.fn();
const mockUseAccountDefaultWalletLazyQuery = jest.fn();
const mockConvertMoneyAmount = jest.fn();
const mockUsePriceConversion = jest.fn();
const mockParseDestination = jest.fn();
const mockLogParseDestinationResult = jest.fn();
const mockIsSupported = jest.fn();
const mockStart = jest.fn();
const mockRequestTechnology = jest.fn();
const mockGetTag = jest.fn();
const mockCancelTechnologyRequest = jest.fn();
const mockModalProps = jest.fn();
let mockIsIOS = false;

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useAccountDefaultWalletLazyQuery: (options: unknown) =>
    mockUseAccountDefaultWalletLazyQuery(options),
}));

jest.mock('@app/hooks/use-scan-context', () => ({
  useScanContext: () => mockUseScanContext(),
}));

jest.mock('@app/hooks', () => ({
  usePriceConversion: () => mockUsePriceConversion(),
}));

jest.mock('@app/screens/send-bitcoin-screen/payment-destination', () => ({
  parseDestination: (args: unknown) => mockParseDestination(args),
}));

jest.mock('@app/utils/analytics', () => ({
  logParseDestinationResult: (destination: unknown) => mockLogParseDestinationResult(destination),
}));

jest.mock('@app/i18n/i18n-react', () => {
  // LL.<Screen>.<key>() returns "<Screen>.<key>" so alerts can be asserted by key
  const screenProxy = (screenName: string) =>
    new Proxy({}, { get: (_target, key: string) => () => `${screenName}.${String(key)}` });
  const LL = new Proxy({}, { get: (_target, key: string) => screenProxy(String(key)) });
  return { useI18nContext: () => ({ LL }) };
});

jest.mock('react-native-nfc-manager', () => ({
  __esModule: true,
  default: {
    isSupported: () => mockIsSupported(),
    start: () => mockStart(),
    requestTechnology: (tech: unknown) => mockRequestTechnology(tech),
    getTag: () => mockGetTag(),
    cancelTechnologyRequest: () => mockCancelTechnologyRequest(),
  },
  Ndef: {
    text: {
      decodePayload: (bytes: Uint8Array) => String.fromCharCode(...Array.from(bytes)),
    },
  },
  NfcTech: { Ndef: 'Ndef' },
  NfcError: jest.requireActual('react-native-nfc-manager/src/NfcError'),
}));

jest.mock('@rn-vui/base', () => ({
  get isIOS() {
    return mockIsIOS;
  },
}));

jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const colors = { textSecondary: '#111', textDisabled: '#333', backgroundDefault: '#fff' };
  return {
    makeStyles: (fn: (theme: { colors: typeof colors }) => Record<string, object>) => () =>
      fn({ colors }),
    useTheme: () => ({ theme: { colors } }),
    Text: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(RN.Text, null, children),
  };
});

jest.mock('react-native-modal', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const MockModal = (props: {
    children: React.ReactNode;
    isVisible: boolean;
    onSwipeComplete: () => void;
    onBackdropPress: () => void;
  }) => {
    mockModalProps(props);
    return props.isVisible
      ? ReactActual.createElement(RN.View, { testID: 'modal' }, props.children)
      : null;
  };
  return { __esModule: true, default: MockModal };
});

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(RN.View, null, children),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: () => null,
}));

jest.mock('../atomic/blink-secondary-button', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkSecondaryButton: ({ title, onPress }: { title: string; onPress: () => void }) =>
      ReactActual.createElement(
        RN.Pressable,
        { testID: 'cancel-button', onPress },
        ReactActual.createElement(RN.Text, null, title),
      ),
  };
});

const scanContext = {
  myWalletIds: ['btc-wallet', 'usd-wallet'],
  bitcoinNetwork: 'mainnet',
  lnurlDomains: ['blink.sv'],
};

const toBytes = (text: string) => Array.from(text).map((char) => char.charCodeAt(0));

const btcAmount = { amount: 1000, currency: WalletCurrency.Btc, currencyCode: 'BTC' };
const usdAmount = { amount: 250, currency: WalletCurrency.Usd, currencyCode: 'USD' };

type Props = React.ComponentProps<typeof ModalNfc>;

const renderModal = async (overrides: Partial<Props> = {}) => {
  const props: Props = {
    isActive: true,
    setIsActive: jest.fn(),
    settlementAmount: btcAmount,
    receiveViaNFC: jest.fn(() => Promise.resolve()),
    ...overrides,
  };
  const view = await render(<ModalNfc {...props} />);
  return { props, view };
};

const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });
};

const receiveDestination = () => ({
  valid: true,
  destinationDirection: DestinationDirection.Receive,
  validDestination: { minWithdrawable: 0, maxWithdrawable: 0 },
});

describe('ModalNfc', () => {
  let alertSpy: jest.SpyInstance;
  let consoleErrorSpy: jest.SpyInstance;
  let consoleLogSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsIOS = false;
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    mockUseScanContext.mockReturnValue(scanContext);
    mockUseAccountDefaultWalletLazyQuery.mockReturnValue([mockAccountDefaultWalletQuery]);
    // 1 USD cent converts to 10 sats
    mockConvertMoneyAmount.mockImplementation((money: { amount: number }) => ({
      amount: money.amount * 10,
      currency: WalletCurrency.Btc,
    }));
    mockUsePriceConversion.mockReturnValue({ convertMoneyAmount: mockConvertMoneyAmount });
    mockIsSupported.mockResolvedValue(true);
    mockRequestTechnology.mockResolvedValue(undefined);
    mockGetTag.mockResolvedValue({
      ndefMessage: [
        { payload: toBytes('hello world') },
        { payload: toBytes('LNURL1DP68GURN8GHJ7') },
      ],
    });
    mockParseDestination.mockResolvedValue(receiveDestination());
  });

  afterEach(() => {
    alertSpy.mockRestore();
    consoleErrorSpy.mockRestore();
    consoleLogSpy.mockRestore();
  });

  it('asks for the default wallet behind a pay link afresh each time', async () => {
    await renderModal({ isActive: false });

    expect(mockUseAccountDefaultWalletLazyQuery).toHaveBeenCalledWith({
      fetchPolicy: 'no-cache',
    });
  });

  describe('rendering', () => {
    it('shows the scan prompt and cancel button when active on Android', async () => {
      await renderModal();
      await flush();

      expect(screen.getByTestId('modal')).toBeTruthy();
      expect(screen.getByText('SettingsScreen.nfcScanNow')).toBeTruthy();
      expect(screen.getByText('common.cancel')).toBeTruthy();
      expect(mockModalProps).toHaveBeenLastCalledWith(
        expect.objectContaining({
          swipeDirection: ['down'],
          backdropOpacity: 0.3,
          backdropColor: '#333',
          swipeThreshold: 50,
          propagateSwipe: true,
        }),
      );
    });

    it('is hidden when inactive', async () => {
      await renderModal({ isActive: false });

      expect(screen.queryByTestId('modal')).toBeNull();
    });

    it('is hidden on iOS, which shows its own NFC sheet', async () => {
      mockIsIOS = true;
      await renderModal();
      await flush();

      expect(screen.queryByTestId('modal')).toBeNull();
    });
  });

  describe('dismissal', () => {
    // Keep the scan pending so only the user's dismissal closes the modal
    beforeEach(() => {
      mockIsSupported.mockReturnValue(
        new Promise(() => {
          // never settles
        }),
      );
    });

    const expectDismissed = (setIsActive: jest.Mock) => {
      expect(setIsActive).toHaveBeenCalledWith(false);
      expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(1);
    };

    it('dismisses when cancel is pressed', async () => {
      const { props } = await renderModal();

      await fireEvent.press(screen.getByTestId('cancel-button'));

      expectDismissed(props.setIsActive as jest.Mock);
    });

    it('dismisses when the area above the sheet is pressed', async () => {
      const { props } = await renderModal();

      // The modal's first child is the transparent area above the sheet
      const [areaAbove] = screen.getByTestId('modal').children;
      await fireEvent.press(areaAbove as Parameters<typeof fireEvent.press>[0]);

      expectDismissed(props.setIsActive as jest.Mock);
    });

    it('dismisses on backdrop press and on swipe down', async () => {
      const { props } = await renderModal();
      const modalProps = mockModalProps.mock.lastCall[0];

      await act(() => modalProps.onBackdropPress());
      await act(() => modalProps.onSwipeComplete());

      expect(props.setIsActive).toHaveBeenCalledTimes(2);
      expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(2);
    });
  });

  describe('pre-scan checks', () => {
    it('asks for an amount first and closes when there is no settlement amount', async () => {
      const { props } = await renderModal({ settlementAmount: undefined });
      await flush();

      expect(alertSpy).toHaveBeenCalledWith('ReceiveScreen.enterAmountFirst');
      expect(props.setIsActive).toHaveBeenCalledWith(false);
      expect(mockIsSupported).not.toHaveBeenCalled();
    });

    it('does nothing while price conversion is unavailable', async () => {
      mockUsePriceConversion.mockReturnValue({ convertMoneyAmount: undefined });
      const { props } = await renderModal();
      await flush();

      expect(alertSpy).not.toHaveBeenCalled();
      expect(props.setIsActive).not.toHaveBeenCalled();
      expect(mockIsSupported).not.toHaveBeenCalled();
    });

    it('refuses an amount that converts to zero sats', async () => {
      mockConvertMoneyAmount.mockReturnValue({ amount: 0, currency: WalletCurrency.Btc });
      const { props } = await renderModal();
      await flush();

      // Looks off: the amount is treated as USD cents even when it is a BTC amount
      expect(mockConvertMoneyAmount).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 1000, currency: WalletCurrency.Usd }),
        WalletCurrency.Btc,
      );
      expect(alertSpy).toHaveBeenCalledWith('ReceiveScreen.cantReceiveZeroSats');
      expect(props.setIsActive).toHaveBeenCalledWith(false);
      expect(mockIsSupported).not.toHaveBeenCalled();
    });

    it('does not scan when inactive', async () => {
      await renderModal({ isActive: false, settlementAmount: undefined });
      await flush();

      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockIsSupported).not.toHaveBeenCalled();
    });

    it('does not scan until wallets have loaded', async () => {
      mockUseScanContext.mockReturnValue({ ...scanContext, myWalletIds: [] });
      await renderModal();
      await flush();

      expect(mockIsSupported).not.toHaveBeenCalled();
    });

    it('does not scan without a bitcoin network', async () => {
      mockUseScanContext.mockReturnValue({ ...scanContext, bitcoinNetwork: null });
      await renderModal();
      await flush();

      expect(mockIsSupported).not.toHaveBeenCalled();
    });

    it('does not scan without a receive handler', async () => {
      await renderModal({ receiveViaNFC: undefined as unknown as Props['receiveViaNFC'] });
      await flush();

      expect(mockIsSupported).not.toHaveBeenCalled();
    });
  });

  describe('scanning', () => {
    it('alerts and dismisses when NFC is not supported', async () => {
      mockIsSupported.mockResolvedValue(false);
      const { props } = await renderModal();
      await flush();

      expect(alertSpy).toHaveBeenCalledWith('SettingsScreen.nfcNotSupported');
      expect(props.setIsActive).toHaveBeenCalledWith(false);
      expect(mockCancelTechnologyRequest).toHaveBeenCalled();
      expect(mockStart).not.toHaveBeenCalled();
    });

    it('alerts not-compatible when no record contains an lnurl', async () => {
      mockGetTag.mockResolvedValue({ ndefMessage: [{ payload: toBytes('just text') }] });
      const { props } = await renderModal();
      await flush();

      expect(mockStart).toHaveBeenCalled();
      expect(mockRequestTechnology).toHaveBeenCalledWith('Ndef');
      expect(alertSpy).toHaveBeenCalledWith('SettingsScreen.nfcNotCompatible');
      expect(props.setIsActive).toHaveBeenCalledWith(false);
      expect(mockParseDestination).not.toHaveBeenCalled();
    });

    it('requests the NDEF technology only once start() has settled', async () => {
      let settleStart: () => void = () => undefined;
      mockStart.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          settleStart = resolve;
        }),
      );
      await renderModal();
      await flush();

      expect(mockStart).toHaveBeenCalled();
      expect(mockRequestTechnology).not.toHaveBeenCalled();

      settleStart();
      await flush();

      expect(mockRequestTechnology).toHaveBeenCalledWith('Ndef');
    });

    it('alerts not-compatible when no tag is read', async () => {
      mockGetTag.mockResolvedValue(null);
      await renderModal();
      await flush();

      expect(alertSpy).toHaveBeenCalledWith('SettingsScreen.nfcNotCompatible');
      expect(mockParseDestination).not.toHaveBeenCalled();
    });

    it.each([
      ['Android', false],
      ['an iPhone', true],
    ])('says that reading failed on %s', async (_phone, isIOS) => {
      mockIsIOS = isIOS;
      const error = new Error('tag lost');
      mockRequestTechnology.mockRejectedValue(error);
      const { props } = await renderModal();
      await flush();

      expect(alertSpy).toHaveBeenCalledWith('SettingsScreen.nfcError');
      expect(consoleErrorSpy).toHaveBeenCalledWith({ error }, "can't fetch the Ndef payload");
      expect(props.setIsActive).toHaveBeenCalledWith(false);
      expect(mockParseDestination).not.toHaveBeenCalled();
    });

    it.each([
      ['Android', false],
      ['an iPhone', true],
    ])('says nothing when the user ends the read on %s', async (_phone, isIOS) => {
      mockIsIOS = isIOS;
      mockRequestTechnology.mockRejectedValue(new NfcError.UserCancel());
      const { props } = await renderModal();
      await flush();

      expect(alertSpy).not.toHaveBeenCalled();
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      expect(props.setIsActive).toHaveBeenCalledWith(false);
    });
  });

  describe('handling the scanned lnurl', () => {
    it("parses the first lnurl record against the user's wallets", async () => {
      await renderModal();
      await flush();

      expect(mockParseDestination).toHaveBeenCalledWith({
        rawInput: 'LNURL1DP68GURN8GHJ7',
        myWalletIds: ['btc-wallet', 'usd-wallet'],
        bitcoinNetwork: 'mainnet',
        lnurlDomains: ['blink.sv'],
        accountDefaultWalletQuery: mockAccountDefaultWalletQuery,
      });
      expect(mockLogParseDestinationResult).toHaveBeenCalledWith(
        expect.objectContaining({ valid: true }),
      );
    });

    it('reads once while the wallets refresh, and goes by what they are when a card comes', async () => {
      // A non-custodial wallet's list is a new one on every balance refresh.
      let showCard: (tag: unknown) => void = () => undefined;
      mockGetTag.mockReturnValue(
        new Promise((resolve) => {
          showCard = resolve;
        }),
      );
      const { props, view } = await renderModal();
      await flush();
      mockUseScanContext.mockReturnValue({ ...scanContext, myWalletIds: ['spark-wallet'] });
      await view.rerender(<ModalNfc {...props} />);
      await flush();

      expect(mockRequestTechnology).toHaveBeenCalledTimes(1);

      showCard({ ndefMessage: [{ payload: toBytes('LNURL1DP68GURN8GHJ7') }] });
      await flush();

      expect(mockParseDestination).toHaveBeenCalledWith(
        expect.objectContaining({ myWalletIds: ['spark-wallet'] }),
      );
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it('receives a BTC amount as millisats on both withdraw limits', async () => {
      const { props } = await renderModal({ settlementAmount: btcAmount });
      await flush();

      expect(props.receiveViaNFC).toHaveBeenCalledWith(
        expect.objectContaining({
          validDestination: { minWithdrawable: 1_000_000, maxWithdrawable: 1_000_000 },
        }),
      );
      expect(props.setIsActive).toHaveBeenCalledWith(false);
      expect(mockCancelTechnologyRequest).toHaveBeenCalled();
    });

    it('converts a USD amount to sats before setting the withdraw limits', async () => {
      const { props } = await renderModal({ settlementAmount: usdAmount });
      await flush();

      // 250 cents -> 2500 sats -> 2,500,000 msats
      expect(props.receiveViaNFC).toHaveBeenCalledWith(
        expect.objectContaining({
          validDestination: { minWithdrawable: 2_500_000, maxWithdrawable: 2_500_000 },
        }),
      );
    });

    it('refuses an lnurl that would send funds', async () => {
      mockParseDestination.mockResolvedValue({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: {},
      });
      const { props } = await renderModal();
      await flush();

      expect(alertSpy).toHaveBeenCalledWith('SettingsScreen.nfcOnlyReceive');
      expect(props.receiveViaNFC).not.toHaveBeenCalled();
      expect(props.setIsActive).toHaveBeenCalledWith(false);
    });

    it('dismisses without receiving or alerting when the destination is invalid', async () => {
      mockParseDestination.mockResolvedValue({ valid: false });
      const { props } = await renderModal();
      await flush();

      expect(alertSpy).not.toHaveBeenCalled();
      expect(props.receiveViaNFC).not.toHaveBeenCalled();
      expect(props.setIsActive).toHaveBeenCalledWith(false);
      expect(mockCancelTechnologyRequest).toHaveBeenCalled();
    });
  });
});
