import { SUCCESS_SHORT_HOLD_MS, SuccessScreen } from '@app/components/success-screen';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { AccountMode } from '@app/types/account';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback } from 'react';

export const ModeSwitchSuccessScreen = () => {
  const navigation =
    useNavigation<
      NativeStackNavigationProp<RootStackParamList, 'selfCustodialModeSwitchSuccess'>
    >();
  const route = useRoute<RouteProp<RootStackParamList, 'selfCustodialModeSwitchSuccess'>>();

  const { LL } = useI18nContext();
  const message =
    route.params.mode === AccountMode.Anon
      ? LL.ModeSwitchSuccessScreen.anon()
      : LL.ModeSwitchSuccessScreen.enhanced();

  const goBack = useCallback(() => navigation.goBack(), [navigation]);

  return <SuccessScreen title={message} holdMs={SUCCESS_SHORT_HOLD_MS} onHoldEnd={goBack} />;
};
