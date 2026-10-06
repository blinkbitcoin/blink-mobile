import { reportError } from '@app/utils/error-logging';
import { disableScreenSecurity, enableScreenSecurity } from '@app/utils/screen-security';
import { useTheme } from '@rn-vui/themed';
import { useEffect } from 'react';

export const useScreenSecurity = (): void => {
  const {
    theme: { colors },
  } = useTheme();

  useEffect(() => {
    // The calls are fire-and-forget, so without the catch a native failure to install
    // the guard would surface only as an unhandled rejection while the screen renders
    // its seed words unprotected.
    enableScreenSecurity(colors.black).catch((err: unknown) =>
      reportError('Enable screen security', err),
    );
    return () => {
      disableScreenSecurity().catch((err: unknown) => reportError('Disable screen security', err));
    };
  }, [colors.black]);
};
