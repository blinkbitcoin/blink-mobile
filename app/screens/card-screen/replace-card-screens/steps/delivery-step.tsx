import {
  PrivacyTipCard,
  SelectableOptionRow,
  ShippingAddressForm,
} from '@app/components/card-screen';
import { useI18nContext } from '@app/i18n/i18n-react';
import { useCourierDelivery } from '@app/screens/card-screen/hooks';
import { KycAddressChoice } from '@app/screens/card-screen/kyc-address-choice';
import { Delivery, type DeliveryType, type ShippingAddress } from '@app/screens/card-screen/types';
import { SettingsGroup } from '@app/screens/settings-screen/group';
import { useTheme } from '@rn-vui/themed';
import type React from 'react';

import { useSharedStepStyles } from './shared-styles';

type DeliveryStepProps = {
  selectedDelivery: DeliveryType;
  onSelectDelivery: (delivery: DeliveryType) => void;
  kycAddress: ShippingAddress | null;
  useKycAddress: boolean;
  onToggleUseKycAddress: () => void;
  customAddress: ShippingAddress;
  onCustomAddressChange: (address: ShippingAddress) => void;
  onFormValidityChange?: (isValid: boolean) => void;
};

export const DeliveryStep: React.FC<DeliveryStepProps> = ({
  selectedDelivery,
  onSelectDelivery,
  kycAddress,
  useKycAddress,
  onToggleUseKycAddress,
  customAddress,
  onCustomAddressChange,
  onFormValidityChange,
}) => {
  const sharedStyles = useSharedStepStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const courier = useCourierDelivery();

  const deliveryLL = LL.CardFlow.Delivery;

  return (
    <>
      {/* Snail mail is shown greyed and not offered: cards ship by courier. */}
      <SettingsGroup
        containerStyle={sharedStyles.settingsGroupContainer}
        dividerStyle={sharedStyles.dividerStyle}
        items={[
          () => (
            <SelectableOptionRow
              icon="delivery"
              iconColor={colors.textMuted}
              title={deliveryLL.snailMail()}
              subtitle={deliveryLL.snailMailUnavailable()}
              isSelected={false}
              isDisabled
            />
          ),
          () => (
            <SelectableOptionRow
              icon="lightning"
              iconColor={colors.textMuted}
              title={courier.title}
              subtitle={courier.businessDays}
              /** blink-card's fee covers the shipping, as Confirm says, so no courier
               *  price of its own is shown next to it. */
              value={LL.CardFlow.ReplaceCard.Confirm.shippingIncluded()}
              valueColor={colors.success}
              isSelected={selectedDelivery === Delivery.Courier}
              onPress={() => onSelectDelivery(Delivery.Courier)}
            />
          ),
        ]}
      />

      <PrivacyTipCard />

      <KycAddressChoice
        kycAddress={kycAddress}
        isKycAddressUsed={useKycAddress}
        onToggle={onToggleUseKycAddress}
      >
        <ShippingAddressForm
          address={customAddress}
          onAddressChange={onCustomAddressChange}
          onValidityChange={onFormValidityChange}
          showFullName={false}
        />
      </KycAddressChoice>
    </>
  );
};
