import { disableScreenSecurity, enableScreenSecurity } from '@app/utils/screen-security';

import { useTheme } from '@rn-vui/themed';
import { useEffect } from 'react';

export const useScreenSecurity = (): void => {
  const {
    theme: { colors },
  } = useTheme();

  useEffect(() => {
    enableScreenSecurity(colors.black);
    return () => {
      disableScreenSecurity();
    };
  }, [colors.black]);
};
