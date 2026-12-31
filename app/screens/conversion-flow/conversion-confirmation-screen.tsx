import { BlinkIcon } from '@app/components/atomic/blink-icon';
import BlinkSliderButton from '@app/components/atomic/blink-slider-button/blink-slider-button';
import { CurrencyPill, useEqualPillWidth } from '@app/components/atomic/currency-pill';
import { Screen } from '@app/components/screen';
import { useConversionScreenQuery, WalletCurrency } from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { getBtcWallet, getUsdWallet } from '@app/graphql/wallets-utils';
import { SATS_PER_BTC, usePriceConversion } from '@app/hooks';
import { useActiveWallet } from '@app/hooks/use-active-wallet';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useIntraLedgerConversion } from '@app/hooks/use-intra-ledger-conversion';
import { useI18nContext } from '@app/i18n/i18n-react';
import { resumeLockDecision } from '@app/navigation/resume-lock-decision';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { fonts } from '@app/rne-theme/fonts';
import { staticSurface } from '@app/rne-theme/surfaces';
import { CARD, toBtcMoneyAmount } from '@app/types/amounts';
import type { WalletDescriptor } from '@app/types/wallets.types';
import {
  CommonActions,
  type NavigationProp,
  type RouteProp,
  useIsFocused,
  useNavigation,
} from '@react-navigation/native';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus, TouchableOpacity, View } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import { CardMoveConfirmationModal } from './card-move-confirmation-modal';
import { ConversionFeeRow } from './conversion-fee-row';
import { useCardTopUp, useCardWithdrawal, useSelfCustodialConversion } from './hooks';
import { CardMoveOutcome } from './hooks/card-move';
import { settlementCurrencyOf, type TransferBalance } from './transfer-balances';

type Props = {
  route: RouteProp<RootStackParamList, 'conversionConfirmation'>;
};

/** The app's states in which nothing on screen is seen: in the background, or covered
 *  by the system on its way there. */
const OUT_OF_VIEW_APP_STATES: readonly AppStateStatus[] = ['background', 'inactive'];
const isAppInForeground = () =>
  !OUT_OF_VIEW_APP_STATES.some((state) => state === AppState.currentState);

export const ConversionConfirmationScreen: React.FC<Props> = ({ route }) => {
  // Catches horizontal drags around the slide-to-confirm button, so the screen's
  // swipe-back cannot fire mid-slide (#3240). It needs no callbacks.
  const sliderAreaPan = usePanGesture();

  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();
  const navigation = useNavigation<NavigationProp<RootStackParamList, 'conversionConfirmation'>>();

  const { formatMoneyAmount, displayCurrency, moneyAmountToDisplayCurrencyString } =
    useDisplayCurrency();
  const { convertMoneyAmount } = usePriceConversion();

  const { fromBalance, toBalance, moneyAmount, drainConversion } = route.params;
  const fromCurrency = settlementCurrencyOf(fromBalance);
  const toCurrency = settlementCurrencyOf(toBalance);
  const isCardTopUp = toBalance === CARD;
  const isCardWithdrawal = fromBalance === CARD;
  const isCardMove = isCardTopUp || isCardWithdrawal;
  /** Sats into or out of a bitcoin Card Balance move as they are, so the amount on the
   *  other side is exact rather than an estimate (design 160). */
  const isSameCurrency = fromCurrency === toCurrency;
  const isAuthed = useIsAuthed();
  const { isSelfCustodial, wallets: activeWallets } = useActiveWallet();

  const { LL } = useI18nContext();
  const { widthStyle: pillWidthStyle, onPillLayout } = useEqualPillWidth();

  const { data } = useConversionScreenQuery({
    fetchPolicy: 'cache-first',
    skip: !isAuthed || isSelfCustodial,
  });

  const selfCustodialBtcWallet = activeWallets.find((w) => w.walletCurrency === WalletCurrency.Btc);
  const selfCustodialUsdWallet = activeWallets.find((w) => w.walletCurrency === WalletCurrency.Usd);
  const btcWallet = isSelfCustodial
    ? selfCustodialBtcWallet && {
        id: selfCustodialBtcWallet.id,
        balance: selfCustodialBtcWallet.balance.amount,
        walletCurrency: selfCustodialBtcWallet.walletCurrency,
      }
    : getBtcWallet(data?.me?.defaultAccount?.wallets);
  const usdWallet = isSelfCustodial
    ? selfCustodialUsdWallet && {
        id: selfCustodialUsdWallet.id,
        balance: selfCustodialUsdWallet.balance.amount,
        walletCurrency: selfCustodialUsdWallet.walletCurrency,
      }
    : getUsdWallet(data?.me?.defaultAccount?.wallets);

  const btcToUsdRate = useMemo(() => {
    if (!convertMoneyAmount) return null;

    const oneBtc = toBtcMoneyAmount(SATS_PER_BTC);
    const usdEquivalent = convertMoneyAmount(oneBtc, WalletCurrency.Usd);

    return formatMoneyAmount({
      moneyAmount: usdEquivalent,
      isApproximate: false,
    });
  }, [convertMoneyAmount, formatMoneyAmount]);

  /** The card move sent from here keeps that the member saw how it ended: until then,
   *  the next swipe shows it again instead of moving anything. */
  const markCardMoveShown = useRef<(() => Promise<void>) | undefined>(undefined);

  /** Resets to Home with the success screen on top, dropping the convert screens. A migration
   *  conversion tags the success screen so it hands off to the migration entry (as the Settings
   *  row does) instead of ending on Home. A card move blink-card still has to finish is
   *  shown on its way. */
  const showSuccess = (outcome: CardMoveOutcome) => {
    markCardMoveShown.current?.();
    navigation.dispatch((state) => {
      const isOnItsWay = outcome === CardMoveOutcome.OnItsWay;
      const params = {
        ...(drainConversion ? { returnTo: drainConversion } : {}),
        ...(isOnItsWay ? { isOnItsWay } : {}),
      };
      const hasParams = Object.keys(params).length > 0;
      const routes = [
        { name: 'Primary' },
        { name: 'conversionSuccess', ...(hasParams ? { params } : {}) },
      ];
      return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
    });
  };

  /** The member sees this screen: it's in front, with the app in the foreground, and no
   *  app lock is being decided that may yet cover it. Only then is an outcome shown, and
   *  only then does it count as seen. */
  const isInFrontNow = () => {
    const isOnScreen = navigation.isFocused() && isAppInForeground();
    return isOnScreen && !resumeLockDecision.isDeciding();
  };

  /** For a card move's message or question: waits out a lock being decided, so it reaches
   *  this screen once the lock let it be, or nobody if the lock covered it. */
  const isInFront = async () => {
    await resumeLockDecision.whenDecided();
    return navigation.isFocused() && isAppInForeground();
  };

  /** A move that ends while another screen covers this one, such as the lock screen after
   *  a minute away, or while the app is in the background, shows its success once this
   *  one is back in view. One that ends after the member left this confirmation leaves
   *  them where they are. Until it shows, the slider takes no other swipe: the move is
   *  done. */
  const pendingSuccess = useRef<CardMoveOutcome | undefined>(undefined);
  const [isSuccessPending, setIsSuccessPending] = useState(false);
  const showSuccessLatest = useRef(showSuccess);
  useEffect(() => {
    showSuccessLatest.current = showSuccess;
  });
  const navigateToSuccess = (outcome: CardMoveOutcome = CardMoveOutcome.Done) => {
    if (isInFrontNow()) {
      showSuccess(outcome);
      return;
    }
    pendingSuccess.current = outcome;
    setIsSuccessPending(true);
  };
  useEffect(() => {
    const showPendingSuccess = () => {
      const outcome = pendingSuccess.current;
      const isInView = navigation.isFocused() && isAppInForeground();
      const isShowable = outcome !== undefined && isInView && !resumeLockDecision.isDeciding();
      if (!isShowable) return;
      pendingSuccess.current = undefined;
      showSuccessLatest.current(outcome);
    };
    /** Looked at on the next tick: back from the background, the app lock has started
     *  deciding by then, and once it decided, a lock it raised is in front. */
    let nextLook: ReturnType<typeof setTimeout> | undefined;
    const showPendingSuccessNextTick = () => {
      clearTimeout(nextLook);
      nextLook = setTimeout(showPendingSuccess, 0);
    };
    const showPendingSuccessOnceActive = (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') showPendingSuccessNextTick();
    };
    const showPendingSuccessOnceDecided = () => {
      if (!resumeLockDecision.isDeciding()) showPendingSuccessNextTick();
    };
    const stopFocus = navigation.addListener('focus', showPendingSuccess);
    const appState = AppState.addEventListener('change', showPendingSuccessOnceActive);
    const stopLockDecision = resumeLockDecision.subscribe(showPendingSuccessOnceDecided);
    return () => {
      stopFocus();
      appState.remove();
      stopLockDecision();
      clearTimeout(nextLook);
    };
  }, [navigation]);
  /** A held move's question shows only while this screen is the one in front: never over
   *  the lock screen. */
  const isScreenFocused = useIsFocused();

  const nonCustodialConversion = useSelfCustodialConversion({
    fromCurrency,
    moneyAmount,
    enabled: isSelfCustodial,
    onSuccess: navigateToSuccess,
  });

  const intraLedgerConversion = useIntraLedgerConversion({ onSuccess: navigateToSuccess });
  const cardTopUp = useCardTopUp({ onSuccess: navigateToSuccess, isInFront });
  const cardWithdrawal = useCardWithdrawal({ onSuccess: navigateToSuccess, isInFront });

  /** A card move's sats, priced once when the confirmation opens. A retry after a lost
   *  answer then goes out with the same sats, so it pays the same invoice or asks for the
   *  same withdrawal instead of reading as a new move when the price has moved. */
  const [cardMoveSats, setCardMoveSats] = useState<number>();
  const isCardMovePriced = cardMoveSats !== undefined;
  /** A price that can't convert the amount yet gives no sats, and the next one is tried.
   *  Priced during the render, once: the guard keeps it from running again. */
  const isCardMoveToPrice = isCardMove && !isCardMovePriced;
  const openingSats =
    isCardMoveToPrice && convertMoneyAmount
      ? convertMoneyAmount(moneyAmount, WalletCurrency.Btc).amount
      : undefined;
  const isOpeningPriceable = openingSats !== undefined && Number.isFinite(openingSats);
  if (isOpeningPriceable) setCardMoveSats(openingSats);
  const isCardMovePricing = isCardMove && !isCardMovePriced;

  const activeConversion = (() => {
    if (isSelfCustodial) return nonCustodialConversion;
    if (isCardTopUp) return cardTopUp;
    if (isCardWithdrawal) return cardWithdrawal;
    return intraLedgerConversion;
  })();
  const isLoading = activeConversion.loading;
  /** The card move this confirmation sends, which can hold for the member's go-ahead. */
  const activeCardMove = (() => {
    if (isCardTopUp) return cardTopUp;
    if (isCardWithdrawal) return cardWithdrawal;
    return undefined;
  })();
  const shownCardMoveQuestion = isScreenFocused ? activeCardMove?.confirmation : undefined;
  const retryEarlierCardMove = isCardWithdrawal ? cardWithdrawal.retryEarlier : undefined;
  const outcomeShown = activeCardMove?.outcomeShown;
  useEffect(() => {
    markCardMoveShown.current = outcomeShown;
  }, [outcomeShown]);

  if ((!isSelfCustodial && !data?.me) || !usdWallet || !btcWallet || !convertMoneyAmount) {
    // TODO: handle errors and or provide some loading state
    return null;
  }

  const walletOf = (currency: WalletCurrency): WalletDescriptor<WalletCurrency> =>
    currency === WalletCurrency.Btc
      ? { id: btcWallet.id, currency: WalletCurrency.Btc }
      : { id: usdWallet.id, currency: WalletCurrency.Usd };
  const fromWallet = walletOf(fromCurrency);
  const toWallet = walletOf(toCurrency);

  /** A card move goes out in the sats priced on open, any other move in the amount
   *  entered. */
  const movedAmount = isCardMovePriced ? toBtcMoneyAmount(cardMoveSats) : moneyAmount;
  const fromAmount = convertMoneyAmount(movedAmount, fromCurrency);
  /** A self-custodial transfer shows what its quote delivers once it has one: from 0.32
   *  the provider rounds dollars down to the cent, under the amount entered. A card move
   *  is custodial and goes out in its own sats, so a quote never sets it. */
  const quotedToAmount = isCardMove ? undefined : nonCustodialConversion.toAmount;
  const toAmount = quotedToAmount ?? convertMoneyAmount(movedAmount, toCurrency);

  const balanceLabels: Record<TransferBalance, string> = {
    [WalletCurrency.Btc]: LL.common.bitcoin(),
    [WalletCurrency.Usd]: LL.common.dollar(),
    [CARD]: LL.common.card(),
  };
  const fromWalletLabel = balanceLabels[fromBalance];
  const toWalletLabel = balanceLabels[toBalance];

  /** A top-up from the Dollar wallet fixes the sats, and the wallet pays them at its own
   *  rate, so the dollars it takes are an estimate. */
  const isFromAmountApproximate = isCardTopUp && !isSameCurrency;
  const fromWalletBalanceFormatted = formatMoneyAmount({
    moneyAmount: fromAmount,
    isApproximate: isFromAmountApproximate,
  });
  const fromSatsFormatted =
    fromCurrency === WalletCurrency.Usd && displayCurrency === WalletCurrency.Usd
      ? null
      : moneyAmountToDisplayCurrencyString({
          moneyAmount: fromAmount,
          isApproximate: true,
        });

  /** The sats a top-up of the card buys are fixed, so they are exact like any sats moved
   *  as they are. */
  const isToAmountApproximate = !isSameCurrency && !isCardTopUp;
  const toWalletBalanceFormatted = formatMoneyAmount({
    moneyAmount: toAmount,
    isApproximate: isToAmountApproximate,
  });
  const isToAlreadyInDisplayCurrency =
    toCurrency === WalletCurrency.Usd && displayCurrency === WalletCurrency.Usd;
  const isToDisplayAmountShown = isToAmountApproximate && !isToAlreadyInDisplayCurrency;
  const toSatsFormatted = isToDisplayAmountShown
    ? moneyAmountToDisplayCurrencyString({
        moneyAmount: toAmount,
        isApproximate: true,
      })
    : null;

  /** The estimate on screen: the receiving side, or the dollars a top-up of the card
   *  takes. */
  const isEstimateShown = isToAmountApproximate || isFromAmountApproximate;
  const estimateCurrency = isFromAmountApproximate ? fromCurrency : toCurrency;
  const isBitcoinEstimate = estimateCurrency === WalletCurrency.Btc;
  const estimateInfo = isBitcoinEstimate
    ? LL.ConversionConfirmationScreen.infoBitcoin()
    : LL.ConversionConfirmationScreen.infoDollar();

  const payWallet = async () => {
    /** A move that is done only waits to show its success. */
    const isMoveDone = pendingSuccess.current !== undefined;
    if (isMoveDone) return;
    if (isSelfCustodial) {
      /** A failed conversion invalidates the pinned quote, so the next swipe
       *  retries the quote instead of stranding a permanently disabled slider. */
      if (nonCustodialConversion.hasQuoteError) {
        nonCustodialConversion.requote();
        return;
      }
      await nonCustodialConversion.execute();
      return;
    }
    if (isCardTopUp) {
      await cardTopUp.execute({ walletId: fromWallet.id, amountSats: toAmount.amount });
      return;
    }
    if (isCardWithdrawal) {
      await cardWithdrawal.execute({ amountSats: fromAmount.amount });
      return;
    }
    await intraLedgerConversion.execute({
      fromWallet,
      toWallet,
      fromAmount: fromAmount.amount,
    });
  };

  const visibleErrorMessage = activeConversion.errorMessage;

  const isSelfCustodialQuotePending =
    isSelfCustodial && !nonCustodialConversion.canExecute && !nonCustodialConversion.hasQuoteError;

  /** A move under way, or done and waiting to show its success. */
  const isSliderBusy = isLoading || isSuccessPending;
  const isSliderDisabled = isSliderBusy || isSelfCustodialQuotePending || isCardMovePricing;

  return (
    <Screen>
      <ScrollView style={styles.scrollViewContainer}>
        <View style={styles.conversionRate}>
          <Text type="p2" style={styles.conversionRateText}>
            1 BTC = {btcToUsdRate}
          </Text>
        </View>
        <View style={styles.conversionInfoCard}>
          <View style={styles.fromFieldContainer}>
            <CurrencyPill
              currency={fromBalance}
              containerSize="medium"
              containerStyle={pillWidthStyle}
              onLayout={onPillLayout(fromBalance)}
            />

            <View style={styles.walletSelectorBalanceContainer}>
              <Text style={styles.conversionInfoFieldValue}>{fromWalletBalanceFormatted}</Text>
              <Text style={styles.conversionInfoFieldConvertValue}>{fromSatsFormatted}</Text>
            </View>
          </View>
          <View style={styles.walletSeparator}>
            <View style={styles.line}></View>
            <TouchableOpacity style={styles.switchButton} disabled accessible={false}>
              <BlinkIcon name="arrow-down" color={colors.textDisabled} size={25} />
            </TouchableOpacity>
          </View>
          <View style={styles.toFieldContainer}>
            <CurrencyPill
              currency={toBalance}
              containerSize="medium"
              containerStyle={pillWidthStyle}
              onLayout={onPillLayout(toBalance)}
            />
            <View style={styles.walletSelectorBalanceContainer}>
              <Text style={styles.conversionInfoFieldValue}>{toWalletBalanceFormatted}</Text>
              {toSatsFormatted && (
                <Text style={styles.conversionInfoFieldConvertValue}>{toSatsFormatted}</Text>
              )}
            </View>
          </View>
        </View>
        {isSelfCustodial && (
          <ConversionFeeRow
            feeText={nonCustodialConversion.feeText}
            isLoading={nonCustodialConversion.isQuoting}
            hasError={nonCustodialConversion.hasQuoteError}
          />
        )}
        {isEstimateShown && (
          <View style={styles.infoContainer}>
            <Text style={styles.conversionInfoFieldTitle}>{estimateInfo}</Text>
          </View>
        )}
        {visibleErrorMessage && (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>{visibleErrorMessage}</Text>
          </View>
        )}
      </ScrollView>
      <GestureDetector gesture={sliderAreaPan}>
        <View style={styles.sliderContainer}>
          <BlinkSliderButton
            isLoading={isSliderBusy}
            initialText={LL.ConversionConfirmationScreen.transferButtonText({
              fromWallet: fromWalletLabel,
              toWallet: toWalletLabel,
            })}
            loadingText={LL.SendBitcoinConfirmationScreen.slideConfirming()}
            onSwipe={payWallet}
            disabled={isSliderDisabled}
          />
        </View>
      </GestureDetector>
      {activeCardMove && (
        <CardMoveConfirmationModal
          confirmation={shownCardMoveQuestion}
          onConfirm={activeCardMove.confirm}
          onRetryEarlier={retryEarlierCardMove}
          onDismiss={activeCardMove.dismiss}
        />
      )}
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  scrollViewContainer: {
    flexDirection: 'column',
  },
  conversionInfoCard: {
    margin: 20,
    ...staticSurface(colors),
    borderRadius: 13,
    padding: 20,
  },
  conversionRate: {
    marginHorizontal: 20,
    padding: 20,
    paddingBottom: 0,
    marginBottom: 0,
  },
  conversionRateText: {
    color: colors.textPrimary,
  },
  conversionInfoFieldTitle: {
    color: colors.textSecondary,
    lineHeight: 25,
    fontFamily: fonts.regular,
  },
  conversionInfoFieldValue: {
    color: colors.textSecondary,
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  conversionInfoFieldConvertValue: {
    color: colors.textMuted,
    fontSize: 14,
    fontFamily: fonts.regular,
  },
  errorContainer: {
    marginBottom: 10,
  },
  errorText: {
    color: colors.error,
    textAlign: 'center',
  },
  fromFieldContainer: {
    flexDirection: 'row',
    marginBottom: 15,
    alignItems: 'center',
  },
  walletSelectorBalanceContainer: {
    marginTop: 5,
    flex: 1,
    flexDirection: 'column',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
  },
  walletSeparator: {
    flexDirection: 'row',
    height: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  line: {
    backgroundColor: colors.neutral,
    height: 1,
    flex: 1,
  },
  switchButton: {
    position: 'absolute',
    left: 100,
    height: 43,
    width: 43,
    borderRadius: 50,
    backgroundColor: colors.neutral,
    justifyContent: 'center',
    alignItems: 'center',
  },
  toFieldContainer: {
    flexDirection: 'row',
    marginTop: 15,
    alignItems: 'center',
  },
  infoContainer: {
    marginHorizontal: 20,
    ...staticSurface(colors),
    borderRadius: 6,
    padding: 20,
    paddingVertical: 12,
    borderLeftWidth: 2,
    borderLeftColor: colors.textOnBackground,
  },
  sliderContainer: {
    padding: 20,
  },
}));
