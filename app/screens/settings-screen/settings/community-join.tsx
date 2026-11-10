import { TELEGRAM_COMMUNITY_URL } from '@app/components/contact-modal/contact-modal';
import { useI18nContext } from '@app/i18n/i18n-react';
import type React from 'react';
import { Linking } from 'react-native';

import { SettingsRow } from '../row';

export const JoinCommunitySetting: React.FC = () => {
  const { LL } = useI18nContext();

  return (
    <SettingsRow
      title={LL.support.joinTheCommunity()}
      leftBlinkIcon="people"
      action={() => Linking.openURL(TELEGRAM_COMMUNITY_URL)}
    />
  );
};
