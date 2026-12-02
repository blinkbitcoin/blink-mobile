import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { Screen } from '@app/components/screen';
import { CompletedTextAnimation, SuccessIconAnimation } from '@app/components/success-animation';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { AccountMode } from '@app/types/account';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text } from '@rn-vui/themed';
import { useEffect } from 'react';
import { View } from 'react-native';

const CALLBACK_DELAY = 3000;

export const ModeSwitchSuccessScreen = () => {
  const styles = useStyles();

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

  useEffect(() => {
    const timeout = setTimeout(() => navigation.goBack(), CALLBACK_DELAY);
    return () => clearTimeout(timeout);
  }, [navigation]);

  return (
    <Screen preset="scroll" style={styles.screen} headerShown={false}>
      <View style={styles.container}>
        <SuccessIconAnimation>
          <BlinkIcon name={'payment-success'} size={128} />
        </SuccessIconAnimation>
        <CompletedTextAnimation>
          <Text type="h2" style={styles.successText}>
            {message}
          </Text>
        </CompletedTextAnimation>
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(() => ({
  successText: {
    marginTop: 20,
    paddingHorizontal: 20,
    textAlign: 'center',
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  screen: {
    flexGrow: 1,
  },
}));
