import { CardStatus } from '@app/graphql/generated';

import { CardStatusChange, type CardStatusChangeType } from './hooks/use-lock-card';

/**
 * The replace flow's own lock on a card as one pure state machine. Lost and stolen lock
 * the card before the request goes, and damaged undoes only a lock the flow made, never
 * a freeze the member made. Every state × event is decided here; the hook keeps the
 * state per card and the screen runs the reads, locks and unlocks this asks for.
 */

export type FlowLock = {
  /** The flow locked the card and hasn't unlocked or replaced it yet. */
  isLocked: boolean;
  /** A lock or unlock of the flow's is on its way, or its answer was lost and couldn't
   *  be read back: the next decision reads the card first to learn whether it landed. */
  isUnconfirmed: boolean;
};

export const NO_FLOW_LOCK: FlowLock = { isLocked: false, isUnconfirmed: false };

export type FlowLockEvent =
  /** The card read fresh. Its status settles a change still unconfirmed: a lock is only
   *  sent while the flow holds none, and an unlock only while it holds one, so LOCKED is
   *  the flow's lock either way. With nothing unconfirmed, a lock read is the member's. */
  | { type: 'CARD_READ'; status: CardStatus | undefined }
  /** A lock or unlock is sent; it counts as unconfirmed until answered. */
  | { type: 'CHANGE_SENT' }
  | { type: 'CHANGE_ANSWERED'; change: CardStatusChangeType; isLockedOnceDone: boolean }
  /** The card was seen unlocked: the flow's lock is gone, and a later freeze is the
   *  member's own. */
  | { type: 'LOCK_GONE' }
  /** The member froze or unfroze the card, or the request went: nothing of the flow's is
   *  left on the card. */
  | { type: 'RELEASED' }
  /** blink-card refused the request the lock was handed to: the flow holds again the lock
   *  it held when the request went. */
  | { type: 'GIVEN_BACK'; flowLock: FlowLock };

/** What a decision on the first step records: what it read, sent or was answered. */
export type FlowLockDecisionEvent = Extract<
  FlowLockEvent,
  { type: 'CARD_READ' | 'CHANGE_SENT' | 'CHANGE_ANSWERED' }
>;

/** Whether a read settles a change of the flow's still unconfirmed. Any other read is
 *  the decision's own and leaves the flow's lock as it is. */
export const isSettledByRead = (state: FlowLock, status: CardStatus | undefined) =>
  state.isUnconfirmed && status !== undefined;

const answerFlowLock = (
  state: FlowLock,
  change: CardStatusChangeType,
  isLockedOnceDone: boolean,
): FlowLock => {
  switch (change) {
    case CardStatusChange.Done:
      return { isLocked: isLockedOnceDone, isUnconfirmed: false };
    case CardStatusChange.Failed:
      return { ...state, isUnconfirmed: false };
    case CardStatusChange.Unconfirmed:
      return { ...state, isUnconfirmed: true };
    default: {
      const unhandled: never = change;
      return unhandled;
    }
  }
};

export const flowLockReducer = (state: FlowLock, event: FlowLockEvent): FlowLock => {
  switch (event.type) {
    case 'CARD_READ':
      if (!isSettledByRead(state, event.status)) return state;
      return { isLocked: event.status === CardStatus.Locked, isUnconfirmed: false };
    case 'CHANGE_SENT':
      return { ...state, isUnconfirmed: true };
    case 'CHANGE_ANSWERED':
      return answerFlowLock(state, event.change, event.isLockedOnceDone);
    case 'LOCK_GONE':
      return { ...state, isLocked: false };
    case 'RELEASED':
      return NO_FLOW_LOCK;
    case 'GIVEN_BACK':
      return event.flowLock;
    default: {
      const unhandled: never = event;
      return unhandled;
    }
  }
};

export const ReportIssueAction = {
  /** Read the card fresh before deciding. */
  ReadCard: 'readCard',
  /** A change of the flow's may have landed and the card can't be read: stay on the step. */
  Stop: 'stop',
  Unlock: 'unlock',
  Lock: 'lock',
  /** Nothing to lock or unlock: go to the next step. */
  GoOn: 'goOn',
} as const;

export type ReportIssueActionType = (typeof ReportIssueAction)[keyof typeof ReportIssueAction];

export type ReportIssueView = {
  isDamaged: boolean;
  /** The flow's lock as this decision knows it, with its own reads applied. */
  flowLock: FlowLock;
  /** The card's status read during this decision: absent until read, `null` when it
   *  couldn't be read. */
  freshStatus?: CardStatus | null;
  /** The status the screen read before. None after another decision, which may have
   *  changed the card since. */
  cachedStatus?: CardStatus;
};

/**
 * The first step's next move. Damaged unlocks only the flow's lock, so the card keeps
 * working until the new one arrives. Lost and stolen read the card first, even under a
 * lock of the flow's, since the member may have unfrozen it elsewhere since: an active
 * card is locked, and a card the member froze, or one not activated yet, is left as it
 * is. One that can't be read is locked unless what the screen read before says it isn't
 * active: that snapshot may be out of date, so the member is asked to try again rather
 * than going on with a card that may be usable.
 */
export const nextReportIssueAction = ({
  isDamaged,
  flowLock,
  freshStatus,
  cachedStatus,
}: ReportIssueView): ReportIssueActionType => {
  const isRead = freshStatus !== undefined;
  if (flowLock.isUnconfirmed) {
    return isRead ? ReportIssueAction.Stop : ReportIssueAction.ReadCard;
  }
  if (isDamaged) {
    return flowLock.isLocked ? ReportIssueAction.Unlock : ReportIssueAction.GoOn;
  }
  if (!isRead) return ReportIssueAction.ReadCard;

  if (freshStatus === null) {
    const isSnapshotInactive = cachedStatus !== undefined && cachedStatus !== CardStatus.Active;
    const isOnlySnapshotVouching = isSnapshotInactive || flowLock.isLocked;
    return isOnlySnapshotVouching ? ReportIssueAction.Stop : ReportIssueAction.Lock;
  }
  const isActive = freshStatus === CardStatus.Active;
  return isActive ? ReportIssueAction.Lock : ReportIssueAction.GoOn;
};

type LateUnlockFacts = {
  /** How the unlock of a decision the next one stopped waiting for was answered. */
  change: CardStatusChangeType;
  /** The card's latest decision was lost or stolen, so it is meant to stay locked. */
  isLockWanted: boolean;
};

/** A late unlock may have undone the lock a newer lost or stolen decision went on with,
 *  so the card is locked again unless blink-card refused the unlock. */
export const shouldLockAgainAfterLateUnlock = ({
  change,
  isLockWanted,
}: LateUnlockFacts): boolean => isLockWanted && change !== CardStatusChange.Failed;
