import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BackendFeatureGate } from '@app/components/backend-feature-gate';
import { BlinkCard } from '@app/components/blink-card';
import {
  CardActionButtons,
  CardBalanceSection,
  CardTransactionsSection,
} from '@app/components/card-screen';
import { headerIconTouchArea, headerRightNoGlass } from '@app/components/header-no-glass';
import { Screen } from '@app/components/screen';
import { useDevScenario } from '@app/config/dev-scenario';
import { useCardActivation, useCardBalance, useCardData } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { CARD } from '@app/types/amounts';
import { toastShow } from '@app/utils/toast';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';
import { isCardFrozen } from '../utils/card-display';

import { useCardFreeze, useCardTransactions } from './hooks';

const EmptyScreen = ({ message }: { message: string }) => {
  const styles = useStyles();
  return (
    <Screen preset="scroll" style={styles.screen}>
      <View style={styles.emptyState}>
        <Text style={styles.emptyStateText}>{message}</Text>
      </View>
    </Screen>
  );
};

const CardDashboardScreenContent: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isFocused = useIsFocused();
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const { card, usableCard, loading: cardLoading, error: cardError } = useCardData();
  const { balancePrimary, balanceSecondary, error: balanceError } = useCardBalance({ skip: !card });
  const {
    transactions,
    loading: txLoading,
    handleLoadMore,
    fetchingMore,
    refetch,
  } = useCardTransactions(card?.id);

  const { handleFreeze, loading: freezeLoading } = useCardFreeze();
  const {
    isPending: isActivationPending,
    isWaiting: isActivationWaiting,
    isReadStalled: isActivationReadStalled,
    redirect: redirectToActivation,
  } = useCardActivation();

  /** The dashboard opens once the activation is done. A member still in it, sent here by
   *  a link or a notification, goes on to the step they are at. */
  useFocusEffect(
    useCallback(() => {
      if (isActivationPending) redirectToActivation();
    }, [isActivationPending, redirectToActivation]),
  );

  const handleSettingsPress = useCallback(() => {
    navigation.navigate('cardSettingsScreen');
  }, [navigation]);

  /** Add funds is the Transfer into the Card Balance (D82). */
  const openAddFunds = useCallback(() => {
    navigation.navigate('conversionDetails', { destination: CARD });
  }, [navigation]);

  useEffect(() => {
    navigation.setOptions(
      headerRightNoGlass(() => (
        <TouchableOpacity
          style={styles.headerRight}
          onPress={handleSettingsPress}
          accessibilityLabel={LL.CardFlow.CardSettings.title()}
        >
          <BlinkIcon name="settings" size={24} color={colors.textOnBackground} />
        </TouchableOpacity>
      )),
    );
  }, [navigation, styles.headerRight, colors.textOnBackground, handleSettingsPress, LL]);

  const devScenario = useDevScenario();
  const openedDevInvest = useRef(false);

  useEffect(() => {
    if (!__DEV__ || !isFocused || openedDevInvest.current) return;
    if (devScenario === 'card:invest') {
      openedDevInvest.current = true;
      navigation.navigate('cardOnboardingWelcomeInvestScreen');
    } else if (devScenario === 'card:invest:pending') {
      openedDevInvest.current = true;
      navigation.navigate('cardOnboardingDepositPendingScreen');
    } else if (
      devScenario === 'card:invest:transfer' ||
      devScenario === 'card:invest:invoice-fail' ||
      devScenario === 'card:invest:no-deposit'
    ) {
      openedDevInvest.current = true;
      navigation.navigate('cardOnboardingTransferInvestScreen', {
        selectedAmountUsd: 25_000,
        settlementSats: 25_000_000,
      });
    } else if (devScenario === 'card:invest:split') {
      openedDevInvest.current = true;
      navigation.navigate('cardOnboardingInsufficientBalanceScreen', {
        selectedAmountUsd: 25_000,
      });
    } else if (devScenario === 'card:invest:covered') {
      openedDevInvest.current = true;
      navigation.navigate('cardOnboardingTransferInvestScreen', {
        selectedAmountUsd: 25_000,
        settlementSats: 25_000_000,
      });
      navigation.navigate('cardOnboardingInsufficientBalanceScreen', {
        selectedAmountUsd: 25_000,
      });
    } else if (devScenario === 'card:shipping-address') {
      openedDevInvest.current = true;
      navigation.navigate('cardShippingAddressScreen');
    } else if (devScenario === 'card:add-to-wallet') {
      openedDevInvest.current = true;
      navigation.navigate('cardAddToMobileWalletScreen', {
        lastFour: '4242',
        cardId: 'card-1',
      });
    }
  }, [isFocused, devScenario, navigation]);

  useEffect(() => {
    if (isFocused) refetch();
  }, [isFocused, refetch]);

  const handleRefresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const handleScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
      const distanceFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
      if (distanceFromBottom < 300) handleLoadMore();
    },
    [handleLoadMore],
  );

  const lastErrorRef = useRef<string | null>(null);
  useEffect(() => {
    const error = cardError || balanceError;
    if (error && error.message !== lastErrorRef.current) {
      lastErrorRef.current = error.message;
      toastShow({ message: error.message, LL });
    }
    if (!error) lastErrorRef.current = null;
  }, [cardError, balanceError, LL]);

  /** An activation read that stalled is waited no longer: the dashboard shows as before
   *  the flow, and a member still in it goes on to their step once the read answers. */
  const isActivationReadInTime = isActivationWaiting && !isActivationReadStalled;
  const isLoading = cardLoading || isActivationReadInTime || isActivationPending;
  if (isLoading) {
    return (
      <Screen preset="scroll" style={styles.screen}>
        <ActivityIndicator style={styles.loader} color={colors.accent} />
      </Screen>
    );
  }

  if (!card) return <EmptyScreen message={LL.CardFlow.CardDashboard.noCardAvailable()} />;

  if (!usableCard) return <EmptyScreen message={LL.CardFlow.CardDashboard.cardNotUsable()} />;

  const cardNumber = card.lastFour;
  const isFrozen = isCardFrozen(card.status);

  return (
    <Screen style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        onMomentumScrollEnd={handleScrollEnd}
        refreshControl={
          <RefreshControl
            refreshing={txLoading && isFocused}
            onRefresh={handleRefresh}
            colors={[colors.accent]}
            tintColor={colors.accent}
          />
        }
      >
        <BlinkCard cardId={card?.id} cardNumber={cardNumber} validThruDate="" isFrozen={isFrozen} />

        <CardBalanceSection
          balancePrimary={balancePrimary}
          balanceSecondary={balanceSecondary}
          isDisabled={isFrozen}
          onAddFunds={openAddFunds}
        />

        <CardActionButtons
          isFrozen={isFrozen}
          freezeLoading={freezeLoading}
          onDetails={() => navigation.navigate('cardDetailsScreen')}
          onFreeze={() => handleFreeze(card.id, card.status)}
          onSetLimits={() => navigation.navigate('cardLimitsScreen')}
          onStatements={() => navigation.navigate('cardStatementsScreen')}
        />

        <CardTransactionsSection
          groups={transactions}
          onTransactionPress={(transactionId) =>
            navigation.navigate('cardTransactionDetailsScreen', {
              transactionId,
              cardId: card.id,
            })
          }
        />

        {fetchingMore && <ActivityIndicator style={styles.loadMore} color={colors.accent} />}
      </ScrollView>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  screen: {
    backgroundColor: colors.backgroundDefault,
  },
  content: {
    paddingTop: 16,
    paddingBottom: 40,
  },
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 40,
  },
  emptyStateText: {
    fontSize: 16,
    color: colors.textDisabled,
  },
  loadMore: {
    marginTop: 16,
  },
  // 48dp box around the 24dp icon (was 40dp from padding): the margin gives back 4dp.
  headerRight: {
    ...headerIconTouchArea,
    marginRight: 12,
  },
}));

export const CardDashboardScreen: React.FC = () => {
  const { LL } = useI18nContext();
  return (
    <BackendFeatureGate
      featureName={LL.BackendFeatureGate.featureCard()}
      icon={<BlinkIcon accessible={false} name="physical-card" size={64} />}
    >
      <CardDashboardScreenContent />
    </BackendFeatureGate>
  );
};
