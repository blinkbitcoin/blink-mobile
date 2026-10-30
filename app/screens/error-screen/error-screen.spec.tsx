import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { LAUNCH_ROUTE } from '@app/navigation/unlock-routes';
import theme from '@app/rne-theme/theme';
import { ErrorScreen } from '@app/screens/error-screen/error-screen';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Alert, Text } from 'react-native';
import ErrorBoundary from 'react-native-error-boundary';

const mockLog = jest.fn();
const mockRecordError = jest.fn();
const mockLogout = jest.fn();
const mockSetAppLocked = jest.fn();
const mockSetAppUnlocked = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: (...args: string[]) => mockLog(...args),
    recordError: (...args: Error[]) => mockRecordError(...args),
  })),
);

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { name: 'Blink' } } }),
}));

jest.mock('@app/hooks/use-logout', () => ({
  __esModule: true,
  default: () => ({ logout: mockLogout }),
}));

let mockIsIos = true;
jest.mock('@app/utils/helper', () => ({
  ...jest.requireActual('@app/utils/helper'),
  get isIos() {
    return mockIsIos;
  },
}));

jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({
    setAppLocked: mockSetAppLocked,
    setAppUnlocked: mockSetAppUnlocked,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      errors: {
        fatalError: () => 'fatal',
        showError: () => 'show',
        clearAppData: () => 'clear',
      },
      common: { error: () => 'error', tryAgain: () => 'try again' },
      support: {
        contactUs: () => 'contact',
        defaultSupportMessage: ({
          os,
          version,
          bankName,
        }: {
          os: string;
          version: string;
          bankName: string;
        }) => `support message ${os} ${version} ${bankName}`,
        defaultEmailSubject: ({ bankName }: { bankName: string }) => `subject ${bankName}`,
      },
    },
  }),
}));

const mockContactModal = jest.fn();
jest.mock('@app/components/contact-modal/contact-modal', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockContactModal(props);
    return null;
  },
  SupportChannels: {
    Faq: 'faq',
    StatusPage: 'statusPage',
    Email: 'email',
    Telegram: 'telegram',
    Mattermost: 'mattermost',
  },
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const renderErrorScreen = async (error: Error, resetError: () => void = jest.fn()) =>
  render(
    <ThemeProvider theme={theme}>
      <ErrorScreen error={error} resetError={resetError} />
    </ThemeProvider>,
  );

const lastContactModalProps = () =>
  mockContactModal.mock.calls[mockContactModal.mock.calls.length - 1][0];

describe('ErrorScreen crash reporting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLogout.mockResolvedValue({ isAppLockKept: false });
  });

  it('records the boundary error even when its message looks connectivity-shaped', async () => {
    const error = new Error('render timed out waiting for bridge');

    await renderErrorScreen(error);

    // alwaysRecord: an ErrorBoundary crash must never be downgraded to a breadcrumb.
    expect(mockRecordError).toHaveBeenCalledWith(error);
  });

  it('records plain defect errors', async () => {
    const error = new Error('undefined is not a function');

    await renderErrorScreen(error);

    expect(mockRecordError).toHaveBeenCalledWith(error);
  });
});

describe('ErrorScreen actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsIos = true;
  });

  it('renders the fatal error text and all four actions', async () => {
    await renderErrorScreen(new Error('boom'));

    expect(screen.getByText('fatal')).toBeTruthy();
    expect(screen.getByText('show')).toBeTruthy();
    expect(screen.getByText('contact')).toBeTruthy();
    expect(screen.getByText('try again')).toBeTruthy();
    expect(screen.getByText('clear')).toBeTruthy();
  });

  it('shows the stringified error in an alert', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    await renderErrorScreen(new Error('boom'));
    await fireEvent.press(screen.getByText('show'));

    expect(alertSpy).toHaveBeenCalledWith('error', 'Error: boom');
    alertSpy.mockRestore();
  });

  it('calls resetError on try again without logging out', async () => {
    const resetError = jest.fn();

    await renderErrorScreen(new Error('boom'), resetError);
    await fireEvent.press(screen.getByText('try again'));

    expect(resetError).toHaveBeenCalledTimes(1);
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('logs out before resetting when clearing app data', async () => {
    const order: string[] = [];
    mockLogout.mockImplementation(async () => {
      order.push('logout');
      return { isAppLockKept: false };
    });
    const resetError = jest.fn(() => order.push('reset'));

    await renderErrorScreen(new Error('boom'), resetError);
    await act(async () => {
      await fireEvent.press(screen.getByText('clear'));
    });

    expect(order).toEqual(['logout', 'reset']);
  });

  it('passes iOS support details and the five support channels to the contact modal', async () => {
    await renderErrorScreen(new Error('boom'));

    expect(lastContactModalProps()).toEqual({
      isVisible: false,
      toggleModal: expect.any(Function),
      messageBody: 'support message iOS 1.0.0 Blink',
      messageSubject: 'subject Blink',
      supportChannels: ['faq', 'statusPage', 'email', 'telegram', 'mattermost'],
    });
  });

  it('describes the OS as Android when not on iOS', async () => {
    mockIsIos = false;

    await renderErrorScreen(new Error('boom'));

    expect(lastContactModalProps().messageBody).toBe('support message Android 1.0.0 Blink');
  });

  it('opens the contact modal from contact us, and its toggle closes it again', async () => {
    await renderErrorScreen(new Error('boom'));

    await fireEvent.press(screen.getByText('contact'));
    expect(lastContactModalProps().isVisible).toBe(true);

    await act(() => {
      lastContactModalProps().toggleModal();
    });
    expect(lastContactModalProps().isVisible).toBe(false);
  });
});

describe('ErrorScreen app reset', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLogout.mockResolvedValue({ isAppLockKept: false });
  });

  const pressClearAppData = async (resetError: () => void) => {
    const { getByText } = await renderErrorScreen(new Error('boom'), resetError);

    await act(async () => {
      await fireEvent.press(getByText('clear'));
    });
  };

  /**
   * This boundary sits outside the navigator, so there is no route to reset to: raising
   * the flag is what carries a kept lock across the boundary reset, and without it the
   * user would drop back into the app with the lock it kept never answered.
   */
  it('raises the lock flag before clearing the boundary when the logout kept the lock', async () => {
    mockLogout.mockResolvedValue({ isAppLockKept: true });
    const resetError = jest.fn();

    await pressClearAppData(resetError);

    expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
    expect(resetError).toHaveBeenCalledTimes(1);
    const lockOrder = mockSetAppLocked.mock.invocationCallOrder[0];
    const resetOrder = resetError.mock.invocationCallOrder[0];
    expect(lockOrder).toBeLessThan(resetOrder);
  });

  /** The flag starts raised, so a crash before the first unlock would otherwise leave it
   *  up after the lock itself was erased, with no lock screen left that could lower it. */
  it('lowers the flag when the logout took the lock with it', async () => {
    mockLogout.mockResolvedValue({ isAppLockKept: false });
    const resetError = jest.fn();

    await pressClearAppData(resetError);

    expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
    expect(mockSetAppLocked).not.toHaveBeenCalled();
    expect(resetError).toHaveBeenCalledTimes(1);
  });

  it('raises the flag without lowering it when the lock was kept', async () => {
    mockLogout.mockResolvedValue({ isAppLockKept: true });

    await pressClearAppData(jest.fn());

    expect(mockSetAppUnlocked).not.toHaveBeenCalled();
  });
});

/**
 * The app mounts this boundary inside the navigation container and around the root stack,
 * so the reset hands nothing a route: it relies on the stack remounting at its own launch
 * route. A container that kept the crashed screen's state would put the user straight back
 * on it, past the gate.
 */
describe("ErrorScreen inside the app's navigation container", () => {
  const Stack = createNativeStackNavigator<RootStackParamList>();

  const GateScreen = () => {
    const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
    return <Text onPress={() => navigation.navigate('Primary')}>gate</Text>;
  };

  const CrashingScreen = () => {
    throw new Error('render crash');
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockLogout.mockResolvedValue({ isAppLockKept: true });
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('comes back at the gate once the app data is cleared, not on the screen that crashed', async () => {
    await render(
      <ThemeProvider theme={theme}>
        <NavigationContainer>
          <ErrorBoundary FallbackComponent={ErrorScreen}>
            <Stack.Navigator initialRouteName={LAUNCH_ROUTE} screenOptions={{ headerShown: false }}>
              <Stack.Screen name="authenticationCheck" component={GateScreen} />
              <Stack.Screen name="Primary" component={CrashingScreen} />
            </Stack.Navigator>
          </ErrorBoundary>
        </NavigationContainer>
      </ThemeProvider>,
    );

    await act(async () => {
      await fireEvent.press(screen.getByText('gate'));
    });
    expect(screen.getByText('fatal')).toBeTruthy();

    await act(async () => {
      await fireEvent.press(screen.getByText('clear'));
    });

    expect(screen.getByText('gate')).toBeTruthy();
    expect(screen.queryByText('fatal')).toBeNull();
    expect(mockSetAppLocked).toHaveBeenCalledTimes(1);
  });
});
