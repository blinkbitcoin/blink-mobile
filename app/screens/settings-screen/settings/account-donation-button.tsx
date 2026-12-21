import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useI18nContext } from '@app/i18n/i18n-react';
import { getDonationButtonUrl } from '@app/utils/pay-links';
import { useTheme } from '@rn-vui/themed';
import type React from 'react';
import { Linking } from 'react-native';

import { SettingsRow } from '../row';
import { usePayLinks } from './use-pay-links';

export const AccountDonationButton: React.FC = () => {
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const { username, loading } = usePayLinks();

  if (!username) return null;

  return (
    <SettingsRow
      loading={loading}
      title={LL.SettingsScreen.donationButton()}
      leftBlinkIcon="donation-button"
      rightIcon={
        <BlinkIcon accessible={false} name="arrow-square-out" size={20} color={colors.accent} />
      }
      action={() => {
        Linking.openURL(getDonationButtonUrl(username));
      }}
    />
  );
};
