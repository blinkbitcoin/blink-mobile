import { ScreenSecurityGate } from '@app/components/screen-security-gate';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { ScreenSecurityLease } from '@app/utils/screen-security';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { useLayoutEffect } from 'react';
import { Text } from 'react-native';

import { ContextForScreen, ContextForScreenWithTheme } from '../../../__tests__/screens/helper';

const mockAcquireScreenSecurity = jest.fn<ScreenSecurityLease, []>();
jest.mock('@app/utils/screen-security', () => ({
  acquireScreenSecurity: () => mockAcquireScreenSecurity(),
}));

const mockSetOptions = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ setOptions: mockSetOptions, goBack: mockGoBack }),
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

/** A lease whose registration settles under the test's control. */
const pendingLease = () => {
  const registration = deferred<void>();
  const lease: ScreenSecurityLease & {
    resolve: () => void;
    reject: (error: Error) => void;
  } = {
    ready: registration.promise,
    release: jest.fn(() => Promise.resolve()),
    resolve: () => registration.resolve(undefined),
    reject: (error: Error) => registration.reject(error),
  };
  mockAcquireScreenSecurity.mockReturnValue(lease);
  return lease;
};

const SENSITIVE = 'seed words go here';

const SensitiveContent = () => <Text>{SENSITIVE}</Text>;

/** Stands in for the screens' own header effects: a Copy/Paste action installed
 *  from the sensitive subtree must not be installed while the subtree is gated. */
const SensitiveContentWithHeaderAction = () => {
  useLayoutEffect(() => {
    mockSetOptions({ headerRight: () => <Text>Copy</Text> });
  }, []);
  return <Text>{SENSITIVE}</Text>;
};

const renderGated = (
  children: React.ReactNode = <SensitiveContent />,
  props: { onBack?: () => void; failOpen?: boolean } = {},
) =>
  render(
    <ContextForScreen>
      <ScreenSecurityGate {...props}>{children}</ScreenSecurityGate>
    </ContextForScreen>,
  );

describe('ScreenSecurityGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
  });

  it('renders a spinner — not the sensitive content — while activating', async () => {
    pendingLease();

    const { queryByText, getByTestId, queryByTestId } = await renderGated();
    await act(async () => {});

    expect(queryByText(SENSITIVE)).toBeNull();
    expect(getByTestId('screen-security-activating')).toBeTruthy();
    expect(queryByTestId('screen-security-retry')).toBeNull();
  });

  it('mounts the sensitive content once the guard is active', async () => {
    const lease = pendingLease();

    const { queryByText, getByText } = await renderGated();
    expect(queryByText(SENSITIVE)).toBeNull();

    lease.resolve();
    await act(async () => {});

    expect(getByText(SENSITIVE)).toBeTruthy();
  });

  it('keeps the content unmounted after failure and offers retry and back', async () => {
    const lease = pendingLease();

    const { queryByText, getByTestId } = await renderGated();
    await act(async () => {});
    lease.reject(new Error('native failure'));
    await act(async () => {});

    expect(queryByText(SENSITIVE)).toBeNull();
    expect(getByTestId('screen-security-retry')).toBeTruthy();

    await fireEvent.press(getByTestId('screen-security-back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  /** The failure is the device's, not a passing error, so the view names it rather
   *  than suggesting a later retry will help. */
  it('says the screen stays hidden because screenshot protection is off', async () => {
    const lease = pendingLease();

    const { getByText } = await renderGated();
    await act(async () => {});
    lease.reject(new Error('native failure'));
    await act(async () => {});

    expect(getByText(i18nObject('en').errors.screenSecurityUnavailable())).toBeTruthy();
  });

  it('releases the failed lease and acquires a fresh one when retry is pressed', async () => {
    const failedLease = pendingLease();

    const { queryByText, getByTestId } = await renderGated();
    await act(async () => {});
    failedLease.reject(new Error('native failure'));
    await act(async () => {});

    const freshLease = pendingLease();
    await fireEvent.press(getByTestId('screen-security-retry'));
    await act(async () => {});

    // The key remount tears the old hook subtree down: its lease is released
    // exactly once and a new registration starts before anything renders.
    expect(failedLease.release).toHaveBeenCalledTimes(1);
    expect(mockAcquireScreenSecurity).toHaveBeenCalledTimes(2);
    expect(queryByText(SENSITIVE)).toBeNull();

    freshLease.resolve();
    await act(async () => {});
    expect(queryByText(SENSITIVE)).toBeTruthy();
  });

  it("routes the failure-view Back through the screen's own handler when provided", async () => {
    const lease = pendingLease();
    const onBack = jest.fn();

    const { getByTestId } = await renderGated(<SensitiveContent />, { onBack });
    await act(async () => {});
    lease.reject(new Error('native failure'));
    await act(async () => {});

    await fireEvent.press(getByTestId('screen-security-back'));

    expect(onBack).toHaveBeenCalledTimes(1);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('fails open and mounts the content when the screen opts in', async () => {
    const lease = pendingLease();

    const { queryByText, getByText, queryByTestId } = await renderGated(<SensitiveContent />, {
      failOpen: true,
    });
    await act(async () => {});

    // Still gated while registration is pending — only the terminal failure opens.
    expect(queryByText(SENSITIVE)).toBeNull();

    lease.reject(new Error('native failure'));
    await act(async () => {});

    expect(getByText(SENSITIVE)).toBeTruthy();
    expect(queryByTestId('screen-security-retry')).toBeNull();
  });

  it('does not install header actions from the sensitive subtree while gated', async () => {
    const lease = pendingLease();
    const gated = await renderGated(<SensitiveContentWithHeaderAction />);
    await act(async () => {});

    expect(mockSetOptions).not.toHaveBeenCalled();

    lease.resolve();
    await gated.rerender(
      <ContextForScreen>
        <ScreenSecurityGate>
          <SensitiveContentWithHeaderAction />
        </ScreenSecurityGate>
      </ContextForScreen>,
    );
    await act(async () => {});

    expect(mockSetOptions).toHaveBeenCalled();
  });
  /** A screen that owns its way out (the one-time API secret hides the header Back
   *  and blocks every removal) must still offer it while registration is pending,
   *  or a registration that does not land leaves the user with no way to leave. */
  it("offers the screen's own Back while registration is pending", async () => {
    pendingLease();
    const onBack = jest.fn();

    const { getByTestId, queryByText } = await renderGated(<SensitiveContent />, { onBack });
    await act(async () => {});

    expect(queryByText(SENSITIVE)).toBeNull();
    await fireEvent.press(getByTestId('screen-security-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('leaves Back to the header while pending when the screen has no handler of its own', async () => {
    pendingLease();

    const { queryByTestId } = await renderGated();
    await act(async () => {});

    expect(queryByTestId('screen-security-back')).toBeNull();
  });

  /** Failing open spares a user whose guard never came on. Content that was shown
   *  under the guard is a different case: once the guard that protected it is gone,
   *  it stays hidden, so what was typed under protection never reappears without it. */
  describe('a failure after the guard was on', () => {
    const renderInMode = (mode: 'light' | 'dark') => (
      <ContextForScreenWithTheme mode={mode}>
        <ScreenSecurityGate failOpen>
          <SensitiveContent />
        </ScreenSecurityGate>
      </ContextForScreenWithTheme>
    );

    const loseTheGuardAfterItWasOn = async () => {
      const first = pendingLease();
      const rendered = await render(renderInMode('light'));
      first.resolve();
      await act(async () => {});
      expect(rendered.getByText(SENSITIVE)).toBeTruthy();

      const second = pendingLease();
      await rendered.rerender(renderInMode('dark'));
      await act(async () => {});
      second.reject(new Error('native failure'));
      await act(async () => {});
      return rendered;
    };

    it('keeps the content hidden instead of failing open', async () => {
      const { queryByText, getByTestId } = await loseTheGuardAfterItWasOn();

      expect(queryByText(SENSITIVE)).toBeNull();
      expect(getByTestId('screen-security-retry')).toBeTruthy();
    });

    it('stays closed when the retry fails too', async () => {
      const { queryByText, getByTestId } = await loseTheGuardAfterItWasOn();

      const third = pendingLease();
      await fireEvent.press(getByTestId('screen-security-retry'));
      await act(async () => {});
      third.reject(new Error('native failure'));
      await act(async () => {});

      expect(queryByText(SENSITIVE)).toBeNull();
      expect(getByTestId('screen-security-retry')).toBeTruthy();
    });
  });
});
