import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { SettingItemRow } from '@app/components/card-screen';
import { IconHero } from '@app/components/icon-hero';
import { StepLayout } from '@app/components/step-layout';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { radius } from '@app/rne-theme/radius';
import { staticSurface } from '@app/rne-theme/surfaces';
import { testProps } from '@app/utils/testProps';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback } from 'react';
import { View } from 'react-native';

/**
 * Follows "Time to upgrade" for a Salvadoran (+503) phone number: the Dollar balance has
 * no non-custodial equivalent there, so the user hears it before moving anything.
 *
 * Got it continues where the intro would have gone: keep-receiving, which skips itself
 * into the flow's next step for an account without a lightning address.
 */
export const MigrationDollarBalanceAlertScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const alertLL = LL.AccountMigration.dollarBalanceAlert;

  const handleContinue = useCallback(
    () => navigation.navigate('accountMigrationKeepReceiving'),
    [navigation],
  );

  return (
    <StepLayout
      footer={
        <BlinkPrimaryButton
          title={alertLL.cta()}
          onPress={handleContinue}
          {...testProps('migration-dollar-balance-alert-cta')}
        />
      }
    >
      <IconHero icon="warning" iconColor={colors.accent} title={alertLL.title()} />

      {/** Not testProps: its label is the test id, and the screen reader must read the
       *  sentence. */}
      <View
        style={styles.card}
        accessible
        accessibilityLabel={alertLL.body()}
        testID="migration-dollar-balance-alert-row"
      >
        <SettingItemRow
          leftIcon="dollar"
          title={alertLL.body()}
          titleStyle={styles.rowText}
          rightIcon={null}
        />
      </View>
    </StepLayout>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  card: {
    ...staticSurface(colors),
    borderRadius: radius.default,
    marginTop: 20,
    marginHorizontal: 20,
    overflow: 'hidden',
  },
  rowText: {
    color: colors.textSecondary,
    lineHeight: 18,
  },
}));
