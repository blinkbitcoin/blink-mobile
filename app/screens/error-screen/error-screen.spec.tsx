import theme from '@app/rne-theme/theme';
import { ErrorScreen } from '@app/screens/error-screen/error-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Alert } from 'react-native';

const mockLog = jest.fn();
const mockRecordError = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: (...args: string[]) => mockLog(...args),
    recordError: (...args: Error[]) => mockRecordError(...args),
  })),
);

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { name: 'Blink' } } }),
}));

const mockLogout = jest.fn();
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
