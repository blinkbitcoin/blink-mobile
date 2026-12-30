import { useApolloClient } from '@apollo/client/react';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { addDeviceToken, requestNotificationPermission } from '@app/utils/notifications';
import { AuthorizationStatus } from '@react-native-firebase/messaging';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';

const WAIT_TIME_TO_PROMPT_USER = 5000;

export const useNotificationPermission = () => {
  const isAuthed = useIsAuthed();
  const isFocused = useIsFocused();
  const client = useApolloClient();

  useEffect(() => {
    if (!isAuthed || !isFocused || !client) return;

    const timeout = setTimeout(async () => {
      const result = await requestNotificationPermission();
      if (result === AuthorizationStatus.PROVISIONAL || result === AuthorizationStatus.AUTHORIZED) {
        await addDeviceToken(client);
      }
    }, WAIT_TIME_TO_PROMPT_USER);

    return () => clearTimeout(timeout);
  }, [isAuthed, isFocused, client]);
};
