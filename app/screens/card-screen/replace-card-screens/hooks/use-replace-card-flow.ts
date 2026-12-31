import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { useShippingAddressDraft } from '@app/screens/card-screen/hooks/use-shipping-address-draft';
import { Delivery, type DeliveryType, type ShippingAddress } from '@app/screens/card-screen/types';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import {
  type FlowLock,
  type FlowLockDecisionEvent,
  type FlowLockEvent,
  flowLockReducer,
  NO_FLOW_LOCK,
} from '../flow-lock-machine';
import type { IssueType } from '../steps/types';

export const Step = {
  ReportIssue: 'ReportIssue',
  Delivery: 'Delivery',
  Confirm: 'Confirm',
} as const;

export type StepName = (typeof Step)[keyof typeof Step];

/** What the flow knows of its own lock on each card, for this app session. It outlives
 *  the screen, so leaving and coming back still knows a lock is the flow's, or that a
 *  change of its own may have landed. */
const flowLocks = new Map<string, FlowLock>();
const flowLockListeners = new Set<() => void>();

type QueuedDecision = {
  /** Settles once the decision begins, after the one before it. */
  started: Promise<void>;
  finished: Promise<void>;
  /** Called when the next decision stops waiting for this one. What this one leaves after
   *  that only says the card needs reading: a newer decision has gone on without it. */
  overtake: () => void;
};

/** Each card's decision on the first step that is still on its way. A screen opened
 *  again waits for it, or the lock or unlock it sent would land after the new decision. */
const flowLockDecisions = new Map<string, QueuedDecision>();

/** How long a decision waits for the card's previous one, counted from when that one
 *  began, or from when this one was queued if that one was already running. Past it, the next decision goes on: a request the network never answers would
 *  otherwise hold the card's decisions until the app restarts. A lock or unlock is marked
 *  unconfirmed before it's sent, so one still on its way is read fresh. */
export const PREVIOUS_DECISION_WAIT_MS = 30_000;

/** Moves on when the member freezes or unfreezes the card, so a change of the flow's
 *  sent before it no longer speaks for the card. */
const flowLockGenerations = new Map<string, number>();
const readFlowLockGeneration = (cardId: string) => flowLockGenerations.get(cardId) ?? 0;

const readFlowLock = (cardId: string): FlowLock => flowLocks.get(cardId) ?? NO_FLOW_LOCK;

/** Whether the card's latest decision on the first step was lost or stolen, which means
 *  to keep it locked. A late answer of an earlier decision is reconciled against it. */
const flowLockIntents = new Map<string, boolean>();

/** Cards whose request went, or may have gone, in this app session. A lock answered
 *  after it belongs to the request, never to the flow, so a later visit has no lock of
 *  its own to undo. */
const requestedCards = new Set<string>();

/** How many times each card's lock was handed to a request in this app session. A
 *  request's refusal gives the lock back only while no newer request took it since. */
const requestHandOffs = new Map<string, number>();

/** What gives back the lock each request kept unpaid took, by request, for this app
 *  session: paying it again gives the flow its lock back once that payment ends it. */
const keptRequestGiveBacks = new Map<string, () => void>();

const RELEASED_EVENT: FlowLockEvent = { type: 'RELEASED' };

/** What a decision's answer leaves to the flow: nothing once the card's request went. */
const eventForCard = (cardId: string, event: FlowLockEvent): FlowLockEvent =>
  requestedCards.has(cardId) ? RELEASED_EVENT : event;

/** How long the steps hold for a request still out: as long as a decision waits for the
 *  card's previous one. Past it, the request the network never answers no longer keeps
 *  the member on the screen. */
const REQUEST_HOLD_MS = PREVIOUS_DECISION_WAIT_MS;

const applyFlowLockEvent = (cardId: string, event: FlowLockEvent) => {
  const next = flowLockReducer(readFlowLock(cardId), event);
  const isEmpty = !next.isLocked && !next.isUnconfirmed;
  if (isEmpty) flowLocks.delete(cardId);
  else flowLocks.set(cardId, next);
  for (const listener of flowLockListeners) listener();
};

const subscribeFlowLocks = (listener: () => void) => {
  flowLockListeners.add(listener);
  return () => {
    flowLockListeners.delete(listener);
  };
};

export type FlowLockDecision = {
  /** Another decision for the card ran first, so what the screen read before it may be
   *  out of date. */
  isAfterAnother: boolean;
  /** Applies what this decision read, sent or was answered to the card's flow lock,
   *  unless the member has frozen or unfrozen the card since the decision began. Once the
   *  next decision stopped waiting for this one, it only marks the card to be read. */
  record: (event: FlowLockDecisionEvent) => void;
  /** Whether the decision still speaks for the card: the member hasn't frozen or unfrozen
   *  it since the decision began, and the next decision hasn't stopped waiting for it. One
   *  that no longer does sends nothing more. */
  isCurrent: () => boolean;
  /** The next decision stopped waiting for this one, and may have gone on before what
   *  this one sent was answered. */
  isOvertaken: () => boolean;
  /** The card's latest decision, this one or a newer one, was lost or stolen, so it is
   *  meant to stay locked. Never once the member froze or unfroze the card since. */
  isLockWanted: () => boolean;
  /** Applies what a lock sent again after this decision was overtaken did to the card,
   *  unless the member has frozen or unfrozen it since. */
  recordLockAgain: (event: FlowLockDecisionEvent) => void;
};

const waitAtMost = (pending: Promise<void>, ms: number, onTimeout: () => void) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      onTimeout();
      resolve();
    }, ms);
    pending.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });

/** What a decision overtaken by the next one leaves: a change that may still land, so
 *  the card needs reading. */
const OVERTAKEN_EVENT: FlowLockDecisionEvent = { type: 'CHANGE_SENT' };

/** Runs a decision once the card's previous one has finished, from this screen or one
 *  left since, or once that one has run for too long. It becomes the card's latest
 *  intent as it begins: lost and stolen mean to keep it locked. */
const queueFlowLockDecision = <T>(
  cardId: string,
  wantsLock: boolean,
  decide: (decision: FlowLockDecision) => Promise<T>,
): Promise<T> => {
  const previous = flowLockDecisions.get(cardId);
  const isAfterAnother = previous !== undefined;
  const previousFinished = previous
    ? previous.started.then(() =>
        waitAtMost(previous.finished, PREVIOUS_DECISION_WAIT_MS, previous.overtake),
      )
    : Promise.resolve();

  let isOvertaken = false;
  let markStarted: () => void = () => {};
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });

  const decision = previousFinished.then(() => {
    markStarted();
    flowLockIntents.set(cardId, wantsLock);
    const generation = readFlowLockGeneration(cardId);
    const isTakenOver = () => readFlowLockGeneration(cardId) !== generation;
    const record = (event: FlowLockDecisionEvent) => {
      if (isTakenOver()) return;
      applyFlowLockEvent(cardId, eventForCard(cardId, isOvertaken ? OVERTAKEN_EVENT : event));
    };
    const recordLockAgain = (event: FlowLockDecisionEvent) => {
      if (isTakenOver()) return;
      applyFlowLockEvent(cardId, eventForCard(cardId, event));
    };
    const isCurrent = () => !isTakenOver() && !isOvertaken;
    const isLockWanted = () => !isTakenOver() && flowLockIntents.get(cardId) === true;
    return decide({
      isAfterAnother,
      record,
      isCurrent,
      isOvertaken: () => isOvertaken,
      isLockWanted,
      recordLockAgain,
    });
  });
  const finished = decision.then(
    () => undefined,
    () => undefined,
  );
  const queued: QueuedDecision = {
    started,
    finished,
    overtake: () => {
      isOvertaken = true;
    },
  };
  flowLockDecisions.set(cardId, queued);
  finished.then(() => {
    const isLatest = flowLockDecisions.get(cardId) === queued;
    if (isLatest) flowLockDecisions.delete(cardId);
  });
  return decision;
};

/** A freeze or unfreeze the member makes takes the card over: no lock of the flow's is
 *  left on it to undo, and no change of its own left to confirm. */
export const forgetFlowLock = (cardId: string) => {
  flowLockGenerations.set(cardId, readFlowLockGeneration(cardId) + 1);
  flowLockIntents.delete(cardId);
  requestedCards.delete(cardId);
  applyFlowLockEvent(cardId, RELEASED_EVENT);
};

/** The navigation actions a back gesture, button or header arrow sends. */
const BACK_ACTIONS: readonly string[] = ['GO_BACK', 'POP'];

const PHYSICAL_STEPS: StepName[] = [Step.ReportIssue, Step.Delivery, Step.Confirm];
const VIRTUAL_STEPS: StepName[] = [Step.ReportIssue, Step.Confirm];

type FlowState = {
  selectedIssue: IssueType | null;
  /** Lost and stolen lock the card before the request goes. Only a lock the flow made is
   *  undone, never a freeze the member made before. */
  isLockedByFlow: boolean;
  selectedDelivery: DeliveryType;
  useKycAddress: boolean;
  customAddress: ShippingAddress;
};

type UseReplaceCardFlowParams = {
  cardId: string;
  isVirtualCard: boolean;
  initialAddress: ShippingAddress | null;
  /** When the request on its way was asked for, if one is: the steps hold where they are
   *  until it answers, so no other reason, and no other decision on the card, can come in
   *  meanwhile. */
  readSubmitStartedAt?: () => number | undefined;
};

type UseReplaceCardFlowReturn = {
  currentStep: StepName;
  stepNumber: number;
  totalSteps: number;
  stepOrder: StepName[];
  state: FlowState;
  setSelectedIssue: (issue: IssueType) => void;
  setSelectedDelivery: (delivery: DeliveryType) => void;
  toggleUseKycAddress: () => void;
  setCustomAddress: (address: ShippingAddress) => void;
  goToNextStep: () => void;
  /** The card was seen unlocked, so the flow's lock is gone. */
  markFlowLockGone: () => void;
  /** The flow's lock on the card as it is now, read outside a render. */
  readFlowLock: () => FlowLock;
  queueFlowLockDecision: <T>(
    wantsLock: boolean,
    decide: (decision: FlowLockDecision) => Promise<T>,
  ) => Promise<T>;
  /** Hands the flow's lock to the request about to go, and returns what gives it back
   *  should blink-card refuse the request. */
  handLockToRequest: () => () => void;
  /** Keeps with a request left unpaid what gives back the lock it took. */
  keepLockWithRequest: (replacementId: string, giveLockBack: () => void) => void;
  /** The lock of a request kept unpaid, as it's paid again: the one it took, or, once
   *  the member took the card over since, the flow's lock as it is now, handed to it
   *  anew. Returns what gives it back should the payment end the request. */
  handLockToKeptRequest: (replacementId: string) => () => void;
  completeFlow: () => void;
};

export const useReplaceCardFlow = ({
  cardId,
  isVirtualCard,
  initialAddress,
  readSubmitStartedAt,
}: UseReplaceCardFlowParams): UseReplaceCardFlowReturn => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const stepOrder = useMemo(
    () => (isVirtualCard ? VIRTUAL_STEPS : PHYSICAL_STEPS),
    [isVirtualCard],
  );

  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [selectedIssue, setSelectedIssue] = useState<IssueType | null>(null);
  const isLockedByFlow = useSyncExternalStore(
    subscribeFlowLocks,
    () => readFlowLock(cardId).isLocked,
  );
  /** The courier is the only delivery offered, so it starts chosen. */
  const [selectedDelivery, setSelectedDelivery] = useState<DeliveryType>(Delivery.Courier);
  /** Unticked by default: the KYC address is a choice, never the default (D42, D123). */
  const [useKycAddress, setUseKycAddress] = useState(false);
  const [customAddress, setCustomAddress] = useShippingAddressDraft(initialAddress);
  const isCompleteRef = useRef(false);

  const currentStep = stepOrder[currentStepIndex];
  const stepNumber = currentStepIndex + 1;
  const totalSteps = stepOrder.length;

  const goToNextStep = useCallback(() => {
    setCurrentStepIndex((prev) => Math.min(prev + 1, stepOrder.length - 1));
  }, [stepOrder.length]);

  const goToPreviousStep = useCallback(() => {
    if (currentStepIndex === 0) return false;
    setCurrentStepIndex((prev) => prev - 1);
    return true;
  }, [currentStepIndex]);

  const markFlowLockGone = useCallback(
    () => applyFlowLockEvent(cardId, { type: 'LOCK_GONE' }),
    [cardId],
  );
  const readCardFlowLock = useCallback(() => readFlowLock(cardId), [cardId]);
  const queueCardFlowLockDecision = useCallback(
    <T>(wantsLock: boolean, decide: (decision: FlowLockDecision) => Promise<T>) =>
      queueFlowLockDecision(cardId, wantsLock, decide),
    [cardId],
  );

  const toggleUseKycAddress = useCallback(() => {
    setUseKycAddress((prev) => !prev);
  }, []);

  /** Once the request goes, the lock belongs to the replacement, not to the flow, also
   *  while it's out and after an answer that never came: a visit then, from this screen
   *  or one opened again, never undoes it. The member didn't take the card over, so the
   *  request's reason still stands: a late unlock from an earlier decision is still
   *  locked again. Only a refusal gives back the lock the flow held then, unless the
   *  member froze or unfroze the card since, an earlier request of this session may
   *  have gone, or a newer request took the lock since. */
  const handLockToRequest = useCallback(() => {
    const heldLock = readFlowLock(cardId);
    const generation = readFlowLockGeneration(cardId);
    const isRequestedBefore = requestedCards.has(cardId);
    const handOff = (requestHandOffs.get(cardId) ?? 0) + 1;
    requestHandOffs.set(cardId, handOff);
    requestedCards.add(cardId);
    applyFlowLockEvent(cardId, RELEASED_EVENT);
    return () => {
      const isTakenOver = readFlowLockGeneration(cardId) !== generation;
      const isHandedOnSince = requestHandOffs.get(cardId) !== handOff;
      const isKeptByRequest = isTakenOver || isRequestedBefore || isHandedOnSince;
      if (isKeptByRequest) return;
      requestedCards.delete(cardId);
      applyFlowLockEvent(cardId, { type: 'GIVEN_BACK', flowLock: heldLock });
    };
  }, [cardId]);
  const keepLockWithRequest = useCallback((replacementId: string, giveLockBack: () => void) => {
    keptRequestGiveBacks.set(replacementId, giveLockBack);
  }, []);
  const handLockToKeptRequest = useCallback(
    (replacementId: string) => {
      const keptGiveBack = keptRequestGiveBacks.get(replacementId);
      /** A freeze or unfreeze of the member's since let the card go from every request. */
      const isLockWithRequests = requestedCards.has(cardId);
      const isLockStillKept = keptGiveBack !== undefined && isLockWithRequests;
      if (isLockStillKept) return keptGiveBack;
      const giveLockBack = handLockToRequest();
      keptRequestGiveBacks.set(replacementId, giveLockBack);
      return giveLockBack;
    },
    [cardId, handLockToRequest],
  );
  const completeFlow = useCallback(() => {
    isCompleteRef.current = true;
    handLockToRequest();
  }, [handLockToRequest]);

  /** Back steps through the flow. Any other way off the screen, such as a finished
   *  top-up resetting to Home, goes through. */
  useEffect(() => {
    return navigation.addListener('beforeRemove', (e) => {
      if (isCompleteRef.current) return;
      const isBack = BACK_ACTIONS.includes(e.data.action.type);
      if (!isBack) return;

      /** While the request is out, the steps hold for so long; past it the member may
       *  leave the screen, never step back. */
      const submitStartedAt = readSubmitStartedAt?.();
      if (submitStartedAt !== undefined) {
        const isHeld = Date.now() - submitStartedAt < REQUEST_HOLD_MS;
        if (isHeld) e.preventDefault();
        return;
      }

      if (goToPreviousStep()) {
        e.preventDefault();
      }
    });
  }, [navigation, goToPreviousStep, readSubmitStartedAt]);

  return {
    currentStep,
    stepNumber,
    totalSteps,
    stepOrder,
    state: {
      selectedIssue,
      isLockedByFlow,
      selectedDelivery,
      useKycAddress,
      customAddress,
    },
    setSelectedIssue,
    setSelectedDelivery,
    toggleUseKycAddress,
    setCustomAddress,
    goToNextStep,
    markFlowLockGone,
    readFlowLock: readCardFlowLock,
    queueFlowLockDecision: queueCardFlowLockDecision,
    handLockToRequest,
    keepLockWithRequest,
    handLockToKeptRequest,
    completeFlow,
  };
};
