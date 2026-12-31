import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { InputField, SwitchRow } from '@app/components/card-screen';
import { Screen } from '@app/components/screen';
import { SpendingCategory, SpendingPeriod, WalletCurrency } from '@app/graphql/generated';
import { useCardData } from '@app/hooks';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { staticSurface } from '@app/rne-theme/surfaces';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { SettingsGroup } from '@app/screens/settings-screen/group';
import { toMajorUnit } from '@app/utils/helper';
import { useNavigation } from '@react-navigation/native';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { createCurrencyFormatters } from '../utils';
import { type LimitSlot, type ToggleCategory, useCardSpendingControls } from './hooks';

const SPENDING_DAILY: LimitSlot = {
  category: SpendingCategory.Spending,
  period: SpendingPeriod.Daily,
};
const SPENDING_MONTHLY: LimitSlot = {
  category: SpendingCategory.Spending,
  period: SpendingPeriod.Monthly,
};
const ATM_DAILY: LimitSlot = {
  category: SpendingCategory.Atm,
  period: SpendingPeriod.Daily,
};
const ATM_MONTHLY: LimitSlot = {
  category: SpendingCategory.Atm,
  period: SpendingPeriod.Monthly,
};

const isSameSlot = (slot: LimitSlot, other: LimitSlot | null) =>
  other !== null && slot.category === other.category && slot.period === other.period;

const toLimitValue = (cents: number | null) =>
  cents === null ? '' : toMajorUnit(cents).toString();

export const CardLimitsScreen: React.FC = () => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const { getCurrencySymbol } = useDisplayCurrency();
  const currencySymbol = getCurrencySymbol({ currency: WalletCurrency.Usd });
  const navigation = useNavigation();

  const { card, loading } = useCardData();
  const {
    windowOf,
    isToggleEnabled,
    isSaving,
    hasControls,
    isControlsLoading,
    hasControlsFailed,
    retryControls,
    updatingLimit,
    updateLimit,
    setToggle,
  } = useCardSpendingControls(card?.id ?? '');

  const { formatAmount } = createCurrencyFormatters(currencySymbol);

  useEffect(() => {
    if (!loading && !card) {
      navigation.goBack();
    }
  }, [loading, card, navigation]);

  if (loading || !card) {
    return (
      <Screen preset="scroll">
        <ActivityIndicator
          testID="activity-indicator"
          style={styles.loader}
          color={colors.accent}
        />
      </Screen>
    );
  }

  const formatCents = (cents: number) => formatAmount(toMajorUnit(cents).toString());

  const formatLimitCents = (cents: number | null) =>
    cents === null ? LL.CardFlow.CardLimits.noLimit() : formatCents(cents);

  /** A limit is optional, so an empty field keeps its "No limit" placeholder instead of
   *  being formatted as a zero amount. */
  const formatLimitInput = (value: string) => (value ? formatAmount(value) : value);

  /** The windows are rolling: the last 24 hours or the last 30 days, not the calendar. */
  const limitHelper = (slot: LimitSlot) => {
    const window = windowOf(slot);
    const spent = formatCents(window?.spentCents ?? 0);
    const isDaily = slot.period === SpendingPeriod.Daily;
    const spentText = isDaily
      ? LL.CardFlow.CardLimits.spentLast24Hours({ spent })
      : LL.CardFlow.CardLimits.spentLast30Days({ spent });
    const maximumCents = window?.maximumCents ?? null;
    if (maximumCents === null) return spentText;
    const maximumText = LL.CardFlow.CardLimits.maximumAmount({
      maximum: formatCents(maximumCents),
    });
    return `${spentText} · ${maximumText}`;
  };

  /** One save at a time: a save lost on the network hides every control until they are
   *  read again, so nothing can be typed or switched while one is out. */
  const renderLimitField = (slot: LimitSlot, testID: string, label: string) => {
    const limitValue = toLimitValue(windowOf(slot)?.limitCents ?? null);
    const isSavingThisLimit = isSameSlot(slot, updatingLimit);
    return (
      <InputField
        testID={testID}
        label={label}
        value={limitValue}
        placeholder={LL.CardFlow.CardLimits.noLimit()}
        helperText={limitHelper(slot)}
        size="large"
        keyboardType="decimal-pad"
        formatDisplay={formatLimitInput}
        onBlur={(value) => updateLimit(slot, value)}
        loading={isSavingThisLimit}
        disabled={isSaving}
      />
    );
  };

  const renderToggle = (category: ToggleCategory, title: string, description: string) =>
    function ToggleRow() {
      const isEnabled = isToggleEnabled(category);
      return (
        <SwitchRow
          title={title}
          description={description}
          value={isEnabled}
          onValueChange={(enabled) => setToggle(category, enabled)}
          disabled={isSaving}
        />
      );
    };

  return (
    <Screen preset="scroll">
      <View style={styles.content}>
        {isControlsLoading && <ActivityIndicator testID="limits-loading" color={colors.accent} />}
        {hasControlsFailed && (
          <View style={styles.controlsFailure}>
            <BlinkErrorBox errorMessage={LL.CardFlow.CardLimits.controlsLoadError()} />
            <BlinkPrimaryButton title={LL.common.tryAgain()} onPress={retryControls} />
          </View>
        )}
        {hasControls && (
          <>
            <View>
              <Text style={styles.currentLimitsTitle}>
                {LL.CardFlow.CardLimits.currentLimitsTitle()}
              </Text>
              <View style={styles.currentLimitsCard}>
                <View style={styles.currentLimitColumn}>
                  <Text style={styles.currentLimitValue}>
                    {formatLimitCents(windowOf(SPENDING_DAILY)?.limitCents ?? null)}
                  </Text>
                  <Text type="p4" style={styles.currentLimitLabel}>
                    {LL.CardFlow.CardLimits.dailySpending()}
                  </Text>
                </View>
                <View style={styles.currentLimitColumn}>
                  <Text style={styles.currentLimitValue}>
                    {formatLimitCents(windowOf(SPENDING_MONTHLY)?.limitCents ?? null)}
                  </Text>
                  <Text type="p4" style={styles.currentLimitLabel}>
                    {LL.CardFlow.CardLimits.monthlySpending()}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {LL.CardFlow.CardLimits.spendingLimitsTitle()}
              </Text>
              {renderLimitField(
                SPENDING_DAILY,
                'daily-limit-input',
                LL.CardFlow.CardLimits.dailySpending(),
              )}
              {renderLimitField(
                SPENDING_MONTHLY,
                'monthly-limit-input',
                LL.CardFlow.CardLimits.monthlyLimit(),
              )}
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{LL.CardFlow.CardLimits.atmLimitsTitle()}</Text>
              {renderLimitField(
                ATM_DAILY,
                'atm-daily-limit-input',
                LL.CardFlow.CardLimits.dailyAtmLimit(),
              )}
              {renderLimitField(
                ATM_MONTHLY,
                'atm-monthly-limit-input',
                LL.CardFlow.CardLimits.monthlyAtmLimit(),
              )}
            </View>

            <SettingsGroup
              name={LL.CardFlow.CardLimits.transactionTypesTitle()}
              items={[
                renderToggle(
                  SpendingCategory.Online,
                  LL.CardFlow.CardLimits.TransactionTypes.ecommerce(),
                  LL.CardFlow.CardLimits.TransactionTypes.ecommerceDescription(),
                ),
                renderToggle(
                  SpendingCategory.Atm,
                  LL.CardFlow.CardLimits.TransactionTypes.atm(),
                  LL.CardFlow.CardLimits.TransactionTypes.atmDescription(),
                ),
                renderToggle(
                  SpendingCategory.Contactless,
                  LL.CardFlow.CardLimits.TransactionTypes.contactless(),
                  LL.CardFlow.CardLimits.TransactionTypes.contactlessDescription(),
                ),
              ]}
            />
          </>
        )}
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  content: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 40,
    gap: 20,
  },
  section: {
    gap: 20,
  },
  sectionTitle: {
    color: colors.textOnBackground,
    fontSize: 16,
    fontFamily: fonts.bold,
    lineHeight: 24,
  },
  currentLimitsTitle: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
  },
  currentLimitsCard: {
    flexDirection: 'row',
    ...staticSurface(colors),
    borderRadius: radius.default,
    minHeight: 80,
    paddingVertical: 18,
    paddingHorizontal: 10,
    marginTop: groupTitleGap,
  },
  currentLimitColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentLimitValue: {
    color: colors.textOnBackground,
    fontSize: 20,
    fontFamily: fonts.bold,
    lineHeight: 24,
  },
  currentLimitLabel: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 16,
    marginTop: 5,
  },
  controlsFailure: {
    gap: 10,
  },
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 40,
  },
}));
