import { useEffectiveLanguage } from '@app/hooks/use-effective-language';
import { useI18nContext } from '@app/i18n/i18n-react';
import { LocaleToTranslateLanguageSelector } from '@app/i18n/mapping';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { getLanguageFromString } from '@app/utils/locale-detector';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';

import { SettingsRow } from '../row';

export const LanguageSetting: React.FC = () => {
  const { LL } = useI18nContext();
  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { language: serverLanguage, loading } = useEffectiveLanguage();

  const language = getLanguageFromString(serverLanguage);
  const languageValue =
    !language || language === 'DEFAULT'
      ? LL.SettingsScreen.setByOs()
      : (LocaleToTranslateLanguageSelector[language] ?? language);

  return (
    <SettingsRow
      loading={loading}
      title={`${LL.common.language()}: ${languageValue}`}
      leftBlinkIcon="translate"
      action={() => navigate('language')}
    />
  );
};
