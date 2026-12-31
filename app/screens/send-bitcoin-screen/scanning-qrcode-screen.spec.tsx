import { setDevScenario } from '@app/config/dev-scenario';
import { Network } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  DestinationDirection,
  InvalidDestinationReason,
} from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import { ScanningQRCodeScreen } from '@app/screens/send-bitcoin-screen/scanning-qrcode-screen';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { act, fireEvent, type RenderResult, render, waitFor } from '@testing-library/react-native';
import { Alert, Linking, Platform } from 'react-native';
import { check, request } from 'react-native-permissions';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

import { ContextForScreen } from '../../../__tests__/screens/helper';

let lastReadCode: ((event: { nativeEvent: { codeStringValue: string } }) => void) | null = null;
let lastCameraError: ((event: { nativeEvent: { errorMessage: string } }) => void) | null = null;

jest.mock('react-native-camera-kit', () => {
  const React = jest.requireActual('react');
  return {
    Camera: (props: {
      onReadCode?: (event: { nativeEvent: { codeStringValue: string } }) => void;
      onError?: (event: { nativeEvent: { errorMessage: string } }) => void;
    }) => {
      lastReadCode = props.onReadCode ?? null;
      lastCameraError = props.onError ?? null;
      return React.createElement('Camera');
    },
    CameraType: { Back: 'back' },
  };
});

jest.mock('react-native-permissions', () => ({
  check: jest.fn().mockResolvedValue('granted'),
  request: jest.fn().mockResolvedValue('granted'),
  PERMISSIONS: { IOS: { CAMERA: 'ios-camera' }, ANDROID: { CAMERA: 'android-camera' } },
  RESULTS: { GRANTED: 'granted', UNAVAILABLE: 'unavailable' },
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockSparkNetwork.Regtest,
}));

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockReset = jest.fn();
const mockGoBack = jest.fn();
const mockIsFocused = jest.fn(() => true);
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      navigate: mockNavigate,
      replace: mockReplace,
      reset: mockReset,
      goBack: mockGoBack,
      isFocused: () => mockIsFocused(),
    }),
    useIsFocused: () => mockIsFocused(),
  };
});

const mockResolveDestination = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/payment-destination/resolve-destination', () => ({
  resolveDestination: (...args: unknown[]) => mockResolveDestination(...args),
}));

const mockScanContext = jest.fn();
jest.mock('@app/hooks/use-scan-context', () => ({
  useScanContext: () => mockScanContext(),
}));

const mockSelfCustodialWallet = jest.fn();
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockSelfCustodialWallet(),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  __esModule: true,
  default: { getString: jest.fn().mockResolvedValue('') },
}));

const mockDetect = jest.fn();
jest.mock('rn-qr-generator', () => ({
  __esModule: true,
  default: { detect: (...args: unknown[]) => mockDetect(...args) },
}));

const mockLaunchImageLibrary = jest.fn();
jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: (...args: unknown[]) => mockLaunchImageLibrary(...args),
}));

const mockToastShow = jest.fn();
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }),
}));

jest.mock('@app/utils/toast', () => ({
  ...jest.requireActual('@app/utils/toast'),
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (...args: readonly unknown[]) => mockReportError(...args),
}));

const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

beforeAll(() => {
  loadLocale('en');
});

const renderScreen = async () => {
  const result = await render(
    <ContextForScreen>
      <ScanningQRCodeScreen />
    </ContextForScreen>,
  );
  await waitFor(() => expect(lastReadCode).not.toBeNull());
  return result;
};

const fireScan = async (qrPayload: string) => {
  await act(async () => {
    lastReadCode?.({ nativeEvent: { codeStringValue: qrPayload } });
  });
};

const resetScreenMocks = (scanContext: Record<string, unknown>) => {
  jest.clearAllMocks();
  lastReadCode = null;
  lastCameraError = null;
  mockIsFocused.mockReturnValue(true);
  mockScanContext.mockReturnValue(scanContext);
  mockSelfCustodialWallet.mockReturnValue({ sdk: null });
  mockLaunchImageLibrary.mockResolvedValue({ assets: [] });
  mockDetect.mockResolvedValue({ values: [] });
};

describe('ScanningQRCodeScreen', () => {
  const custodialScanContext = {
    myWalletIds: ['wallet-1'],
    bitcoinNetwork: Network.Mainnet,
    lnurlDomains: ['blink.sv', 'blink.sv', 'pay.blink.sv', 'pay.bbw.sv'],
  };
  const selfCustodialScanContext = {
    myWalletIds: ['wallet-1'],
    bitcoinNetwork: Network.Mainnet,
    lnurlDomains: [],
  };

  beforeEach(() => resetScreenMocks(custodialScanContext));

  it('calls resolveDestination with sdk=null when active wallet is custodial', async () => {
    mockResolveDestination.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: { paymentType: 'Lightning' },
      createPaymentDetail: jest.fn(),
    });

    await renderScreen();
    await fireScan('lnbc1qrcode');

    expect(mockResolveDestination).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: 'lnbc1qrcode', inputSource: 'qr' }),
      { sdk: null, network: mockSparkNetwork.Regtest },
      'blink.sv',
      expect.any(Function),
    );
  });

  it('calls resolveDestination with the SDK and its account when active wallet is self-custodial', async () => {
    const sdk = { id: 'self-custodial-sdk' };
    mockScanContext.mockReturnValue(selfCustodialScanContext);
    mockSelfCustodialWallet.mockReturnValue({ sdk, connectedAccountId: 'sc-account-1' });
    mockResolveDestination.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: { paymentType: 'spark' },
      createPaymentDetail: jest.fn(),
    });

    await renderScreen();
    await fireScan('sparkrt1qabc');

    expect(mockResolveDestination).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: 'sparkrt1qabc' }),
      { sdk, network: mockSparkNetwork.Regtest, accountId: 'sc-account-1' },
      'blink.sv',
      expect.any(Function),
    );
  });

  it("tells the wallet's own on-chain address apart and keeps scanning", async () => {
    mockResolveDestination.mockResolvedValue({
      valid: false,
      invalidReason: InvalidDestinationReason.OwnOnchainAddress,
      invalidPaymentDestination: {},
    });
    const LL = i18nObject('en');

    await renderScreen();
    await fireScan('bc1pown');

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        LL.ScanningQRCodeScreen.invalidTitle(),
        LL.SendBitcoinDestinationScreen.ownOnchainAddress(),
        expect.anything(),
      ),
    );
    expect(mockReplace).not.toHaveBeenCalled();

    const [, , buttons] = alertSpy.mock.calls[0];
    await act(async () => {
      buttons?.[0].onPress?.();
    });
    await fireScan('bc1pother');

    expect(mockResolveDestination).toHaveBeenCalledTimes(2);
  });

  it('forwards adapter lnurlDomains=[] to resolveDestination in self-custodial mode (avoids intraledger lookup)', async () => {
    mockScanContext.mockReturnValue(selfCustodialScanContext);
    mockSelfCustodialWallet.mockReturnValue({ sdk: { id: 'self-custodial-sdk' } });
    mockResolveDestination.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: { paymentType: 'Lnurl' },
      createPaymentDetail: jest.fn(),
    });

    await renderScreen();
    await fireScan('alice@blink.sv');

    expect(mockResolveDestination).toHaveBeenCalledWith(
      expect.objectContaining({ lnurlDomains: [] }),
      expect.anything(),
      'blink.sv',
      expect.any(Function),
    );
  });

  it('forwards adapter lnurlDomains to resolveDestination in custodial mode', async () => {
    mockResolveDestination.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: { paymentType: 'Lnurl' },
      createPaymentDetail: jest.fn(),
    });

    await renderScreen();
    await fireScan('alice@blink.sv');

    expect(mockResolveDestination).toHaveBeenCalledWith(
      expect.objectContaining({
        lnurlDomains: ['blink.sv', 'blink.sv', 'pay.blink.sv', 'pay.bbw.sv'],
      }),
      { sdk: null, network: mockSparkNetwork.Regtest },
      'blink.sv',
      expect.any(Function),
    );
  });

  it('navigates to sendBitcoinDetails on a valid Send destination', async () => {
    const dest = {
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: { paymentType: 'Lightning' },
      createPaymentDetail: jest.fn(),
    };
    mockResolveDestination.mockResolvedValue(dest);

    await renderScreen();
    await fireScan('lnbc1...');

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('sendBitcoinDetails', {
        paymentDestination: dest,
      }),
    );
  });

  it('navigates merchant choices to merchantSelection', async () => {
    const merchants = [
      {
        id: 'blink-boltz-usdc-arbitrum',
        lnurl: '0x52908400098527886E0F7030069857D2E4169EE7+USDC+Arbitrum@swap.blink.sv',
        category: 'swap' as const,
        title: 'USDC Arbitrum',
        description: 'Swap sats to USDC on Arbitrum',
        companyName: 'Boltz',
        termsUrl: 'https://boltz.exchange/terms',
      },
      {
        id: 'blink-boltz-usdt-ethereum',
        lnurl: '0x52908400098527886E0F7030069857D2E4169EE7+USDT+Ethereum@swap.blink.sv',
        category: 'swap' as const,
        title: 'USDT Ethereum',
        description: 'Swap sats to USDT on Ethereum',
        companyName: 'Boltz',
        termsUrl: 'https://boltz.exchange/terms',
      },
    ];
    mockResolveDestination.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        paymentType: 'merchant',
        merchants,
      },
    });

    await renderScreen();
    await fireScan('0x52908400098527886E0F7030069857D2E4169EE7');

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('merchantSelection', { merchants }),
    );
    expect(mockReplace).not.toHaveBeenCalledWith('sendBitcoinDetails', expect.anything());
  });

  it('resets navigation to redeemBitcoinDetail on a valid Receive destination', async () => {
    const dest = {
      valid: true,
      destinationDirection: DestinationDirection.Receive,
      validDestination: { paymentType: 'Lnurl' },
    };
    mockResolveDestination.mockResolvedValue(dest);

    await renderScreen();
    await fireScan('lnurlw1...');

    await waitFor(() =>
      expect(mockReset).toHaveBeenCalledWith({
        routes: [
          { name: 'Primary' },
          { name: 'redeemBitcoinDetail', params: { receiveDestination: dest } },
        ],
      }),
    );
  });

  it('shows an Alert when the destination is unknown', async () => {
    mockResolveDestination.mockResolvedValue({
      valid: false,
      invalidReason: InvalidDestinationReason.UnknownDestination,
      invalidPaymentDestination: {},
    });

    await renderScreen();
    await fireScan('garbage');

    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('skips processing when bitcoinNetwork is unavailable (self-custodial not ready)', async () => {
    mockScanContext.mockReturnValue({
      myWalletIds: [],
      bitcoinNetwork: null,
      lnurlDomains: [],
    });

    await renderScreen();
    await fireScan('anything');

    expect(mockResolveDestination).not.toHaveBeenCalled();
  });

  it('does not re-resolve the same QR payload twice (scannedCache)', async () => {
    mockResolveDestination.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: { paymentType: 'Lightning' },
      createPaymentDetail: jest.fn(),
    });

    await renderScreen();
    await fireScan('lnbc1same');
    await fireScan('lnbc1same');

    expect(mockResolveDestination).toHaveBeenCalledTimes(1);
  });

  /**
   * pending gates every scan and is only cleared from this alert, so a rejection that
   * skipped the alert left the camera and the gallery button dead for the whole screen.
   */
  it('keeps scanning alive when resolving rejects with something that is not an Error', async () => {
    mockResolveDestination.mockRejectedValue({ code: 'E_RESOLVE' });

    await renderScreen();
    await fireScan('lnbc1first');

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith('Unexpected error occurred', '', expect.anything()),
    );
    expect(mockReportError).toHaveBeenCalledWith(
      'scanning-qrcode',
      new Error('{"code":"E_RESOLVE"}'),
    );

    const [, , buttons] = alertSpy.mock.calls[0];
    await act(async () => {
      buttons?.[0].onPress?.();
    });

    mockResolveDestination.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: { paymentType: 'Lightning' },
      createPaymentDetail: jest.fn(),
    });
    await fireScan('lnbc1second');

    expect(mockResolveDestination).toHaveBeenCalledTimes(2);
  });

  /**
   * The controls used to sit at fixed offsets from the window edge. From Android 15 the
   * window runs under the system bars, so those offsets put the gallery and clipboard
   * buttons behind the navigation bar and the close button behind the status bar.
   */
  describe('clearing the system bars', () => {
    const flattenedStyle = (node: { props: { style?: unknown } }) =>
      Object.assign({}, ...[node.props.style].flat(Infinity).filter(Boolean)) as Record<
        string,
        number | undefined
      >;

    const styleOfAncestorWith = (node: ReactTestInstance | null, key: string) => {
      let current = node;
      while (current) {
        const style = flattenedStyle(current);
        if (style[key] !== undefined) return style;
        current = current.parent;
      }
      throw new Error(`no ancestor carries a ${key} style`);
    };

    it('offsets the bottom controls by the bottom inset', async () => {
      const screen = await renderScreen();
      const gallery = screen.getByTestId('open-gallery');

      expect(styleOfAncestorWith(gallery, 'bottom').bottom).toBe(48 + 24);
    });

    it('offsets the close button by the top inset', async () => {
      const screen = await renderScreen();
      const closeIcon = screen.getByTestId('icon-close');

      expect(styleOfAncestorWith(closeIcon, 'marginTop').marginTop).toBe(24 + 16);
    });
  });

  /**
   * A merchant till code resolves through an LNURL service, and that service failing
   * says nothing about the code. Reporting it as an invalid QR sent a shopper, and the
   * ticket they filed, after a parser bug that was not there.
   */
  it.each([
    {
      name: 'the lnurl service fails',
      invalidReason: 'LnurlServiceError',
      paymentType: 'lnurl',
      code: 'https://za.wigroup.co/bill/172366037',
    },
    {
      name: 'a Blink address cannot be checked',
      invalidReason: 'DestinationUnverifiable',
      paymentType: 'intraledger',
      code: 'alice@blink.sv',
    },
  ])('tells the user the code could not be processed when $name', async (scenario) => {
    mockResolveDestination.mockResolvedValue({
      valid: false,
      invalidReason: scenario.invalidReason,
      invalidPaymentDestination: { paymentType: scenario.paymentType },
    });

    await renderScreen();
    await fireScan(scenario.code);

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        'Code Not Available',
        expect.stringContaining('We could not process this code'),
        expect.anything(),
      ),
    );
    expect(alertSpy).not.toHaveBeenCalledWith(
      'Invalid QR Code',
      expect.anything(),
      expect.anything(),
    );
  });

  it.each<[string, (answer: PromiseWithResolvers<unknown>) => void]>([
    [
      'is invalid',
      (answer) =>
        answer.resolve({
          valid: false,
          invalidReason: InvalidDestinationReason.DestinationUnverifiable,
          invalidPaymentDestination: {},
        }),
    ],
    [
      'can be paid',
      (answer) =>
        answer.resolve({
          valid: true,
          destinationDirection: DestinationDirection.Send,
          validDestination: { paymentType: 'Lightning' },
          createPaymentDetail: jest.fn(),
        }),
    ],
    [
      'can be redeemed',
      (answer) =>
        answer.resolve({
          valid: true,
          destinationDirection: DestinationDirection.Receive,
          validDestination: { paymentType: 'Lnurl' },
        }),
    ],
    ['fails', (answer) => answer.reject(new Error('Lookup timed out'))],
  ])(
    'leaves the next screen alone when the answer comes after leaving and %s',
    async (_, settle) => {
      const answer = Promise.withResolvers<unknown>();
      mockResolveDestination.mockReturnValue(answer.promise);
      await renderScreen();
      await fireScan('maria@blink.sv');

      mockIsFocused.mockReturnValue(false);
      await act(async () => settle(answer));

      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(mockReset).not.toHaveBeenCalled();
    },
  );

  it('keeps scanning alive after the code could not be processed', async () => {
    mockResolveDestination.mockResolvedValue({
      valid: false,
      invalidReason: 'LnurlServiceError',
      invalidPaymentDestination: { paymentType: 'lnurl' },
    });

    await renderScreen();
    await fireScan('https://za.wigroup.co/bill/172366037');

    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    const [, , buttons] = alertSpy.mock.calls[0];
    await act(async () => {
      buttons?.[0].onPress?.();
    });

    await fireScan('https://za.wigroup.co/bill/172366038');

    expect(mockResolveDestination).toHaveBeenCalledTimes(2);
  });

  it('still reports an unknown non-url destination as an invalid QR', async () => {
    mockResolveDestination.mockResolvedValue({
      valid: false,
      invalidReason: 'UnknownDestination',
      invalidPaymentDestination: { paymentType: 'unknown' },
    });

    await renderScreen();
    await fireScan('not-a-destination');

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        'Invalid QR Code',
        expect.stringContaining('not a valid Bitcoin address'),
        expect.anything(),
      ),
    );
  });

  describe('picking a QR from the gallery', () => {
    const openGallery = async (screen: RenderResult) => {
      await act(async () => {
        await fireEvent.press(screen.getByTestId('open-gallery'));
      });
    };

    /**
     * The decoder holds the decoded bitmap and one integer per pixel on top of it, so an
     * unbounded photo is an out-of-memory crash rather than a slow read.
     */
    it('bounds the picked image before the decoder ever sees it', async () => {
      const screen = await renderScreen();
      await openGallery(screen);

      expect(mockLaunchImageLibrary).toHaveBeenCalledWith({
        mediaType: 'photo',
        maxWidth: 2048,
        maxHeight: 2048,
      });
    });

    it('resolves the QR found in the picked image', async () => {
      mockLaunchImageLibrary.mockResolvedValue({ assets: [{ uri: 'file:///photo.jpg' }] });
      mockDetect.mockResolvedValue({ values: ['lnbc1fromgallery'] });
      mockResolveDestination.mockResolvedValue({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: { paymentType: 'Lightning' },
        createPaymentDetail: jest.fn(),
      });

      const screen = await renderScreen();
      await openGallery(screen);

      expect(mockDetect).toHaveBeenCalledWith({ uri: 'file:///photo.jpg' });
      await waitFor(() => expect(mockResolveDestination).toHaveBeenCalled());
      const [destination] = mockResolveDestination.mock.calls[0];
      expect(destination).toEqual(
        expect.objectContaining({ rawInput: 'lnbc1fromgallery', inputSource: 'qr' }),
      );
    });

    it('tells the user when the picked image holds no QR', async () => {
      mockLaunchImageLibrary.mockResolvedValue({ assets: [{ uri: 'file:///photo.jpg' }] });
      mockDetect.mockResolvedValue({ values: [] });

      const screen = await renderScreen();
      await openGallery(screen);

      await waitFor(() => expect(alertSpy).toHaveBeenCalled());
      expect(mockResolveDestination).not.toHaveBeenCalled();
    });

    it('resolves nothing when the picker comes back empty', async () => {
      mockLaunchImageLibrary.mockResolvedValue({ assets: [] });

      const screen = await renderScreen();
      await openGallery(screen);

      expect(mockDetect).not.toHaveBeenCalled();
      expect(mockResolveDestination).not.toHaveBeenCalled();
    });

    /**
     * processInvoice drops whatever it is handed while a scan is in flight, so a picker
     * opened now would cost the user a trip through the gallery and end in silence.
     */
    it('stays shut while a scan is already in flight', async () => {
      mockResolveDestination.mockReturnValue(new Promise(() => {}));

      const screen = await renderScreen();
      await act(async () => {
        lastReadCode?.({ nativeEvent: { codeStringValue: 'lnbc1inflight' } });
      });

      await openGallery(screen);

      expect(mockLaunchImageLibrary).not.toHaveBeenCalled();
    });

    it('surfaces a picker failure instead of dying on it', async () => {
      mockLaunchImageLibrary.mockRejectedValue(new Error('picker exploded'));

      const screen = await renderScreen();
      await openGallery(screen);

      await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Unexpected error occurred'));
      expect(mockReportError).toHaveBeenCalledWith('scanning-qrcode', new Error('picker exploded'));
    });

    /**
     * A native module can reject with something that is not an Error, and narrowing the
     * catch on instanceof would drop those rejections with no alert and nothing reported.
     * What it rejected with belongs in error reporting, not in a dialog.
     */
    it('surfaces a picker rejection that is not an Error', async () => {
      mockLaunchImageLibrary.mockRejectedValue({ code: 'E_PICKER_UNAVAILABLE' });

      const screen = await renderScreen();
      await openGallery(screen);

      await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Unexpected error occurred'));
      expect(mockReportError).toHaveBeenCalledWith(
        'scanning-qrcode',
        new Error('{"code":"E_PICKER_UNAVAILABLE"}'),
      );
    });

    it('tells the user when the image library permission was refused', async () => {
      mockLaunchImageLibrary.mockResolvedValue({ errorCode: 'permission' });

      const screen = await renderScreen();
      await openGallery(screen);

      await waitFor(() => expect(mockToastShow).toHaveBeenCalled());
      expect(mockDetect).not.toHaveBeenCalled();
    });

    it('does not go quiet when the picker fails for any other reason', async () => {
      mockLaunchImageLibrary.mockResolvedValue({
        errorCode: 'others',
        errorMessage: 'Unsupported file type',
      });

      const screen = await renderScreen();
      await openGallery(screen);

      await waitFor(() => expect(alertSpy).toHaveBeenCalled());
      expect(mockReportError).toHaveBeenCalledWith(
        'scanning-qrcode',
        new Error('Image library failed: others Unsupported file type'),
      );
      expect(mockToastShow).not.toHaveBeenCalled();
      expect(mockDetect).not.toHaveBeenCalled();
    });
  });
});

describe('ScanningQRCodeScreen permissions, alerts and paste', () => {
  beforeEach(() =>
    resetScreenMocks({
      myWalletIds: ['wallet-1'],
      bitcoinNetwork: Network.Mainnet,
      lnurlDomains: ['blink.sv'],
    }),
  );

  describe('camera permission', () => {
    const renderWithoutCamera = async () => {
      const screen = await render(
        <ContextForScreen>
          <ScanningQRCodeScreen />
        </ContextForScreen>,
      );
      await act(async () => {});
      return screen;
    };

    it('checks the ios camera permission and skips the request when granted', async () => {
      await renderScreen();

      expect(check).toHaveBeenCalledWith('ios-camera');
      expect(request).not.toHaveBeenCalled();
    });

    it('checks the android camera permission on android', async () => {
      const originalOS = Platform.OS;
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      try {
        await renderScreen();
        expect(check).toHaveBeenCalledWith('android-camera');
      } finally {
        Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
      }
    });

    it('requests the permission when not yet granted and shows the camera once given', async () => {
      jest.mocked(check).mockResolvedValueOnce('denied');
      jest.mocked(request).mockResolvedValueOnce('granted');

      await renderScreen();

      expect(request).toHaveBeenCalledWith('ios-camera');
      expect(lastReadCode).not.toBeNull();
    });

    it('asks for the permission and opens settings when it is refused', async () => {
      jest.mocked(check).mockResolvedValueOnce('denied');
      jest.mocked(request).mockResolvedValueOnce('blocked');
      const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValueOnce(undefined);

      const screen = await renderWithoutCamera();

      expect(screen.getByText('We need permission to use your camera')).toBeTruthy();
      expect(lastReadCode).toBeNull();
      await fireEvent.press(screen.getByText('Open Settings'));
      await act(async () => {});
      expect(openSettings).toHaveBeenCalled();
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it('alerts when settings cannot be opened', async () => {
      jest.mocked(check).mockResolvedValueOnce('denied');
      jest.mocked(request).mockResolvedValueOnce('denied');
      jest.spyOn(Linking, 'openSettings').mockRejectedValueOnce(new Error('no settings'));

      const screen = await renderWithoutCamera();
      await fireEvent.press(screen.getByText('Open Settings'));

      await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Unable to open settings'));
    });

    it('says there is no camera when the permission is unavailable', async () => {
      jest.mocked(check).mockResolvedValueOnce('denied');
      jest.mocked(request).mockResolvedValueOnce('unavailable');

      const screen = await renderWithoutCamera();

      expect(screen.getByText('No camera found')).toBeTruthy();
      expect(screen.queryByText('Open Settings')).toBeNull();
      expect(lastReadCode).toBeNull();
    });
  });

  it('forgets scanned codes when the screen loses focus', async () => {
    mockResolveDestination.mockResolvedValue({
      valid: false,
      invalidReason: InvalidDestinationReason.UnknownDestination,
      invalidPaymentDestination: {},
    });

    const screen = await renderScreen();
    await fireScan('repeat-me');
    await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(1));
    await act(async () => {
      alertSpy.mock.calls[0][2]?.[0].onPress?.();
    });

    mockIsFocused.mockReturnValue(false);
    await screen.rerender(
      <ContextForScreen>
        <ScanningQRCodeScreen />
      </ContextForScreen>,
    );
    expect(screen.container.queryAll((node) => node.type === 'Camera')).toHaveLength(0);

    mockIsFocused.mockReturnValue(true);
    await screen.rerender(
      <ContextForScreen>
        <ScanningQRCodeScreen />
      </ContextForScreen>,
    );
    await fireScan('repeat-me');

    expect(mockResolveDestination).toHaveBeenCalledTimes(2);
  });

  it('ignores an empty scan', async () => {
    await renderScreen();
    await fireScan('');

    expect(mockResolveDestination).not.toHaveBeenCalled();
  });

  it('logs camera errors to the console', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    await renderScreen();

    lastCameraError?.({ nativeEvent: { errorMessage: 'camera broke' } });

    expect(consoleError).toHaveBeenCalledWith('camera broke');
    consoleError.mockRestore();
  });

  it('goes back when the close button is pressed', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByTestId('icon-close'));

    expect(mockGoBack).toHaveBeenCalled();
  });

  describe('invalid destinations', () => {
    const resolveInvalid = (invalidReason: string) =>
      mockResolveDestination.mockResolvedValue({
        valid: false,
        invalidReason,
        invalidPaymentDestination: {},
      });

    const pressAlertButton = async (index: number) => {
      const [, , buttons] = alertSpy.mock.calls[0];
      await act(async () => {
        buttons?.[index].onPress?.();
      });
    };

    it('explains an expired invoice and resumes scanning on OK', async () => {
      resolveInvalid('InvoiceExpired');

      await renderScreen();
      await fireScan('lnbc1expired');

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith(
          'Invalid QR Code',
          'We found:\n\nlnbc1expired\n\nThis invoice has expired',
          [{ text: 'OK', onPress: expect.any(Function) }],
        ),
      );
      await pressAlertButton(0);
      await fireScan('lnbc1next');
      expect(mockResolveDestination).toHaveBeenCalledTimes(2);
    });

    it('resumes scanning after OK on an unknown non-url destination', async () => {
      resolveInvalid('UnknownDestination');

      await renderScreen();
      await fireScan('plain text');
      await waitFor(() => expect(alertSpy).toHaveBeenCalled());
      await pressAlertButton(0);
      await fireScan('more text');

      expect(mockResolveDestination).toHaveBeenCalledTimes(2);
    });

    it('treats a non-http url as an invalid code rather than a link', async () => {
      resolveInvalid('UnknownDestination');

      await renderScreen();
      await fireScan('ftp://files.example.com');

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith(
          'Invalid QR Code',
          expect.stringContaining('ftp://files.example.com'),
          expect.anything(),
        ),
      );
    });

    it('offers to open an unknown http link and declines on No', async () => {
      resolveInvalid('UnknownDestination');
      const openURL = jest.spyOn(Linking, 'openURL');

      await renderScreen();
      await fireScan('https://example.com/page');

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith(
          'Open Link',
          'https://example.com/page\n\nAre you sure you want to open this link?',
          [
            { text: 'No', onPress: expect.any(Function) },
            { text: 'Yes', onPress: expect.any(Function) },
          ],
        ),
      );
      await pressAlertButton(0);
      expect(openURL).not.toHaveBeenCalled();

      await fireScan('https://example.com/other');
      expect(mockResolveDestination).toHaveBeenCalledTimes(2);
    });

    it('opens an unknown http link in the browser on Yes', async () => {
      resolveInvalid('UnknownDestination');
      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(undefined);

      await renderScreen();
      await fireScan('http://example.com');
      await waitFor(() => expect(alertSpy).toHaveBeenCalled());
      await pressAlertButton(1);

      expect(openURL).toHaveBeenCalledWith('http://example.com');
      expect(alertSpy).toHaveBeenCalledTimes(1);
    });

    it('alerts the error when the browser cannot open the link', async () => {
      resolveInvalid('UnknownDestination');
      jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('cannot open'));

      await renderScreen();
      await fireScan('https://broken.example.com');
      await waitFor(() => expect(alertSpy).toHaveBeenCalled());
      await pressAlertButton(1);

      await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error: cannot open'));
    });

    it('falls back to the invalid code alert for any other reason', async () => {
      resolveInvalid('SelfPayment');

      await renderScreen();
      await fireScan('lnbc1self');

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith(
          'Invalid QR Code',
          'We found:\n\nlnbc1self\n\nThis is not a valid Bitcoin address or Lightning invoice',
          [{ text: 'OK', onPress: expect.any(Function) }],
        ),
      );
      await pressAlertButton(0);
      await fireScan('lnbc1again');
      expect(mockResolveDestination).toHaveBeenCalledTimes(2);
    });
  });

  describe('pasting from the clipboard', () => {
    const pressPaste = async (screen: RenderResult) => {
      await act(async () => {
        await fireEvent.press(screen.getByTestId('icon-clipboard'));
      });
    };

    it('resolves the clipboard contents', async () => {
      jest.mocked(Clipboard.getString).mockResolvedValueOnce('lnbc1pasted');
      mockResolveDestination.mockResolvedValue({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: { paymentType: 'Lightning' },
      });

      const screen = await renderScreen();
      await pressPaste(screen);

      await waitFor(() =>
        expect(mockResolveDestination).toHaveBeenCalledWith(
          expect.objectContaining({ rawInput: 'lnbc1pasted' }),
          expect.anything(),
          'blink.sv',
          expect.any(Function),
        ),
      );
    });

    it('reads the clipboard text of a dev scenario instead of the device one', async () => {
      setDevScenario('send:clipboard:maria@blink.sv');
      mockResolveDestination.mockResolvedValue({
        valid: false,
        invalidReason: InvalidDestinationReason.DestinationUnverifiable,
        invalidPaymentDestination: {},
      });

      const screen = await renderScreen();
      await pressPaste(screen);
      await act(async () => setDevScenario(null));

      expect(mockResolveDestination.mock.calls[0][0].rawInput).toBe('maria@blink.sv');
      expect(Clipboard.getString).not.toHaveBeenCalled();
    });

    it('reports a clipboard failure', async () => {
      jest.mocked(Clipboard.getString).mockRejectedValueOnce(new Error('no clipboard'));

      const screen = await renderScreen();
      await pressPaste(screen);

      await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Unexpected error occurred'));
      expect(mockReportError).toHaveBeenCalledWith('scanning-qrcode', new Error('no clipboard'));
      expect(mockResolveDestination).not.toHaveBeenCalled();
    });
  });

  describe('gallery edge cases', () => {
    const openGallery = async (screen: RenderResult) => {
      await act(async () => {
        await fireEvent.press(screen.getByTestId('open-gallery'));
      });
    };

    it('shows the permission message through the toast', async () => {
      mockLaunchImageLibrary.mockResolvedValue({ errorCode: 'permission' });

      const screen = await renderScreen();
      await openGallery(screen);

      await waitFor(() => expect(mockToastShow).toHaveBeenCalled());
      const { message, LL } = mockToastShow.mock.calls[0][0];
      expect(message(LL)).toBe(
        "We don't have permissions to access the image library.  Please check app settings for your platform.",
      );
    });

    it('reports a picker failure with no message', async () => {
      mockLaunchImageLibrary.mockResolvedValue({ errorCode: 'camera_unavailable' });

      const screen = await renderScreen();
      await openGallery(screen);

      await waitFor(() =>
        expect(mockReportError).toHaveBeenCalledWith(
          'scanning-qrcode',
          new Error('Image library failed: camera_unavailable '),
        ),
      );
      expect(alertSpy).toHaveBeenCalledWith('Unexpected error occurred');
    });

    it('says no QR was found when the decoder returns nothing', async () => {
      mockLaunchImageLibrary.mockResolvedValue({ assets: [{ uri: 'file:///x.jpg' }] });
      mockDetect.mockResolvedValue(null);

      const screen = await renderScreen();
      await openGallery(screen);

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith('We could not find a QR code in the image'),
      );
    });

    it('does nothing when the picker returns no assets field', async () => {
      mockLaunchImageLibrary.mockResolvedValue({ didCancel: true });

      const screen = await renderScreen();
      await openGallery(screen);

      expect(mockDetect).not.toHaveBeenCalled();
      expect(alertSpy).not.toHaveBeenCalled();
    });
  });
});
