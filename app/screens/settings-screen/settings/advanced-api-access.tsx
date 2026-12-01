import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { AccountType } from '@app/types/wallet';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';
import { SettingsRow } from '../row';

export const ApiAccessSetting: React.FC = () => {
  const { LL } = useI18nContext();
  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeAccount } = useAccountRegistry();

  /** The API screen documents the custodial GraphQL API; a Spark account has no backend
   *  account to issue keys for. */
  if (activeAccount?.type === AccountType.SelfCustodial) {
    return null;
  }

  return (
    <SettingsRow
      title={LL.SettingsScreen.apiAcess()}
      leftGaloyIcon="document-outline"
      action={() => navigate('apiScreen')}
    />
  );
};
