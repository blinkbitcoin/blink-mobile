import { takeStartLoginToken } from '@app/config/start-login';
import { useSaveSessionProfile } from '@app/hooks/use-save-session-profile';
import { reportError } from '@app/utils/error-logging';
import type React from 'react';
import { useEffect } from 'react';

/**
 * Root-level host: saves the session profile of the account a developer link started the
 * app in (app/config/start-login.ts), as every other login does, so the account is listed
 * under Switch account. A release build never has such an account.
 */
export const StartLoginMount: React.FC = () => {
  const { saveProfile } = useSaveSessionProfile();

  useEffect(() => {
    const token = takeStartLoginToken();
    if (token) saveProfile(token).catch((err) => reportError('start-login-profile', err));
  }, [saveProfile]);

  return null;
};
