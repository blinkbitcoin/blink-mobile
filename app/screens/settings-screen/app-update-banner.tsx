import { UpdatePrompt } from '@app/components/app-update/app-update.logic';
import { useAppUpdate } from '@app/components/app-update/app-update-prompt-provider';
import { useI18nContext } from '@app/i18n/i18n-react';
import type React from 'react';

import { SettingsCard } from './settings-card';

/** The mandatory update, kept in view after its popup was dismissed. A suggested update
 *  gets no card: its popup is reminder enough. */
export const AppUpdateBanner: React.FC = () => {
  const { LL } = useI18nContext();
  const { prompt, openStore } = useAppUpdate();

  if (prompt !== UpdatePrompt.Mandatory) return null;

  return (
    <SettingsCard
      title={LL.AppUpdate.title()}
      description={LL.AppUpdate.versionNotSupported()}
      onPress={openStore}
      borderColor="warning"
      titleColor="warning"
      density="row"
    />
  );
};
