import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { Screen } from '@app/components/screen';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { fonts } from '@app/rne-theme/fonts';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';
import { ScrollView, View } from 'react-native';

export const CardPreapprovedScreen: React.FC = () => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const handleNext = () => {
    navigation.navigate('Primary');
  };

  return (
    <Screen>
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
        <View style={styles.contentContainer}>
          <View style={styles.iconContainer}>
            <View style={styles.iconCircle}>
              <BlinkIcon name={'check-badge'} color={colors.success} size={45} />
            </View>
          </View>

          <Text type="h1" style={styles.welcomeTitle}>
            {LL.CardFlow.Onboarding.CardPreapproved.title()}
          </Text>
        </View>
      </ScrollView>
      <View style={styles.buttonsContainer}>
        <BlinkPrimaryButton
          title={LL.CardFlow.Onboarding.CardPreapproved.buttonText()}
          onPress={handleNext}
        />
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 60,
  },
  contentContainer: {
    alignItems: 'center',
  },
  iconContainer: {
    marginBottom: 15,
  },
  iconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: colors.surfaceInteractive,
    justifyContent: 'center',
    alignItems: 'center',
  },
  welcomeTitle: {
    marginBottom: 16,
    textAlign: 'center',
    fontFamily: fonts.bold,
  },
  buttonsContainer: {
    justifyContent: 'flex-end',
    marginBottom: 14,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
}));
