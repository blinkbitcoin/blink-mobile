import { type WalletCard, WalletEligibility } from '../types';
import { checkWalletEligibility } from './wallet-provisioning';

/** How often a card Google is still provisioning is looked at again. */
export const PENDING_WALLET_RECHECK_MS = 3000;

/** How long a token is watched. One Google takes longer over is looked at again the next
 *  time a screen shows the card, or the app starts. */
export const PENDING_WALLET_WATCH_MS = 10 * 60_000;

export const WatchStep = {
  LookAgain: 'lookAgain',
  /** The record was turned away while another card's add held the wallet: the card is
   *  looked at and recorded again. */
  RecordAgain: 'recordAgain',
  /** The wallet holds the card: blink-card records it before anyone is told. */
  Record: 'record',
  /** The wallet answered: the token is gone, or the wallet takes no cards. */
  Tell: 'tell',
  /** The watch ran out with no answer. */
  GiveUp: 'giveUp',
} as const;

type WatchStep = (typeof WatchStep)[keyof typeof WatchStep];

/** Answers that say nothing yet: a token still provisioning, or a check that failed. */
const UNSETTLED_ANSWERS: readonly WalletEligibility[] = [
  WalletEligibility.Checking,
  WalletEligibility.Pending,
  WalletEligibility.Error,
];

/** What the watch does with the wallet's answer about the token it watches. Only the
 *  wallet's own answer ends it, or the watch running out. */
export const nextWatchStep = (answer: WalletEligibility, hasRunOut: boolean): WatchStep => {
  const isUnsettled = UNSETTLED_ANSWERS.includes(answer);
  if (isUnsettled) return hasRunOut ? WatchStep.GiveUp : WatchStep.LookAgain;
  if (answer === WalletEligibility.AlreadyHeld) return WatchStep.Record;
  return WatchStep.Tell;
};

/** What the watch does once blink-card's record of a card the wallet holds answered:
 *  a record turned away as busy is tried again while the watch runs. */
export const nextStepAfterRecord = (isTurnedAway: boolean, hasRunOut: boolean): WatchStep => {
  if (!isTurnedAway) return WatchStep.Tell;
  return hasRunOut ? WatchStep.GiveUp : WatchStep.RecordAgain;
};

/** What the watch tells the screens showing the card: that the token landed and
 *  blink-card is recording the card, that a record turned away as busy sent it back to
 *  looking, or the wallet's answer once the watch ends. */
export type WatchNews =
  | { kind: 'recording' }
  | { kind: 'lookingAgain' }
  | { kind: 'answered'; answer: WalletEligibility };

type WatchListener = (news: WatchNews) => void;

/** One watch per card, whichever screens show it and however many. */
const tokenWatches = new Map<string, Set<WatchListener>>();

/**
 * Watches a token Google is still provisioning for the card until the wallet answers,
 * whether or not a screen showing the card is in front or still mounted: a token that
 * lands after the member moved on is still recorded with blink-card. It only asks the
 * wallet and records the card. It opens no sheet and never pushes the card again.
 *
 * The screens showing the card are told when the token lands and the record begins, so
 * nothing moves the member on while it runs, when a record turned away as busy sends the
 * watch back to looking, and the wallet's answer once the card is recorded. A watch that runs out tells them the wallet could not say,
 * which offers the add again, and the add asks the wallet before it pushes anything.
 * Returns how a screen stops listening; the watch itself goes on.
 */
/** Records a card the wallet holds, and answers whether the record was turned away
 *  because another card's add held the wallet. */
type RecordHeldCard = (card: WalletCard) => Promise<{ isTurnedAway: boolean }>;

export const watchPendingToken = (
  card: WalletCard,
  recordHeldCard: RecordHeldCard,
  listener: WatchListener,
): (() => void) => {
  const running = tokenWatches.get(card.cardId);
  const listeners = running ?? new Set<WatchListener>();
  listeners.add(listener);
  const stopListening = () => {
    listeners.delete(listener);
  };
  if (running) return stopListening;

  tokenWatches.set(card.cardId, listeners);
  const endsAt = Date.now() + PENDING_WALLET_WATCH_MS;
  const tellAll = (news: WatchNews) => {
    for (const tell of listeners) tell(news);
  };
  const end = (answer: WalletEligibility) => {
    tokenWatches.delete(card.cardId);
    tellAll({ kind: 'answered', answer });
  };
  const lookAgain = async () => {
    /** A look that fails, reported where the wallet is asked, is taken again. */
    const answer = await checkWalletEligibility(card).catch(() => WalletEligibility.Error);
    switch (nextWatchStep(answer, Date.now() >= endsAt)) {
      case WatchStep.LookAgain:
      case WatchStep.RecordAgain:
        setTimeout(lookAgain, PENDING_WALLET_RECHECK_MS);
        return;
      case WatchStep.GiveUp:
        end(WalletEligibility.Error);
        return;
      case WatchStep.Record: {
        tellAll({ kind: 'recording' });
        const { isTurnedAway } = await recordHeldCard(card);
        const afterRecord = nextStepAfterRecord(isTurnedAway, Date.now() >= endsAt);
        if (afterRecord === WatchStep.RecordAgain) {
          tellAll({ kind: 'lookingAgain' });
          setTimeout(lookAgain, PENDING_WALLET_RECHECK_MS);
          return;
        }
        end(afterRecord === WatchStep.GiveUp ? WalletEligibility.Error : answer);
        return;
      }
      case WatchStep.Tell:
        end(answer);
    }
  };
  setTimeout(lookAgain, PENDING_WALLET_RECHECK_MS);
  return stopListening;
};
