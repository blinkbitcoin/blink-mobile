import {
  MultiLineField,
  SelectableOptionRow,
  ShippingAddressForm,
} from '@app/components/card-screen';
import { CheckboxRow } from '@app/components/checkbox-row';
import { useRemoteConfig } from '@app/config/feature-flags-context';
import { WalletCurrency } from '@app/graphql/generated';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useI18nContext } from '@app/i18n/i18n-react';
import { Delivery, type DeliveryType, type ShippingAddress } from '@app/screens/card-screen/types';
import { addressToLines } from '@app/screens/card-screen/utils';
import { SettingsGroup } from '@app/screens/settings-screen/group';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

import { useSharedStepStyles } from './shared-styles';

type DeliveryStepProps = {
  selectedDelivery: DeliveryType | null;
  onSelectDelivery: (delivery: DeliveryType) => void;
  hasRegisteredAddress: boolean;
  registeredAddress: ShippingAddress;
  useRegisteredAddress: boolean;
  onToggleUseRegisteredAddress: () => void;
  customAddress: ShippingAddress;
  onCustomAddressChange: (address: ShippingAddress) => void;
};

export const DeliveryStep: React.FC<DeliveryStepProps> = ({
  selectedDelivery,
  onSelectDelivery,
  hasRegisteredAddress,
  registeredAddress,
  useRegisteredAddress,
  onToggleUseRegisteredAddress,
  customAddress,
  onCustomAddressChange,
}) => {
  const sharedStyles = useSharedStepStyles();
  const localStyles = useLocalStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const { replaceCardDeliveryConfig } = useRemoteConfig();
  const { formatCurrency } = useDisplayCurrency();

  const { Delivery: deliveryLL } = LL.CardFlow.ReplaceCard;

  const getDays = (type: DeliveryType) => {
    const config = replaceCardDeliveryConfig[type];
    return deliveryLL.businessDays({
      day1: config.minDays.toString(),
      day2: config.maxDays.toString(),
    });
  };

  const getPrice = (type: DeliveryType) => {
    const { priceUsd } = replaceCardDeliveryConfig[type];
    return priceUsd === 0
      ? deliveryLL.free()
      : formatCurrency({ amountInMajorUnits: priceUsd, currency: WalletCurrency.Usd });
  };

  return (
    <>
      <SettingsGroup
        containerStyle={sharedStyles.settingsGroupContainer}
        dividerStyle={sharedStyles.dividerStyle}
        items={[
          () => (
            <SelectableOptionRow
              icon="delivery"
              iconColor={colors.textMuted}
              title={deliveryLL.standardDelivery()}
              subtitle={getDays(Delivery.Standard)}
              value={getPrice(Delivery.Standard)}
              valueColor={colors.staticSuccess}
              isSelected={selectedDelivery === Delivery.Standard}
              onPress={() => onSelectDelivery(Delivery.Standard)}
            />
          ),
          () => (
            <SelectableOptionRow
              icon="lightning"
              iconColor={colors.textMuted}
              title={deliveryLL.expressDelivery()}
              subtitle={getDays(Delivery.Express)}
              value={getPrice(Delivery.Express)}
              valueColor={colors.textOnBackground}
              isSelected={selectedDelivery === Delivery.Express}
              onPress={() => onSelectDelivery(Delivery.Express)}
            />
          ),
        ]}
      />

      {hasRegisteredAddress && useRegisteredAddress && (
        <View style={sharedStyles.section}>
          <Text style={sharedStyles.sectionTitle}>{deliveryLL.shippingAddress()}</Text>
          <MultiLineField lines={addressToLines(registeredAddress, false)} leftIcon="map-pin" />
        </View>
      )}

      <View style={localStyles.checkboxFormGroup}>
        {hasRegisteredAddress && (
          <CheckboxRow
            label={deliveryLL.useRegisteredAddress()}
            isChecked={useRegisteredAddress}
            onPress={onToggleUseRegisteredAddress}
          />
        )}

        {!useRegisteredAddress && (
          <ShippingAddressForm
            address={customAddress}
            onAddressChange={onCustomAddressChange}
            showFullName={false}
          />
        )}
      </View>
    </>
  );
};

const useLocalStyles = makeStyles(() => ({
  checkboxFormGroup: {
    gap: 17,
  },
}));
