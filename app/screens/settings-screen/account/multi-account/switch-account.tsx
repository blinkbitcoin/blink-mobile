import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { Screen } from '@app/components/screen';
import { useDevScenario } from '@app/config/dev-scenario';
import { useAppConfig, useSaveSessionProfile } from '@app/hooks';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { usePendingMigrationAccounts } from '@app/screens/account-migration/hooks';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles } from '@rn-vui/themed';
import type React from 'react';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ProfileRow } from '../../self-custodial/profile-row';
import { AccountDeleteContextProvider } from '../account-delete-context';
import { ProfileScreen } from './profile';
import { fetchProfiles } from './utils';

export const SwitchAccount: React.FC = () => {
  const styles = useStyles();
  const { LL } = useI18nContext();
  const {
    appConfig: { token: currentToken },
  } = useAppConfig();
  const { saveProfile } = useSaveSessionProfile();

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { selfCustodialEntries, activeAccount } = useAccountRegistry();
  const { pendingAccountIds } = usePendingMigrationAccounts();
  const devScenario = useDevScenario();

  /** Wallets provisioned mid-migration stay hidden until the flow activates them: an
   *  empty, unbacked account must never be switchable from here. */
  const baseVisibleSelfCustodialEntries = selfCustodialEntries.filter(
    (entry) => entry.id === activeAccount?.id || !pendingAccountIds.has(entry.id),
  );
  const visibleSelfCustodialEntries =
    __DEV__ && devScenario === 'account:profiles-sc'
      ? [
          ...baseVisibleSelfCustodialEntries,
          { id: 'fixture-sc-hal', name: 'hal', username: 'hal', type: 'self-custodial' as const },
        ]
      : baseVisibleSelfCustodialEntries;

  const [profiles, setProfiles] = useState<ProfileProps[]>([]);
  const [nextProfileToken, setNextProfileToken] = useState<string>();

  useEffect(() => {
    let isMounted = true;

    const loadProfiles = async () => {
      if (__DEV__ && devScenario === 'account:profiles-multi') {
        const fixtureProfiles: ProfileProps[] = [
          {
            accountId: 'fixture-satoshi',
            userId: 'fixture-user-satoshi',
            identifier: 'satoshi@10.0.2.2:3000',
            token: currentToken || 'fixture-token-1',
            selected: true,
            hasUsername: true,
            lnAddressHostname: '10.0.2.2:3000',
          },
          {
            accountId: 'fixture-alice',
            userId: 'fixture-user-alice',
            identifier: 'alice@10.0.2.2:3000',
            token: currentToken || 'fixture-token-2',
            selected: false,
            hasUsername: true,
            lnAddressHostname: '10.0.2.2:3000',
          },
        ];
        if (isMounted) {
          setProfiles(fixtureProfiles);
          setNextProfileToken(fixtureProfiles[1].token);
        }
        return;
      }
      let profilesList = await fetchProfiles(currentToken);
      if (profilesList.length === 0 && currentToken) {
        await saveProfile(currentToken);
        profilesList = await fetchProfiles(currentToken);
      }
      if (isMounted) {
        setProfiles(profilesList);
        setNextProfileToken(profilesList.find((profile) => !profile.selected)?.token);
      }
    };

    loadProfiles();
    return () => {
      isMounted = false;
    };
  }, [saveProfile, currentToken, devScenario]);

  const handleAddNew = () => {
    navigation.navigate('getStarted');
  };

  return (
    <AccountDeleteContextProvider>
      <Screen keyboardShouldPersistTaps="handled">
        <ScrollView contentContainerStyle={styles.outer}>
          {profiles.map((profile, index) => (
            <ProfileScreen
              key={profile.accountId || profile.userId || index}
              {...profile}
              isFirstItem={index === 0}
              nextProfileToken={nextProfileToken}
            />
          ))}
          {visibleSelfCustodialEntries.map((entry, index) => (
            <ProfileRow
              key={entry.id}
              entry={entry}
              isFirstItem={profiles.length === 0 && index === 0}
            />
          ))}
        </ScrollView>
        <View style={styles.buttonsContainer}>
          <BlinkPrimaryButton onPress={handleAddNew} title={LL.ProfileScreen.addAccount()} />
        </View>
      </Screen>
    </AccountDeleteContextProvider>
  );
};

const useStyles = makeStyles(() => ({
  outer: {
    marginTop: 4,
    paddingBottom: 20,
    flexDirection: 'column',
  },
  buttonsContainer: {
    justifyContent: 'flex-end',
    marginBottom: 14,
    marginHorizontal: 20,
  },
}));
