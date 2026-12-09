// eslint-disable-next-line react-native/split-platform-components

import { type ApolloClient, gql } from '@apollo/client';
import { DeviceNotificationTokenCreateDocument } from '@app/graphql/generated';
import { reportError } from '@app/utils/error-logging';
import messaging, {
  getMessaging,
  getToken,
  hasPermission,
  requestPermission,
} from '@react-native-firebase/messaging';
// biome-ignore lint/correctness/useReactNativePlatformComponents: PermissionsAndroid is only reached behind a Platform.OS === 'android' check; splitting into .android/.ios files would change module resolution
import { PermissionsAndroid, Platform } from 'react-native';

// No op if the permission has already been requested
export const requestNotificationPermission = () => requestPermission(getMessaging());

gql`
  mutation deviceNotificationTokenCreate($input: DeviceNotificationTokenCreateInput!) {
    deviceNotificationTokenCreate(input: $input) {
      errors {
        message
      }
      success
    }
  }
`;

// This is a global variable to avoid adding the device token multiple times at the same time
let addingDeviceToken = false;
export const addDeviceToken = async (client: ApolloClient): Promise<void> => {
  if (addingDeviceToken) {
    return;
  }
  addingDeviceToken = true;
  try {
    const deviceToken = await getToken(getMessaging());
    await client.mutate({
      mutation: DeviceNotificationTokenCreateDocument,
      variables: { input: { deviceToken } },
    });
  } catch (err: unknown) {
    reportError('device-token-registration', err, {
      dedupKey: 'device-token-registration',
    });
    // biome-ignore lint/suspicious/noConsole: deliberate error output for a failed device-token upload, alongside the report
    console.error(err, 'impossible to upload device token');
  }
  if (addingDeviceToken) {
    addingDeviceToken = false;
  }
};

export const hasNotificationPermission = async (): Promise<boolean> => {
  if (Platform.OS === 'ios') {
    const authorizationStatus = await hasPermission(getMessaging());
    return (
      authorizationStatus === messaging.AuthorizationStatus.AUTHORIZED ||
      authorizationStatus === messaging.AuthorizationStatus.PROVISIONAL
    );
  }

  if (Platform.OS === 'android') {
    const authorizationStatusAndroid = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    return authorizationStatusAndroid === PermissionsAndroid.RESULTS.GRANTED || false;
  }

  return false;
};
