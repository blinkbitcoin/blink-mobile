import { reportError } from '@app/utils/error-logging';
import { acquireScreenSecurity } from '@app/utils/screen-security';
import { useTheme } from '@rn-vui/themed';
import { useEffect, useState } from 'react';

export type ScreenSecurityState = 'activating' | 'active' | 'failed';

/** Owns one screen-security lease for the mount lifetime and exposes where the
 *  guard stands, so the caller can keep sensitive content unmounted until the
 *  guard is actually on — painting first and registering behind it would leave
 *  the seed words capturable for the whole registration window. */
export const useScreenSecurity = (): ScreenSecurityState => {
  const {
    theme: { colors },
  } = useTheme();
  const [state, setState] = useState<ScreenSecurityState>('activating');

  useEffect(() => {
    // A theme flip re-runs this effect: the cleanup releases the lease and the
    // new one asks for the new color, which the manager registers over the live
    // guard. Reset to "activating" so the gate re-hides the content until that
    // lands: a re-registration that exhausts its retries brings the guard down,
    // and the content must not be mounted when it does.
    // oxlint-disable-next-line react/set-state-in-effect -- the reset is the fail-closed half of the lease swap this effect performs: it must land with the release of the old lease and the request for the new one, and deriving it in render would leave the content mounted for the commit in between
    setState('activating');
    const lease = acquireScreenSecurity(colors.textOnBackground);
    let mounted = true;

    lease.ready.then(
      () => {
        if (mounted) setState('active');
      },
      (error: unknown) => {
        reportError('Enable screen security', error);
        if (mounted) setState('failed');
      },
    );

    return () => {
      // Late settlement must not reach a state update after unmount, and the
      // lease releases exactly once no matter how the effect is torn down.
      mounted = false;
      lease.release().catch((error: unknown) => reportError('Disable screen security', error));
    };
  }, [colors.textOnBackground]);

  return state;
};
