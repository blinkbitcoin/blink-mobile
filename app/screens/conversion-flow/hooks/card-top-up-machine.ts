import {
  CardCollateralDepositIntentStatus,
  CardCollateralLateCreditStatus,
  TxStatus,
} from '@app/graphql/generated';

import { CardMoveOutcome } from './card-move';
import type { CardTopUpAttempt } from './card-transfer-attempt';
import type { CardMoveAcknowledgement } from './use-card-move-confirmation';

/**
 * How long after the kept invoice last went out its payment can still be missing from the
 * wallet's record while it lands. The backend holds a payment up to about a minute for
 * the account's lock, then up to 45 seconds for the payment itself, so the app's custodial
 * sends rule one out only three minutes on; a top-up waits as long.
 */
export const CARD_TOP_UP_RULE_OUT_MS = 3 * 60 * 1000;

/**
 * What's kept on the phone for the member's top-ups. `current` is the deposit of the move
 * under way, kept from before its invoice is paid until blink-card has credited it.
 * `withSupport` is a deposit blink-card couldn't credit: support may still credit it, so
 * a new deposit goes out only on the member's go-ahead, and it's kept until the deposit
 * sent on that go-ahead is paid.
 */
export type TopUpState = {
  current: CardTopUpAttempt | null;
  withSupport: CardTopUpAttempt | null;
};

export type TopUpRequest = { walletId: string; amountSats: number };

/** What a transition reads besides the state: the move swiped, what the member confirmed
 *  for it, and the phone's clock. */
export type TopUpContext = {
  request: TopUpRequest;
  acknowledgement?: CardMoveAcknowledgement;
  nowMs: number;
};

/** What the member is told when a move stops without sending. */
export type TopUpMessage =
  | { kind: 'arrived' }
  | { kind: 'pending' }
  | { kind: 'error' }
  | { kind: 'failure'; text: string };

/** What the move does next. */
export type TopUpStep =
  | { kind: 'create' }
  | { kind: 'pay'; attempt: CardTopUpAttempt; isResent: boolean }
  | { kind: 'readDeposit'; attempt: CardTopUpAttempt; isAfterPayment: boolean }
  | { kind: 'readWallet'; attempt: CardTopUpAttempt }
  | { kind: 'ask'; acknowledgement: CardMoveAcknowledgement; pendingAmountSats?: number }
  | { kind: 'tell'; message: TopUpMessage }
  | { kind: 'succeed'; outcome: CardMoveOutcome };

export type TopUpTransition = { state: TopUpState; step: TopUpStep };

/** blink-card's answer about the current deposit: its status, none when blink-card
 *  doesn't have it, the payments that came after it stopped waiting, and whether it was
 *  read right after the wallet paid its invoice, or answered it already paid. */
export type TopUpDepositRead = {
  status: CardCollateralDepositIntentStatus | undefined;
  lateCredits: readonly CardCollateralLateCreditStatus[];
  isAfterPayment: boolean;
};

/** Where blink-card has the payment of a deposit. */
const DepositCredit = {
  Credited: 'credited',
  Crediting: 'crediting',
  /** blink-card couldn't credit it: support may still. */
  Failed: 'failed',
  /** The deposit still waits for its payment. */
  Waiting: 'waiting',
  /** The deposit stopped waiting without any payment. */
  NoPayment: 'noPayment',
  /** blink-card doesn't have the deposit, or answers what this build doesn't know. */
  Unknown: 'unknown',
} as const;

type DepositCredit = (typeof DepositCredit)[keyof typeof DepositCredit];

/** A deposit that stopped waiting, a Lightning one expired or replaced, still credits a
 *  payment that arrives afterwards, as a late credit of its own. */
const creditOfLatePayments = (
  lateCredits: readonly CardCollateralLateCreditStatus[],
): DepositCredit => {
  if (lateCredits.length === 0) return DepositCredit.NoPayment;
  if (lateCredits.includes(CardCollateralLateCreditStatus.Failed)) {
    return DepositCredit.Failed;
  }
  if (lateCredits.includes(CardCollateralLateCreditStatus.Crediting)) {
    return DepositCredit.Crediting;
  }
  const isEveryCredited = lateCredits.every(
    (credit) => credit === CardCollateralLateCreditStatus.Credited,
  );
  return isEveryCredited ? DepositCredit.Credited : DepositCredit.Unknown;
};

const creditOf = ({ status, lateCredits }: TopUpDepositRead): DepositCredit => {
  switch (status) {
    case CardCollateralDepositIntentStatus.Consumed:
      return DepositCredit.Credited;
    case CardCollateralDepositIntentStatus.Processing:
      return DepositCredit.Crediting;
    case CardCollateralDepositIntentStatus.Failed:
      return DepositCredit.Failed;
    case CardCollateralDepositIntentStatus.Pending:
      return DepositCredit.Waiting;
    case CardCollateralDepositIntentStatus.Expired:
      return creditOfLatePayments(lateCredits);
    default:
      return DepositCredit.Unknown;
  }
};

/** How the wallet answered paying the current deposit's invoice. */
export type TopUpPaymentAnswer =
  | { kind: 'paid'; outcome: CardMoveOutcome }
  | { kind: 'alreadyPaid' }
  | { kind: 'unpaid'; failure?: string }
  | { kind: 'noAnswer'; isGivenUp: boolean; failure?: string };

/**
 * The gap since a deposit's invoice last went out, read from both sides: a clock set back
 * after the send gives a negative gap, which would otherwise read as just sent for as
 * long as the clock takes to catch up.
 */
const msSince = (sentAtMs: number, nowMs: number) => Math.abs(nowMs - sentAtMs);

/** The current deposit known paid. While a deposit is with support, the current one is
 *  the one sent on the member's go-ahead for it, so that go-ahead was used, and the one
 *  with support is let go. */
const knownPaid = (current: CardTopUpAttempt | null): TopUpState => ({
  current,
  withSupport: null,
});

const tell = (state: TopUpState, message: TopUpMessage): TopUpTransition => ({
  state,
  step: { kind: 'tell', message },
});

/** Whether the member said to send anyway of this very deposit. */
const isGoAheadFor = (attempt: CardTopUpAttempt, acknowledgement?: CardMoveAcknowledgement) =>
  acknowledgement?.kind === 'failedDeposit' && acknowledgement.intentId === attempt.intentId;

const askAbout = (state: TopUpState, failed: CardTopUpAttempt): TopUpTransition => ({
  state,
  step: {
    kind: 'ask',
    acknowledgement: { kind: 'failedDeposit', intentId: failed.intentId },
    pendingAmountSats: failed.amountSats,
  },
});

/**
 * A swipe on the confirmation: what the kept moves leave it to do.
 * - The current deposit paid: blink-card is asked whether it credited it before anything
 *   more moves, also when the member left the confirmation before it ended, so a payment
 *   blink-card couldn't credit is never told as arrived.
 * - Not paid yet: the same amount from the same wallet while its invoice can still be
 *   paid is a retry and pays it again. Any other move asks blink-card first.
 * - Nothing current: a deposit with support waits for the member's go-ahead, and
 *   otherwise a new deposit starts.
 */
export const onSwipe = (state: TopUpState, ctx: TopUpContext): TopUpTransition => {
  const { current, withSupport } = state;
  if (current?.paidAs) {
    return {
      state,
      step: { kind: 'readDeposit', attempt: current, isAfterPayment: false },
    };
  }
  if (current) {
    const isPayable = Date.parse(current.expiresAt) > ctx.nowMs;
    const isSameMove =
      current.amountSats === ctx.request.amountSats && current.walletId === ctx.request.walletId;
    const isRetry = isSameMove && isPayable;
    if (isRetry) {
      const resent = { ...current, sentAtMs: ctx.nowMs };
      return {
        state: { ...state, current: resent },
        step: { kind: 'pay', attempt: resent, isResent: true },
      };
    }
    return {
      state,
      step: { kind: 'readDeposit', attempt: current, isAfterPayment: false },
    };
  }
  const isWithSupportUnconfirmed =
    withSupport !== null && !isGoAheadFor(withSupport, ctx.acknowledgement);
  if (withSupport && isWithSupportUnconfirmed) return askAbout(state, withSupport);
  return { state, step: { kind: 'create' } };
};

/**
 * A kept record that can't be read: what it was may still move, so only the member's
 * go-ahead for it lets a move replace it.
 */
export const onKeptUnreadable = (state: TopUpState, ctx: TopUpContext): TopUpTransition => {
  if (ctx.acknowledgement?.kind === 'unreadable') return onSwipe(state, ctx);
  return { state, step: { kind: 'ask', acknowledgement: { kind: 'unreadable' } } };
};

/** The current deposit kept with support, as one blink-card couldn't credit: a new
 *  deposit waits for the member's go-ahead for it. */
const toSupport = (current: CardTopUpAttempt, ctx: TopUpContext): TopUpTransition => {
  const withSupported = { current: null, withSupport: current };
  if (isGoAheadFor(current, ctx.acknowledgement)) {
    return { state: withSupported, step: { kind: 'create' } };
  }
  return askAbout(withSupported, current);
};

/**
 * Where blink-card has the current deposit, read before a move, or right after the wallet
 * paid its invoice or answered it already paid. A deposit that stopped waiting is read by
 * the payments it credited afterwards.
 * - Credited: forgotten. Paid and its outcome seen, the move goes on; otherwise the member
 *   is told it went through, and nothing more moves.
 * - Couldn't be credited: support may still credit it, so it's kept with support, and a
 *   new deposit waits for the member's go-ahead for it. So is a paid one blink-card
 *   doesn't have, or answers what this build doesn't know.
 * - Being credited, or paid and still waiting for its payment: the member tries again in
 *   a few minutes, so a failure still to come is seen before anything more moves. Being
 *   told so is no outcome seen: once it's credited, the next swipe tells it arrived
 *   rather than sending another deposit.
 * - Otherwise: the wallet's record decides.
 * Right after a payment, any answer but a failure ends the move: done once credited, on
 * its way until then.
 */
export const onDepositStatus = (
  state: TopUpState,
  read: TopUpDepositRead,
  ctx: TopUpContext,
): TopUpTransition => {
  const { current } = state;
  if (!current) return onSwipe(state, ctx);

  const credit = creditOf(read);
  if (credit === DepositCredit.Failed) return toSupport(current, ctx);

  if (read.isAfterPayment) {
    const isCredited = credit === DepositCredit.Credited;
    const outcome = isCredited ? CardMoveOutcome.Done : CardMoveOutcome.OnItsWay;
    return onPaid(state, outcome);
  }

  const isPaid = current.paidAs !== undefined;
  const readWallet: TopUpTransition = {
    state,
    step: { kind: 'readWallet', attempt: current },
  };
  switch (credit) {
    case DepositCredit.Credited: {
      const isPaidAndSeen = isPaid && Boolean(current.isOutcomeShown);
      if (isPaidAndSeen) return onSwipe({ ...state, current: null }, ctx);
      return tell(knownPaid(null), { kind: 'arrived' });
    }
    case DepositCredit.Crediting:
      return tell(knownPaid(current), { kind: 'pending' });
    case DepositCredit.Waiting:
      if (isPaid) return tell(state, { kind: 'pending' });
      return readWallet;
    case DepositCredit.Unknown:
      if (isPaid) return toSupport(current, ctx);
      return readWallet;
    case DepositCredit.NoPayment:
      return readWallet;
  }
};

/**
 * The paying wallet's record of the current deposit's invoice, read while blink-card
 * hasn't credited its payment, which is only ever told as arrived once blink-card has.
 * - Paid, sent recently: still landing, so it's kept as paid, its outcome not seen, and
 *   the member tries again later.
 * - Paid, sent long enough ago to have landed: blink-card has no credit for it, so it's
 *   kept with support, and a new deposit waits for the member's go-ahead for it.
 * - Still on its way, or sent too recently to rule out: the member tries again later.
 * - Nothing left the wallet and its last send is too old to still be landing: it's
 *   forgotten, and the move goes on.
 */
export const onWalletRecord = (
  state: TopUpState,
  payment: TxStatus | undefined,
  ctx: TopUpContext,
): TopUpTransition => {
  const { current } = state;
  if (!current) return onSwipe(state, ctx);
  const isStillLanding = msSince(current.sentAtMs, ctx.nowMs) < CARD_TOP_UP_RULE_OUT_MS;
  if (payment === TxStatus.Success) {
    if (!isStillLanding) return toSupport(current, ctx);
    const paidAs = current.paidAs ?? CardMoveOutcome.OnItsWay;
    const paid = { ...current, paidAs, isOutcomeShown: current.isOutcomeShown ?? false };
    return tell(knownPaid(paid), { kind: 'pending' });
  }
  if (payment === TxStatus.Pending) return tell(state, { kind: 'pending' });
  if (isStillLanding) return tell(state, { kind: 'pending' });
  return onSwipe({ ...state, current: null }, ctx);
};

/** A new deposit blink-card made: kept as the current one before its invoice is paid. */
export const onDepositCreated = (
  state: TopUpState,
  attempt: CardTopUpAttempt,
): TopUpTransition => ({
  state: { ...state, current: attempt },
  step: { kind: 'pay', attempt, isResent: false },
});

/** The current deposit paid: kept until blink-card credits it, and its outcome not seen
 *  yet. A deposit with support is let go: the member's go-ahead for it was used. */
const onPaid = (state: TopUpState, outcome: CardMoveOutcome): TopUpTransition => {
  const { current } = state;
  if (!current) return { state, step: { kind: 'succeed', outcome } };
  const paid = { ...current, paidAs: outcome, isOutcomeShown: false };
  return { state: knownPaid(paid), step: { kind: 'succeed', outcome } };
};

/** Paid by the wallet: kept as paid, on its way, before blink-card is asked whether it
 *  credited it, so the member is only told it's done once the card has the funds. A
 *  payment still on its way in the wallet can't be credited yet, so it ends at once. */
const onPaidByWallet = (state: TopUpState, outcome: CardMoveOutcome): TopUpTransition => {
  const { current } = state;
  const isSettledInWallet = outcome === CardMoveOutcome.Done;
  if (!current || !isSettledInWallet) return onPaid(state, outcome);
  const paid = { ...current, paidAs: CardMoveOutcome.OnItsWay, isOutcomeShown: false };
  return {
    state: knownPaid(paid),
    step: { kind: 'readDeposit', attempt: paid, isAfterPayment: true },
  };
};

/** blink-card couldn't be read right after the payment: the funds left the wallet, so
 *  the move ends on its way, and the deposit stays kept until blink-card credits it. */
export const onDepositUnread = (state: TopUpState): TopUpTransition =>
  onPaid(state, CardMoveOutcome.OnItsWay);

/**
 * How the wallet answered paying the current deposit's invoice.
 * - Paid: blink-card is asked first, so the move ends as done only once it credited the
 *   deposit. On its way in the wallet, the move ends as such. The deposit stays kept.
 * - Already paid: blink-card is asked first, so a deposit it couldn't credit isn't shown
 *   as done.
 * - Answered unpaid on its first send: nothing moved, so it's forgotten. Sent again, the
 *   first send may still land, so it stays kept.
 * - No answer: it stays kept, and the next try sends it again.
 */
export const onPaymentAnswer = (
  state: TopUpState,
  answer: TopUpPaymentAnswer,
  isResent: boolean,
): TopUpTransition => {
  const { current } = state;
  if (answer.kind === 'paid') return onPaidByWallet(state, answer.outcome);
  if (answer.kind === 'alreadyPaid' && current) {
    return {
      state,
      step: { kind: 'readDeposit', attempt: current, isAfterPayment: true },
    };
  }
  if (answer.kind === 'alreadyPaid') return onPaid(state, CardMoveOutcome.Done);
  if (answer.kind === 'noAnswer') {
    if (answer.isGivenUp) return tell(state, { kind: 'pending' });
    return tell(state, failureOf(answer.failure));
  }
  const message = failureOf(answer.failure);
  if (isResent) return tell(state, message);
  return tell({ ...state, current: null }, message);
};

const failureOf = (failure?: string): TopUpMessage =>
  failure ? { kind: 'failure', text: failure } : { kind: 'error' };

/** The member saw how the move with this deposit ended. It stays kept until blink-card
 *  credits it. A deposit kept since is another move, and stays as it is. */
export const onOutcomeShown = (state: TopUpState, intentId: string): TopUpState => {
  const { current } = state;
  const isThatMove = current?.intentId === intentId;
  if (!current?.paidAs || !isThatMove) return state;
  return { ...state, current: { ...current, isOutcomeShown: true } };
};
