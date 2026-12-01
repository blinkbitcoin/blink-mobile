import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';

import { SettingsRow } from '../row';

export const OnDeviceSecuritySetting: React.FC = () => {
  const { LL } = useI18nContext();
  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const securityAction = async () => {
    const isBiometricsEnabled = await KeyStoreWrapper.getIsBiometricsEnabled();
    const isPinEnabled = await KeyStoreWrapper.getIsPinEnabled();

    navigate('security', {
      mIsBiometricsEnabled: isBiometricsEnabled,
      mIsPinEnabled: isPinEnabled,
    });
  };

  return (
    <SettingsRow
      title={LL.common.onDeviceSecurity()}
      leftGaloyIcon="shield"
      action={securityAction}
    />
  );
};
