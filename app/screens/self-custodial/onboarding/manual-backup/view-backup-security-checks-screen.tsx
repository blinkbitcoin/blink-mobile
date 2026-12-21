import type { RootStackParamList } from '@app/navigation/stack-param-lists';

import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';

import { BackupPhraseSecurityChecks } from './backup-phrase-security-checks';

export const ViewBackupSecurityChecksScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <BackupPhraseSecurityChecks
      onContinue={() => navigation.navigate('selfCustodialViewBackupPhrase')}
    />
  );
};
