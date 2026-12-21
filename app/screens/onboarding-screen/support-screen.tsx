import { useRemoteConfig } from '@app/config/feature-flags-context';
import { useI18nContext } from '@app/i18n/i18n-react';
import type {
  OnboardingStackParamList,
  RootStackParamList,
} from '@app/navigation/stack-param-lists';
import { type RouteProp, useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text } from '@rn-vui/themed';
import * as React from 'react';

import { OnboardingLayout } from './onboarding-layout';

type SupportOnboardingScreenProps = {
  route: RouteProp<OnboardingStackParamList, 'supportScreen'>;
};

export const SupportOnboardingScreen: React.FC<SupportOnboardingScreenProps> = ({ route }) => {
  const { LL } = useI18nContext();
  const styles = useStyles();

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { feedbackEmailAddress } = useRemoteConfig();

  const canGoBack = route.params?.canGoBack ?? true;

  const handlePrimaryAction = () => {
    navigation.replace('Primary');
  };

  const contactInfoString = LL.OnboardingScreen.supportScreen.description({
    email: feedbackEmailAddress,
  });

  const [prefix, suffix] = contactInfoString.split(feedbackEmailAddress);

  // Prevent back navigation
  useFocusEffect(
    React.useCallback(() => {
      if (canGoBack) return;

      const unsubscribe = navigation.addListener('beforeRemove', (e) => {
        if (e.data.action.type === 'POP' || e.data.action.type === 'GO_BACK') {
          e.preventDefault();
        }
      });
      return unsubscribe;
    }, [navigation, canGoBack]),
  );

  return (
    <OnboardingLayout
      title={LL.OnboardingScreen.supportScreen.title()}
      customContent={
        <Text type="h2" style={styles.descriptionText}>
          {prefix}
          <Text style={styles.linkText}>{feedbackEmailAddress}</Text>
          {suffix}
        </Text>
      }
      primaryLabel={LL.OnboardingScreen.supportScreen.primaryButton()}
      onPrimaryAction={handlePrimaryAction}
      iconName="support"
    />
  );
};

const useStyles = makeStyles(({ colors }) => ({
  descriptionText: {
    color: colors.textMuted,
    marginBottom: 15,
  },
  linkText: {
    color: colors.accent,
  },
}));
