import { setDevScenario } from '@app/config/dev-scenario';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { DefaultAccountId } from '@app/types/wallet';
import { reportError } from '@app/utils/error-logging';
import { Linking } from 'react-native';

/**
 * A developer-only login at app start: a stopped app opened with
 * `blink://dev-login?token=<session token>&scenario=<dev scenario>` starts on the Local
 * instance, in that account and dev scenario; without a token it starts logged out. E2E
 * stories use it instead of the developer screen, which costs them a second start and most
 * of a minute (user-stories/adapter/fixtures/account.yaml).
 *
 * Hard-gated to `__DEV__`: a release build never reads the link. The instance is always
 * Local, so a link cannot sign a debug build in to a real backend.
 */
const START_LOGIN_HOST = 'dev-login';

let startedWithToken: string | null = null;

const parseStartLogin = (url: string): URLSearchParams | null => {
  try {
    const { protocol, hostname, searchParams } = new URL(url);
    return protocol === 'blink:' && hostname === START_LOGIN_HOST ? searchParams : null;
  } catch {
    return null;
  }
};

export const isStartLoginLink = (url: string): boolean => __DEV__ && parseStartLogin(url) !== null;

/** The loaded state with the start link's login in it, or null when there is no such link. */
export const applyStartLogin = async (state: PersistentState): Promise<PersistentState | null> => {
  if (!__DEV__) return null;
  try {
    const url = await Linking.getInitialURL();
    const params = url ? parseStartLogin(url) : null;
    if (!params) return null;

    const token = params.get('token') || '';
    startedWithToken = token || null;
    setDevScenario(params.get('scenario') || null);
    return {
      ...state,
      blinkInstance: { id: 'Local' },
      blinkAuthToken: token,
      activeAccountId: token ? DefaultAccountId.Custodial : undefined,
    };
  } catch (err) {
    reportError('start-login', err);
    return null;
  }
};

/** The token the app was started with, once: for the session profile saved after the start. */
export const takeStartLoginToken = (): string | null => {
  const token = startedWithToken;
  startedWithToken = null;
  return token;
};

/** Test seam: as if the app had just started. */
export const resetStartLoginForTests = (): void => {
  startedWithToken = null;
};
