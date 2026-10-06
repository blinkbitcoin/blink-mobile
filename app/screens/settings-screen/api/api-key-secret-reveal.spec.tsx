import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ApiKeySecretReveal } from '@app/screens/settings-screen/api/api-key-secret-reveal';
import { toastShow } from '@app/utils/toast';
import Clipboard from '@react-native-clipboard/clipboard';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';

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

jest.mock('@app/utils/screen-security', () => ({
  enableScreenSecurity: jest.fn(() => Promise.resolve()),
  disableScreenSecurity: jest.fn(() => Promise.resolve()),
}));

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

describe('ApiKeySecretReveal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    beforeRemoveListeners.length = 0;
  });

  it('hides the header back button and disables the swipe-back gesture', async () => {
    await renderReveal();

    expect(mockSetOptions).toHaveBeenCalledWith(
      expect.objectContaining({ headerBackVisible: false, gestureEnabled: false }),
    );
  });

  it('blocks hardware and system back navigation', async () => {
    await renderReveal();

    expect(beforeRemoveListeners.length).toBeGreaterThan(0);
    const event = emitBeforeRemove();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('allows leaving via the Done button', async () => {
    await renderReveal();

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
});
