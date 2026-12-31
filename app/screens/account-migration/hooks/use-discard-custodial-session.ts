import { useAppConfig } from '@app/hooks/use-app-config';
import useLogout from '@app/hooks/use-logout';
import { usePersistentStateContext } from '@app/store/persistent-state';
import { useCallback } from 'react';

type DiscardCustodialSessionArgs = {
  /** False once the account was closed: `markAccountForDeletion` deletes the Kratos identity
   *  and every session with it, so revoking would fire a doomed mutation and report a failure
   *  on every successful migration. The local cleanup is the same either way. */
  isSessionAlive: boolean;
};

/**
 * Removes the active custodial session from this device (its stored profile and the live token) so
 * the migrated account leaves the registry, without touching other sessions or self-custodial ones.
 * When the session is still alive the logout also revokes it server-side and detaches the push
 * device token; a failed revocation never blocks the migration (the mutation is raced against a
 * short timeout and errors are only recorded). A closed account can neither be revoked nor
 * detach its token: `accountDelete` deletes the Kratos identity, so nothing is left to
 * authenticate the logout with. The token it leaves behind is inert for payments, which a
 * `Closed` account cannot receive, and is the backend's to clear on deletion (blink#758).
 */
export const useDiscardCustodialSession = () => {
  const {
    persistentState: { blinkAuthToken },
  } = usePersistentStateContext();
  const { saveToken } = useAppConfig();
  const { logout } = useLogout();

  const discardCustodialSession = useCallback(
    async ({ isSessionAlive }: DiscardCustodialSessionArgs): Promise<void> => {
      if (blinkAuthToken) {
        await logout({
          stateToDefault: false,
          token: blinkAuthToken,
          isValidToken: isSessionAlive,
        });
      }
      await saveToken('');
    },
    [blinkAuthToken, logout, saveToken],
  );

  return { discardCustodialSession };
};
