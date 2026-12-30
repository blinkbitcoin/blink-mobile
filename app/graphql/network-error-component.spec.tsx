import { ServerError } from '@apollo/client/errors';
import { NetworkErrorCode } from '@app/graphql/error-code';
import { NetworkErrorComponent } from '@app/graphql/network-error-component';
import { useNetworkError } from '@app/graphql/network-error-context';
import { useAppConfig } from '@app/hooks';
import useLogout from '@app/hooks/use-logout';
import { useReturnToGate } from '@app/hooks/use-return-to-gate';
import { useI18nContext } from '@app/i18n/i18n-react';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { toastShow } from '@app/utils/toast';
import { it } from '@jest/globals';
import { useNavigation } from '@react-navigation/native';
import { act, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { networkFailure, serverError } from '../../__tests__/helpers/apollo-errors';

jest.mock('@app/graphql/network-error-context');
jest.mock('@app/i18n/i18n-react');
jest.mock('@app/hooks/use-logout');
/** A factory, not an automock: building one would load the hook's module, and the lock
 *  context it imports pulls in native boot code. */
jest.mock('@app/hooks/use-return-to-gate', () => ({ useReturnToGate: jest.fn() }));
/** The profile switch and the shared logout route run for real here. The switch asks
 *  whether the lock is up, reading it from the lock's own ref rather than a mirror; these
 *  tests run with it down, where a switch opens the home screen as it always did. The
 *  route lowers the flag when a logout took the lock with it. */
jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({
    readIsAppLocked: () => false,
    setAppUnlocked: mockSetAppUnlocked,
  }),
}));
jest.mock('@app/hooks');
jest.mock('@app/utils/toast');
jest.mock('@react-navigation/native');
jest.mock('@app/utils/storage/secureStorage');

let mockIsSelfCustodialActive = false;

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({
    isSelfCustodial: mockIsSelfCustodialActive,
    activeWalletId: 'current-custodial-id',
  }),
}));

const mockClearNetworkError = jest.fn();
const mockToastShow = toastShow as jest.Mock;
const mockLogout = jest.fn();
const mockSaveToken = jest.fn();
const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
const mockReset = jest.fn();
/** Where a session the backend no longer accepts leaves for: the gate, lock raised. What
 *  that does is its own spec. */
const mockReturnToGate = jest.fn();
const mockSetAppUnlocked = jest.fn();

const mockNavigation = {
  navigate: mockNavigate,
  popTo: mockPopTo,
  reset: mockReset,
};

const storeProfiles = (profiles: unknown[]) => {
  (KeyStoreWrapper.readSessionProfiles as jest.Mock).mockResolvedValue({
    status: 'found',
    profiles,
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockIsSelfCustodialActive = false;
  (useNetworkError as jest.Mock).mockReturnValue({
    networkError: null,
    clearNetworkError: mockClearNetworkError,
  });
  (useI18nContext as jest.Mock).mockReturnValue({
    LL: {
      common: { reauth: () => 'Please re-authenticate', ok: () => 'OK' },
      ProfileScreen: { switchAccount: () => 'Switched account' },
      errors: {
        network: {
          server: () => 'Server error',
          request: () => 'Request failed',
          connection: () => 'No connection',
          statusCode: ({ statusCode }: { statusCode: number }) => `Status code: ${statusCode}`,
          errorCode: ({ errorCode }: { errorCode: string }) => `Error code: ${errorCode}`,
        },
      },
    },
  });
  (useLogout as jest.Mock).mockReturnValue({ logout: mockLogout });
  /** Kept unless a test says otherwise: a device that stores something the lock guards. */
  mockLogout.mockResolvedValue({ isAppLockKept: true });
  (useReturnToGate as jest.Mock).mockReturnValue(mockReturnToGate);
  (useAppConfig as jest.Mock).mockReturnValue({
    appConfig: { token: 'current-token' },
    saveToken: mockSaveToken,
  });
  (useNavigation as jest.Mock).mockReturnValue(mockNavigation);
  storeProfiles([]);

  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
    buttons?.[0]?.onPress?.();
  });
});

describe('NetworkErrorComponent', () => {
  it('does nothing when there is no network error', async () => {
    await render(<NetworkErrorComponent />);
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(mockClearNetworkError).not.toHaveBeenCalled();
  });

  it('shows toast for server errors (500+)', async () => {
    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(500),
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(
      () => {
        expect(mockToastShow).toHaveBeenCalledWith({
          message: expect.any(Function),
          LL: expect.any(Object),
        });
        expect(mockClearNetworkError).toHaveBeenCalled();
      },
      { timeout: 1000, interval: 50 },
    );
  });

  it('shows toast for generic client errors (400-499) without specific code', async () => {
    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(403),
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(
      () => {
        expect(mockToastShow).toHaveBeenCalledWith({
          message: expect.any(Function),
          LL: expect.any(Object),
        });
        expect(mockClearNetworkError).toHaveBeenCalled();
      },
      { timeout: 1000 },
    );
  });

  it('builds the client error toast from translations, skipping a missing error code', async () => {
    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(403),
      clearNetworkError: mockClearNetworkError,
    });

    await rerender(<NetworkErrorComponent />);

    await waitFor(() => expect(mockToastShow).toHaveBeenCalled());
    const { message, LL } = mockToastShow.mock.calls[0][0];
    expect(message(LL)).toBe('Status code: 403\nRequest failed');
  });

  it('names the server error code in the client error toast', async () => {
    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(429, { errors: [{ code: 'TOO_MANY_REQUEST' }] }),
      clearNetworkError: mockClearNetworkError,
    });

    await rerender(<NetworkErrorComponent />);

    await waitFor(() => expect(mockToastShow).toHaveBeenCalled());
    const { message, LL } = mockToastShow.mock.calls[0][0];
    expect(message(LL)).toBe('Status code: 429\nError code: TOO_MANY_REQUEST\nRequest failed');
  });

  it('handles InvalidAuthentication with multiple profiles - switches account', async () => {
    storeProfiles([
      { token: 'current-token', username: 'user1' },
      { token: 'other-token', username: 'user2' },
    ]);

    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(401, {
        errors: [{ code: NetworkErrorCode.InvalidAuthentication }],
      }),
      token: 'current-token',
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalledWith({
        stateToDefault: false,
        token: 'current-token',
        isValidToken: false,
      });
      expect(mockSaveToken).toHaveBeenCalledWith('other-token');
      expect(mockToastShow).toHaveBeenCalledWith({
        type: 'success',
        message: 'Switched account',
        LL: expect.any(Object),
      });
      expect(mockPopTo).toHaveBeenCalledWith('Primary');
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockClearNetworkError).toHaveBeenCalled();
    });
  });

  it('handles InvalidAuthentication with one profile - shows alert and returns to the gate', async () => {
    storeProfiles([{ token: 'current-token', username: 'user1' }]);

    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(401),
      token: 'current-token',
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalled();
      // Readable store, genuinely the last profile: the list goes with it.
      expect(mockLogout).toHaveBeenCalledWith({ preserveStoredCredentials: false });
      /** To the gate, never straight to the landing screen: the logout keeps the
       *  lock while the device still stores something it guards, and a 401 can
       *  land while the lock screen is the one on show. */
      expect(mockReturnToGate).toHaveBeenCalledTimes(1);
      expect(mockReset).not.toHaveBeenCalled();
      expect(mockClearNetworkError).toHaveBeenCalled();
    });
  });

  /** The gate would lower the flag again on a device with no lock, but nothing here
   *  should lean on that: a logout that took the lock with it lands on the landing screen
   *  with the flag down, the same way out every full logout takes. */
  it('lands on the landing screen with the lock flag down when the logout took the lock', async () => {
    storeProfiles([{ token: 'current-token', username: 'user1' }]);
    mockLogout.mockResolvedValue({ isAppLockKept: false });

    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(401),
      token: 'current-token',
      clearNetworkError: mockClearNetworkError,
    });

    await rerender(<NetworkErrorComponent />);

    await waitFor(() => {
      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(mockReset).toHaveBeenCalledWith({
        index: 0,
        routes: [{ name: 'getStarted' }],
      });
    });
    expect(mockReturnToGate).not.toHaveBeenCalled();
  });

  it('handles InvalidAuthentication with no current token - logs out and navigates', async () => {
    (useAppConfig as jest.Mock).mockReturnValue({
      appConfig: { token: null },
      saveToken: mockSaveToken,
    });

    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(401),
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(
      () => {
        // A 401 with no active token can be a stale one arriving mid-switch,
        // so what is stored stays put.
        expect(mockLogout).toHaveBeenCalledWith({ preserveStoredCredentials: true });
        expect(mockReturnToGate).toHaveBeenCalledTimes(1);
        expect(mockReset).not.toHaveBeenCalled();
        expect(mockClearNetworkError).toHaveBeenCalled();
      },
      { timeout: 1000 },
    );
  });

  describe('while a self-custodial wallet is the one in use', () => {
    /** A dead custodial session is not this user's problem right now: they are in a
     *  wallet the backend does not sign in. Ending their session, or sending them back to
     *  the gate over it, would take them out of a wallet nothing was wrong with. */
    beforeEach(() => {
      mockIsSelfCustodialActive = true;
    });

    it('leaves a stale 401 with no active token alone', async () => {
      (useAppConfig as jest.Mock).mockReturnValue({
        appConfig: { token: null },
        saveToken: mockSaveToken,
      });
      const { rerender } = await render(<NetworkErrorComponent />);

      (useNetworkError as jest.Mock).mockReturnValue({
        networkError: serverError(401),
        clearNetworkError: mockClearNetworkError,
      });
      await rerender(<NetworkErrorComponent />);

      await waitFor(() => {
        expect(mockClearNetworkError).toHaveBeenCalled();
      });
      expect(mockLogout).not.toHaveBeenCalled();
      expect(mockReturnToGate).not.toHaveBeenCalled();
    });

    it('signs the dead custodial session out quietly, without leaving the wallet', async () => {
      storeProfiles([{ token: 'current-token', username: 'user1' }]);
      const { rerender } = await render(<NetworkErrorComponent />);

      (useNetworkError as jest.Mock).mockReturnValue({
        networkError: serverError(401),
        token: 'current-token',
        clearNetworkError: mockClearNetworkError,
      });
      await rerender(<NetworkErrorComponent />);

      await waitFor(() => {
        expect(mockClearNetworkError).toHaveBeenCalled();
      });
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(mockReturnToGate).not.toHaveBeenCalled();
    });
  });

  it('handles network connectivity error', async () => {
    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: networkFailure(),
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(
      () => {
        expect(mockToastShow).toHaveBeenCalledWith({
          message: expect.any(Function),
          LL: expect.any(Object),
        });
        expect(mockClearNetworkError).toHaveBeenCalled();
      },
      { timeout: 1000 },
    );
  });

  it('ignores InvalidAuthentication when networkErrorToken differs from current token', async () => {
    // The component logs the ignored stale-token 401 via console.debug;
    // capture it so the expected log doesn't pollute CI logs (and assert it
    // actually happened).
    const consoleDebugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});
    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(401, {
        errors: [{ code: NetworkErrorCode.InvalidAuthentication }],
      }),
      token: 'stale-token',
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(() => {
      expect(mockLogout).not.toHaveBeenCalled();
      expect(mockClearNetworkError).toHaveBeenCalled();
    });
    expect(consoleDebugSpy).toHaveBeenCalledWith(
      'Ignoring 401 for non-active token',
      expect.objectContaining({ networkErrorToken: 'stale-token' }),
    );
    consoleDebugSpy.mockRestore();
  });

  it('falls back to logout on error during token expiry handling', async () => {
    // The component logs the simulated failure via console.error; capture it so
    // the expected error doesn't pollute CI logs (and assert it happened).
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockLogout.mockRejectedValueOnce(new Error('Storage error'));

    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(401),
      token: 'current-token',
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(() => {
      // The teardown threw, so the saved list is kept rather than erased blind.
      expect(mockLogout).toHaveBeenCalledWith({ preserveStoredCredentials: true });
      expect(mockReturnToGate).toHaveBeenCalledTimes(1);
      expect(mockReset).not.toHaveBeenCalled();
      expect(mockClearNetworkError).toHaveBeenCalled();
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'Error handling token expiry:',
      expect.objectContaining({ message: 'Storage error' }),
    );
    consoleErrorSpy.mockRestore();
  });

  // The untokened logout erases every saved session. Reaching it because the
  // store could not be read would delete the profiles the read never saw.
  it('never runs the session-erasing logout when the profile store is unreadable', async () => {
    (KeyStoreWrapper.readSessionProfiles as jest.Mock).mockResolvedValue({
      status: 'failed',
      err: new Error('keystore locked'),
    });

    const { rerender } = await render(<NetworkErrorComponent />);

    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: serverError(401),
      token: 'current-token',
      clearNetworkError: mockClearNetworkError,
    });

    rerender(<NetworkErrorComponent />);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalled();
      expect(mockReturnToGate).toHaveBeenCalledTimes(1);
    });
    expect(mockReset).not.toHaveBeenCalled();
    expect(mockLogout).toHaveBeenCalledWith({ preserveStoredCredentials: true });
    // The dead session's own token was still deactivated.
    expect(mockLogout).toHaveBeenCalledWith({
      stateToDefault: false,
      token: 'current-token',
      isValidToken: false,
    });
  });

  describe('on a self-custodial account', () => {
    beforeEach(() => {
      mockIsSelfCustodialActive = true;
    });

    afterEach(() => {
      mockIsSelfCustodialActive = false;
    });

    it.each([
      ['a server error', serverError(500)],
      ['a generic client error', serverError(404)],
      ['a lost connection', new Error('Network request failed')],
    ])('raises no toast for %s', async (_label, networkError) => {
      const { rerender } = await render(<NetworkErrorComponent />);
      (useNetworkError as jest.Mock).mockReturnValue({
        networkError,
        clearNetworkError: mockClearNetworkError,
      });

      await rerender(<NetworkErrorComponent />);

      // Anchored on the clear, so a component that never saw the error at all would
      // fail here rather than pass by doing nothing.
      await waitFor(() => expect(mockClearNetworkError).toHaveBeenCalled());
      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it('still handles an expired session rather than swallowing it', async () => {
      // Only the generic transport toasts are suppressed; authentication is not a
      // background nuisance, and the mixed-account user's custodial session depends on
      // it being acted on.
      (useAppConfig as jest.Mock).mockReturnValue({
        appConfig: { token: 'current-token' },
        saveToken: mockSaveToken,
      });
      storeProfiles([]);
      const { rerender } = await render(<NetworkErrorComponent />);
      (useNetworkError as jest.Mock).mockReturnValue({
        networkError: serverError(401),
        clearNetworkError: mockClearNetworkError,
        token: 'current-token',
      });

      await rerender(<NetworkErrorComponent />);

      await waitFor(() => expect(mockClearNetworkError).toHaveBeenCalled());
      expect(mockToastShow).not.toHaveBeenCalled();
    });
  });
});

const translations = {
  errors: {
    network: {
      server: () => 'Server error',
      request: () => 'Request failed',
      connection: () => 'No connection',
      statusCode: ({ statusCode }: { statusCode: number }) => `Status code: ${statusCode}`,
      errorCode: ({ errorCode }: { errorCode: string }) => `Error code: ${errorCode}`,
    },
  },
};

/** The text the component's toast would show, rendered with the spec's translations. */
const lastToastMessage = (): string => {
  const { message } = mockToastShow.mock.calls[mockToastShow.mock.calls.length - 1][0];
  return typeof message === 'function' ? message(translations) : message;
};

/** A non-2xx response with an arbitrary raw body, as HttpLink raises it. */
const serverErrorWithBody = (statusCode: number, bodyText: string): ServerError =>
  new ServerError(`Response not successful: Received status code ${statusCode}`, {
    response: new Response(bodyText, { status: statusCode }),
    bodyText,
  });

/** Renders the component, then hands it the error as the context would. */
const raise = async (networkError: unknown, token?: string) => {
  const view = await render(<NetworkErrorComponent />);
  (useNetworkError as jest.Mock).mockReturnValue({
    networkError,
    token,
    clearNetworkError: mockClearNetworkError,
  });
  await view.rerender(<NetworkErrorComponent />);
  return view;
};

const raiseAgain = async (
  view: Awaited<ReturnType<typeof render>>,
  networkError: unknown,
  token?: string,
) => {
  (useNetworkError as jest.Mock).mockReturnValue({
    networkError,
    token,
    clearNetworkError: mockClearNetworkError,
  });
  await view.rerender(<NetworkErrorComponent />);
};

describe('NetworkErrorComponent toast messages', () => {
  it('tells the user the server failed on a 5xx', async () => {
    await raise(serverError(503));
    expect(lastToastMessage()).toBe('Server error');
    expect(mockClearNetworkError).toHaveBeenCalledTimes(1);
  });

  it('tells the user the connection failed on a network failure', async () => {
    await raise(networkFailure());
    expect(lastToastMessage()).toBe('No connection');
    expect(mockClearNetworkError).toHaveBeenCalledTimes(1);
  });

  it("shows the status and the backend's error code on a 4xx", async () => {
    await raise(serverError(400, { errors: [{ code: 'INVALID_INPUT' }] }));
    expect(lastToastMessage()).toBe('Status code: 400\nError code: INVALID_INPUT\nRequest failed');
    expect(mockClearNetworkError).toHaveBeenCalledTimes(1);
  });

  it('leaves the error code out on a 4xx whose body names none', async () => {
    await raise(serverError(403));
    expect(lastToastMessage()).toBe('Status code: 403\nRequest failed');
  });

  it('toasts a 401 whose body names another code instead of handling token expiry', async () => {
    await raise(serverError(401, { errors: [{ code: 'SOMETHING_ELSE' }] }), 'current-token');
    expect(lastToastMessage()).toBe('Status code: 401\nError code: SOMETHING_ELSE\nRequest failed');
    expect(mockLogout).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
  });
});

describe('NetworkErrorComponent reading the error body', () => {
  it.each([
    ['a body that is not JSON', '<html>'],
    ['a JSON null body', 'null'],
    ['a JSON body that is not an object', '42'],
    ['errors that are not an array', JSON.stringify({ errors: 'nope' })],
    ['an empty errors array', JSON.stringify({ errors: [] })],
    ['a code that is not a string', JSON.stringify({ errors: [{ code: 7 }] })],
    ['a null first error', JSON.stringify({ errors: [null] })],
  ])('finds no error code in %s', async (_description, body) => {
    await raise(serverErrorWithBody(422, body));
    expect(lastToastMessage()).toBe('Status code: 422\nRequest failed');
  });

  it.each([
    ['a body that is not JSON', '<html>'],
    ['a code that is not a string', JSON.stringify({ errors: [{ code: 7 }] })],
  ])('treats a 401 with %s as an invalid session', async (_description, body) => {
    storeProfiles([{ token: 'current-token', username: 'user1' }]);
    await raise(serverErrorWithBody(401, body), 'current-token');

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Please re-authenticate', '', expect.any(Array));
    });
    expect(mockToastShow).not.toHaveBeenCalled();
  });
});

describe('NetworkErrorComponent ignoring errors it does not handle', () => {
  it('leaves a server error below 400 alone and does not clear it', async () => {
    // Looks off: the error is never cleared, so it lingers in the context.
    await raise(serverError(302));
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(mockClearNetworkError).not.toHaveBeenCalled();
  });

  it('leaves a non-server error with another message alone', async () => {
    await raise(new Error('Something unrelated'));
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(mockClearNetworkError).not.toHaveBeenCalled();
  });

  it('leaves an error-like value without a message alone', async () => {
    await raise({ name: 'Odd' });
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(mockClearNetworkError).not.toHaveBeenCalled();
  });
});

describe('NetworkErrorComponent with a self-custodial wallet active', () => {
  beforeEach(() => {
    mockIsSelfCustodialActive = true;
  });

  it('does not log out on a 401 when there is no custodial token', async () => {
    (useAppConfig as jest.Mock).mockReturnValue({
      appConfig: { token: '' },
      saveToken: mockSaveToken,
    });

    await raise(serverError(401));

    await waitFor(() => expect(mockClearNetworkError).toHaveBeenCalled());
    await act(async () => {});
    expect(mockLogout).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('deactivates the dead session but neither logs out nor alerts when no profile is left', async () => {
    storeProfiles([{ token: 'current-token', username: 'user1' }]);

    await raise(serverError(401), 'current-token');

    await waitFor(() =>
      expect(mockLogout).toHaveBeenCalledWith({
        stateToDefault: false,
        token: 'current-token',
        isValidToken: false,
      }),
    );
    await act(async () => {});
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();
  });
});

describe('NetworkErrorComponent handling repeated 401s', () => {
  it('skips a second 401 while the first is still being handled', async () => {
    const consoleDebugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});
    (useAppConfig as jest.Mock).mockReturnValue({
      appConfig: { token: null },
      saveToken: mockSaveToken,
    });
    let finishLogout: () => void = () => {};
    mockLogout.mockImplementationOnce(
      () =>
        new Promise<{ isAppLockKept: boolean }>((resolve) => {
          finishLogout = () => resolve({ isAppLockKept: true });
        }),
    );

    const view = await raise(serverError(401));
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));

    await raiseAgain(view, serverError(401));

    expect(consoleDebugSpy).toHaveBeenCalledWith('Already handling token expiry, skipping');
    expect(mockLogout).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishLogout();
    });
    // The lock was kept, so the way out is the gate.
    expect(mockReturnToGate).toHaveBeenCalledTimes(1);

    // Once the first is done, the next 401 is handled again.
    await raiseAgain(view, serverError(401));
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(2));
    consoleDebugSpy.mockRestore();
  });

  it('does not log out or alert again while the re-auth alert is still open', async () => {
    (Alert.alert as jest.Mock).mockImplementation(() => {});
    storeProfiles([{ token: 'current-token', username: 'user1' }]);

    const view = await raise(serverError(401), 'current-token');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(mockLogout).toHaveBeenCalledWith({ preserveStoredCredentials: false });

    await raiseAgain(view, serverError(401), 'current-token');
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(4));
    await act(async () => {});

    // Each 401 deactivates the session again; only the first logs out and alerts.
    expect(
      mockLogout.mock.calls.filter(([options]) => 'preserveStoredCredentials' in options),
    ).toHaveLength(1);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('navigates to getStarted only once the user dismisses the re-auth alert', async () => {
    (Alert.alert as jest.Mock).mockImplementation(() => {});
    // The logout took the lock with it, so the way out is the landing screen.
    mockLogout.mockResolvedValue({ isAppLockKept: false });
    storeProfiles([{ token: 'current-token', username: 'user1' }]);

    await raise(serverError(401), 'current-token');
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(mockReset).not.toHaveBeenCalled();
    // The real context drops the error once cleared; without this, dismissing the alert
    // re-renders with the stale 401 still present and handles it a second time.
    (useNetworkError as jest.Mock).mockReturnValue({
      networkError: undefined,
      clearNetworkError: mockClearNetworkError,
    });

    const [title, message, buttons] = (Alert.alert as jest.Mock).mock.calls[0];
    expect(title).toBe('Please re-authenticate');
    expect(message).toBe('');
    expect(buttons[0].text).toBe('OK');

    await act(() => buttons[0].onPress());

    expect(mockReset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'getStarted' }] });
  });
});
