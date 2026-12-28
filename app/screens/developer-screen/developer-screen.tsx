import { gql } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { BlinkInput } from '@app/components/atomic/blink-input';
import {
  testBulletinsStore,
  useTestBulletins,
} from '@app/components/notifications/test-bulletins-store';
import { Screen } from '@app/components/screen';
import { BLINK_INSTANCES, possibleBlinkInstanceNames, SPARK_EXPLORER_TX_URL } from '@app/config';
import {
  BTCMAP_FIXTURE_MODES,
  BtcMapFixtureMode,
  setBtcMapFixtureMode,
  useBtcMapFixtureMode,
} from '@app/config/btcmap-fixture';
import {
  CIRCLES_FIXTURE_MODES,
  CirclesFixtureMode,
  setCirclesFixtureMode,
  useCirclesFixtureMode,
} from '@app/config/circles-fixture';
import { setDevScenario, useDevScenario } from '@app/config/dev-scenario';
import {
  FAKE_DEVICE_WALLET_MODES,
  FakeDeviceWalletMode,
  setFakeDeviceWalletMode,
  useFakeDeviceWalletMode,
} from '@app/config/fake-device-wallet';
import {
  type FeatureFlagOverrides,
  FLAG_OVERRIDES,
  FlagOverride,
  setFeatureFlagOverride,
  useFeatureFlagOverrides,
} from '@app/config/feature-flag-overrides';
import {
  setNonCustodialLightningAddressOverride,
  useNonCustodialLightningAddressOverride,
} from '@app/config/non-custodial-username-override';
import {
  SANCTIONED_REGION_MODES,
  SanctionedRegionMode,
  setSanctionedRegionMode,
  useSanctionedRegionMode,
} from '@app/config/sanctioned-region-override';
import {
  SEND_FAULT_MODES,
  SendFaultMode,
  setSendFaultMode,
  useSendFaultMode,
} from '@app/config/send-fault-injection';
import {
  OUTAGE_MODES,
  OutageMode,
  type SimulatedOutage,
  setSimulatedOutage,
  useSimulatedOutage,
} from '@app/config/simulated-outage';
import { activateBeta } from '@app/graphql/client-only-query';
import { useBetaQuery, useDebugScreenQuery, useLevelQuery } from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { isSendFaultInjectionAvailable } from '@app/graphql/send-fault-injection-link';
import { usePriceConversion, useSaveSessionProfile } from '@app/hooks';
import { useAppConfig } from '@app/hooks/use-app-config';
import { cancelPendingClipboardClear } from '@app/hooks/use-clipboard';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { SeedContactsControls } from '@app/self-custodial/components/seed-contacts-controls';
import Clipboard from '@react-native-clipboard/clipboard';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button, makeStyles, Text } from '@rn-vui/themed';
import * as React from 'react';
import {
  Alert,
  DevSettings,
  Linking,
  Share,
  type StyleProp,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { getReadableVersion } from 'react-native-device-info';
import { ScrollView } from 'react-native-gesture-handler';
import { InAppBrowser } from 'react-native-inappbrowser-reborn';
import useLogout from '../../hooks/use-logout';
import { crashForTesting } from '../../utils/error-reporting';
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

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { navigate } = navigation;
  const testBulletins = useTestBulletins();

  const { appConfig, saveTokenAndInstance } = useAppConfig();
  const token = appConfig.token;

  const simulatedOutage = useSimulatedOutage();
  const flagOverrides = useFeatureFlagOverrides();
  const sendFaultMode = useSendFaultMode();
  const canInjectSendFaults = isSendFaultInjectionAvailable(appConfig.blinkInstance.id);
  const fakeDeviceWalletMode = useFakeDeviceWalletMode();
  const btcMapFixtureMode = useBtcMapFixtureMode();
  const sanctionedRegionMode = useSanctionedRegionMode();
  const circlesFixtureMode = useCirclesFixtureMode();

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
      <ScrollView
        {...testProps('developer-screen-scroll-view')}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.screenContainer}>
          <Button
            {...testProps('Save Changes')}
            title="Save changes"
            style={styles.button}
            onPress={handleSave}
            disabled={!changesHaveBeenMade}
          />
          {__DEV__ && (
            <DevScenarioControls buttonStyle={styles.button} headerStyle={styles.textHeader} />
          )}
          {__DEV__ && (
            <FeatureFlagOverrideControls
              overrides={flagOverrides}
              buttonStyles={{
                selected: styles.selectedInstanceButton,
                notSelected: styles.notSelectedInstanceButton,
              }}
              headerStyle={styles.textHeader}
            />
          )}
          {__DEV__ && (
            <Button
              title="Open logged-out tabs"
              containerStyle={styles.button}
              onPress={() =>
                navigation.dispatch(
                  CommonActions.reset({ index: 0, routes: [{ name: 'Primary' }] }),
                )
              }
              {...testProps('Open logged-out tabs')}
            />
          )}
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
          {__DEV__ && (
            <BtcMapFixtureControls
              mode={btcMapFixtureMode}
              buttonStyles={{
                selected: styles.selectedInstanceButton,
                notSelected: styles.notSelectedInstanceButton,
              }}
              headerStyle={styles.textHeader}
            />
          )}
          {__DEV__ && (
            <SimulatedOutageControls
              outage={simulatedOutage}
              buttonStyles={{
                selected: styles.selectedInstanceButton,
                notSelected: styles.notSelectedInstanceButton,
              }}
              headerStyle={styles.textHeader}
            />
          )}
          {__DEV__ && (
            <SanctionedRegionControls
              mode={sanctionedRegionMode}
              buttonStyles={{
                selected: styles.selectedInstanceButton,
                notSelected: styles.notSelectedInstanceButton,
              }}
              headerStyle={styles.textHeader}
            />
          )}
          {__DEV__ && (
            <SeedContactsControls buttonStyle={styles.button} headerStyle={styles.textHeader} />
          )}
          {__DEV__ && (
            <NonCustodialUsernameControls
              buttonStyle={styles.button}
              headerStyle={styles.textHeader}
            />
          )}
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
                  crashForTesting();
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
          {canInjectSendFaults && (
            <SendFaultControls
              mode={sendFaultMode}
              buttonStyles={{
                selected: styles.selectedInstanceButton,
                notSelected: styles.notSelectedInstanceButton,
              }}
              headerStyle={styles.textHeader}
            />
          )}
          {__DEV__ && (
            <FakeDeviceWalletControls
              mode={fakeDeviceWalletMode}
              buttonStyles={{
                selected: styles.selectedInstanceButton,
                notSelected: styles.notSelectedInstanceButton,
              }}
              headerStyle={styles.textHeader}
            />
          )}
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
            {__DEV__ && (
              <CirclesFixtureControls
                mode={circlesFixtureMode}
                buttonStyles={{
                  selected: styles.selectedInstanceButton,
                  notSelected: styles.notSelectedInstanceButton,
                }}
                headerStyle={styles.textHeader}
              />
            )}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
};

type OutageButtonStyles = {
  selected: StyleProp<ViewStyle>;
  notSelected: StyleProp<ViewStyle>;
};

const OUTAGE_SERVICES: readonly { key: keyof SimulatedOutage; label: string }[] = [
  { key: 'graphql', label: 'GraphQL API' },
  { key: 'lnurlServer', label: 'LNURL server' },
];

/** The controls sit outside the screen's `makeStyles` scope and need one margin. */
const outageButtonContainer: ViewStyle = { marginVertical: 6 };

const OVERRIDABLE_FLAGS: readonly {
  key: keyof FeatureFlagOverrides;
  label: string;
}[] = [
  { key: 'nonCustodialEnabled', label: 'nonCustodialEnabled' },
  { key: 'stableBalanceEnabled', label: 'stableBalanceEnabled' },
  { key: 'restrictedRegion', label: 'restrictedRegion' },
  { key: 'iosPasswordManagerEnabled', label: 'iosPasswordManagerEnabled' },
];

const FLAG_OVERRIDE_LABELS: Record<FlagOverride, string> = {
  [FlagOverride.Default]: 'Remote',
  [FlagOverride.On]: 'On',
  [FlagOverride.Off]: 'Off',
};

/**
 * Forces the self-custodial rollout flags, which otherwise come from Remote Config and
 * default to false — so on an emulator without Play Services the fetch fails and the
 * self-custodial path is simply absent. "Remote" hands the flag back to whatever the
 * fetch resolved to. Dev builds only.
 *
 * Read when the flag context renders, so a change applies on the next render; a reload
 * is only needed for the parts of the app that read a flag once at startup.
 */
const FeatureFlagOverrideControls: React.FC<{
  overrides: FeatureFlagOverrides;
  buttonStyles: OutageButtonStyles;
  headerStyle: StyleProp<TextStyle>;
}> = ({ overrides, buttonStyles, headerStyle }) => (
  <View>
    <Text style={headerStyle}>Override rollout flags</Text>
    {OVERRIDABLE_FLAGS.map(({ key, label }) => (
      <View key={key}>
        <Text>{label}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {FLAG_OVERRIDES.map((override) => {
            const isSelected = overrides[key] === override;
            const style = isSelected ? buttonStyles.selected : buttonStyles.notSelected;
            return (
              <Button
                key={override}
                title={FLAG_OVERRIDE_LABELS[override]}
                onPress={() => setFeatureFlagOverride({ [key]: override })}
                {...testProps(`flag ${key} ${override}`)}
                buttonStyle={style}
                titleStyle={style}
                containerStyle={[style, { flex: 1 }]}
              />
            );
          })}
        </View>
      </View>
    ))}
  </View>
);

const OUTAGE_MODE_LABELS: Record<OutageMode, string> = {
  [OutageMode.Off]: 'Up',
  [OutageMode.Refused]: 'Refused',
  [OutageMode.Unreachable]: 'Timeout',
};

/**
 * Points a service at a host that cannot answer, so the self-custodial paths that must
 * survive an outage can be exercised without stopping a backend. Dev builds only.
 *
 * The GraphQL switch takes effect on the next render — the Apollo client is rebuilt from
 * the instance's URIs. The LNURL switch reaches the SDK through its config, which is read
 * at connect, so it needs a reload to apply to an already-connected wallet.
 */
const SimulatedOutageControls: React.FC<{
  outage: SimulatedOutage;
  buttonStyles: OutageButtonStyles;
  headerStyle: StyleProp<TextStyle>;
}> = ({ outage, buttonStyles, headerStyle }) => (
  <View>
    <Text style={headerStyle}>Simulate Blink service outage</Text>
    {OUTAGE_SERVICES.map(({ key, label }) => (
      <View key={key}>
        <Text>{label}</Text>
        {OUTAGE_MODES.map((mode) => {
          const isSelected = outage[key] === mode;
          const style = isSelected ? buttonStyles.selected : buttonStyles.notSelected;
          return (
            <Button
              key={mode}
              title={OUTAGE_MODE_LABELS[mode]}
              onPress={() => setSimulatedOutage({ [key]: mode })}
              {...testProps(`outage ${key} ${mode}`)}
              buttonStyle={style}
              titleStyle={style}
              containerStyle={style}
            />
          );
        })}
      </View>
    ))}
    <Button
      title="Reload (apply to the connected SDK)"
      containerStyle={outageButtonContainer}
      onPress={() => DevSettings.reload()}
    />
  </View>
);

const SEND_FAULT_MODE_LABELS: Record<SendFaultMode, string> = {
  [SendFaultMode.Off]: 'Off',
  [SendFaultMode.DropAnswer]: 'Drop the answer',
  [SendFaultMode.FailBeforeSend]: 'Fail before sending',
  [SendFaultMode.SlowThenDrop]: 'Drop the answer after 90 s',
  [SendFaultMode.HistoryDown]: 'Fail the history lookups',
};

/**
 * Breaks custodial sends on purpose, to try on staging what the app does with a send
 * whose outcome was lost. Dev builds against staging only; held in memory, so a relaunch
 * turns it off.
 */
const SendFaultControls: React.FC<{
  mode: SendFaultMode;
  buttonStyles: OutageButtonStyles;
  headerStyle: StyleProp<TextStyle>;
}> = ({ mode, buttonStyles, headerStyle }) => (
  <View>
    <Text style={headerStyle}>Break custodial sends (staging)</Text>
    {SEND_FAULT_MODES.map((option) => {
      const isSelected = mode === option;
      const style = isSelected ? buttonStyles.selected : buttonStyles.notSelected;
      return (
        <Button
          key={option}
          title={SEND_FAULT_MODE_LABELS[option]}
          onPress={() => setSendFaultMode(option)}
          {...testProps(`send fault ${option}`)}
          buttonStyle={style}
          titleStyle={style}
          containerStyle={style}
        />
      );
    })}
  </View>
);

const FAKE_DEVICE_WALLET_MODE_LABELS: Record<FakeDeviceWalletMode, string> = {
  [FakeDeviceWalletMode.Off]: 'Off (real SDK)',
  [FakeDeviceWalletMode.Adds]: 'Card is added',
  [FakeDeviceWalletMode.Cancels]: 'User cancels',
  [FakeDeviceWalletMode.Fails]: 'Wallet fails',
};

/**
 * Stands in for Apple Pay / Google Pay and the MeaWallet SDK, so the add-to-wallet screens
 * can be tried without MeaWallet access, a signed build or the backend's card secret. Dev
 * builds only; held in memory, so a relaunch turns it off.
 */
const FakeDeviceWalletControls: React.FC<{
  mode: FakeDeviceWalletMode;
  buttonStyles: OutageButtonStyles;
  headerStyle: StyleProp<TextStyle>;
}> = ({ mode, buttonStyles, headerStyle }) => (
  <View>
    <Text style={headerStyle}>Fake device wallet (add to wallet)</Text>
    {FAKE_DEVICE_WALLET_MODES.map((option) => {
      const isSelected = mode === option;
      const style = isSelected ? buttonStyles.selected : buttonStyles.notSelected;
      return (
        <Button
          key={option}
          title={FAKE_DEVICE_WALLET_MODE_LABELS[option]}
          onPress={() => setFakeDeviceWalletMode(option)}
          {...testProps(`fake device wallet ${option}`)}
          buttonStyle={style}
          titleStyle={style}
          containerStyle={style}
        />
      );
    })}
  </View>
);

const BTCMAP_FIXTURE_LABELS: Record<BtcMapFixtureMode, string> = {
  [BtcMapFixtureMode.Off]: 'Off',
  [BtcMapFixtureMode.On]: 'On',
};

const BtcMapFixtureControls: React.FC<{
  mode: BtcMapFixtureMode;
  buttonStyles: OutageButtonStyles;
  headerStyle: StyleProp<TextStyle>;
}> = ({ mode, buttonStyles, headerStyle }) => (
  <View>
    <Text style={headerStyle}>BTC Map fixture</Text>
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {BTCMAP_FIXTURE_MODES.map((option) => {
        const isSelected = mode === option;
        const style = isSelected ? buttonStyles.selected : buttonStyles.notSelected;
        return (
          <Button
            key={option}
            title={BTCMAP_FIXTURE_LABELS[option]}
            onPress={() => setBtcMapFixtureMode(option)}
            {...testProps(`btcmap fixture ${option}`)}
            buttonStyle={style}
            titleStyle={style}
            containerStyle={[style, { flex: 1 }]}
          />
        );
      })}
    </View>
  </View>
);

const DevScenarioControls: React.FC<{
  buttonStyle: StyleProp<ViewStyle>;
  headerStyle: StyleProp<TextStyle>;
}> = ({ buttonStyle, headerStyle }) => {
  const client = useApolloClient();
  const current = useDevScenario();
  const [value, setValue] = React.useState('');

  const applyScenario = React.useCallback(
    (nextValue: string) => {
      setDevScenario(nextValue.trim() || null);
      void client.refetchQueries({ include: ['homeAuthed', 'Bulletins'] }).catch(() => {});
    },
    [client],
  );

  return (
    <View>
      <Text style={headerStyle}>Dev scenario</Text>
      <BlinkInput
        value={value}
        onChangeText={setValue}
        placeholder={current ?? 'scenario-key'}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={() => applyScenario(value)}
        {...testProps('Input dev scenario')}
      />
      <Button
        title="Apply dev scenario"
        containerStyle={buttonStyle}
        onPress={() => applyScenario(value)}
        {...testProps('Apply dev scenario')}
      />
    </View>
  );
};

const NonCustodialUsernameControls: React.FC<{
  buttonStyle: StyleProp<ViewStyle>;
  headerStyle: StyleProp<TextStyle>;
}> = ({ buttonStyle, headerStyle }) => {
  const current = useNonCustodialLightningAddressOverride();
  const [value, setValue] = React.useState('');

  return (
    <View>
      <Text style={headerStyle}>Non-custodial Lightning address</Text>
      <BlinkInput
        value={value}
        onChangeText={setValue}
        placeholder={current ?? 'maria'}
        autoCapitalize="none"
        autoCorrect={false}
        {...testProps('Input non-custodial username')}
      />
      <Button
        title="Set non-custodial username"
        containerStyle={buttonStyle}
        onPress={() => {
          const trimmed = value.trim();
          setNonCustodialLightningAddressOverride(
            trimmed ? (trimmed.includes('@') ? trimmed : `${trimmed}@blink.sv`) : null,
          );
        }}
        {...testProps('Set non-custodial username')}
      />
    </View>
  );
};

const SANCTIONED_REGION_LABELS: Record<SanctionedRegionMode, string> = {
  [SanctionedRegionMode.Off]: 'Off',
  [SanctionedRegionMode.On]: 'On',
};

const CIRCLES_FIXTURE_LABELS: Record<CirclesFixtureMode, string> = {
  [CirclesFixtureMode.Off]: 'Off',
  [CirclesFixtureMode.Active]: 'Active',
  [CirclesFixtureMode.Quiet]: 'Quiet',
};

const CirclesFixtureControls: React.FC<{
  mode: CirclesFixtureMode;
  buttonStyles: OutageButtonStyles;
  headerStyle: StyleProp<TextStyle>;
}> = ({ mode, buttonStyles, headerStyle }) => {
  const client = useApolloClient();
  return (
    <View>
      <Text style={headerStyle}>Circles fixture</Text>
      {CIRCLES_FIXTURE_MODES.map((option) => {
        const isSelected = mode === option;
        const style = isSelected ? buttonStyles.selected : buttonStyles.notSelected;
        return (
          <Button
            key={option}
            title={CIRCLES_FIXTURE_LABELS[option]}
            onPress={() => {
              setCirclesFixtureMode(option);
              void client.refetchQueries({ include: ['Circles'] }).catch(() => {});
            }}
            {...testProps(`circles fixture ${option}`)}
            buttonStyle={style}
            titleStyle={style}
            containerStyle={style}
          />
        );
      })}
    </View>
  );
};

const SanctionedRegionControls: React.FC<{
  mode: SanctionedRegionMode;
  buttonStyles: OutageButtonStyles;
  headerStyle: StyleProp<TextStyle>;
}> = ({ mode, buttonStyles, headerStyle }) => (
  <View>
    <Text style={headerStyle}>Sanctioned region</Text>
    {SANCTIONED_REGION_MODES.map((option) => {
      const isSelected = mode === option;
      const style = isSelected ? buttonStyles.selected : buttonStyles.notSelected;
      return (
        <Button
          key={option}
          title={SANCTIONED_REGION_LABELS[option]}
          onPress={() => setSanctionedRegionMode(option)}
          {...testProps(`sanctioned region ${option}`)}
          buttonStyle={style}
          titleStyle={style}
          containerStyle={style}
        />
      );
    })}
  </View>
);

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
    backgroundColor: colors.surfaceInteractive,
    color: colors.backgroundDefault,
  },
  notSelectedInstanceButton: {
    backgroundColor: colors.backgroundDefault,
    color: colors.textDisabled,
  },
}));
