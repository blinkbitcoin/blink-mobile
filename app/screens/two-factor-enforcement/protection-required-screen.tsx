import type { IconNamesType } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { CloseHeader } from '@app/components/close-header';
import { IconHero } from '@app/components/icon-hero';
import { StepLayout } from '@app/components/step-layout';
import { useTwoFactorEnforcement } from '@app/custodial/providers/two-factor-enforcement';
import { ENFORCED_THRESHOLD } from '@app/custodial/two-factor-enforcement';
import { WalletCurrency } from '@app/graphql/generated';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useEmailReverification } from '@app/hooks/use-email-reverification';
import { useI18nContext } from '@app/i18n/i18n-react';
import {
  RegistrationReturnRoute,
  type RootStackParamList,
} from '@app/navigation/stack-param-lists';
import { useHardwareBackGuard } from '@app/screens/account-migration/hooks/use-hardware-back-guard';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { TwoFactorMethod, TwoFactorPrompt, TwoFactorTier } from '@app/types/two-factor-enforcement';
import {
  logTwoFactorNonCustodialChosen,
  logTwoFactorPromptDismissed,
  logTwoFactorPromptShown,
  logTwoFactorSetupStarted,
} from '@app/utils/analytics';
import { testProps } from '@app/utils/testProps';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useEffect } from 'react';

import { TwoFactorSetupContent } from './setup-content';

/** The gate stands in for the home, so its flows come back to the home. */
const GATE_RETURN_ROUTE = RegistrationReturnRoute.Primary;

/** The hero names the wallet that crossed, as the title does: the warning sign for the
 *  bitcoin wallet, the dollar sign for the dollar wallet. */
const highBalanceIcon = (currency: WalletCurrency): IconNamesType =>
  currency === WalletCurrency.Usd ? 'dollar' : 'warning';

/** The threshold the title quotes, in the wallet that crossed it. */
const enforcedThreshold = (currency: WalletCurrency) =>
  currency === WalletCurrency.Usd
    ? toUsdMoneyAmount(ENFORCED_THRESHOLD.usdCents)
    : toBtcMoneyAmount(ENFORCED_THRESHOLD.sats);

/**
 * The full-screen prompt of the tiers that stop asking nicely, standing in for the home
 * at the session start that owes it, so the home is never seen first. The recommended
 * tier, once its dismissals are spent, shows the setup itself with no way to close it:
 * the only exits are the factors it offers. The enforced tier shows the
 * high-balance screen, with an X while it still has dismissals left and none after, and
 * offers exactly two ways forward. Neither takes the swipe or the hardware back.
 */
export const TwoFactorProtectionRequiredScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { formatMoneyAmount } = useDisplayCurrency();
  const { unmetTier, remainingDismissals, enforcedCurrency, registerDismissal } =
    useTwoFactorEnforcement();
  const { promptReverification, spinner: isReverifying } = useEmailReverification({
    returnTo: GATE_RETURN_ROUTE,
  });
  /** The gate mounts this screen anew for each tier it is raised for, so the tier it
   *  reports and charges its X to is the one it was raised for, for as long as it is
   *  open. */
  const isEnforcedTier = unmetTier === TwoFactorTier.Enforced;
  const isDismissible = isEnforcedTier && remainingDismissals > 0;

  useEffect(() => {
    logTwoFactorPromptShown({
      tier: unmetTier,
      prompt: TwoFactorPrompt.ProtectionRequiredScreen,
    });
  }, [unmetTier]);

  /** Charging the dismissal is what lets the home in: it takes the session start, and
   *  the screen stands in for the home only while that start is still owed. */
  const handleDismiss = useCallback(() => {
    logTwoFactorPromptDismissed({
      tier: unmetTier,
      prompt: TwoFactorPrompt.ProtectionRequiredScreen,
    });
    registerDismissal(unmetTier);
  }, [unmetTier, registerDismissal]);

  /** The hardware back is the X while there is one, and nothing at all once there is
   *  none: a blocking screen swallows it rather than letting the app go. */
  useHardwareBackGuard(isDismissible ? handleDismiss : undefined);

  /** A flow started from the gate returns to the home, where the gate decides again
   *  with the factor just added. */
  const handleSetAuthenticator = useCallback(() => {
    logTwoFactorSetupStarted({ tier: unmetTier, method: TwoFactorMethod.Authenticator });
    navigation.navigate('totpRegistrationInitiate', { returnTo: GATE_RETURN_ROUTE });
  }, [navigation, unmetTier]);

  const handleMove = useCallback(() => {
    logTwoFactorNonCustodialChosen({ tier: unmetTier });
    navigation.navigate('accountMigrationEntry');
  }, [navigation, unmetTier]);

  /** The setup keeps the header row its route draws, empty: the hero then sits where
   *  it does on every other screen of the flow, instead of climbing into the gap. */
  if (!isEnforcedTier) {
    return (
      <TwoFactorSetupContent
        promptTier={unmetTier}
        returnTo={GATE_RETURN_ROUTE}
        promptReverification={promptReverification}
        isReverifying={isReverifying}
        headerShown={false}
        header={<CloseHeader isHidden testID="two-factor-protection-close" />}
      />
    );
  }

  return (
    <StepLayout
      headerShown={false}
      contentStyle={styles.content}
      header={
        <CloseHeader
          onClose={handleDismiss}
          isHidden={!isDismissible}
          testID="two-factor-protection-close"
        />
      }
      footer={
        <>
          <BlinkPrimaryButton
            title={LL.TwoFactorEnforcement.setAuthenticator()}
            onPress={handleSetAuthenticator}
            {...testProps('two-factor-protection-authenticator')}
          />
          <BlinkSecondaryButton
            title={LL.AccountMigration.moveToNonCustodial()}
            onPress={handleMove}
            {...testProps('two-factor-protection-move')}
          />
        </>
      }
    >
      <IconHero
        icon={highBalanceIcon(enforcedCurrency)}
        iconColor={colors.primary}
        title={LL.TwoFactorEnforcement.highBalanceTitle({
          amount: formatMoneyAmount({
            moneyAmount: enforcedThreshold(enforcedCurrency),
            noFractionDigits: true,
          }),
        })}
        subtitle={
          <Text type="p3" style={styles.description}>
            {LL.TwoFactorEnforcement.protectionRequiredBody()}
          </Text>
        }
      />
    </StepLayout>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  content: {
    paddingTop: 10,
  },
  description: {
    color: colors.grey1,
    textAlign: 'center',
  },
}));
