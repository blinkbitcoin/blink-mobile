import { CardCollateralWithdrawalStatus } from '@app/graphql/generated';

import { CardMoveOutcome } from './card-move';
import type { CardWithdrawalAttempt } from './card-transfer-attempt';
import { type CardMoveAcknowledgement, EarlierMoveChoice } from './use-card-move-confirmation';

/**
 * How long after a move last went out the same amount again is a retry of it, which sends
 * its key again. A retry follows the error it answers within minutes, from the screen or
 * after a relaunch; past this, the same amount is a new move made on purpose, as the
 * app's custodial sends hold a landed payment in front of the next one for as long. The
 * kept move is then asked for first.
 */
export const CARD_WITHDRAWAL_RETRY_MS = 50 * 60 * 1000;

/** The member's move out of the Card Balance kept on the phone, from before it goes out
 *  until blink-card has finished it and the member saw how it ended. */
export type WithdrawalState = { current: CardWithdrawalAttempt | null };

/** What a transition reads besides the state: the amount swiped, what the member
 *  confirmed for it, and the phone's clock. */
export type WithdrawalContext = {
  amountSats: number;
  acknowledgement?: CardMoveAcknowledgement;
  nowMs: number;
};

/** blink-card's refusals by their code. Each is final for the key it went out with: the
 *  same key gets it again, so the move isn't kept for a retry. */
export const WithdrawalRefusal = {
  InsufficientBalance: 'INSUFFICIENT_CARD_BALANCE',
  Refused: 'CARD_WITHDRAWAL_REFUSED',
  /** Withdrawals are switched off. blink-card looks the key up first and returns the
   *  withdrawal it already made under it, so this answer means it has none. */
  Disabled: 'CARD_WITHDRAWALS_DISABLED',
} as const;
const FINAL_REFUSALS: readonly string[] = Object.values(WithdrawalRefusal);

/** Support credited a withdrawal's sats back to the Card Balance, so the Bitcoin wallet
 *  wasn't paid. Final for its key. A blink-card release adds it to the statuses. */
export const WITHDRAWAL_REVERSED = 'REVERSED';

/** A withdrawal's status as blink-card answers it. */
export type WithdrawalStatus = CardCollateralWithdrawalStatus | typeof WITHDRAWAL_REVERSED;

/** How blink-card answered a withdrawal: its status, a refusal by its code, an answer
 *  without a withdrawal, or none at all (lost, or given up at the move's deadline). */
export type WithdrawalAnswer =
  | { kind: 'status'; status: WithdrawalStatus }
  | { kind: 'refusal'; code: string; message: string }
  | { kind: 'empty' }
  | { kind: 'noAnswer'; isGivenUpAfterSent: boolean; failure?: string };

/** Why the kept move is asked for: it's the move swiped, sent again as a retry, an
 *  earlier one asked for before a new move goes out, or an earlier one blink-card never
 *  answered, which the member chose to send again in place of the move swiped. */
export type WithdrawalPhase = 'new' | 'retry' | 'settle' | 'earlier';

/** blink-card's answer, and why the move was asked for. */
export type WithdrawalReply = { answer: WithdrawalAnswer; phase: WithdrawalPhase };

/** What the member is told when a move stops. An earlier move is named by its sats,
 *  since the move swiped didn't go out. */
export type WithdrawalMessage =
  | { kind: 'arrived' }
  | { kind: 'pending' }
  | { kind: 'inReview' }
  | { kind: 'earlierInReview'; amountSats: number }
  | { kind: 'reversed' }
  | { kind: 'earlierReversed'; amountSats: number }
  | { kind: 'earlierRefusal'; code: string; amountSats: number }
  | { kind: 'refusal'; code: string; message: string }
  | { kind: 'error' }
  | { kind: 'failure'; text: string };

/** What the move does next. `sendNew` goes out under a key minted for it. */
export type WithdrawalStep =
  | { kind: 'sendNew' }
  | { kind: 'send'; attempt: CardWithdrawalAttempt; phase: WithdrawalPhase }
  | { kind: 'ask'; acknowledgement: CardMoveAcknowledgement; earlierAmountSats?: number }
  | { kind: 'tell'; message: WithdrawalMessage }
  | { kind: 'succeed'; outcome: CardMoveOutcome };

export type WithdrawalTransition = { state: WithdrawalState; step: WithdrawalStep };

const EMPTY: WithdrawalState = { current: null };

/**
 * The gap since a move last went out, read from both sides: a clock set back after the
 * send gives a negative gap, which would otherwise read as just sent for as long as the
 * clock takes to catch up.
 */
const msSince = (sentAtMs: number, nowMs: number) => Math.abs(nowMs - sentAtMs);

const tell = (state: WithdrawalState, message: WithdrawalMessage): WithdrawalTransition => ({
  state,
  step: { kind: 'tell', message },
});

/**
 * A kept move blink-card never answered, with another move swiped: it may never have
 * reached blink-card, so its key sent again could make it now, at its own amount. Only
 * the member decides. Sent again, its answer is told and the move swiped doesn't go out;
 * replaced, it's forgotten and the move swiped goes out, while it may still go through.
 */
const onUnansweredEarlier = (
  current: CardWithdrawalAttempt,
  ctx: WithdrawalContext,
): WithdrawalTransition => {
  const { acknowledgement } = ctx;
  const isChoiceForIt =
    acknowledgement?.kind === 'earlierWithdrawal' &&
    acknowledgement.idempotencyKey === current.idempotencyKey;
  if (!isChoiceForIt) {
    return {
      state: { current },
      step: {
        kind: 'ask',
        acknowledgement: {
          kind: 'earlierWithdrawal',
          idempotencyKey: current.idempotencyKey,
          choice: EarlierMoveChoice.Replace,
        },
        earlierAmountSats: current.amountSats,
      },
    };
  }
  if (acknowledgement.choice === EarlierMoveChoice.Replace) return onSwipe(EMPTY, ctx);
  const resent = { ...current, sentAtMs: ctx.nowMs };
  return {
    state: { current: resent },
    step: { kind: 'send', attempt: resent, phase: 'earlier' },
  };
};

/** The member chose to send again a kept move that changed while they were asked, gone
 *  or answered meanwhile: nothing goes out on that choice, least of all the move swiped. */
const isRetryOfAnotherMove = (
  current: CardWithdrawalAttempt | null,
  acknowledgement: CardMoveAcknowledgement | undefined,
): boolean => {
  if (acknowledgement?.kind !== 'earlierWithdrawal') return false;
  if (acknowledgement.choice !== EarlierMoveChoice.Retry) return false;
  const isStillUnanswered =
    current !== null &&
    !current.answeredAs &&
    current.idempotencyKey === acknowledgement.idempotencyKey;
  return !isStillUnanswered;
};

/**
 * A swipe on the confirmation: what the kept move leaves it to do.
 * - Finished but its outcome never seen: shown now, and forgotten. Nothing more moves.
 * - On its way, seen or not: asked for again, before anything more moves. Never seen, it
 *   may be the move the member means to try again, so how it stands is told and nothing
 *   goes out on the swipe, also once it finished.
 * - Without an answer: the same amount soon after is a retry and sends its key again;
 *   any other move waits for the member's choice about it.
 * - Nothing kept: a new move goes out.
 */
export const onSwipe = (state: WithdrawalState, ctx: WithdrawalContext): WithdrawalTransition => {
  const { current } = state;
  if (isRetryOfAnotherMove(current, ctx.acknowledgement)) {
    return tell(state, { kind: 'error' });
  }
  if (!current) return { state, step: { kind: 'sendNew' } };
  const isDone = current.answeredAs === CardMoveOutcome.Done;
  const isUnseenDone = isDone && !current.isOutcomeShown;
  if (isUnseenDone) return tell(EMPTY, { kind: 'arrived' });
  if (isDone) return onSwipe(EMPTY, ctx);
  if (current.answeredAs) {
    return { state, step: { kind: 'send', attempt: current, phase: 'settle' } };
  }
  const isRecent = msSince(current.sentAtMs, ctx.nowMs) < CARD_WITHDRAWAL_RETRY_MS;
  const isRetry = isRecent && current.amountSats === ctx.amountSats;
  if (isRetry) {
    const resent = { ...current, sentAtMs: ctx.nowMs };
    return {
      state: { current: resent },
      step: { kind: 'send', attempt: resent, phase: 'retry' },
    };
  }
  return onUnansweredEarlier(current, ctx);
};

/** A kept record that can't be read: what it was may still move, so only the member's
 *  go-ahead for it lets a new move replace it. */
export const onKeptUnreadable = (ctx: WithdrawalContext): WithdrawalTransition => {
  if (ctx.acknowledgement?.kind === 'unreadable') return onSwipe(EMPTY, ctx);
  return { state: EMPTY, step: { kind: 'ask', acknowledgement: { kind: 'unreadable' } } };
};

/** A new move minted for the swipe: kept before it goes out. */
export const onMinted = (attempt: CardWithdrawalAttempt): WithdrawalTransition => ({
  state: { current: attempt },
  step: { kind: 'send', attempt, phase: 'new' },
});

const isFinalRefusal = (answer: WithdrawalAnswer) =>
  (answer.kind === 'status' && answer.status === CardCollateralWithdrawalStatus.Refused) ||
  (answer.kind === 'refusal' && FINAL_REFUSALS.includes(answer.code));

const isStatus = (answer: WithdrawalAnswer, status: WithdrawalStatus) =>
  answer.kind === 'status' && answer.status === status;

/**
 * How blink-card answered the move swiped, or its retry.
 * - Completed or on its way: the move ends as such, kept until its outcome is seen.
 * - In review: support settles it outside blink-card, so the member is told and it's
 *   forgotten.
 * - Reversed: support credited the sats back to the Card Balance, so it's forgotten.
 * - Refused for good: nothing moved, so it's forgotten.
 * - Another refusal, an answer without a withdrawal, or none: it stays kept, and the next
 *   try sends its key again.
 */
const onSentAnswer = (state: WithdrawalState, answer: WithdrawalAnswer): WithdrawalTransition => {
  const { current } = state;
  if (isFinalRefusal(answer)) {
    return tell(EMPTY, refusalOf(answer));
  }
  if (isStatus(answer, CardCollateralWithdrawalStatus.InReview)) {
    return tell(EMPTY, { kind: 'inReview' });
  }
  if (isStatus(answer, WITHDRAWAL_REVERSED)) return tell(EMPTY, { kind: 'reversed' });
  if (answer.kind === 'status' && current) {
    const isDone = answer.status === CardCollateralWithdrawalStatus.Completed;
    const outcome = isDone ? CardMoveOutcome.Done : CardMoveOutcome.OnItsWay;
    const answered = { ...current, answeredAs: outcome, isOutcomeShown: false };
    return { state: { current: answered }, step: { kind: 'succeed', outcome } };
  }
  return tell(state, noOutcomeMessage(answer));
};

/**
 * Where blink-card has an earlier move, asked for while the move swiped waits, which
 * doesn't go out on it: the member is told how the earlier one stands, by its sats.
 * - In review, or reversed to the Card Balance: told, and forgotten.
 * - Completed: told it went through, and forgotten.
 * - Anything else: still being finished, so it stays kept as on its way. Being told so
 *   is no outcome seen: a move never seen stays so, and the next swipe asks for it again
 *   and tells it once it finished, rather than sending another.
 */
const onEarlierStatus = (
  current: CardWithdrawalAttempt,
  status: WithdrawalStatus,
): WithdrawalTransition => {
  const { amountSats } = current;
  if (status === CardCollateralWithdrawalStatus.InReview) {
    return tell(EMPTY, { kind: 'earlierInReview', amountSats });
  }
  if (status === WITHDRAWAL_REVERSED) {
    return tell(EMPTY, { kind: 'earlierReversed', amountSats });
  }
  if (status === CardCollateralWithdrawalStatus.Completed) {
    return tell(EMPTY, { kind: 'arrived' });
  }
  const onItsWay = {
    ...current,
    answeredAs: CardMoveOutcome.OnItsWay,
    isOutcomeShown: Boolean(current.isOutcomeShown),
  };
  return tell({ current: onItsWay }, { kind: 'pending' });
};

/** A final refusal of an earlier move, named by its sats: the member was told it was on
 *  its way, or chose to send it again. */
const earlierRefusalOf = (answer: WithdrawalAnswer, amountSats: number): WithdrawalMessage => ({
  kind: 'earlierRefusal',
  code: answer.kind === 'refusal' ? answer.code : WithdrawalRefusal.Refused,
  amountSats,
});

/**
 * How blink-card answered the kept move, asked for before a new one goes out.
 * - Refused for good: nothing moved for it, so it's forgotten, the member is told by its
 *   sats, and nothing more moves.
 * - Completed and seen as on its way: forgotten, and the new move goes out. Never seen,
 *   the member is told it went through, and nothing more moves.
 * - Any other status: the member is told how it stands, and nothing more moves.
 * - Anything else: it stays kept, and nothing more moves.
 */
const onSettleAnswer = (
  state: WithdrawalState,
  answer: WithdrawalAnswer,
  ctx: WithdrawalContext,
): WithdrawalTransition => {
  const { current } = state;
  if (!current) return onSwipe(EMPTY, ctx);
  if (isFinalRefusal(answer)) {
    return tell(EMPTY, earlierRefusalOf(answer, current.amountSats));
  }
  /** Any other refusal of a kept move reads as an error: it isn't the move swiped. */
  if (answer.kind === 'refusal') return tell(state, { kind: 'error' });
  if (answer.kind !== 'status') return tell(state, noOutcomeMessage(answer));
  const wasSeen = Boolean(current.answeredAs && current.isOutcomeShown);
  const isSeenDone = wasSeen && answer.status === CardCollateralWithdrawalStatus.Completed;
  if (isSeenDone) return onSwipe(EMPTY, ctx);
  return onEarlierStatus(current, answer.status);
};

/**
 * How blink-card answered an earlier move the member chose to send again, in place of
 * the move swiped, which doesn't go out.
 * - Refused for good: nothing moved, so it's forgotten, and the member is told by its
 *   sats.
 * - A status: the member is told how it stands.
 * - Anything else: it stays kept, and the next try asks the member again.
 */
const onEarlierAnswer = (
  state: WithdrawalState,
  answer: WithdrawalAnswer,
): WithdrawalTransition => {
  const { current } = state;
  if (isFinalRefusal(answer)) {
    const message = current ? earlierRefusalOf(answer, current.amountSats) : refusalOf(answer);
    return tell(EMPTY, message);
  }
  if (!current || answer.kind !== 'status') return tell(state, noOutcomeMessage(answer));
  return onEarlierStatus(current, answer.status);
};

/** How blink-card answered a move it was asked for. */
export const onAnswer = (
  state: WithdrawalState,
  { answer, phase }: WithdrawalReply,
  ctx: WithdrawalContext,
): WithdrawalTransition => {
  switch (phase) {
    case 'settle':
      return onSettleAnswer(state, answer, ctx);
    case 'earlier':
      return onEarlierAnswer(state, answer);
    case 'new':
    case 'retry':
      return onSentAnswer(state, answer);
  }
};

const refusalOf = (answer: WithdrawalAnswer): WithdrawalMessage => {
  if (answer.kind === 'refusal') {
    return { kind: 'refusal', code: answer.code, message: answer.message };
  }
  return { kind: 'refusal', code: WithdrawalRefusal.Refused, message: '' };
};

/** What the member is told for an answer that settles nothing. */
const noOutcomeMessage = (answer: WithdrawalAnswer): WithdrawalMessage => {
  if (answer.kind === 'refusal') {
    return { kind: 'refusal', code: answer.code, message: answer.message };
  }
  if (answer.kind === 'noAnswer' && answer.isGivenUpAfterSent) return { kind: 'pending' };
  if (answer.kind === 'noAnswer' && answer.failure) {
    return { kind: 'failure', text: answer.failure };
  }
  return { kind: 'error' };
};

/** The member saw how the move under this key ended: a finished one is forgotten, one
 *  still on its way stays kept until blink-card finishes it. A move kept since is another
 *  one, and stays as it is. */
export const onOutcomeShown = (state: WithdrawalState, idempotencyKey: string): WithdrawalState => {
  const { current } = state;
  const isThatMove = current?.idempotencyKey === idempotencyKey;
  if (!current?.answeredAs || !isThatMove) return state;
  if (current.answeredAs === CardMoveOutcome.Done) return EMPTY;
  return { current: { ...current, isOutcomeShown: true } };
};
