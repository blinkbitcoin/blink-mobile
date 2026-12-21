import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useAppConfig, useClipboard } from '@app/hooks';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import { useLoginMethods } from '@app/screens/settings-screen/account/login-methods-hook';
import { AccountType } from '@app/types/wallet';
import { useTheme } from '@rn-vui/themed';
import type React from 'react';

import { SettingsRow } from '../row';

export const PhoneLnAddress: React.FC = () => {
  const { appConfig } = useAppConfig();
  const {
    theme: { colors },
  } = useTheme();
  const hostName = appConfig.blinkInstance.lnAddressHostname;

  const { activeAccount } = useAccountRegistry();
  const { loading, phone, phoneVerified } = useLoginMethods();
  const { LL } = useI18nContext();
  const { copyToClipboard } = useClipboard();

  if (activeAccount?.type === AccountType.SelfCustodial) return null;
  if (!phoneVerified || !phone) return null;

  const lnAddress = `${phone}@${hostName}`;

  return (
    <SettingsRow
      loading={loading}
      title={lnAddress}
      leftBlinkIcon="phone"
      rightIcon={<BlinkIcon accessible={false} name="copy-paste" size={20} color={colors.accent} />}
      action={() =>
        copyToClipboard({
          content: lnAddress,
          message: LL.BlinkAddressScreen.copiedLightningAddressToClipboard(),
        })
      }
    />
  );
};
