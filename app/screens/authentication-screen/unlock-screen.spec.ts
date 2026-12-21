import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import {
  unlockScreenOptions,
  useUnlockScreen,
} from '@app/screens/authentication-screen/unlock-screen';
import type { RouteProp } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

const mockGoBack = jest.fn();
const mockReset = jest.fn();
const mockSetAppUnlocked = jest.fn();
const mockListSelfCustodialAccounts = jest.fn();
const mockReportError = jest.fn();

/** One object across renders, as the real navigation prop is. */
const mockNavigation = { goBack: mockGoBack, reset: mockReset };

jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => mockNavigation,
    /** The hook is rendered on its own, with no navigator around it to focus, so being
     *  mounted is what stands in for being focused. */
    useFocusEffect: (effect: () => undefined | (() => void)) => useEffect(effect, [effect]),
  };
});

/** The hook's context pulls in native boot code neither it nor the pure options function
 *  touches; stubbing it keeps the import graph off the device APIs. */
jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({ setAppUnlocked: mockSetAppUnlocked }),
}));

let mockIsAuthed = false;
let mockActiveAccountId: string | undefined;

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: { activeAccountId: mockActiveAccountId },
  }),
}));

/** The index module reaches the keystore, which is native; only its read and the statuses
 *  that read answers with are stood in for. */
jest.mock('@app/self-custodial/storage/account-index', () => ({
  StorageReadStatus: { Ok: 'ok', ReadFailed: 'read-failed' },
  StoredWalletPresence: { Present: 'present', Absent: 'absent', Unknown: 'unknown' },
  listSelfCustodialAccounts: () => mockListSelfCustodialAccounts(),
  /** Mirrors the real mapping over the stubbed read above, so these tests keep driving the
   *  cold start from the index they already describe. The mapping itself, and the "could
   *  not tell" answer this screen leans the opposite way on, are covered in the
   *  account-index spec. */
  readStoredWalletPresence: async () => {
    const wallets = await mockListSelfCustodialAccounts();
    if (wallets.status === 'read-failed') return 'unknown';
    return wallets.entries.length > 0 ? 'present' : 'absent';
  },
}));

/**
 * What the device has to show once its lock is answered. A session and a chosen account
 * are known at once; with neither, the wallets the device stores are read.
 */
const deviceHolds = ({
  session = false,
  chosenAccountId,
  storedWalletIds = [],
}: {
  session?: boolean;
  chosenAccountId?: string;
  storedWalletIds?: readonly string[];
}) => {
  mockIsAuthed = session;
  mockActiveAccountId = chosenAccountId;
  mockListSelfCustodialAccounts.mockResolvedValue({
    status: 'ok',
    entries: storedWalletIds.map((id) => ({ id, lightningAddress: null })),
  });
};

type UnlockRoute = RouteProp<RootStackParamList, 'authenticationCheck' | 'authentication' | 'pin'>;

const buildRoute = (params: UnlockRoute['params']): UnlockRoute =>
  ({ key: 'authenticationCheck', name: 'authenticationCheck', params }) as UnlockRoute;

describe('unlockScreenOptions', () => {
  it('blocks the iOS swipe when the lock was pushed by a resume', () => {
    /** The one guard the automated suite can pin for iOS: the hardware back press the hook
     *  intercepts never fires there, so this gesture is the only thing standing between an
     *  edge swipe and the app behind the resume lock. */
    expect(unlockScreenOptions({ route: buildRoute({ isResume: true }) })).toEqual({
      headerShown: false,
      gestureEnabled: false,
    });
  });

  it('leaves the swipe enabled on a cold start, the only way out of the settings flows', () => {
    expect(unlockScreenOptions({ route: buildRoute({ isResume: false }) })).toEqual({
      headerShown: false,
      gestureEnabled: true,
    });
  });

  it('treats a screen opened without params as a cold start', () => {
    expect(unlockScreenOptions({ route: buildRoute(undefined) })).toEqual({
      headerShown: false,
      gestureEnabled: true,
    });
  });
});

describe('useUnlockScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    deviceHolds({ session: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Completes the unlock the way an unlock screen does, lets what it reads settle, and
   *  hands back where it was told to land. */
  const completeColdStart = async (isResume = false) => {
    const navigateOnColdStart = jest.fn();
    const rendered = await renderHook(() => useUnlockScreen({ isResume }));
    await act(async () => {
      rendered.result.current.completeUnlock(navigateOnColdStart);
    });
    return { navigateOnColdStart, ...rendered };
  };

  describe('where a cold start lands', () => {
    /** Every launch starts at the gate, so the unlock screens decide where one ends up:
     *  the home screen for a device with an account to show, the landing screen for one
     *  without. */
    it('opens the home screen for a device with a session, without reading what it stores', async () => {
      const { navigateOnColdStart } = await completeColdStart();

      expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).toHaveBeenCalledWith('Primary');
      expect(mockListSelfCustodialAccounts).not.toHaveBeenCalled();
    });

    it('opens the home screen for a chosen account, even one the device no longer indexes', async () => {
      /** A pointer to an account the device no longer indexes is tolerated everywhere
       *  else, and it opened the home screen when the navigator asked this itself. */
      deviceHolds({ chosenAccountId: 'orphaned-account-id' });

      const { navigateOnColdStart } = await completeColdStart();

      expect(navigateOnColdStart).toHaveBeenCalledWith('Primary');
      expect(mockListSelfCustodialAccounts).not.toHaveBeenCalled();
    });

    it('opens the home screen for a wallet stored with no session and no chosen account', async () => {
      /** What a logout leaves behind on a device that stores a wallet: the account its
       *  owner expects to find behind the lock they just answered. */
      deviceHolds({ storedWalletIds: ['stored-wallet-id'] });

      const { navigateOnColdStart } = await completeColdStart();

      expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).toHaveBeenCalledWith('Primary');
    });

    it('opens the landing screen for a device with nothing to show', async () => {
      deviceHolds({});

      const { navigateOnColdStart } = await completeColdStart();

      expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).toHaveBeenCalledWith('getStarted');
    });

    it('opens the landing screen when what the device stores cannot be read', async () => {
      /** Where a launch with no session always started before the gate was in front of
       *  it. The wallet, if there is one, is still behind the account switcher. */
      deviceHolds({});
      mockListSelfCustodialAccounts.mockResolvedValue({
        status: 'read-failed',
        error: new Error('AsyncStorage unavailable'),
      });

      const { navigateOnColdStart } = await completeColdStart();

      expect(navigateOnColdStart).toHaveBeenCalledWith('getStarted');
    });
  });

  describe('while what the device stores is being read', () => {
    /** Holds the read open and hands back what settles it. */
    const holdStoredWalletRead = () => {
      let settle: (ids: readonly string[]) => void = () => {};
      mockListSelfCustodialAccounts.mockReturnValue(
        new Promise((resolve) => {
          settle = (ids) =>
            resolve({
              status: 'ok',
              entries: ids.map((id) => ({ id, lightningAddress: null })),
            });
        }),
      );
      return (ids: readonly string[]) => act(async () => settle(ids));
    };

    /** A payment link parked behind the lock is released the moment the flag drops. Lowered
     *  before the landing, the link would open its screen and the landing's reset would
     *  then wipe it, with the link already spent. */
    it('keeps the lock raised until the landing, and lowers it with the route', async () => {
      deviceHolds({});
      const settleRead = holdStoredWalletRead();

      const { navigateOnColdStart } = await completeColdStart();

      expect(mockSetAppUnlocked).not.toHaveBeenCalled();
      expect(navigateOnColdStart).not.toHaveBeenCalled();

      await settleRead(['stored-wallet-id']);

      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).toHaveBeenCalledWith('Primary');
      expect(mockSetAppUnlocked.mock.invocationCallOrder[0]).toBeLessThan(
        navigateOnColdStart.mock.invocationCallOrder[0],
      );
    });

    it('does not route a screen that is gone by the time the read answers', async () => {
      /** Something else took the screen away meanwhile, and routing from it would move
       *  whatever replaced it. */
      deviceHolds({});
      const settleRead = holdStoredWalletRead();
      const { navigateOnColdStart, unmount } = await completeColdStart();

      await unmount();
      await settleRead([]);

      expect(navigateOnColdStart).not.toHaveBeenCalled();
      /** Whatever replaced it owns the lock now. */
      expect(mockSetAppUnlocked).not.toHaveBeenCalled();
    });

    it('opens the home screen when a session turned up while the read was out', async () => {
      /** What the read answers with is where a device with no session lands, and by the
       *  time it answers this device has one. */
      deviceHolds({});
      const settleRead = holdStoredWalletRead();
      const { navigateOnColdStart, rerender } = await completeColdStart();

      mockIsAuthed = true;
      await rerender({});
      await settleRead([]);

      expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).toHaveBeenCalledWith('Primary');
    });

    it('ignores an unlock completed again before the read answers', async () => {
      deviceHolds({});
      const settleRead = holdStoredWalletRead();
      const { navigateOnColdStart, result } = await completeColdStart();
      const laterNavigate = jest.fn();

      await act(() => result.current.completeUnlock(laterNavigate));
      await settleRead([]);

      expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
      expect(laterNavigate).not.toHaveBeenCalled();
      expect(mockListSelfCustodialAccounts).toHaveBeenCalledTimes(1);
    });
  });

  describe('completing the unlock', () => {
    it('lowers the lock and routes forward on a cold start', async () => {
      const { navigateOnColdStart } = await completeColdStart();

      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('lowers the lock and steps back on a resume, routing nowhere', async () => {
      /** A resume has a screen to step back to whatever the device stores. */
      deviceHolds({});

      const { navigateOnColdStart } = await completeColdStart(true);

      expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).not.toHaveBeenCalled();
      expect(mockListSelfCustodialAccounts).not.toHaveBeenCalled();
    });

    describe('more than once', () => {
      /** One unlock, one way out: the screen is gone once it has left, and leaving again
       *  would be routing from a screen that no longer exists. */
      it('routes forward only the first time', async () => {
        const { navigateOnColdStart, result } = await completeColdStart();

        await act(() => result.current.completeUnlock(navigateOnColdStart));

        expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
        expect(mockSetAppUnlocked).toHaveBeenCalledTimes(1);
      });

      it('steps back only the first time on a resume', async () => {
        const { navigateOnColdStart, result } = await completeColdStart(true);

        await act(() => result.current.completeUnlock(navigateOnColdStart));

        expect(mockGoBack).toHaveBeenCalledTimes(1);
      });
    });

    it('lands where the device stands when the unlock completes, not when its handler was made', async () => {
      /** The biometric prompt is handed a success handler from the screen's first render,
       *  and what the device holds can change between that render and the prompt being
       *  passed. */
      deviceHolds({});
      const navigateOnColdStart = jest.fn();
      const { result, rerender } = await renderHook(() => useUnlockScreen({ isResume: false }));
      const completeUnlockFromFirstRender = result.current.completeUnlock;

      deviceHolds({ session: true });
      await rerender({});
      await act(async () => {
        completeUnlockFromFirstRender(navigateOnColdStart);
      });

      expect(navigateOnColdStart).toHaveBeenCalledWith('Primary');
      expect(mockListSelfCustodialAccounts).not.toHaveBeenCalled();
    });
  });

  describe('the hardware back press', () => {
    it('is swallowed while a resume lock is up', async () => {
      const addListener = jest.spyOn(BackHandler, 'addEventListener');

      await renderHook(() => useUnlockScreen({ isResume: true }));

      const [eventName, onBackPress] = addListener.mock.calls[0];
      expect(eventName).toBe('hardwareBackPress');
      expect(onBackPress({ type: 'hardwareBackPress' } as Parameters<typeof onBackPress>[0])).toBe(
        true,
      );
    });

    it('is left alone on a cold start, which has nothing behind it', async () => {
      const addListener = jest.spyOn(BackHandler, 'addEventListener');

      await renderHook(() => useUnlockScreen({ isResume: false }));

      expect(addListener).not.toHaveBeenCalled();
    });

    it('stops being swallowed once the lock screen is gone', async () => {
      const remove = jest.fn();
      jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove });

      const { unmount } = await renderHook(() => useUnlockScreen({ isResume: true }));
      await unmount();

      expect(remove).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * The read reports a failure rather than throwing one, so this cannot happen today. The
   * one-way latch is what makes it worth guarding: by the time the read runs the screen has
   * spent its single way out, so anything that did throw would leave the user on the logo
   * gate with no second attempt.
   */
  describe('when the stored-wallet read throws', () => {
    it('still routes, landing where a launch with nothing to show has always gone', async () => {
      deviceHolds({});
      mockListSelfCustodialAccounts.mockRejectedValue(new Error('AsyncStorage down'));

      const { navigateOnColdStart } = await completeColdStart();

      expect(navigateOnColdStart).toHaveBeenCalledTimes(1);
      expect(navigateOnColdStart).toHaveBeenCalledWith('getStarted');
    });
  });

  describe('when the landing throws', () => {
    /** The latch has already fired, so nothing else would move the user off the logo
     *  gate: the failure is reported and the landing screen, which needs nothing from the
     *  state that failed to route, is where the user goes. */
    it('reports it and lands on the landing screen with the lock lowered', async () => {
      deviceHolds({});
      const routingFailure = new Error('navigator gone');
      const navigateOnColdStart = jest.fn(() => {
        throw routingFailure;
      });

      const { result } = await renderHook(() => useUnlockScreen({ isResume: false }));
      await act(async () => {
        result.current.completeUnlock(navigateOnColdStart);
      });

      expect(mockReportError).toHaveBeenCalledWith('Unlock cold start routing', routingFailure);
      expect(mockSetAppUnlocked).toHaveBeenCalled();
      expect(mockReset).toHaveBeenCalledWith({
        index: 0,
        routes: [{ name: 'getStarted' }],
      });
    });
  });
});
