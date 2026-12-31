import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { InfoCard, InfoSection, MultiLineField } from '@app/components/card-screen';
import { useI18nContext } from '@app/i18n/i18n-react';
import { useCourierDelivery } from '@app/screens/card-screen/hooks';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { addressToLines, romanizeAddress } from '@app/screens/card-screen/utils';
import { Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useMemo } from 'react';
import { View } from 'react-native';

import { useSharedStepStyles } from './shared-styles';
import { Issue, type IssueType } from './types';

type ConfirmStepProps = {
  issueType: IssueType;
  isVirtualCard: boolean;
  shippingAddress: ShippingAddress;
  /** What the replacement costs, formatted; a physical card's is paid on this step. */
  replacementFee: string;
  /** The last payment found the Card Balance short of the fee. */
  isShortOfBalance: boolean;
  onAddFunds: () => void;
  /** A payment is on its way. */
  isAddFundsDisabled: boolean;
};

export const ConfirmStep: React.FC<ConfirmStepProps> = ({
  issueType,
  isVirtualCard,
  shippingAddress,
  replacementFee,
  isShortOfBalance,
  onAddFunds,
  isAddFundsDisabled,
}) => {
  const sharedStyles = useSharedStepStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const courier = useCourierDelivery();

  const { ReportIssue: reportIssueLL, Confirm: confirmLL } = LL.CardFlow.ReplaceCard;

  const issueTypeLabels = useMemo<Record<IssueType, string>>(
    () => ({
      [Issue.Lost]: reportIssueLL.lostCard(),
      [Issue.Stolen]: reportIssueLL.stolenCard(),
      [Issue.Damaged]: reportIssueLL.damagedCard(),
    }),
    [reportIssueLL],
  );

  const summaryItems = useMemo(() => {
    const items: { label: string; value: string; valueColor?: string }[] = [
      {
        label: confirmLL.issueType(),
        value: issueTypeLabels[issueType],
      },
    ];

    /** The courier row is labelled with the courier itself, as the PRD asks (D126). It
     *  comes with the replacement fee, so it says so rather than a price of its own. */
    if (!isVirtualCard) {
      items.push(
        {
          label: confirmLL.delivery(),
          value: courier.title,
        },
        {
          label: confirmLL.deliveryTime(),
          value: courier.businessDays,
        },
        {
          label: courier.title,
          value: confirmLL.shippingIncluded(),
          valueColor: colors.success,
        },
        {
          label: confirmLL.replacementFee(),
          value: replacementFee,
        },
      );
    }

    return items;
  }, [
    confirmLL,
    issueTypeLabels,
    issueType,
    isVirtualCard,
    courier,
    colors.success,
    replacementFee,
  ]);

  /** A physical card's replacement is paid here, from the Card Balance (D124). */
  const importantItems = isVirtualCard
    ? [confirmLL.samePin()]
    : [confirmLL.paidFromCardBalance({ fee: replacementFee }), confirmLL.samePin()];
  const isShortOfBalanceShown = isShortOfBalance && !isVirtualCard;

  return (
    <>
      <InfoSection title={confirmLL.requestSummary()} items={summaryItems} />

      {isShortOfBalanceShown && (
        <View style={sharedStyles.section}>
          <InfoCard
            title={confirmLL.shortOfBalanceTitle()}
            description={confirmLL.shortOfBalanceDescription({ fee: replacementFee })}
          />
          <BlinkSecondaryButton
            title={LL.CardFlow.CardDashboard.addFunds()}
            onPress={onAddFunds}
            disabled={isAddFundsDisabled}
          />
        </View>
      )}

      {/* As it is sent: in the plain letters Rain ships with, without the name, which the
          replacement does not ask for. */}
      {!isVirtualCard && (
        <View style={sharedStyles.section}>
          <Text style={sharedStyles.sectionTitle}>{confirmLL.shippingAddress()}</Text>
          <MultiLineField
            lines={addressToLines(romanizeAddress(shippingAddress), false)}
            leftIcon="map-pin"
          />
        </View>
      )}

      {/* Only the PIN is known to stay (D122, D126); whether the numbers change and what
          happens to the current card wait for the issuer's answer (P5). */}
      <InfoCard
        title={confirmLL.importantInformation()}
        bulletItems={importantItems}
        showIcon={false}
        size="lg"
      />
    </>
  );
};
