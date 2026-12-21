import { useRemoteConfig } from '@app/config/feature-flags-context';
import { useI18nContext } from '@app/i18n/i18n-react';
import type React from 'react';
import { useCallback } from 'react';
import { Linking } from 'react-native';

import { SettingItemRow } from './setting-item-row';

type ContactSupportRowProps = {
  onPress?: () => void;
  rightIconColor?: string;
};

export const ContactSupportRow: React.FC<ContactSupportRowProps> = ({
  onPress,
  rightIconColor,
}) => {
  const { LL } = useI18nContext();
  const { feedbackEmailAddress } = useRemoteConfig();

  const defaultPress = useCallback(
    () => Linking.openURL(`mailto:${feedbackEmailAddress}`),
    [feedbackEmailAddress],
  );
  const handlePress = onPress ?? defaultPress;

  return (
    <SettingItemRow
      title={LL.AppUpdate.contactSupport()}
      subtitle={feedbackEmailAddress}
      leftIcon="headset"
      rightIconColor={rightIconColor}
      onPress={handlePress}
    />
  );
};
