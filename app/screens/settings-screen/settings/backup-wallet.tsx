import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { BackupStatus, useBackupState } from '@app/self-custodial/providers/backup-state';
import { AccountType } from '@app/types/wallet';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';

import { SettingsRow } from '../row';

// Before the first completed backup the settings warning banner is the entry
// point; this row is the door back into the flow afterwards (#3828).
export const BackupWalletSetting: React.FC = () => {
  const { LL } = useI18nContext();
  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeAccount } = useAccountRegistry();
  const { backupState } = useBackupState();

  if (activeAccount?.type !== AccountType.SelfCustodial) return null;
  if (backupState.status !== BackupStatus.Completed) return null;

  return (
    <SettingsRow
      title={LL.BackupScreen.title()}
      leftBlinkIcon="cloud"
      action={() => navigate('selfCustodialBackupMethod')}
    />
  );
};
