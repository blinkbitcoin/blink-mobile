import { DisabledFeature } from '@app/components/disabled-feature';
import { useEnhancedModePrompt } from '@app/components/enhanced-mode-prompt';
import { useFeatureFlags } from '@app/config/feature-flags-context';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { useSelfCustodialAccountMode } from '@app/self-custodial/hooks/use-self-custodial-account-mode';
import { AccountType } from '@app/types/wallet';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';

import { SettingsRow } from '../row';

export const StableBalanceSetting: React.FC = () => {
  const { LL } = useI18nContext();
  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeAccount } = useAccountRegistry();
  const { nonCustodialEnabled, stableBalanceEnabled } = useFeatureFlags();
  const { isAnonMode } = useSelfCustodialAccountMode();
  const { promptEnhancedMode } = useEnhancedModePrompt();

  if (!nonCustodialEnabled || !stableBalanceEnabled) return null;
  if (activeAccount?.type !== AccountType.SelfCustodial) return null;

  return (
    <DisabledFeature
      disabled={isAnonMode}
      onDisabledPress={promptEnhancedMode}
      accessibilityLabel={LL.StableBalance.settingsRowTitle()}
    >
      <SettingsRow
        title={LL.StableBalance.settingsRowTitle()}
        leftBlinkIcon="dollar"
        action={() => navigate('stableBalanceSettings')}
      />
    </DisabledFeature>
  );
};
