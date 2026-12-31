import { type ApolloCache, gql } from '@apollo/client';
import {
  CardActivationOnAccountFragmentDoc,
  type CardActivationQuery,
  type CardActivationStep,
  CardType,
  useCardActivationCompleteMutation,
  useCardActivationQuery,
  useCardActivationStepUpdateMutation,
} from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { useInFlightGuard } from '@app/hooks/use-in-flight-guard';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import {
  type ActivationHandoff,
  type ActivationPlace,
  type ActivationRead,
  activationCards,
  activationPlace,
  activationScreen,
  type CardActivationFacts,
  Handoff,
  handoffAfterOrder,
  handoffAfterStep,
  isKnownStep,
  isLastStep,
  isStepDone,
  isUnderway,
  routesPastFlow,
  routesTo,
} from '@app/utils/card-activation';
import { recordAppError, toError } from '@app/utils/error-reporting';
import { toastShow } from '@app/utils/toast';
import { CommonActions, useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

gql`
  query cardActivation {
    me {
      id
      defaultAccount {
        id
        ... on ConsumerAccount {
          cardActivation {
            step
            setupCompletedAt
          }
          cards {
            id
            cardType
            status
            pinSetAt
            walletAddedAt
          }
        }
      }
    }
  }

  mutation cardActivationStepUpdate($input: CardActivationStepUpdateInput!) {
    cardActivationStepUpdate(input: $input) {
      step
      setupCompletedAt
    }
  }

  mutation cardActivationComplete {
    cardActivationComplete {
      step
      setupCompletedAt
    }
  }

  fragment CardActivationOnAccount on ConsumerAccount {
    cardActivation {
      step
      setupCompletedAt
    }
  }
`;

type ActivationAccount = NonNullable<CardActivationQuery['me']>['defaultAccount'];
type Activation = NonNullable<ActivationAccount['cardActivation']>;
type FlowRoute = { name: keyof RootStackParamList; params?: object; key?: string };
type LearnedFacts = Partial<
  Pick<CardActivationFacts, 'isPinSet' | 'hasPhysicalCard' | 'isWalletAdded'>
>;
type OrderPlacedParams = RootStackParamList['cardStatusScreen'];

/** How long a step taken while the activation's first read is out waits for it. The
 *  link has no timeout of its own, so a read that never answers would otherwise hold a
 *  PIN set or a card ordered on its screen for good. */
export const ACTIVATION_READ_WAIT_MS = 15_000;

/** A read asked again must go out on its own, never join the one that gave no answer. */
const READ_CONTEXT = { queryDeduplication: false };

/** The screens a step can also be taken from outside the flow. */
type OutsideFlowScreen = 'cardSettingsScreen';

type MoveOnOptions = {
  /** Where the member goes when no activation is underway, such as after a PIN set from
   *  the card settings. Without it, the dashboard. */
  outsideFlow?: OutsideFlowScreen;
};

/** A screen opened over the dashboard once the activation is complete, with the params
 *  its route takes. */
export type ChosenWay = {
  [Name in keyof RootStackParamList]: undefined extends RootStackParamList[Name]
    ? { name: Name; params?: RootStackParamList[Name] }
    : { name: Name; params: RootStackParamList[Name] };
}[keyof RootStackParamList];

type CompleteOptions = {
  /** The way the member chose to go on with: opened over the dashboard, so leaving it
   *  lands on the dashboard. */
  chosenWay?: ChosenWay;
};

/** The facts of a member whose activation has started, read from the cards it counts:
 *  a failed order or a canceled card would hold the member on a PIN no card can take. An
 *  open activation at a step this build doesn't know is left unknown, as before the flow
 *  existed, rather than sending the member to a screen that isn't there, and so is one
 *  with no card it counts, whose every PIN would have no card to go on. */
const activationFacts = (
  account: ActivationAccount | undefined,
): CardActivationFacts | undefined => {
  const activation = account?.cardActivation;
  if (!account || !activation) return undefined;
  const isComplete = Boolean(activation.setupCompletedAt);
  const isAtUnknownStep = !isComplete && !isKnownStep(activation.step);
  const cards = activationCards(account.cards);
  const hasNoCardToCount = !isComplete && cards.length === 0;
  if (isAtUnknownStep || hasNoCardToCount) return undefined;

  return {
    step: activation.step,
    isSetupComplete: isComplete,
    isPinSet: Boolean(cards[0]?.pinSetAt),
    hasPhysicalCard: cards.some(({ cardType }) => cardType === CardType.Physical),
    isWalletAdded: cards.some(({ walletAddedAt }) => Boolean(walletAddedAt)),
  };
};

/** The screen of where the member belongs, or none while the activation is unknown. */
const screenOfPlace = (facts: CardActivationFacts | undefined) => {
  if (!facts) return undefined;
  return activationScreen(activationPlace(facts), facts);
};

type UseCardActivationOptions = {
  /** The step the calling screen stands for. While it is in front during the flow, the
   *  member's step follows it, so leaving or going back keeps the step on screen, and a
   *  step already behind the member sends them on to where they belong. */
  step?: CardActivationStep;
  skip?: boolean;
};

export const useCardActivation = ({ step, skip = false }: UseCardActivationOptions = {}) => {
  const isAuthed = useIsAuthed();
  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { run, isRunning } = useInFlightGuard();

  const { data, loading, refetch } = useCardActivationQuery({
    skip: !isAuthed || skip,
    fetchPolicy: 'network-only',
    nextFetchPolicy: 'cache-first',
    context: READ_CONTEXT,
  });

  const account = data?.me?.defaultAccount;
  const facts = useMemo(() => activationFacts(account), [account]);
  const place = facts ? activationPlace(facts) : undefined;
  const placeScreen = screenOfPlace(facts);
  const isComplete = facts?.isSetupComplete ?? false;
  /** A read that failed leaves the activation unknown, which keeps every card screen as
   *  it was before the flow existed. */
  const isActivationKnown = facts !== undefined;
  const isPending = isUnderway(facts);
  const isWaiting = loading && data === undefined;

  /** What the latest read knows, and the steps waiting for the first one to answer. A
   *  step waits only while that read is out, so the read's next change is its answer,
   *  and the steps go on then. */
  const readRef = useRef({ facts, isWaiting });
  const readWaitersRef = useRef<(() => void)[]>([]);
  useEffect(() => {
    readRef.current = { facts, isWaiting };
    const waiters = readWaitersRef.current;
    readWaitersRef.current = [];
    for (const resolve of waiters) resolve();
  }, [facts, isWaiting]);

  /** Asked again once a step gave up waiting on it, so the member's next try finds an
   *  answer rather than the same silent read. */
  const readAgain = useCallback(() => {
    refetch().catch((err) => recordAppError(toError(err)));
  }, [refetch]);

  /** The first read gave no answer in time. Screens that wait on it stop waiting: one
   *  that only follows the activation goes on as before the flow, and a step offers to
   *  read it again. It's asked again right then, and a later answer still counts. */
  const [hasReadStalled, setHasReadStalled] = useState(false);
  useEffect(() => {
    if (!isWaiting) return undefined;
    const timer = setTimeout(() => {
      setHasReadStalled(true);
      readAgain();
    }, ACTIVATION_READ_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isWaiting, readAgain]);
  const isReadStalled = isWaiting && hasReadStalled;

  /** Resolves once the first read has answered or failed, with what it knows then, so a
   *  step taken while that read is out is never taken for a member without an
   *  activation. A read with no answer in time resolves as such, and is asked again. */
  const readSettled = useCallback(async (): Promise<ActivationRead> => {
    if (readRef.current.isWaiting) {
      const isAnswered = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), ACTIVATION_READ_WAIT_MS);
        readWaitersRef.current.push(() => {
          clearTimeout(timer);
          resolve(true);
        });
      });
      if (!isAnswered) {
        readAgain();
        return { isAnswered: false };
      }
    }
    return { isAnswered: true, facts: readRef.current.facts };
  }, [readAgain]);

  /** Written through the cache's own merge for the account's activation, which keeps a
   *  completed one complete whichever answer lands after it. */
  const writeActivation = useCallback(
    (cache: ApolloCache, activation: Activation) => {
      if (!account) return;
      cache.writeFragment({
        id: cache.identify({ __typename: account.__typename, id: account.id }),
        fragment: CardActivationOnAccountFragmentDoc,
        data: { __typename: account.__typename, cardActivation: activation },
      });
    },
    [account],
  );

  const [updateStep] = useCardActivationStepUpdateMutation({
    update: (cache, { data: result }) => {
      if (result) writeActivation(cache, result.cardActivationStepUpdate);
    },
  });
  const [completeActivation, { loading: isCompleting }] = useCardActivationCompleteMutation({
    update: (cache, { data: result }) => {
      if (result) writeActivation(cache, result.cardActivationComplete);
    },
  });

  const resetStack = useCallback(
    (stackFor: (routes: readonly FlowRoute[]) => FlowRoute[]) => {
      navigation.dispatch((state) => {
        const routes = stackFor(state.routes);
        return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
      });
    },
    [navigation],
  );

  const show = useCallback(
    (route: FlowRoute, routePlace: ActivationPlace, routeFacts: CardActivationFacts) => {
      resetStack((routes) => routesTo(routes, { route, place: routePlace, facts: routeFacts }));
    },
    [resetStack],
  );

  const showPlace = useCallback(
    (routePlace: ActivationPlace, routeFacts: CardActivationFacts) => {
      show({ name: activationScreen(routePlace, routeFacts) }, routePlace, routeFacts);
    },
    [show],
  );

  const hasRedirectedRef = useRef(false);

  /**
   * Sends the member from the screen that asks to where they belong, replacing only that
   * screen: a PIN or an order half entered further down keeps the member on it when a
   * reset would drop it, and the reset would be refused. Once, since facts read again
   * before the screen is gone must not send them twice. With the activation unknown,
   * the way on is the dashboard, as before the flow existed.
   */
  const redirect = useCallback(() => {
    if (hasRedirectedRef.current) return;
    hasRedirectedRef.current = true;
    navigation.replace(placeScreen ?? 'cardDashboardScreen');
  }, [placeScreen, navigation]);

  /** Home's Card line lives in a tab navigator, which cannot reset the root stack, so the
   *  step's screen is pushed over the Home. */
  const resume = useCallback(() => {
    navigation.navigate(placeScreen ?? 'cardDashboardScreen');
  }, [placeScreen, navigation]);

  /** The read gave no answer in time. What the member did stays done, and the screen's
   *  button, free again, only reads and moves on. */
  const askAgain = useCallback(() => {
    toastShow({ message: LL.CardFlow.Activation.readUnanswered(), LL });
  }, [LL]);

  /** A step's own way to read a first read that stalled again, telling the member. */
  const retryRead = useCallback(() => {
    askAgain();
    readAgain();
  }, [askAgain, readAgain]);

  /** One move on at a time: a second tap while the first waits on the read would send
   *  the member on twice. The step's buttons show it under way. */
  const moveOnGuard = useInFlightGuard();
  const isMovingOn = useSyncExternalStore(moveOnGuard.subscribe, moveOnGuard.isRunning);

  /** Moves on from `from`, whether the member took the step or skipped it, once the
   *  activation has been read, and only while the step's screen is still in front. What
   *  they just did counts at once, before the cards are read again. */
  const moveOn = useCallback(
    (from: CardActivationStep, learned: LearnedFacts = {}, { outsideFlow }: MoveOnOptions = {}) =>
      moveOnGuard.run(async () => {
        const read = await readSettled();
        if (!navigation.isFocused()) return;
        const handoff: ActivationHandoff = handoffAfterStep(read, {
          from,
          learned,
          hasWayOutsideFlow: outsideFlow !== undefined,
        });
        switch (handoff.kind) {
          case Handoff.AskAgain:
            askAgain();
            return;
          case Handoff.OutsideFlow:
            if (outsideFlow) navigation.navigate(outsideFlow);
            return;
          case Handoff.Unknown:
            navigation.replace('cardDashboardScreen');
            return;
          case Handoff.Flow:
            showPlace(handoff.place, handoff.facts);
        }
      }),
    [moveOnGuard, readSettled, navigation, askAgain, showPlace],
  );

  /** The confirmation of a physical card ordered, once the activation has been read:
   *  during the flow, on the way to the PIN the new card still needs; outside it, in
   *  place of the order. */
  const showOrderPlaced = useCallback(
    async (params: OrderPlacedParams) => {
      const read = await readSettled();
      if (!navigation.isFocused()) return;
      const handoff: ActivationHandoff = handoffAfterOrder(read);
      switch (handoff.kind) {
        case Handoff.AskAgain:
          askAgain();
          return;
        case Handoff.OutsideFlow:
        case Handoff.Unknown:
          navigation.replace('cardStatusScreen', params);
          return;
        case Handoff.Flow:
          show({ name: 'cardStatusScreen', params }, handoff.place, handoff.facts);
      }
    },
    [readSettled, navigation, askAgain, show],
  );

  const hasLeftFlowRef = useRef(false);

  /** A completion blink-card answered, kept here too: a read that failed has no account
   *  to write it onto, and the step must still know it's done. */
  const isCompletedHereRef = useRef(false);
  const [isCompletedHere, setIsCompletedHere] = useState(false);
  const rememberCompleted = () => {
    isCompletedHereRef.current = true;
    setIsCompletedHere(true);
  };

  /** Every flow screen goes once the activation is done: going back never reopens a
   *  step. Once, since the completion's answer also comes back as a read, and leaving
   *  twice would open the dashboard again. */
  const leaveFlow = useCallback(
    (chosenWay?: ChosenWay) => {
      if (hasLeftFlowRef.current) return;
      hasLeftFlowRef.current = true;
      resetStack((routes) => {
        const doneRoutes = routesPastFlow(routes, { name: 'cardDashboardScreen' });
        return chosenWay ? [...doneRoutes, chosenWay] : doneRoutes;
      });
    },
    [resetStack],
  );

  /** One completion at a time: a second tap before the first answers would land the
   *  member on the dashboard twice. Every flow screen goes once it is done, whether the
   *  activation had been read yet or not, unless the member left the step meanwhile: the
   *  completion still counts, and wherever they went stays. An activation already
   *  complete is only left, never completed again. */
  /** The way the member chose with a completion that answered while something covered
   *  the step: it opens once the step comes back into view and leaves the flow. */
  const chosenWayRef = useRef<ChosenWay | undefined>(undefined);
  const rememberChosenWay = (chosenWay: ChosenWay | undefined) => {
    chosenWayRef.current = chosenWay;
  };

  const complete = useCallback(
    ({ chosenWay }: CompleteOptions = {}) =>
      run(async () => {
        const isReadComplete = readRef.current.facts?.isSetupComplete ?? false;
        const isAlreadyComplete = isReadComplete || isCompletedHereRef.current;
        if (!isAlreadyComplete) {
          try {
            await completeActivation();
            rememberCompleted();
          } catch (err) {
            const message = err instanceof Error ? err.message : LL.errors.unexpectedError();
            toastShow({ message, LL });
            return;
          }
        }
        if (!navigation.isFocused()) {
          rememberChosenWay(chosenWay);
          return;
        }
        leaveFlow(chosenWay);
      }),
    [run, completeActivation, navigation, leaveFlow, LL],
  );

  const hasStepOnScreen = step !== undefined;
  const isStepOnScreenDone = hasStepOnScreen && isActivationKnown && isStepDone(step, facts);
  const isStepOnScreenBehind = isPending && isStepOnScreenDone;
  const isMemberOnAnotherStep = facts?.step !== step;
  const shouldFollowScreen =
    hasStepOnScreen && isPending && !isStepOnScreenDone && isMemberOnAnotherStep;
  /** The last step comes back into view once the activation was completed while it was
   *  covered: the member leaves the flow, with nothing written again. A completion still
   *  out leaves on its own, with the way the member chose, even when its answer is read
   *  back first. */
  const isDone = isComplete || isCompletedHere;
  const isFlowDoneOnScreen = hasStepOnScreen && isLastStep(step) && isDone;
  const followingStepRef = useRef<CardActivationStep | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (isFlowDoneOnScreen) {
        if (!isRunning()) leaveFlow(chosenWayRef.current);
        return;
      }
      if (isStepOnScreenBehind) {
        redirect();
        return;
      }
      if (!step || !shouldFollowScreen) return;
      if (followingStepRef.current === step) return;

      followingStepRef.current = step;
      updateStep({ variables: { input: { step } } })
        .catch((err) => recordAppError(toError(err)))
        .finally(() => {
          followingStepRef.current = null;
        });
    }, [
      isFlowDoneOnScreen,
      isStepOnScreenBehind,
      shouldFollowScreen,
      step,
      isRunning,
      leaveFlow,
      redirect,
      updateStep,
    ]),
  );

  return {
    place,
    isPending,
    isComplete,
    isWaiting,
    isReadStalled,
    retryRead,
    isCompleting,
    resume,
    redirect,
    moveOn,
    isMovingOn,
    showOrderPlaced,
    complete,
  };
};
