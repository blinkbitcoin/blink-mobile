import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { type Feature, FeatureItem } from '@app/components/card-screen';
import { Screen } from '@app/components/screen';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';

import { radius } from '@app/rne-theme/radius';
import { staticSurface } from '@app/rne-theme/surfaces';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text } from '@rn-vui/themed';
import * as React from 'react';
import { ScrollView, View } from 'react-native';

export const CardDetailsScreen: React.FC = () => {
  const styles = useStyles();
  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const FEATURES: Feature[] = React.useMemo(
    () => [
      {
        icon: 'graph' as const,
        title: LL.CardFlow.Onboarding.CardDetails.features.accountManager(),
      },
      {
        icon: 'headset' as const,
        title: LL.CardFlow.Onboarding.CardDetails.features.support(),
      },
      {
        icon: 'refresh' as const,
        title: LL.CardFlow.Onboarding.CardDetails.features.onchainDeposits(),
      },
      {
        icon: 'btc-hand' as const,
        title: LL.CardFlow.Onboarding.CardDetails.features.circularEconomies(),
      },
    ],
    [LL],
  );

  const handleNext = () => {
    navigation.navigate('cardOnboardingSubscribeScreen');
  };

  return (
    <Screen>
      <View style={styles.container}>
        <View style={styles.topSpacer} />
        <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
          <View style={styles.cardContainer}>
            {FEATURES.map((feature) => (
              <FeatureItem key={`feature-${feature.icon}`} feature={feature} />
            ))}
            <Text type="p2">{LL.CardFlow.Onboarding.CardDetails.andMore()}</Text>
          </View>
        </ScrollView>

        <View style={styles.buttonsContainer}>
          <BlinkPrimaryButton
            title={LL.CardFlow.Onboarding.CardDetails.buttonText()}
            onPress={handleNext}
          />
        </View>
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flex: 1,
  },
  topSpacer: {
    marginTop: 30,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  cardContainer: {
    ...staticSurface(colors),
    borderRadius: radius.default,
    padding: 15,
    gap: 30,
  },
  buttonsContainer: {
    justifyContent: 'flex-end',
    marginBottom: 14,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
}));
