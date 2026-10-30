import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ApiKeySecretReveal } from '@app/screens/settings-screen/api/api-key-secret-reveal';
import { toastShow } from '@app/utils/toast';
import Clipboard from '@react-native-clipboard/clipboard';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton, Share } from 'react-native';

import { ContextForScreen } from '../../../../__tests__/screens/helper';

const API_KEY_SECRET = 'blink_S3CR3TS3CR3TS3CR3T';

type BeforeRemoveEvent = { preventDefault: jest.Mock };
type BeforeRemoveListener = (event: BeforeRemoveEvent) => void;

const beforeRemoveListeners: BeforeRemoveListener[] = [];
const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();
const mockAddListener = jest.fn((event: string, listener: BeforeRemoveListener) => {
  if (event === 'beforeRemove') beforeRemoveListeners.push(listener);
  return jest.fn();
});

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      goBack: mockGoBack,
      setOptions: mockSetOptions,
      addListener: mockAddListener,
    }),
  };
});

const mockRecordError = jest.fn();

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    __esModule: true,
    default: () => ({ recordError: mockRecordError, log: jest.fn() }),
  }),
);

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
  getString: jest.fn(() => Promise.resolve('')),
}));

const mockReleaseScreenSecurity = jest.fn(() => Promise.resolve());
let mockLeaseReady: Promise<void> = Promise.resolve();
jest.mock('@app/utils/screen-security', () => ({
  acquireScreenSecurity: () => ({
    ready: mockLeaseReady,
    release: mockReleaseScreenSecurity,
  }),
}));

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: Error) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

loadLocale('en');
const LL = i18nObject('en');

const emitBeforeRemove = (): BeforeRemoveEvent => {
  const event = { preventDefault: jest.fn() };
  for (const listener of beforeRemoveListeners) {
    listener(event);
  }
  return event;
};

const renderReveal = async () =>
  render(
    <ContextForScreen>
      <ApiKeySecretReveal secret={API_KEY_SECRET} name="CI bot" />
    </ContextForScreen>,
  );

const lastAlertButtons = (): AlertButton[] => {
  const alertMock = jest.mocked(Alert.alert);
  const call = alertMock.mock.calls[alertMock.mock.calls.length - 1];
  return call?.[2] ?? [];
};

describe('ApiKeySecretReveal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    beforeRemoveListeners.length = 0;
    mockLeaseReady = Promise.resolve();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('hides the header back button and disables the swipe-back gesture', async () => {
    await renderReveal();
    await screen.findByTestId('api-key-secret');

    expect(mockSetOptions).toHaveBeenCalledWith(
      expect.objectContaining({ headerBackVisible: false, gestureEnabled: false }),
    );
  });

  it('blocks hardware and system back navigation', async () => {
    await renderReveal();
    await screen.findByTestId('api-key-secret');

    expect(beforeRemoveListeners.length).toBeGreaterThan(0);
    const event = emitBeforeRemove();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('allows leaving via the Done button', async () => {
    await renderReveal();
    await screen.findByTestId('api-key-secret');

    await fireEvent.press(screen.getByTestId(LL.ApiScreen.done()));

    expect(mockGoBack).toHaveBeenCalled();
    const event = emitBeforeRemove();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
  it('copies the secret with the secret-copied message when the secret is pressed', async () => {
    await renderReveal();

    await fireEvent.press(screen.getByTestId('api-key-secret'));

    expect(Clipboard.setString).toHaveBeenCalledWith(API_KEY_SECRET);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        message: LL.ApiScreen.secretCopied(),
      }),
    );
  });

  it('clears the copied secret from the clipboard after 60 seconds', async () => {
    jest.useFakeTimers();
    try {
      jest.mocked(Clipboard.getString).mockResolvedValue(API_KEY_SECRET);
      await renderReveal();

      await fireEvent.press(screen.getByTestId('api-key-secret'));
      jest.mocked(Clipboard.setString).mockClear();

      await act(async () => {
        await jest.advanceTimersByTimeAsync(59_999);
      });
      expect(Clipboard.setString).not.toHaveBeenCalled();

      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(Clipboard.setString).toHaveBeenCalledWith('');
    } finally {
      jest.mocked(Clipboard.getString).mockImplementation(() => Promise.resolve(''));
      jest.useRealTimers();
    }
  });

  it('records and alerts the error when sharing fails', async () => {
    const error = new Error('share sheet unavailable');
    jest.spyOn(Share, 'share').mockRejectedValueOnce(error);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderReveal();

    await fireEvent.press(screen.getByTestId(LL.common.share()));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('share sheet unavailable'));
    expect(mockRecordError).toHaveBeenCalledWith(error);
  });

  it('ignores a share failure that is not an Error', async () => {
    const shareSpy = jest.spyOn(Share, 'share').mockRejectedValueOnce('dismissed');
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderReveal();

    await fireEvent.press(screen.getByTestId(LL.common.share()));

    await waitFor(() => expect(shareSpy).toHaveBeenCalledWith({ message: API_KEY_SECRET }));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  /** The reveal shows a one-time API secret: until the screen guard is actually
   *  on, none of the secret, its QR, or the Copy/Share actions may exist. */
  describe('screen security gate', () => {
    it('shows nothing sensitive while registration is pending, and the secret once it resolves', async () => {
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      await renderReveal();
      await act(async () => {});

      expect(screen.queryByTestId('api-key-secret')).toBeNull();
      expect(screen.queryByText(LL.common.share())).toBeNull();

      registration.resolve(undefined);
      await screen.findByTestId('api-key-secret');
      expect(screen.getByText(LL.common.share())).toBeTruthy();
    });

    /** The secret sits in the parent screen's state from the moment it is
     *  created, so the dismissal guard must hold even while the gated content
     *  is not mounted — otherwise a back swipe pops the screen and the
     *  server-once secret is gone without warning. */
    it('blocks dismissal while registration is still pending', async () => {
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      await renderReveal();
      await act(async () => {});

      expect(screen.queryByTestId('api-key-secret')).toBeNull();
      expect(mockSetOptions).toHaveBeenCalledWith(
        expect.objectContaining({ headerBackVisible: false, gestureEnabled: false }),
      );
      expect(beforeRemoveListeners.length).toBeGreaterThan(0);
      const event = emitBeforeRemove();
      expect(event.preventDefault).toHaveBeenCalled();
    });

    /** Header Back is hidden and every removal is blocked, so a registration that
     *  does not land would otherwise leave no way out while it is pending. */
    it('offers Back while registration is pending, and it asks before discarding', async () => {
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      await renderReveal();
      await act(async () => {});
      expect(screen.queryByTestId('api-key-secret')).toBeNull();

      await fireEvent.press(screen.getByTestId('screen-security-back'));

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        LL.ApiScreen.discardSecretTitle(),
        LL.ApiScreen.discardSecretBody(),
        expect.any(Array),
      );
      const discard = lastAlertButtons().find((button) => button.style === 'destructive');
      discard?.onPress?.();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('still blocks dismissal after registration fails', async () => {
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      await renderReveal();
      await act(async () => {});
      registration.reject(new Error('native failure'));
      await screen.findByTestId('screen-security-retry');

      const event = emitBeforeRemove();
      expect(event.preventDefault).toHaveBeenCalled();
    });

    it('keeps the secret unmounted after registration fails, and Back asks before discarding it', async () => {
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      await renderReveal();
      await act(async () => {});
      registration.reject(new Error('native failure'));

      await screen.findByTestId('screen-security-retry');
      expect(screen.queryByTestId('api-key-secret')).toBeNull();

      await fireEvent.press(screen.getByTestId('screen-security-back'));

      // No silent discard: the user confirms before the unrecoverable secret goes.
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        LL.ApiScreen.discardSecretTitle(),
        LL.ApiScreen.discardSecretBody(),
        expect.any(Array),
      );

      const discard = lastAlertButtons().find((button) => button.style === 'destructive');
      discard?.onPress?.();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      const event = emitBeforeRemove();
      expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it('does not leave when the discard confirmation is cancelled', async () => {
      const registration = deferred<void>();
      mockLeaseReady = registration.promise;

      await renderReveal();
      await act(async () => {});
      registration.reject(new Error('native failure'));
      await screen.findByTestId('screen-security-retry');

      await fireEvent.press(screen.getByTestId('screen-security-back'));
      const cancel = lastAlertButtons().find((button) => button.style === 'cancel');
      cancel?.onPress?.();

      expect(mockGoBack).not.toHaveBeenCalled();
      const event = emitBeforeRemove();
      expect(event.preventDefault).toHaveBeenCalled();
    });
  });
});
