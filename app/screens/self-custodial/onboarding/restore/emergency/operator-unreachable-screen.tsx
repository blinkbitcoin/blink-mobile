import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { IconHero } from '@app/components/icon-hero';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { testProps } from '@app/utils/testProps';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';

import { OnboardingScreenLayout } from '../../layouts';

/**
 * Restore could not reach the Spark operators.
 *
 * This is deliberately not the generic restore failure: a typo'd phrase and an
 * operator outage look identical from inside the catch, and telling an outage
 * victim to check their phrase sends them looking for a mistake they did not
 * make.
 */
export const OperatorUnreachableScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  /** Close abandons the attempt, so it returns to the restore method already in the stack
   *  rather than pushing a second one: the screens it leaves, the terms among them, close
   *  with it, and the phrase the terms held goes with them. */
  const closeToRestoreMethod = () => navigation.popTo('selfCustodialRestoreMethod');

  return (
    <OnboardingScreenLayout
      footer={
        <>
          <BlinkPrimaryButton
            title={LL.EmergencyRecovery.tryAgainLater()}
            onPress={navigation.goBack}
            {...testProps('outage-try-again-button')}
          />
          <BlinkSecondaryButton
            title={LL.common.close()}
            onPress={closeToRestoreMethod}
            {...testProps('outage-close-button')}
          />
        </>
      }
    >
      <IconHero
        icon="asterisk"
        iconColor={colors.error}
        title={LL.EmergencyRecovery.outageTitle()}
        subtitle={
          <Text style={styles.body}>
            {LL.EmergencyRecovery.outageBody({ support: '' })}
            <Text
              style={styles.link}
              onPress={() => navigation.navigate('onboarding', { screen: 'supportScreen' })}
              {...testProps('outage-support-link')}
            >
              {LL.EmergencyRecovery.outageSupport()}
            </Text>
          </Text>
        }
      />
    </OnboardingScreenLayout>
  );
};

const useStyles = makeStyles(() => ({
  body: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
  link: {
    textDecorationLine: 'underline',
  },
}));
