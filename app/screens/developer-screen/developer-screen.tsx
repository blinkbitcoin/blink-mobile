import { gql } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { BlinkInput } from '@app/components/atomic/blink-input';
import {
  testBulletinsStore,
  useTestBulletins,
} from '@app/components/notifications/test-bulletins-store';
import { Screen } from '@app/components/screen';
import { BLINK_INSTANCES, possibleBlinkInstanceNames, SPARK_EXPLORER_TX_URL } from '@app/config';
import { activateBeta } from '@app/graphql/client-only-query';
import { useBetaQuery, useDebugScreenQuery, useLevelQuery } from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { usePriceConversion, useSaveSessionProfile } from '@app/hooks';
import { useAppConfig } from '@app/hooks/use-app-config';
import { cancelPendingClipboardClear } from '@app/hooks/use-clipboard';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import Clipboard from '@react-native-clipboard/clipboard';
import { crash, getCrashlytics, log } from '@react-native-firebase/crashlytics';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button, makeStyles, Text } from '@rn-vui/themed';
import * as React from 'react';
import { Alert, DevSettings, Linking, Share, View } from 'react-native';
import { getReadableVersion } from 'react-native-device-info';
import { ScrollView } from 'react-native-gesture-handler';
import { InAppBrowser } from 'react-native-inappbrowser-reborn';
import useLogout from '../../hooks/use-logout';
import { addDeviceToken } from '../../utils/notifications';
import { testProps } from '../../utils/testProps';
import useAppCheckToken from '../get-started-screen/use-device-token';

gql`
  query debugScreen {
    me {
      id
      defaultAccount {
        id
      }
    }
  }
`;

const usingHermes = typeof HermesInternal === 'object' && HermesInternal !== null;

export const DeveloperScreen: React.FC = () => {
  const styles = useStyles();
  const { LL } = useI18nContext();
  const client = useApolloClient();
  const { usdPerSat } = usePriceConversion();
  const { logout } = useLogout();
  const { saveProfile } = useSaveSessionProfile();

  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const testBulletins = useTestBulletins();

  const { appConfig, saveTokenAndInstance } = useAppConfig();
  const token = appConfig.token;

  const { data: dataLevel } = useLevelQuery({ fetchPolicy: 'cache-only' });
  const level = String(dataLevel?.me?.defaultAccount?.level);

  const { data: dataDebug } = useDebugScreenQuery();
  const accountId = dataDebug?.me?.defaultAccount?.id;

  const currentBlinkInstance = appConfig.blinkInstance;

  const [urlWebView, setUrlWebView] = React.useState(
    () => `${currentBlinkInstance.fiatUrl}?accountId=${accountId}`,
  );
  const [urlInAppBrowser, setUrlInAppBrowser] = React.useState(
    () => `${currentBlinkInstance.kycUrl}?accountId=${accountId}`,
  );

  // Reset both URLs whenever the account or the instance's URLs change, overriding any edit.
  const urlSources = [
    accountId,
    currentBlinkInstance.fiatUrl,
    currentBlinkInstance.kycUrl,
  ] as const;
  const [prevUrlSources, setPrevUrlSources] = React.useState(urlSources);
  if (urlSources.some((value, index) => !Object.is(value, prevUrlSources[index]))) {
    setPrevUrlSources(urlSources);
    setUrlWebView(`${currentBlinkInstance.fiatUrl}?accountId=${accountId}`);
    setUrlInAppBrowser(`${currentBlinkInstance.kycUrl}?accountId=${accountId}`);
  }

  const [newToken, setNewToken] = React.useState(token);

  const [newGraphqlUri, setNewGraphqlUri] = React.useState(
    currentBlinkInstance.id === 'Custom' ? currentBlinkInstance.graphqlUri : '',
  );
  const [newGraphqlWslUri, setNewGraphqlWslUri] = React.useState(
    currentBlinkInstance.id === 'Custom' ? currentBlinkInstance.graphqlWsUri : '',
  );
  const [newPosUrl, setNewPosUrl] = React.useState(
    currentBlinkInstance.id === 'Custom' ? currentBlinkInstance.posUrl : '',
  );

  const [newKycUrl, setNewKycUrl] = React.useState(
    currentBlinkInstance.id === 'Custom' ? currentBlinkInstance.kycUrl : '',
  );

  const [newFiatUrl, setNewFiatUrl] = React.useState(
    currentBlinkInstance.id === 'Custom' ? currentBlinkInstance.fiatUrl : '',
  );

  const [newRestUrl, setNewRestUrl] = React.useState(
    currentBlinkInstance.id === 'Custom' ? currentBlinkInstance.authUrl : '',
  );

  const [newLnAddressHostname, setNewLnAddressHostname] = React.useState(
    currentBlinkInstance.id === 'Custom' ? currentBlinkInstance.lnAddressHostname : '',
  );

  const [newBlinkInstance, setNewBlinkInstance] = React.useState(currentBlinkInstance.id);

  const isAuthed = useIsAuthed();
  const dataBeta = useBetaQuery({ skip: !isAuthed });
  const beta = dataBeta.data?.beta ?? false;

  const changesHaveBeenMade =
    newToken !== token ||
    (newBlinkInstance !== currentBlinkInstance.id && newBlinkInstance !== 'Custom') ||
    (newBlinkInstance === 'Custom' &&
      Boolean(newGraphqlUri) &&
      Boolean(newGraphqlWslUri) &&
      Boolean(newPosUrl) &&
      Boolean(newRestUrl) &&
      (newGraphqlUri !== currentBlinkInstance.graphqlUri ||
        newGraphqlWslUri !== currentBlinkInstance.graphqlWsUri ||
        newPosUrl !== currentBlinkInstance.posUrl ||
        newKycUrl !== currentBlinkInstance.kycUrl ||
        newFiatUrl !== currentBlinkInstance.fiatUrl ||
        newRestUrl !== currentBlinkInstance.authUrl ||
        newLnAddressHostname !== currentBlinkInstance.lnAddressHostname));

  // Reset the token field whenever the selected instance, the current instance or the token change.
  const tokenSources = [newBlinkInstance, currentBlinkInstance, token] as const;
  const [prevTokenSources, setPrevTokenSources] = React.useState(tokenSources);
  if (tokenSources.some((value, index) => !Object.is(value, prevTokenSources[index]))) {
    setPrevTokenSources(tokenSources);
    setNewToken(newBlinkInstance === currentBlinkInstance.id ? token : '');
  }

  const appCheckToken = useAppCheckToken({});

  const openInAppBrowser = async () => {
    try {
      if (await InAppBrowser.isAvailable()) {
        const result = await InAppBrowser.open(urlInAppBrowser, {
          // iOS Properties
          dismissButtonStyle: 'cancel',
          preferredBarTintColor: '#453AA4',
          preferredControlTintColor: 'white',
          readerMode: false,
          animated: true,
          modalPresentationStyle: 'fullScreen',
          modalTransitionStyle: 'coverVertical',
          modalEnabled: true,
          enableBarCollapsing: false,
          // Android Properties
          showTitle: true,
          toolbarColor: '#6200EE',
          secondaryToolbarColor: 'black',
          navigationBarColor: 'black',
          navigationBarDividerColor: 'white',
          enableUrlBarHiding: true,
          enableDefaultShare: true,
          forceCloseOnRedirection: false,
          // Specify full animation resource identifier(package:anim/name)
          // or only resource name(in case of animation bundled with app).
          animations: {
            startEnter: 'slide_in_right',
            startExit: 'slide_out_left',
            endEnter: 'slide_in_left',
            endExit: 'slide_out_right',
          },
          headers: {
            'my-custom-header': 'my custom header value',
          },
          hasBackButton: true,
        });
        // await this.sleep(800)
        Alert.alert(JSON.stringify(result));
      } else Linking.openURL(urlInAppBrowser);
    } catch (error) {
      if (error instanceof Error) {
        Alert.alert(error.message);
      }
    }
  };

  const handleSave = async () => {
    await logout({ stateToDefault: false });

    if (newBlinkInstance === 'Custom') {
      await saveTokenAndInstance({
        instance: {
          id: 'Custom',
          graphqlUri: newGraphqlUri,
          graphqlWsUri: newGraphqlWslUri,
          authUrl: newRestUrl,
          posUrl: newPosUrl,
          kycUrl: newKycUrl,
          fiatUrl: newFiatUrl,
          lnAddressHostname: newLnAddressHostname,
          name: 'Custom', // TODO: make configurable
          blockExplorer: 'https://mempool.space/tx/', // TODO make configurable
          sparkExplorer: SPARK_EXPLORER_TX_URL,
        },
        token: newToken || '',
      });
      await saveProfile(newToken || '');
    }

    const newBlinkInstanceObject = BLINK_INSTANCES.find(
      (instance) => instance.id === newBlinkInstance,
    );

    if (newBlinkInstanceObject) {
      await saveTokenAndInstance({
        instance: newBlinkInstanceObject,
        token: newToken || '',
      });
      await saveProfile(newToken || '');
      return;
    }

    await saveProfile(newToken || '');
  };

  return (
    <Screen>
      <ScrollView {...testProps('developer-screen-scroll-view')}>
        <View style={styles.screenContainer}>
          <Button
            title="Log out"
            containerStyle={styles.button}
            onPress={async () => {
              await logout();
              Alert.alert('state successfully deleted. Restart your app');
            }}
            {...testProps('logout button')}
          />
          <Button
            title="Send device token"
            containerStyle={styles.button}
            onPress={async () => {
              if (token && client) {
                addDeviceToken(client);
              }
            }}
          />
          <Button
            title={`Beta features: ${beta}`}
            containerStyle={styles.button}
            onPress={async () => activateBeta(client, !beta)}
          />
          {__DEV__ && (
            <>
              <Button
                title="Reload"
                containerStyle={styles.button}
                onPress={() => DevSettings.reload()}
              />
              <Button
                title="Crash test"
                containerStyle={styles.button}
                onPress={() => {
                  log(getCrashlytics(), 'Testing crash');
                  crash(getCrashlytics());
                }}
              />
            </>
          )}
          <BlinkInput
            {...testProps('Url in app browser')}
            label="Url in app browser"
            value={urlInAppBrowser}
            onChangeText={setUrlInAppBrowser}
            selectTextOnFocus
          />
          <Button
            title="Open in app browser"
            containerStyle={styles.button}
            {...testProps('Open in app browser')}
            onPress={openInAppBrowser}
          />
          <BlinkInput
            {...testProps('Url webview')}
            label="Url webview"
            value={urlWebView}
            onChangeText={setUrlWebView}
            selectTextOnFocus
          />
          <Button
            title="Navigate to webview"
            containerStyle={styles.button}
            {...testProps('Navigate to webview')}
            onPress={() =>
              navigate('webView', {
                url: urlWebView,
                allowArbitraryUrl: true,
              })
            }
          />
          <Text style={styles.textHeader}>Trigger Bulletins</Text>
          <Button
            title="Onboarding Phase 1: KYC"
            containerStyle={styles.button}
            onPress={() =>
              testBulletinsStore.add({
                id: `test-deeplink-${Date.now()}`,
                title: 'Blink Private is here!',
                body: 'Sign up to get your Visa card and more.',
                type: 'deep-link',
                deepLink: 'card/onboarding',
              })
            }
          />
          <Button
            title="Onboarding Phase 2: Investment"
            containerStyle={styles.button}
            onPress={() =>
              testBulletinsStore.add({
                id: `test-deeplink-invest-${Date.now()}`,
                /** The title the flow's first screen shows, read from the same place so
                 *  the test card cannot drift from it. */
                title: LL.CardFlow.Onboarding.WelcomeInvest.welcomeMessage.title(),
                body: 'You are invited to participate in the Blink financing round. For Blink fans only.',
                type: 'deep-link',
                deepLink: 'card/onboarding/investment',
              })
            }
          />
          <Button
            title="Onboarding Phase 3: Card Dashboard"
            containerStyle={styles.button}
            onPress={() =>
              testBulletinsStore.add({
                id: `test-deeplink-dashboard-${Date.now()}`,
                title: 'Your Card is now live!',
                body: 'You can start using it instantly.',
                type: 'deep-link',
                deepLink: 'card/onboarding/approved',
              })
            }
          />
          {testBulletins.length > 0 && (
            <Button
              title="Clear All Test Notifications"
              color="red"
              containerStyle={styles.button}
              onPress={() => testBulletinsStore.clear()}
            />
          )}
          <View>
            <Text style={styles.textHeader}>{getReadableVersion()}</Text>
            <Text style={styles.textHeader}>Account info</Text>
            <Text>AccountId: </Text>
            <Text selectable>{accountId}</Text>
            <Text>Level: {level}</Text>
            <Text>Token Present: {String(Boolean(token))}</Text>
            <Text style={styles.textHeader}>Environment Information</Text>
            <Text selectable>Blink Instance: {appConfig.blinkInstance.id}</Text>
            <Text selectable>GQL_URL: {appConfig.blinkInstance.graphqlUri}</Text>
            <Text selectable>GQL_WS_URL: {appConfig.blinkInstance.graphqlWsUri}</Text>
            <Text selectable>POS URL: {appConfig.blinkInstance.posUrl}</Text>
            <Text selectable>LN Address Hostname: {appConfig.blinkInstance.lnAddressHostname}</Text>
            <Text selectable>USD per 1 sat: {usdPerSat ? `$${usdPerSat}` : 'No price data'}</Text>
            <Text>Hermes: {String(Boolean(usingHermes))}</Text>
            <Button
              {...testProps('Save Changes')}
              title="Save changes"
              style={styles.button}
              onPress={handleSave}
              disabled={!changesHaveBeenMade}
            />
            <Text style={styles.textHeader}>Update Environment</Text>
            {possibleBlinkInstanceNames.map((instanceName) => (
              <Button
                key={instanceName}
                title={instanceName}
                onPress={() => {
                  setNewBlinkInstance(instanceName);
                }}
                {...testProps(`${instanceName} button`)}
                buttonStyle={
                  instanceName === newBlinkInstance
                    ? styles.selectedInstanceButton
                    : styles.notSelectedInstanceButton
                }
                titleStyle={
                  instanceName === newBlinkInstance
                    ? styles.selectedInstanceButton
                    : styles.notSelectedInstanceButton
                }
                containerStyle={
                  instanceName === newBlinkInstance
                    ? styles.selectedInstanceButton
                    : styles.notSelectedInstanceButton
                }
                {...testProps(`${instanceName} Button`)}
              />
            ))}
            <BlinkInput
              {...testProps('Input access token')}
              label="Access Token"
              placeholder={'Access token'}
              value={newToken}
              secureTextEntry={true}
              onChangeText={setNewToken}
              selectTextOnFocus
            />
            <Button
              {...testProps('Copy access token')}
              title="Copy access token"
              containerStyle={styles.button}
              onPress={async () => {
                cancelPendingClipboardClear();
                Clipboard.setString(newToken || '');
                Alert.alert('Token copied in clipboard.');
              }}
              disabled={!newToken}
            />
            <Button
              {...testProps('Share access token')}
              title="Share access token"
              containerStyle={styles.button}
              onPress={async () => {
                Share.share({ message: newToken || '' });
              }}
              disabled={!newToken}
            />
            {newBlinkInstance === 'Custom' && (
              <>
                <BlinkInput
                  label="Graphql Uri"
                  placeholder={'Graphql Uri'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={newGraphqlUri}
                  onChangeText={setNewGraphqlUri}
                  selectTextOnFocus
                />
                <BlinkInput
                  label="Graphql Ws Uri"
                  placeholder={'Graphql Ws Uri'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={newGraphqlWslUri}
                  onChangeText={setNewGraphqlWslUri}
                  selectTextOnFocus
                />
                <BlinkInput
                  label="POS Url"
                  placeholder={'POS Url'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={newPosUrl}
                  onChangeText={setNewPosUrl}
                  selectTextOnFocus
                />
                <BlinkInput
                  label="Kyc Url"
                  placeholder={'Kyc Url'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={newKycUrl}
                  onChangeText={setNewKycUrl}
                  selectTextOnFocus
                />
                <BlinkInput
                  label="Fiat Url"
                  placeholder={'Fiat Url'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={newFiatUrl}
                  onChangeText={setNewFiatUrl}
                  selectTextOnFocus
                />
                <BlinkInput
                  label="Rest Url"
                  placeholder={'Rest Url'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={newRestUrl}
                  onChangeText={setNewRestUrl}
                  selectTextOnFocus
                />
                <BlinkInput
                  label="LN Address Hostname"
                  placeholder={'LN Address Hostname'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={newLnAddressHostname}
                  onChangeText={setNewLnAddressHostname}
                  selectTextOnFocus
                />
              </>
            )}
            <Text selectable>{appCheckToken}</Text>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  button: {
    marginVertical: 6,
  },
  screenContainer: {
    marginHorizontal: 12,
    marginBottom: 40,
  },
  textHeader: {
    fontSize: 18,
    marginVertical: 12,
  },
  selectedInstanceButton: {
    backgroundColor: colors.grey5,
    color: colors.white,
  },
  notSelectedInstanceButton: {
    backgroundColor: colors.white,
    color: colors.grey3,
  },
}));
