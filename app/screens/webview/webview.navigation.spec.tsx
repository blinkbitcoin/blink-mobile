import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import theme from '@app/rne-theme/theme';
import { WebViewScreen } from '@app/screens/webview/webview';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Alert } from 'react-native';

type TestRoute = {
  key: string;
  name: 'webView';
  params: RootStackParamList['webView'];
};

type HeaderOptions = {
  title?: string;
  headerLeft?: () => React.ReactElement;
  unstable_headerLeftItems?: () => { element: React.ReactElement }[];
};

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();
const mockWebViewGoBack = jest.fn();
const mockInjectJavaScript = jest.fn();
let mockAttachRef = true;
let mockKycUrl = 'https://kyc.blink.sv';
let mockFiatUrl = 'https://fiat.blink.sv';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    setOptions: mockSetOptions,
  }),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { kycUrl: mockKycUrl, fiatUrl: mockFiatUrl } },
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { error: () => 'Error', ok: () => 'OK', back: () => 'Back' },
      BlinkAddressScreen: { somethingWentWrong: () => 'Something went wrong' },
    },
  }),
}));

// A WebView whose ref can be left unattached, to reach the "not ready" guard
jest.mock('react-native-webview', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { View } = jest.requireActual('react-native');

  const MockWebView = ReactActual.forwardRef<unknown, React.ComponentProps<typeof View>>(
    (props, ref) => {
      ReactActual.useImperativeHandle(mockAttachRef ? ref : undefined, () => ({
        injectJavaScript: mockInjectJavaScript,
        goBack: mockWebViewGoBack,
      }));
      return <View {...props} testID="webview" />;
    },
  );
  MockWebView.displayName = 'WebView';
  return { WebView: MockWebView };
});

type WeblnRequests = {
  enable: () => Promise<void>;
  getInfo: () => Promise<unknown>;
  makeInvoice: (args: unknown) => Promise<unknown>;
  sendPayment: (paymentRequest: string) => Promise<unknown>;
  signMessage: (message: string) => Promise<unknown>;
  verifyMessage: (signature: string, message: string) => Promise<unknown>;
  keysend: (args: unknown) => Promise<unknown>;
};

const mockOnMessageHandler = jest.fn((_ref: unknown, _requests: WeblnRequests) => jest.fn());

jest.mock('react-native-webln', () => ({
  injectJs: jest.fn(() => 'webln-bridge-js'),
  onMessageHandler: (ref: unknown, requests: WeblnRequests) => mockOnMessageHandler(ref, requests),
}));

jest.mock('@app/utils/external', () => ({ openExternalUrl: jest.fn() }));

jest.mock('@app/utils/log-error', () => ({ logError: jest.fn() }));

const getLogError = () => jest.requireMock('@app/utils/log-error').logError as jest.Mock;

const buildRoute = (params: RootStackParamList['webView']): TestRoute => ({
  key: 'webView',
  name: 'webView',
  params,
});

const fiatRoute = buildRoute({ url: 'https://fiat.blink.sv/buy' });

const renderScreen = async (route: TestRoute) =>
  render(
    <ThemeProvider theme={theme}>
      <WebViewScreen route={route} />
    </ThemeProvider>,
  );

const optionsCalls = (): HeaderOptions[] =>
  mockSetOptions.mock.calls.map(([options]) => options as HeaderOptions);

const titlesSet = () =>
  optionsCalls()
    .filter((options) => 'title' in options)
    .map(({ title }) => title);

const latestHeaderLeft = (): HeaderOptions => {
  const withHeader = optionsCalls().filter((options) => options.headerLeft);
  return withHeader[withHeader.length - 1];
};

const pressBack = async () => {
  const { headerLeft } = latestHeaderLeft();
  const header = await render(<ThemeProvider theme={theme}>{headerLeft?.()}</ThemeProvider>);
  // The header's one touchable: the host view that takes the touch responder.
  const touchables = header.container.queryAll(
    (node) => typeof node.props.onResponderRelease === 'function',
  );
  expect(touchables).toHaveLength(1);
  await fireEvent.press(touchables[0]);
  await header.unmount();
};

// The bridge handler is built when a bridge-origin message arrives, so deliver one first.
const deliverBridgeMessage = (screen: Awaited<ReturnType<typeof renderScreen>>) => {
  screen.getByTestId('webview').props.onMessage({
    nativeEvent: { url: 'https://fiat.blink.sv/buy', data: '{}' },
  });
};

const latestWeblnRequests = (): WeblnRequests => {
  const { calls } = mockOnMessageHandler.mock;
  return calls[calls.length - 1][1];
};

describe('WebViewScreen navigation and header', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAttachRef = true;
    mockKycUrl = 'https://kyc.blink.sv';
    mockFiatUrl = 'https://fiat.blink.sv';
  });

  describe('title', () => {
    it('uses headerTitle and ignores the initial title', async () => {
      await renderScreen(
        buildRoute({
          url: 'https://fiat.blink.sv/buy',
          headerTitle: 'Buy',
          initialTitle: 'Initial',
        }),
      );

      expect(titlesSet()).toEqual(['Buy']);
    });

    it('falls back to the initial title', async () => {
      await renderScreen(buildRoute({ url: 'https://fiat.blink.sv/buy', initialTitle: 'Initial' }));

      expect(titlesSet()).toEqual(['Initial']);
    });

    it('sets no title when neither is given', async () => {
      await renderScreen(fiatRoute);

      expect(titlesSet()).toEqual([]);
    });

    it('follows the page title when there is no headerTitle', async () => {
      const { getByTestId } = await renderScreen(fiatRoute);

      await act(() => {
        getByTestId('webview').props.onNavigationStateChange({
          canGoBack: false,
          title: 'Checkout',
        });
      });
      await act(() => {
        getByTestId('webview').props.onNavigationStateChange({
          canGoBack: false,
          title: '',
        });
      });

      expect(titlesSet()).toEqual(['Checkout']);
    });

    it('keeps headerTitle when the page reports its own title', async () => {
      const { getByTestId } = await renderScreen(
        buildRoute({ url: 'https://fiat.blink.sv/buy', headerTitle: 'Buy' }),
      );

      await act(() => {
        getByTestId('webview').props.onNavigationStateChange({
          canGoBack: false,
          title: 'Checkout',
        });
      });

      expect(titlesSet()).toEqual(['Buy']);
    });
  });

  describe('back button', () => {
    it('installs a glass-free header-left item', async () => {
      await renderScreen(fiatRoute);

      const options = latestHeaderLeft();
      expect(options.headerLeft).toEqual(expect.any(Function));
      expect(options.unstable_headerLeftItems?.()).toEqual([
        expect.objectContaining({ type: 'custom', hidesSharedBackground: true }),
      ]);
    });

    it('leaves the screen when the page has no history', async () => {
      await renderScreen(fiatRoute);

      await pressBack();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockWebViewGoBack).not.toHaveBeenCalled();
    });

    it('goes back inside the page once it reports history', async () => {
      const { getByTestId } = await renderScreen(fiatRoute);

      await act(() => {
        getByTestId('webview').props.onNavigationStateChange({ canGoBack: true });
      });
      await pressBack();

      expect(mockWebViewGoBack).toHaveBeenCalledTimes(1);
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('leaves the screen when the page has history but the WebView ref is unset', async () => {
      mockAttachRef = false;
      const { getByTestId } = await renderScreen(fiatRoute);

      await act(() => {
        getByTestId('webview').props.onNavigationStateChange({ canGoBack: true });
      });
      await pressBack();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockWebViewGoBack).not.toHaveBeenCalled();
    });
  });

  describe('refused entry', () => {
    it('goes back when the user dismisses the error alert', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      await renderScreen(buildRoute({ url: 'https://evil.example/' }));

      expect(alertSpy).toHaveBeenCalledWith('Error', 'Something went wrong', [
        { text: 'OK', onPress: expect.any(Function) },
      ]);
      alertSpy.mock.calls[0][2]?.[0]?.onPress?.();

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('reports an empty allowlist as none when the instance urls are unparseable', async () => {
      jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      mockKycUrl = 'not a url';
      mockFiatUrl = '';

      await renderScreen(fiatRoute);

      expect(getLogError()).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'refused entry URL (https://fiat.blink.sv), allowed: none',
          dedupKey: 'webview-entry-refused',
        }),
      );
    });
  });

  describe('page load', () => {
    it('alerts and injects nothing when the WebView is not ready', async () => {
      mockAttachRef = false;
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId } = await renderScreen(fiatRoute);

      getByTestId('webview').props.onLoadProgress({
        nativeEvent: { progress: 0.9, url: 'https://fiat.blink.sv/buy' },
      });

      expect(alertSpy).toHaveBeenCalledWith('Error', 'Something went wrong');
      expect(mockInjectJavaScript).not.toHaveBeenCalled();
    });

    it('injects the theme mode into the page', async () => {
      const { getByTestId } = await renderScreen(fiatRoute);

      getByTestId('webview').props.onLoadProgress({
        nativeEvent: { progress: 0.9, url: 'https://fiat.blink.sv/buy' },
      });

      expect(mockInjectJavaScript).toHaveBeenCalledWith(
        expect.stringContaining(`document.body.setAttribute("data-theme", "light")`),
      );
    });

    it('labels an unparseable page url when the bridge is withheld', async () => {
      const { getByTestId } = await renderScreen(fiatRoute);

      getByTestId('webview').props.onLoadProgress({
        nativeEvent: { progress: 0.9, url: 'about:blank' },
      });

      expect(getLogError()).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'WebLN bridge withheld: unparseable is not a bridge origin',
          dedupKey: 'webview-webln-bridge-withheld',
        }),
      );
    });
  });

  describe('WebLN provider', () => {
    it('hands the bridge the WebView ref', async () => {
      deliverBridgeMessage(await renderScreen(fiatRoute));

      const [ref] = mockOnMessageHandler.mock.calls[0];
      expect(ref).toEqual({
        current: expect.objectContaining({ goBack: mockWebViewGoBack }),
      });
    });

    it('opens the send flow for sendPayment and returns a placeholder preimage', async () => {
      deliverBridgeMessage(await renderScreen(fiatRoute));

      const result = await latestWeblnRequests().sendPayment('lnbc1invoice');

      expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinDestination', {
        payment: 'lnbc1invoice',
      });
      expect(result).toEqual({ preimage: 'preimage' });
    });

    it('answers the remaining WebLN calls with placeholder values', async () => {
      deliverBridgeMessage(await renderScreen(fiatRoute));
      const requests = latestWeblnRequests();

      // Stubs: none of these talk to the wallet yet
      await expect(requests.enable()).resolves.toBeUndefined();
      await expect(requests.getInfo()).resolves.toEqual({
        node: { alias: 'alias', color: 'color', pubkey: 'pubkey' },
      });
      await expect(requests.makeInvoice({ amount: 1 })).resolves.toEqual({
        paymentRequest: 'paymentRequest',
      });
      await expect(requests.signMessage('hello')).resolves.toEqual({
        signature: 'signature',
        message: 'message',
      });
      await expect(requests.verifyMessage('sig', 'hello')).resolves.toBeUndefined();
      await expect(requests.keysend({ destination: 'node' })).resolves.toEqual({
        preimage: 'preimage',
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });
});
