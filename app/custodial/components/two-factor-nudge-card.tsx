import { NotificationCardUI } from '@app/components/notifications/notification-card-ui';
import { useTwoFactorEnforcement } from '@app/custodial/providers/two-factor-enforcement';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { TwoFactorPrompt } from '@app/types/two-factor-enforcement';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';
import { useCallback, useEffect } from 'react';

export const TwoFactorNudgeCard: React.FC = () => {
  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { markPromptShown, dismissNudgeCard } = useTwoFactorEnforcement();

  useEffect(() => {
    markPromptShown(TwoFactorPrompt.HomeCard);
  }, [markPromptShown]);

  const handleSet = useCallback(() => {
    navigation.navigate('twoFactorSetup');
  }, [navigation]);

  return (
    <NotificationCardUI
      title={LL.TwoFactorEnforcement.title()}
      text={LL.TwoFactorEnforcement.cardDescription()}
      action={handleSet}
      dismissAction={dismissNudgeCard}
      buttonLabel={LL.TwoFactorEnforcement.cardCta()}
    />
  );
};
