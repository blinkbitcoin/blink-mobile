import React, { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, render } from '@testing-library/react-native';

import {
  InvisibleBackButton,
  defaultHeaderBack,
} from '@app/components/header-back-control/header-back-control';
import {
  AccountDeleteContextProvider,
  useAccountDeleteContext,
} from '@app/screens/settings-screen/account/account-delete-context';

jest.mock('@rn-vui/themed', () => {
  const colors = { textMuted: '#999', backgroundDefault: '#fff' };
  return {
    makeStyles: (fn: (theme: { colors: Record<string, string> }) => object) => () => fn({ colors }),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement('Text', props, children),
    useTheme: () => ({ theme: { colors } }),
  };
});

const mockSetOptions = jest.fn();
const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ setOptions: mockSetOptions, dispatch: mockDispatch }),
  usePreventRemove: (isPrevented: boolean, onPrevented: PreventRemoveCallback) =>
    mockUsePreventRemove(isPrevented, onPrevented),
}));

type PreventRemoveCallback = (options: { data: { action: { type: string } } }) => void;
const mockUsePreventRemove = jest.fn<void, [boolean, PreventRemoveCallback]>();

/** What usePreventRemove was last told, and the screen-removal it would refuse. */
const preventRemove = () => {
  const [isPrevented, onPrevented] = mockUsePreventRemove.mock.calls.at(-1) ?? [];
  return { isPrevented, onPrevented };
};

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      AccountScreen: {
        accountBeingDeleted: () => 'Your account is being closed, please wait...',
      },
    },
  }),
}));

type LockControls = {
  setAccountIsBeingDeleted: (isBeingDeleted: boolean, identifier?: string) => void;
  leaveWhileDeleting: (navigate: () => void) => void;
};

const controls: Partial<LockControls> = {};

const mountCounter = { mounts: 0, unmounts: 0 };

const LockController: React.FC = () => {
  const { setAccountIsBeingDeleted, leaveWhileDeleting } = useAccountDeleteContext();
  controls.setAccountIsBeingDeleted = setAccountIsBeingDeleted;
  controls.leaveWhileDeleting = leaveWhileDeleting;
  useEffect(() => {
    mountCounter.mounts += 1;
    return () => {
      mountCounter.unmounts += 1;
    };
  }, []);
  return <Text>Anon user</Text>;
};

describe('AccountDeleteContextProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mountCounter.mounts = 0;
    mountCounter.unmounts = 0;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('covers the screen and names the account being removed', () => {
    const { getByTestId, getByText } = render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));

    expect(getByTestId('account-deletion-lock')).toBeTruthy();
    expect(getByText('satoshi')).toBeTruthy();
    expect(getByText('Your account is being closed, please wait...')).toBeTruthy();
  });

  /** A see-through cover was the original bug: the screen behind it re-renders for the
   *  next account mid-removal. It is painted in the screen's own background. */
  it('hides the screen behind it completely', () => {
    const { getByTestId } = render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));

    const coverStyle = StyleSheet.flatten(getByTestId('account-deletion-lock').props.style);
    expect(coverStyle).toMatchObject({
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: '#fff',
    });
    expect(coverStyle.opacity ?? 1).toBe(1);
  });

  /** VoiceOver and TalkBack read the tree, not the pixels: an opaque cover alone still
   *  lets them find, read out and activate the next account's screen underneath. */
  it('takes the screen under the cover out of the accessibility tree and out of touch', () => {
    const { getByTestId, queryByText } = render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );
    expect(queryByText('Anon user', { includeHiddenElements: false })).toBeTruthy();

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));

    expect(queryByText('Anon user', { includeHiddenElements: false })).toBeNull();
    expect(
      getByTestId('account-deletion-screen', { includeHiddenElements: true }).props,
    ).toMatchObject({
      pointerEvents: 'none',
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
  });

  it("announces the cover as the screen's status, naming the account", () => {
    const { getByTestId } = render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));

    expect(getByTestId('account-deletion-lock').props).toMatchObject({
      accessible: true,
      accessibilityViewIsModal: true,
      accessibilityLiveRegion: 'polite',
      accessibilityRole: 'progressbar',
      accessibilityState: { busy: true },
      accessibilityLabel: 'satoshi, Your account is being closed, please wait...',
    });
  });

  it('announces only the status when the account has no name', () => {
    const { getByTestId } = render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true));

    expect(getByTestId('account-deletion-lock').props.accessibilityLabel).toBe(
      'Your account is being closed, please wait...',
    );
  });

  it('gives the screen back to assistive technology and touch once the lock lifts', () => {
    const { getByTestId, queryByText } = render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));
    act(() => controls.setAccountIsBeingDeleted?.(false));

    expect(queryByText('Anon user', { includeHiddenElements: false })).toBeTruthy();
    expect(getByTestId('account-deletion-screen').props).toMatchObject({
      pointerEvents: 'auto',
      accessibilityElementsHidden: false,
      importantForAccessibility: 'auto',
    });
  });

  it('keeps the screen mounted under the cover so the removal it runs is not torn down', () => {
    render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));

    expect(mountCounter.mounts).toBe(1);
    expect(mountCounter.unmounts).toBe(0);
  });

  it('stays up when the component that raised it leaves the screen mid-removal', () => {
    const Swap: React.FC = () => {
      const [showController, setShowController] = useState(true);
      controlsSwap.hide = () => setShowController(false);
      return showController ? <LockController /> : <Text>Next account</Text>;
    };
    const controlsSwap: { hide?: () => void } = {};

    const { getByTestId } = render(
      <AccountDeleteContextProvider>
        <Swap />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));
    act(() => controlsSwap.hide?.());

    expect(getByTestId('account-deletion-lock')).toBeTruthy();
  });

  it('lifts the cover when released', () => {
    const { queryByTestId } = render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));
    act(() => controls.setAccountIsBeingDeleted?.(false));

    expect(queryByTestId('account-deletion-lock')).toBeNull();
  });

  /** Without a provider the removal still runs, uncovered and with every exit open, so
   *  a screen that forgot to wrap itself has to be told. */
  it('warns when a removal runs outside a provider', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    render(<LockController />);

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('outside AccountDeleteContextProvider'),
    );
  });

  it('does not warn inside a provider', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <AccountDeleteContextProvider>
        <LockController />
      </AccountDeleteContextProvider>,
    );

    act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));
    act(() => controls.leaveWhileDeleting?.(() => {}));

    expect(warn).not.toHaveBeenCalled();
  });

  describe('while the lock is up', () => {
    const renderLocked = () => {
      const view = render(
        <AccountDeleteContextProvider>
          <LockController />
        </AccountDeleteContextProvider>,
      );
      act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));
      return view;
    };

    /** A headerLeft that renders nothing is not enough: with no left view the platform's
     *  own back arrow appears, and it pops the screen natively onto the next account. */
    it('keeps an inert, invisible control in the header so no back arrow shows', () => {
      renderLocked();

      const [options] = mockSetOptions.mock.calls.at(-1) ?? [];
      const headerLeft = options.headerLeft({ canGoBack: true });
      expect(headerLeft).not.toBeNull();
      expect(headerLeft.type).toBe(InvisibleBackButton);
      expect(options.gestureEnabled).toBe(false);
    });

    it('refuses anything else that would remove the screen', () => {
      renderLocked();

      const { isPrevented, onPrevented } = preventRemove();
      expect(isPrevented).toBe(true);
      act(() => onPrevented?.({ data: { action: { type: 'POP' } } }));
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it("lets the removal's own navigation through without lifting the cover", () => {
      const { getByTestId } = renderLocked();
      const action = { type: 'NAVIGATE' };

      act(() =>
        controls.leaveWhileDeleting?.(() => preventRemove().onPrevented?.({ data: { action } })),
      );

      expect(mockDispatch).toHaveBeenCalledWith(action);
      expect(getByTestId('account-deletion-lock')).toBeTruthy();
    });

    it('gives every exit back when released', () => {
      renderLocked();

      act(() => controls.setAccountIsBeingDeleted?.(false));

      expect(mockSetOptions).toHaveBeenLastCalledWith({
        headerLeft: defaultHeaderBack,
        gestureEnabled: true,
      });
      expect(preventRemove().isPrevented).toBe(false);
    });

    /** A lock raised again after a release must not inherit the earlier permission. */
    it('refuses removal again once a new lock is raised after leaving', () => {
      renderLocked();
      act(() => controls.leaveWhileDeleting?.(() => {}));
      act(() => controls.setAccountIsBeingDeleted?.(false));
      act(() => controls.setAccountIsBeingDeleted?.(true, 'satoshi'));

      act(() => preventRemove().onPrevented?.({ data: { action: { type: 'POP' } } }));

      expect(mockDispatch).not.toHaveBeenCalled();
    });
  });
});
