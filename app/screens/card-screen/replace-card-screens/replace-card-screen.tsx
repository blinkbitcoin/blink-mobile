import { Screen } from '@app/components/screen';
import { CardStatus, CardType, WalletCurrency } from '@app/graphql/generated';
import { useCardData } from '@app/hooks';
import { useCardBalance } from '@app/hooks/use-card-balance';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useInFlightGuard } from '@app/hooks/use-in-flight-guard';
import { useIsMounted } from '@app/hooks/use-is-mounted';
import { usePriceConversion } from '@app/hooks/use-price-conversion';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { CARD, toUsdMoneyAmount } from '@app/types/amounts';
import { toastShow } from '@app/utils/toast';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useShippingAddressData } from '../card-shipping-address-screen/hooks';
import { SteppedCardLayout } from '../stepped-card-layout';
import { isAddressValid, toShippingAddressInput } from '../utils';
import {
  type FlowLockDecisionEvent,
  flowLockReducer,
  isSettledByRead,
  nextReportIssueAction,
  ReportIssueAction,
  type ReportIssueView,
  shouldLockAgainAfterLateUnlock,
} from './flow-lock-machine';
import {
  CardStatusChange,
  type FlowLockDecision,
  forgetUnpaidReplacement,
  keepUnpaidReplacement,
  PayReplacementOutcome,
  REPLACEMENT_FEE_USD,
  ReplaceCardOutcome,
  readUnpaidReplacement,
  Step,
  type StepName,
  useLockCard,
  usePayReplacement,
  useReplaceCard,
  useReplaceCardFlow,
} from './hooks';
import { ConfirmStep, DeliveryStep, Issue, ReportIssueStep } from './steps';

type StepConfig = {
  icon: 'report-flag' | 'delivery' | 'approved';
  iconColor: string;
  title: string;
  subtitle: string;
  buttonLabel: string;
  onButtonPress: () => void;
  isButtonDisabled: boolean;
};

export const ReplaceCardScreen: React.FC = () => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'replaceCardScreen'>>();
  const { cardId } = route.params;

  const { card, cards, loading: cardLoading, refetch: refetchCards } = useCardData();
  const { initialAddress, kycAddress, phone, loading: addressLoading } = useShippingAddressData();
  const { replaceCard, loading: replaceLoading } = useReplaceCard();
  const { payReplacement, loading: payLoading } = usePayReplacement();
  const isMounted = useIsMounted();
  const { formatCurrency } = useDisplayCurrency();
  const replacementFee = formatCurrency({
    amountInMajorUnits: REPLACEMENT_FEE_USD,
    currency: WalletCurrency.Usd,
  });
  /** The card being replaced, which need not be the account's first one. */
  const replacedCard = cards?.find(({ id }) => id === cardId) ?? card;
  const isVirtualCard = replacedCard?.cardType === CardType.Virtual;

  /** A Card Balance known to be short of the fee, at the price the app has, holds the
   *  payment before anything is asked for, so the member adds funds first. Unknown,
   *  blink-card decides. */
  const { availableSats, refetch: refetchBalance } = useCardBalance({
    skip: isVirtualCard,
  });
  const { convertMoneyAmount } = usePriceConversion();
  const feeSats = convertMoneyAmount?.(
    toUsdMoneyAmount(REPLACEMENT_FEE_USD * 100),
    WalletCurrency.Btc,
  ).amount;
  const isBalanceKnown = availableSats !== undefined;
  const isFeeKnown = feeSats !== undefined;
  const isBalanceShortOfFee =
    !isVirtualCard && isBalanceKnown && isFeeKnown && availableSats < feeSats;
  const isReplacedCardFrozen = replacedCard?.status === CardStatus.Locked;

  /** The card's status as blink-card has it now, or none when it can't be read. */
  const readFreshCardStatus = useCallback(
    async (id: string): Promise<CardStatus | undefined> => {
      try {
        const { data } = await refetchCards();
        return data?.me?.defaultAccount?.cards?.find((fresh) => fresh.id === id)?.status;
      } catch {
        return undefined;
      }
    },
    [refetchCards],
  );
  const { lockCard, unlockCard, loading: lockLoading } = useLockCard(readFreshCardStatus);

  /** One request at a time, and the steps hold while it's on its way. */
  const submitGuard = useInFlightGuard();
  const submitStartedAtRef = useRef<number | undefined>(undefined);
  const readSubmitStartedAt = useCallback(() => submitStartedAtRef.current, []);

  const {
    currentStep,
    stepNumber,
    stepOrder,
    state,
    setSelectedIssue,
    setSelectedDelivery,
    toggleUseKycAddress,
    setCustomAddress,
    goToNextStep,
    markFlowLockGone,
    readFlowLock,
    queueFlowLockDecision,
    handLockToRequest,
    keepLockWithRequest,
    handLockToKeptRequest,
    completeFlow,
  } = useReplaceCardFlow({
    cardId,
    isVirtualCard,
    initialAddress,
    readSubmitStartedAt,
  });

  const stepLabels = useMemo(() => {
    const labelMap: Record<StepName, string> = {
      [Step.ReportIssue]: LL.CardFlow.ReplaceCard.steps.reportIssue(),
      [Step.Delivery]: LL.CardFlow.ReplaceCard.steps.delivery(),
      [Step.Confirm]: LL.CardFlow.ReplaceCard.steps.confirm(),
    };
    return stepOrder.map((step) => labelMap[step]);
  }, [LL, stepOrder]);

  /** A physical card ships to the KYC address once the member picks it, else to the
   *  address they typed, which never starts as home (D42). */
  const chosenKycAddress = state.useKycAddress ? kycAddress : null;
  const shippingAddress = chosenKycAddress ?? state.customAddress;
  const isCustomAddressValid = useMemo(
    () => isAddressValid(state.customAddress, { checkFullName: false }),
    [state.customAddress],
  );
  /** A virtual card ships nothing; a typed address has to pass the form's checks. */
  const isTypedAddressSent = !isVirtualCard && chosenKycAddress === null;
  const isRequestReady = !isTypedAddressSent || isCustomAddressValid;

  /** What the member asks for, once there's a reason, and the key its kept request is
   *  found by. A virtual card has nothing to ship, so its request goes without an
   *  address. */
  const chosenRequest = useMemo(() => {
    if (!state.selectedIssue) return undefined;
    const shippingAddressInput = isVirtualCard
      ? undefined
      : toShippingAddressInput(shippingAddress, phone, { includeFullName: false });
    const request = {
      cardId,
      issue: state.selectedIssue,
      shippingAddress: shippingAddressInput,
    };
    return { request, key: JSON.stringify(request) };
  }, [state.selectedIssue, isVirtualCard, shippingAddress, phone, cardId]);
  /** A request kept from a payment that didn't go through may be charged already, and
   *  paying it again never charges twice: the balance the app reads doesn't hold it, and
   *  blink-card decides. */
  const keptReplacementId = chosenRequest
    ? readUnpaidReplacement(cardId, chosenRequest.key)
    : undefined;
  const hasKeptRequest = keptReplacementId !== undefined;
  const isPaymentHeld = isBalanceShortOfFee && !hasKeptRequest;

  /** blink-card found the balance short at its own price: the step says so, with a way
   *  to add funds, until the balance or the price the app has moves. */
  const [balanceRefusal, setBalanceRefusal] = useState<{
    availableSats: number | undefined;
    feeSats: number | undefined;
  }>();
  /** A balance or price the app didn't know at the refusal is the first one it learns
   *  since: learning a number is no move, so only a later change clears the notice. */
  const knownRefusal = useMemo(
    () =>
      balanceRefusal && {
        availableSats: balanceRefusal.availableSats ?? availableSats,
        feeSats: balanceRefusal.feeSats ?? feeSats,
      },
    [balanceRefusal, availableSats, feeSats],
  );
  const isRefusalLearned =
    knownRefusal !== undefined &&
    (knownRefusal.availableSats !== balanceRefusal?.availableSats ||
      knownRefusal.feeSats !== balanceRefusal?.feeSats);
  /** Kept as the refusal's own while rendering, as React adjusts state to a change. */
  if (isRefusalLearned) setBalanceRefusal(knownRefusal);
  const isRefusedAtThisBalance =
    knownRefusal !== undefined &&
    knownRefusal.availableSats === availableSats &&
    knownRefusal.feeSats === feeSats;
  const isShortOfBalanceShown = isPaymentHeld || isRefusedAtThisBalance;
  /** The balance and price the app has now, for a refusal that answers after they
   *  moved while the payment was out. */
  const latestBalanceRef = useRef({ availableSats, feeSats });
  useEffect(() => {
    latestBalanceRef.current = { availableSats, feeSats };
  }, [availableSats, feeSats]);
  /** Once the card is seen unlocked, the flow's lock is gone for good: a later freeze is
   *  the member's own. */
  const isReplacedCardKnown = replacedCard !== undefined;
  const isFlowLockGone = state.isLockedByFlow && isReplacedCardKnown && !isReplacedCardFrozen;
  useEffect(() => {
    if (isFlowLockGone) markFlowLockGone();
  }, [isFlowLockGone, markFlowLockGone]);

  /** Locks the card again once a late unlock may have undone the lock a newer lost or
   *  stolen decision went on with. One that isn't confirmed leaves the card to be read
   *  by the next decision. */
  const lockAgain = useCallback(
    async ({ recordLockAgain }: FlowLockDecision) => {
      recordLockAgain({ type: 'CHANGE_SENT' });
      const change = await lockCard(cardId);
      const isLockedAgain = change === CardStatusChange.Done;
      recordLockAgain(
        isLockedAgain
          ? { type: 'CHANGE_ANSWERED', change, isLockedOnceDone: true }
          : { type: 'CHANGE_SENT' },
      );
    },
    [lockCard, cardId],
  );

  /** Runs the first step's decision as `nextReportIssueAction` takes it. It waits for one
   *  still on its way for this card, from a screen left since, and reads the flow's lock
   *  only then, so the lock or unlock that one sent has landed and counts. After one, the
   *  status the screen read before is out of date. A decision the member or a newer
   *  decision has taken the card from while it read sends nothing. Once the change lands,
   *  the reason is the one it was made for. An unlock answered after a newer lost or
   *  stolen decision went on locks the card again. */
  const decideReportIssue = useCallback(
    async (isDamaged: boolean, decision: FlowLockDecision): Promise<boolean> => {
      const { isAfterAnother, record, isCurrent, isOvertaken } = decision;
      let view: ReportIssueView = {
        isDamaged,
        flowLock: readFlowLock(),
        cachedStatus: isAfterAnother ? undefined : replacedCard?.status,
      };
      const apply = (event: FlowLockDecisionEvent) => {
        view = { ...view, flowLock: flowLockReducer(view.flowLock, event) };
        record(event);
      };

      for (;;) {
        const action = nextReportIssueAction(view);
        switch (action) {
          case ReportIssueAction.ReadCard: {
            const status = await readFreshCardStatus(cardId);
            const isSettling = isSettledByRead(view.flowLock, status);
            view = { ...view, freshStatus: status ?? null };
            if (isSettling) apply({ type: 'CARD_READ', status });
            break;
          }
          case ReportIssueAction.Stop:
            toastShow({ message: LL.CardFlow.CardDashboard.cardUpdateError(), LL });
            return false;
          case ReportIssueAction.GoOn:
            return true;
          case ReportIssueAction.Lock:
          case ReportIssueAction.Unlock: {
            if (!isCurrent()) return false;
            const isLock = action === ReportIssueAction.Lock;
            apply({ type: 'CHANGE_SENT' });
            const change = await (isLock ? lockCard : unlockCard)(cardId);
            apply({ type: 'CHANGE_ANSWERED', change, isLockedOnceDone: isLock });
            const isLateUnlock = !isLock && isOvertaken();
            const isLockUndone =
              isLateUnlock &&
              shouldLockAgainAfterLateUnlock({
                change,
                isLockWanted: decision.isLockWanted(),
              });
            if (isLockUndone) {
              await lockAgain(decision);
              return false;
            }
            return change === CardStatusChange.Done;
          }
          default: {
            const unhandled: never = action;
            return unhandled;
          }
        }
      }
    },
    [
      readFlowLock,
      readFreshCardStatus,
      replacedCard?.status,
      cardId,
      lockCard,
      unlockCard,
      lockAgain,
      LL,
    ],
  );

  const handleReportIssueContinue = useCallback(async () => {
    const issue = state.selectedIssue;
    if (!issue) return;

    const isDamaged = issue === Issue.Damaged;
    const isDecided = await queueFlowLockDecision(!isDamaged, (decision) =>
      decideReportIssue(isDamaged, decision),
    );
    if (!isDecided) return;

    setSelectedIssue(issue);
    goToNextStep();
  }, [
    state.selectedIssue,
    queueFlowLockDecision,
    decideReportIssue,
    setSelectedIssue,
    goToNextStep,
  ]);

  /** The request is done with: the lock, if any, belongs to the replacement now. */
  const showRequestDone = useCallback(() => {
    navigation.replace('cardStatusScreen', {
      title: LL.CardFlow.ReplaceCard.Status.title(),
      subtitle: LL.CardFlow.ReplaceCard.Status.subtitle(),
      buttonLabel: LL.CardFlow.ReplaceCard.Status.buttonLabel(),
      navigateTo: 'cardDashboardScreen',
      iconName: 'delivery',
      iconColor: colors.success,
      /** blink-card orders the new card at Rain: none to show yet. */
      showCard: false,
      showAddToWallet: false,
    });
  }, [navigation, LL, colors.success]);
  /** A request done while another screen is open over this one, such as a link, waits
   *  for this screen to be in front again: replacing it now would drop the one on top.
   *  It goes with the screen. */
  const isRequestDoneWaitingRef = useRef(false);
  const finishRequest = useCallback(() => {
    completeFlow();
    if (!isMounted()) return;
    const isCovered = !navigation.isFocused();
    if (isCovered) {
      isRequestDoneWaitingRef.current = true;
      return;
    }
    showRequestDone();
  }, [completeFlow, isMounted, navigation, showRequestDone]);
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (!isRequestDoneWaitingRef.current) return;
        isRequestDoneWaitingRef.current = false;
        showRequestDone();
      }),
    [navigation, showRequestDone],
  );

  /** Asks for the replacement, or takes the one kept for the same choices whose payment
   *  didn't go through, with what gives the flow its lock back should the request turn
   *  out gone. None when it couldn't be asked for. A visit left meanwhile cancels and
   *  asks for nothing more. */
  const requestReplacement = useCallback(
    async (
      requestKey: string,
      request: Parameters<typeof replaceCard>[0],
      isVisitCurrent: () => boolean,
    ) => {
      const keptId = readUnpaidReplacement(cardId, requestKey);
      /** A kept request's lock went with it when it was asked for. */
      if (keptId) return { replacementId: keptId, giveLockBack: handLockToKeptRequest(keptId) };

      /** The flow's lock as it is now: the read right before the request may have
       *  locked the card. It goes with the request from here on. */
      const isLockedByFlowBeforeRequest = readFlowLock().isLocked;
      const giveLockBack = handLockToRequest();
      const result = await replaceCard(request, isVisitCurrent);
      if (result.outcome === ReplaceCardOutcome.Requested) {
        return { replacementId: result.replacementId, giveLockBack };
      }

      /** Only a refusal says the request didn't go. An open one, or one whose answer was
       *  lost, keeps the lock until it's known, so Damaged never undoes it meanwhile. */
      const isRefused = result.outcome === ReplaceCardOutcome.Failed;
      if (isRefused) giveLockBack();
      const isFailed = isRefused || result.outcome === ReplaceCardOutcome.Unknown;
      const isFailedWithLockHeld = isFailed && isLockedByFlowBeforeRequest;
      if (isFailedWithLockHeld) {
        toastShow({
          message: LL.CardFlow.ReplaceCard.errors.replaceFailedCardLocked(),
          LL,
        });
      }
      return undefined;
    },
    [cardId, readFlowLock, handLockToRequest, handLockToKeptRequest, replaceCard, LL],
  );

  /** Each time the member reaches the confirmation or leaves it is a visit of its own. A
   *  request asked for on a visit left since goes no further: going back to change the
   *  address while it's asked for never pays the one that was shown. */
  const confirmVisitRef = useRef(0);
  useEffect(() => {
    confirmVisitRef.current += 1;
  }, [currentStep]);
  /** Another screen opened over the confirmation, such as a link, ends the visit too. */
  useEffect(
    () =>
      navigation.addListener('blur', () => {
        confirmVisitRef.current += 1;
      }),
    [navigation],
  );

  /** A physical card's replacement is paid from the Card Balance as it's asked for. A
   *  payment that didn't go through, or whose answer was lost, keeps the request: it may
   *  be charged, and paying again takes it without charging twice. */
  const handleSubmit = useCallback(async () => {
    if (!chosenRequest) return;
    /** Fails closed on the same checks that enable the button. */
    if (!isRequestReady) return;
    if (isPaymentHeld) return;

    const visit = confirmVisitRef.current;
    const isVisitCurrent = () => isMounted() && confirmVisitRef.current === visit;

    /** A lost or stolen card is read again right before its request goes, and locked
     *  again if it's active: an earlier decision's unlock may have landed since the
     *  first step. One that can't be shown locked, or a visit left meanwhile, asks for
     *  nothing yet. */
    const isLockWanted = chosenRequest.request.issue !== Issue.Damaged;
    if (isLockWanted) {
      const isLocked = await queueFlowLockDecision(true, (decision) =>
        decideReportIssue(false, decision),
      );
      const isLockedForThisVisit = isLocked && isVisitCurrent();
      if (!isLockedForThisVisit) return;
    }

    const { request, key: requestKey } = chosenRequest;
    const requested = await requestReplacement(requestKey, request, isVisitCurrent);
    if (!requested) return;
    const { replacementId, giveLockBack } = requested;

    /** blink-card doesn't charge or send a virtual card's replacement yet: it's done once
     *  asked for, and shown once this screen is in front again. */
    if (isVirtualCard) {
      finishRequest();
      return;
    }

    /** A screen or a confirmation left meanwhile pays nothing: the request waits unpaid,
     *  and the same choices get it back from blink-card. */
    if (!isVisitCurrent()) return;

    keepUnpaidReplacement(cardId, requestKey, replacementId);
    keepLockWithRequest(replacementId, giveLockBack);
    const outcome = await payReplacement(replacementId);
    const isRequestWaiting = outcome === PayReplacementOutcome.NotPaid;
    if (!isRequestWaiting) forgetUnpaidReplacement(cardId, replacementId);

    switch (outcome) {
      case PayReplacementOutcome.Paid:
        finishRequest();
        break;
      /** blink-card found the balance short at its own price and charged nothing: the
       *  step says so with a way to add funds, and reads the balance again. */
      case PayReplacementOutcome.ShortOfBalance:
        toastShow({
          message: LL.CardFlow.ReplaceCard.Confirm.shortOfBalanceDescription({
            fee: replacementFee,
          }),
          LL,
        });
        if (isMounted()) setBalanceRefusal(latestBalanceRef.current);
        refetchBalance().catch(() => undefined);
        break;
      /** The payment told the member why, and may have been charged: the request may go
       *  on, so the lock of a card reported lost or stolen stays the request's, never
       *  undone by a later damaged. The next tap pays the kept request again. */
      case PayReplacementOutcome.NotPaid:
        break;
      /** The payment told the member why: the request is gone, so the flow holds its
       *  lock again, and the next tap asks for a new request. */
      case PayReplacementOutcome.Refunded:
      case PayReplacementOutcome.NotFound:
        giveLockBack();
        break;
    }
  }, [
    queueFlowLockDecision,
    decideReportIssue,
    chosenRequest,
    isRequestReady,
    isPaymentHeld,
    requestReplacement,
    isVirtualCard,
    finishRequest,
    isMounted,
    cardId,
    keepLockWithRequest,
    payReplacement,
    LL,
    replacementFee,
    refetchBalance,
  ]);

  /** Add funds waits for a payment on its way, as Back does: no payment goes on behind
   *  the Transfer. */
  const { run: runSubmitOnce, isRunning: isSubmitRunning } = submitGuard;
  /** Busy from the tap until the submit ends: the card's fresh read before a lost or
   *  stolen request has no loading of its own, nor has the time between requests. */
  const isSubmitBusy = useSyncExternalStore(submitGuard.subscribe, isSubmitRunning);
  const addFunds = useCallback(() => {
    if (isSubmitRunning()) return;
    navigation.navigate('conversionDetails', { destination: CARD });
  }, [navigation, isSubmitRunning]);

  /** A second tap can land before the loading state disables the button. */
  const submitOnce = useCallback(
    () =>
      runSubmitOnce(async () => {
        submitStartedAtRef.current = Date.now();
        try {
          await handleSubmit();
        } finally {
          submitStartedAtRef.current = undefined;
        }
      }),
    [runSubmitOnce, handleSubmit],
  );
  const reportIssueGuard = useInFlightGuard();
  const { run: runReportIssueOnce } = reportIssueGuard;
  const continueReportIssueOnce = useCallback(
    () => runReportIssueOnce(handleReportIssueContinue),
    [runReportIssueOnce, handleReportIssueContinue],
  );
  /** While the card is read, locked or unlocked, the reasons can't be changed. */
  const isReportIssueBusy = useSyncExternalStore(
    reportIssueGuard.subscribe,
    reportIssueGuard.isRunning,
  );

  const loading = replaceLoading || payLoading || lockLoading || isReportIssueBusy || isSubmitBusy;
  const isConfirmDisabled = !isRequestReady || isPaymentHeld;
  const confirmButtonLabel = isVirtualCard
    ? LL.CardFlow.ReplaceCard.Confirm.submitRequest()
    : LL.CardFlow.ReplaceCard.Confirm.pay({ fee: replacementFee });

  const stepConfig = useMemo((): StepConfig => {
    switch (currentStep) {
      case Step.ReportIssue:
        return {
          icon: 'report-flag',
          iconColor: colors.accent,
          title: LL.CardFlow.ReplaceCard.ReportIssue.title(),
          subtitle: LL.CardFlow.ReplaceCard.ReportIssue.subtitle(),
          buttonLabel: LL.common.continue(),
          onButtonPress: continueReportIssueOnce,
          isButtonDisabled: !state.selectedIssue,
        };
      case Step.Delivery:
        return {
          icon: 'delivery',
          iconColor: colors.success,
          title: LL.CardFlow.ReplaceCard.Delivery.title(),
          subtitle: LL.CardFlow.ReplaceCard.Delivery.subtitle(),
          buttonLabel: LL.common.continue(),
          onButtonPress: goToNextStep,
          /** The courier starts chosen, so Continue waits only on the request itself. */
          isButtonDisabled: !isRequestReady,
        };
      case Step.Confirm:
        return {
          icon: 'approved',
          iconColor: colors.success,
          title: LL.CardFlow.ReplaceCard.Confirm.title(),
          subtitle: LL.CardFlow.ReplaceCard.Confirm.subtitle(),
          buttonLabel: confirmButtonLabel,
          onButtonPress: submitOnce,
          isButtonDisabled: isConfirmDisabled,
        };
    }
  }, [
    currentStep,
    colors,
    LL,
    continueReportIssueOnce,
    state.selectedIssue,
    isRequestReady,
    goToNextStep,
    submitOnce,
    confirmButtonLabel,
    isConfirmDisabled,
  ]);

  const stepContent = useMemo((): React.ReactNode => {
    switch (currentStep) {
      case Step.ReportIssue:
        return (
          <ReportIssueStep
            selectedIssue={state.selectedIssue}
            onSelectIssue={setSelectedIssue}
            isDisabled={isReportIssueBusy}
          />
        );
      case Step.Delivery:
        return (
          <DeliveryStep
            selectedDelivery={state.selectedDelivery}
            onSelectDelivery={setSelectedDelivery}
            kycAddress={kycAddress}
            useKycAddress={state.useKycAddress}
            onToggleUseKycAddress={toggleUseKycAddress}
            customAddress={state.customAddress}
            onCustomAddressChange={setCustomAddress}
          />
        );
      case Step.Confirm:
        if (!state.selectedIssue) return null;
        return (
          <ConfirmStep
            issueType={state.selectedIssue}
            isVirtualCard={isVirtualCard}
            shippingAddress={shippingAddress}
            replacementFee={replacementFee}
            isShortOfBalance={isShortOfBalanceShown}
            onAddFunds={addFunds}
            isAddFundsDisabled={isSubmitBusy}
          />
        );
    }
  }, [
    currentStep,
    state,
    setSelectedIssue,
    isReportIssueBusy,
    setSelectedDelivery,
    kycAddress,
    toggleUseKycAddress,
    setCustomAddress,
    isVirtualCard,
    shippingAddress,
    replacementFee,
    isShortOfBalanceShown,
    addFunds,
    isSubmitBusy,
  ]);

  if (cardLoading || addressLoading) {
    return (
      <Screen>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </Screen>
    );
  }

  return (
    <SteppedCardLayout
      steps={stepLabels}
      currentStep={stepNumber}
      icon={stepConfig.icon}
      iconColor={stepConfig.iconColor}
      title={stepConfig.title}
      subtitle={stepConfig.subtitle}
      buttonLabel={stepConfig.buttonLabel}
      onButtonPress={stepConfig.onButtonPress}
      isButtonDisabled={stepConfig.isButtonDisabled}
      loading={loading}
    >
      {stepContent}
    </SteppedCardLayout>
  );
};

const useStyles = makeStyles((_) => ({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));
