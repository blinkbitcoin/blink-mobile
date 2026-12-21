import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useI18nContext } from '@app/i18n/i18n-react';
import { getPrintableQrCodeUrl } from '@app/utils/pay-links';
import { useTheme } from '@rn-vui/themed';
import { QrCodeIcon } from 'phosphor-react-native';
import type React from 'react';
import { Linking } from 'react-native';

import { SettingsRow } from '../row';
import { usePayLinks } from './use-pay-links';

export const AccountStaticQR: React.FC = () => {
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const { username, loading } = usePayLinks();

  if (!username) return null;

  const qrUrl = getPrintableQrCodeUrl(username);

  return (
    <SettingsRow
      loading={loading}
      title={LL.SettingsScreen.staticQr()}
      subtitleShorter={true}
      leftBlinkIcon={<QrCodeIcon size={20} color={colors.textOnBackground} />}
      rightIcon={
        <BlinkIcon accessible={false} name="arrow-square-out" size={20} color={colors.accent} />
      }
      action={() => {
        Linking.openURL(qrUrl);
      }}
    />
  );
};
