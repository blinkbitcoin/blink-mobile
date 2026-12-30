import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { IconHero } from '@app/components/icon-hero';
import { Screen } from '@app/components/screen';
import { StepLayout } from '@app/components/step-layout';
import { getDevScenario } from '@app/config/dev-scenario';
import { useAddressScreenQuery } from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { useAppConfig } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { useMigrationNextStep } from '@app/screens/account-migration/hooks';
import { reportError } from '@app/utils/error-logging';
import { getLightningAddress } from '@app/utils/pay-links';
import { testProps } from '@app/utils/testProps';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

export const MigrationKeepReceivingScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const {
    appConfig: {
      blinkInstance: { lnAddressHostname },
    },
  } = useAppConfig();

  const { goToNextStep, replaceToNextStep, loading: nextStepLoading } = useMigrationNextStep();

  const isAuthed = useIsAuthed();
  const {
    data,
    loading: addressLoading,
    error: addressError,
    refetch: refetchAddress,
  } = useAddressScreenQuery({
    fetchPolicy:
      __DEV__ && getDevScenario() === 'migration:address-error' ? 'network-only' : 'cache-first',
    skip: !isAuthed,
  });

  const username = data?.me?.username;
  const lightningAddress = username ? getLightningAddress(lnAddressHostname, username) : '';

  const isFocused = useIsFocused();
  const hasLightningAddress = Boolean(username);
  const isCheckLoading = addressLoading || nextStepLoading;
  /** Skip only when the query resolved WITHOUT error and confirmed no address: an errored
   *  query must never read as "no address" and skip the warning for a user who has one. */
  const isConfirmedWithoutAddress = !isCheckLoading && !addressError && !hasLightningAddress;
  /** Focus-gated: this screen stays mounted under the stack for the whole migration,
   *  and the post-migration session swap drops the username, which must not make a
   *  background instance replace itself into the flow again. */
  const shouldSkipScreen = isFocused && isConfirmedWithoutAddress;

  /** Guard: this screen needs a lightning address; without one, skip into the flow. Skipping
   *  lands on the same step the CTA would have, so a user with history is still offered the
   *  export they would otherwise never see on this path. */
  useEffect(() => {
    if (shouldSkipScreen) replaceToNextStep();
  }, [shouldSkipScreen, replaceToNextStep]);

  /** The tools that connect to this address come next; the errored branch below skips
   *  them, since it could not confirm there is an address to connect. */
  const goToMerchantTools = useCallback(
    () => navigation.navigate('accountMigrationMerchantTools'),
    [navigation],
  );

  const [isRetrying, setIsRetrying] = useState(false);
  /** Retry re-runs the address query over the network; a still-failing refetch rejects, so
   *  catch it and clear the in-flight flag to keep the button tappable for another attempt. */
  const retryAddress = useCallback(async () => {
    setIsRetrying(true);
    try {
      await refetchAddress();
    } catch (err) {
      reportError('Migration keep-receiving address retry', err);
    } finally {
      setIsRetrying(false);
    }
  }, [refetchAddress]);

  /** Spinner (not a blank screen) while the check is unresolved, matching the gate. */
  if (isCheckLoading) {
    return (
      <Screen preset="fixed">
        <View style={styles.loadingContainer}>
          <ActivityIndicator
            size="large"
            color={colors.accent}
            {...testProps('migration-keep-receiving-loading')}
          />
        </View>
      </Screen>
    );
  }

  /** The address is informational, not a migration precondition, so a failed lookup offers a
   *  retry but never traps the flow: Continue advances the migration without showing it. */
  if (addressError) {
    return (
      <Screen preset="fixed">
        <View style={styles.messageContainer}>
          <BlinkIcon accessible={false} name="warning" size={64} color={colors.warning} />
          <Text type="p1" style={styles.messageText}>
            {LL.errors.generic()}
          </Text>
          <BlinkPrimaryButton
            title={LL.common.tryAgain()}
            onPress={retryAddress}
            loading={isRetrying}
            disabled={isRetrying}
            {...testProps('migration-keep-receiving-retry')}
          />
          <BlinkSecondaryButton
            title={LL.common.continue()}
            onPress={goToNextStep}
            disabled={isRetrying}
            {...testProps('migration-keep-receiving-continue')}
          />
        </View>
      </Screen>
    );
  }

  if (!hasLightningAddress) return null;

  return (
    <StepLayout
      footer={
        <BlinkPrimaryButton
          title={LL.AccountMigration.keepReceivingCta()}
          onPress={goToMerchantTools}
          {...testProps('migration-keep-receiving-cta')}
        />
      }
    >
      <IconHero
        icon="lightning-address"
        iconColor={colors.success}
        title={LL.AccountMigration.keepReceivingTitle()}
        subtitle={LL.AccountMigration.keepReceivingBody()}
      />

      <View style={styles.addressBlock}>
        <Text style={styles.addressLabel}>{LL.AccountMigration.keepReceivingLnAddressLabel()}</Text>
        <Text
          style={styles.addressValue}
          numberOfLines={1}
          ellipsizeMode="middle"
          {...testProps('migration-ln-address')}
        >
          {lightningAddress}
        </Text>
      </View>
    </StepLayout>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 16,
  },
  messageText: {
    textAlign: 'center',
  },
  addressBlock: {
    paddingTop: 30,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  addressLabel: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
    textAlign: 'center',
  },
  addressValue: {
    fontSize: 18,
    lineHeight: 24,
    textAlign: 'center',
  },
}));
