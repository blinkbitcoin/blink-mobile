import { useApolloClient } from '@apollo/client/react';
import messaging from '@react-native-firebase/messaging';
import { useEffect } from 'react';

import { HomeAuthedDocument } from './generated';

// refetch when we receive an OS notification
export const MessagingContainer = () => {
  const client = useApolloClient();

  useEffect(() => {
    const unsubscribe = messaging().onMessage(async (_remoteMessage) => {
      client.refetchQueries({ include: [HomeAuthedDocument] });
    });

    return unsubscribe;
  }, [client]);

  return null;
};
