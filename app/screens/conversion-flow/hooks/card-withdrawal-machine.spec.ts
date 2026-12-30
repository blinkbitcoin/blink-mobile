import { CardCollateralWithdrawalStatus } from '@app/graphql/generated';
import type { CardWithdrawalAttempt } from '@app/screens/conversion-flow/hooks/card-transfer-attempt';
import {
  CARD_WITHDRAWAL_RETRY_MS,
  onAnswer,
  onKeptUnreadable,
  onMinted,
  onOutcomeShown,
  onSwipe,
  WITHDRAWAL_REVERSED,
  type WithdrawalAnswer,
  type WithdrawalContext,
  WithdrawalRefusal,
  type WithdrawalStatus,
} from '@app/screens/conversion-flow/hooks/card-withdrawal-machine';
import { EarlierMoveChoice } from '@app/screens/conversion-flow/hooks/use-card-move-confirmation';

const NOW = Date.parse('2026-12-11T12:00:00Z');

const attempt = (overrides: Partial<CardWithdrawalAttempt> = {}): CardWithdrawalAttempt => ({
  idempotencyKey: 'key-0',
  amountSats: 21420,
  sentAtMs: NOW - 60_000,
  ...overrides,
});
const kept = (current: CardWithdrawalAttempt | null) => ({ current });

const ctx = (overrides: Partial<WithdrawalContext> = {}): WithdrawalContext => ({
  amountSats: 21420,
  nowMs: NOW,
  ...overrides,
});

const { Completed, Processing, InReview, Refused } = CardCollateralWithdrawalStatus;
const status = (value: WithdrawalStatus): WithdrawalAnswer => ({
  kind: 'status',
  status: value,
});
const choiceFor = (choice: EarlierMoveChoice, idempotencyKey = 'key-0') =>
  ctx({
    amountSats: 5000,
    acknowledgement: { kind: 'earlierWithdrawal', idempotencyKey, choice },
  });
const askedAbout = (earlier: CardWithdrawalAttempt) => ({
  kind: 'ask',
  acknowledgement: {
    kind: 'earlierWithdrawal',
    idempotencyKey: earlier.idempotencyKey,
    choice: EarlierMoveChoice.Replace,
  },
  earlierAmountSats: earlier.amountSats,
});
const refusal = (code: string): WithdrawalAnswer => ({
  kind: 'refusal',
  code,
  message: '',
});

describe('card withdrawal machine', () => {
  describe('onSwipe', () => {
    it('sends a new move with nothing kept', () => {
      expect(onSwipe(kept(null), ctx())).toEqual({
        state: kept(null),
        step: { kind: 'sendNew' },
      });
    });

    it('sends the kept key again on a retry of the same amount soon after, kept with the time it goes out', () => {
      const resent = attempt({ sentAtMs: NOW });
      expect(onSwipe(kept(attempt()), ctx())).toEqual({
        state: kept(resent),
        step: { kind: 'send', attempt: resent, phase: 'retry' },
      });
    });

    /** It may never have reached blink-card, so its key sent again could make it now. */
    it('asks the member about an unanswered kept move before another amount, sending nothing', () => {
      expect(onSwipe(kept(attempt()), ctx({ amountSats: 5000 }))).toEqual({
        state: kept(attempt()),
        step: askedAbout(attempt()),
      });
    });

    it('asks the member about an unanswered kept move before the same amount past the retry window', () => {
      const old = attempt({ sentAtMs: NOW - CARD_WITHDRAWAL_RETRY_MS - 1 });
      expect(onSwipe(kept(old), ctx())).toEqual({
        state: kept(old),
        step: askedAbout(old),
      });
    });

    it('sends the unanswered kept move again, at its own amount and key, when the member retries it', () => {
      const resent = attempt({ sentAtMs: NOW });
      expect(onSwipe(kept(attempt()), choiceFor(EarlierMoveChoice.Retry))).toEqual({
        state: kept(resent),
        step: { kind: 'send', attempt: resent, phase: 'earlier' },
      });
    });

    it('forgets the unanswered kept move and sends a new one when the member replaces it', () => {
      expect(onSwipe(kept(attempt()), choiceFor(EarlierMoveChoice.Replace))).toEqual({
        state: kept(null),
        step: { kind: 'sendNew' },
      });
    });

    /** Another confirmation finished it while the member was asked. */
    it('sends nothing on a retry of a kept move that changed while the member was asked', () => {
      const retry = choiceFor(EarlierMoveChoice.Retry);
      const changedMoves = [
        kept(null),
        kept(attempt({ answeredAs: 'done', isOutcomeShown: true })),
        kept(attempt({ answeredAs: 'onItsWay', isOutcomeShown: true })),
        kept(attempt({ idempotencyKey: 'key-7' })),
      ];
      for (const changed of changedMoves) {
        expect(onSwipe(changed, retry)).toEqual({
          state: changed,
          step: { kind: 'tell', message: { kind: 'error' } },
        });
      }
    });

    it("shows a completed move whose outcome wasn't seen, and forgets it", () => {
      const unseen = attempt({ answeredAs: 'done', isOutcomeShown: false });
      expect(onSwipe(kept(unseen), ctx())).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'arrived' } },
      });
    });

    it("asks for one on its way whose outcome wasn't seen before anything more moves, keeping it unseen", () => {
      const unseen = attempt({ answeredAs: 'onItsWay', isOutcomeShown: false });
      expect(onSwipe(kept(unseen), ctx())).toEqual({
        state: kept(unseen),
        step: { kind: 'send', attempt: unseen, phase: 'settle' },
      });
    });

    it('asks for one on its way the member saw before anything more moves', () => {
      const onItsWay = attempt({ answeredAs: 'onItsWay', isOutcomeShown: true });
      expect(onSwipe(kept(onItsWay), ctx()).step).toEqual({
        kind: 'send',
        attempt: onItsWay,
        phase: 'settle',
      });
    });

    it('sends a new move past a completed one the member saw', () => {
      const done = attempt({ answeredAs: 'done', isOutcomeShown: true });
      expect(onSwipe(kept(done), ctx())).toEqual({
        state: kept(null),
        step: { kind: 'sendNew' },
      });
    });
  });

  describe('onKeptUnreadable', () => {
    it("asks the member before a move replaces what can't be read", () => {
      expect(onKeptUnreadable(ctx())).toEqual({
        state: kept(null),
        step: { kind: 'ask', acknowledgement: { kind: 'unreadable' } },
      });
    });

    it("sends a new move on the member's go-ahead", () => {
      const goAhead = ctx({ acknowledgement: { kind: 'unreadable' } });
      expect(onKeptUnreadable(goAhead).step).toEqual({ kind: 'sendNew' });
    });
  });

  describe('onMinted', () => {
    it('keeps the new move before it goes out', () => {
      const minted = attempt({ idempotencyKey: 'key-1', sentAtMs: NOW });
      expect(onMinted(minted)).toEqual({
        state: kept(minted),
        step: { kind: 'send', attempt: minted, phase: 'new' },
      });
    });
  });

  describe('onAnswer, for the move swiped or its retry', () => {
    const phases = ['new', 'retry'] as const;
    phases.forEach((phase) => {
      const answer = (reply: WithdrawalAnswer) =>
        onAnswer(kept(attempt()), { answer: reply, phase }, ctx());

      it(`${phase}: keeps a completed move as answered and not seen, ending it as done`, () => {
        expect(answer(status(Completed))).toEqual({
          state: kept(attempt({ answeredAs: 'done', isOutcomeShown: false })),
          step: { kind: 'succeed', outcome: 'done' },
        });
      });

      it(`${phase}: keeps one still being finished, ending it on its way`, () => {
        expect(answer(status(Processing))).toEqual({
          state: kept(attempt({ answeredAs: 'onItsWay', isOutcomeShown: false })),
          step: { kind: 'succeed', outcome: 'onItsWay' },
        });
      });

      it(`${phase}: forgets one in review, telling it`, () => {
        expect(answer(status(InReview))).toEqual({
          state: kept(null),
          step: { kind: 'tell', message: { kind: 'inReview' } },
        });
      });

      it(`${phase}: forgets one support credited back to the Card Balance, telling it`, () => {
        expect(answer(status(WITHDRAWAL_REVERSED))).toEqual({
          state: kept(null),
          step: { kind: 'tell', message: { kind: 'reversed' } },
        });
      });

      it(`${phase}: forgets one refused by its status`, () => {
        expect(answer(status(Refused))).toEqual({
          state: kept(null),
          step: {
            kind: 'tell',
            message: { kind: 'refusal', code: WithdrawalRefusal.Refused, message: '' },
          },
        });
      });

      it(`${phase}: forgets one refused for good by its code`, () => {
        expect(answer(refusal(WithdrawalRefusal.InsufficientBalance))).toEqual({
          state: kept(null),
          step: {
            kind: 'tell',
            message: {
              kind: 'refusal',
              code: WithdrawalRefusal.InsufficientBalance,
              message: '',
            },
          },
        });
      });

      it(`${phase}: keeps one with another refusal, telling it`, () => {
        expect(answer(refusal('SERVICE_UNAVAILABLE'))).toEqual({
          state: kept(attempt()),
          step: {
            kind: 'tell',
            message: { kind: 'refusal', code: 'SERVICE_UNAVAILABLE', message: '' },
          },
        });
      });

      it(`${phase}: keeps one answered without a withdrawal`, () => {
        expect(answer({ kind: 'empty' })).toEqual({
          state: kept(attempt()),
          step: { kind: 'tell', message: { kind: 'error' } },
        });
      });

      it(`${phase}: keeps one without an answer, telling its failure`, () => {
        expect(answer({ kind: 'noAnswer', isGivenUpAfterSent: false, failure: 'offline' })).toEqual(
          {
            state: kept(attempt()),
            step: { kind: 'tell', message: { kind: 'failure', text: 'offline' } },
          },
        );
      });

      it(`${phase}: keeps one given up after it went out, as still being confirmed`, () => {
        expect(answer({ kind: 'noAnswer', isGivenUpAfterSent: true }).step).toEqual({
          kind: 'tell',
          message: { kind: 'pending' },
        });
      });
    });
  });

  describe('onAnswer, for the kept move asked before a new one', () => {
    const settle = (reply: WithdrawalAnswer, current = attempt()) =>
      onAnswer(kept(current), { answer: reply, phase: 'settle' }, ctx({ amountSats: 5000 }));

    /** The member was told it was on its way, so they hear that it didn't go out. */
    it('forgets one refused for good, telling it by its own amount, and sends nothing', () => {
      const onItsWay = attempt({ answeredAs: 'onItsWay', isOutcomeShown: true });
      expect(settle(refusal(WithdrawalRefusal.InsufficientBalance), onItsWay)).toEqual({
        state: kept(null),
        step: {
          kind: 'tell',
          message: {
            kind: 'earlierRefusal',
            code: WithdrawalRefusal.InsufficientBalance,
            amountSats: 21420,
          },
        },
      });
      expect(settle(status(Refused), onItsWay).step).toEqual({
        kind: 'tell',
        message: {
          kind: 'earlierRefusal',
          code: WithdrawalRefusal.Refused,
          amountSats: 21420,
        },
      });
    });

    it('forgets one in review, telling it by its own amount, and sends nothing', () => {
      expect(settle(status(InReview))).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'earlierInReview', amountSats: 21420 } },
      });
    });

    it('forgets one support credited back to the Card Balance, telling it by its own amount, and sends nothing', () => {
      expect(settle(status(WITHDRAWAL_REVERSED))).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'earlierReversed', amountSats: 21420 } },
      });
    });

    it("keeps one reading a status this build doesn't know as on its way, and sends nothing", () => {
      const unknown = 'ON_HOLD' as WithdrawalStatus;
      expect(settle(status(unknown))).toEqual({
        state: kept(attempt({ answeredAs: 'onItsWay', isOutcomeShown: false })),
        step: { kind: 'tell', message: { kind: 'pending' } },
      });
    });

    it('keeps one never seen still being finished as on its way and unseen, and sends nothing', () => {
      expect(settle(status(Processing))).toEqual({
        state: kept(attempt({ answeredAs: 'onItsWay', isOutcomeShown: false })),
        step: { kind: 'tell', message: { kind: 'pending' } },
      });
    });

    it("keeps one the member saw on its way as seen while it's still being finished", () => {
      const seen = attempt({ answeredAs: 'onItsWay', isOutcomeShown: true });
      expect(settle(status(Processing), seen)).toEqual({
        state: kept(seen),
        step: { kind: 'tell', message: { kind: 'pending' } },
      });
    });

    it('forgets one completed the member was never told about, telling it went through', () => {
      expect(settle(status(Completed))).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'arrived' } },
      });
    });

    it('forgets one completed the member saw on its way, and sends the new move', () => {
      const seen = attempt({ answeredAs: 'onItsWay', isOutcomeShown: true });
      expect(settle(status(Completed), seen)).toEqual({
        state: kept(null),
        step: { kind: 'sendNew' },
      });
    });

    it('keeps one with another refusal, as an error', () => {
      expect(settle(refusal('SERVICE_UNAVAILABLE'))).toEqual({
        state: kept(attempt()),
        step: { kind: 'tell', message: { kind: 'error' } },
      });
    });

    it('keeps one answered without a withdrawal, as an error', () => {
      expect(settle({ kind: 'empty' }).step).toEqual({
        kind: 'tell',
        message: { kind: 'error' },
      });
    });

    it("goes on as the swipe with nothing kept, as when what's kept changed meanwhile", () => {
      expect(
        onAnswer(kept(null), { answer: status(Completed), phase: 'settle' }, ctx()).step,
      ).toEqual({ kind: 'sendNew' });
    });

    it('keeps one without an answer', () => {
      expect(settle({ kind: 'noAnswer', isGivenUpAfterSent: true })).toEqual({
        state: kept(attempt()),
        step: { kind: 'tell', message: { kind: 'pending' } },
      });
    });
  });

  describe('onAnswer, for an unanswered kept move the member chose to send again', () => {
    const earlier = (reply: WithdrawalAnswer, state = kept(attempt())) =>
      onAnswer(state, { answer: reply, phase: 'earlier' }, choiceFor(EarlierMoveChoice.Retry));

    it('forgets one completed, telling it went through, and sends nothing more', () => {
      expect(earlier(status(Completed))).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'arrived' } },
      });
    });

    it('keeps one still being finished as on its way and unseen, and sends nothing more', () => {
      expect(earlier(status(Processing))).toEqual({
        state: kept(attempt({ answeredAs: 'onItsWay', isOutcomeShown: false })),
        step: { kind: 'tell', message: { kind: 'pending' } },
      });
    });

    it('forgets one in review, telling it by its own amount', () => {
      expect(earlier(status(InReview))).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'earlierInReview', amountSats: 21420 } },
      });
    });

    it('forgets one support credited back to the Card Balance, telling it by its own amount', () => {
      expect(earlier(status(WITHDRAWAL_REVERSED))).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'earlierReversed', amountSats: 21420 } },
      });
    });

    it('forgets one refused for good, telling it by its own amount, and sends nothing more', () => {
      expect(earlier(refusal(WithdrawalRefusal.InsufficientBalance))).toEqual({
        state: kept(null),
        step: {
          kind: 'tell',
          message: {
            kind: 'earlierRefusal',
            code: WithdrawalRefusal.InsufficientBalance,
            amountSats: 21420,
          },
        },
      });
    });

    it('keeps one without an answer, so the next swipe asks the member again', () => {
      expect(earlier({ kind: 'noAnswer', isGivenUpAfterSent: false, failure: 'offline' })).toEqual({
        state: kept(attempt()),
        step: { kind: 'tell', message: { kind: 'failure', text: 'offline' } },
      });
    });

    it("tells an error with nothing kept, as when what's kept changed meanwhile, and sends nothing", () => {
      expect(earlier(status(Completed), kept(null))).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'error' } },
      });
    });
  });

  describe('onOutcomeShown', () => {
    it('forgets a completed move once the member saw it', () => {
      expect(onOutcomeShown(kept(attempt({ answeredAs: 'done' })), 'key-0')).toEqual(kept(null));
    });

    it('keeps one on its way as seen', () => {
      const onItsWay = attempt({ answeredAs: 'onItsWay', isOutcomeShown: false });
      expect(onOutcomeShown(kept(onItsWay), 'key-0')).toEqual(
        kept(attempt({ answeredAs: 'onItsWay', isOutcomeShown: true })),
      );
    });

    it('leaves a move kept since, under another key, as it is', () => {
      const done = attempt({ answeredAs: 'done', isOutcomeShown: false });
      expect(onOutcomeShown(kept(done), 'key-9')).toEqual(kept(done));
    });

    it('leaves an unanswered move as it is', () => {
      expect(onOutcomeShown(kept(attempt()), 'key-0')).toEqual(kept(attempt()));
    });
  });

  /** The member left the confirmation before the success screen, swiped again while the
   *  withdrawal was being finished and was told to try again in a few minutes. */
  describe('a swipe told to try again later, followed after the withdrawal settles', () => {
    const leftBeforeSuccess = attempt({ answeredAs: 'onItsWay', isOutcomeShown: false });

    it('tells the withdrawal arrived rather than sending another one', () => {
      const asked = onSwipe(kept(leftBeforeSuccess), ctx());
      expect(asked.step).toEqual({
        kind: 'send',
        attempt: leftBeforeSuccess,
        phase: 'settle',
      });
      const reminded = onAnswer(
        asked.state,
        { answer: status(Processing), phase: 'settle' },
        ctx(),
      );
      expect(reminded.step).toEqual({ kind: 'tell', message: { kind: 'pending' } });

      const retried = onSwipe(reminded.state, ctx());
      expect(retried.step).toEqual({
        kind: 'send',
        attempt: leftBeforeSuccess,
        phase: 'settle',
      });
      expect(
        onAnswer(retried.state, { answer: status(Completed), phase: 'settle' }, ctx()),
      ).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'arrived' } },
      });
    });

    it('tells an earlier move sent again arrived, after it was told as still being finished', () => {
      const unanswered = attempt({ sentAtMs: NOW - CARD_WITHDRAWAL_RETRY_MS - 1 });
      const reminded = onAnswer(
        kept(unanswered),
        { answer: status(Processing), phase: 'earlier' },
        choiceFor(EarlierMoveChoice.Retry),
      );
      expect(reminded.step).toEqual({ kind: 'tell', message: { kind: 'pending' } });

      const retried = onSwipe(reminded.state, ctx({ amountSats: 5000 }));
      expect(retried.step.kind).toBe('send');
      expect(
        onAnswer(retried.state, { answer: status(Completed), phase: 'settle' }, ctx()),
      ).toEqual({
        state: kept(null),
        step: { kind: 'tell', message: { kind: 'arrived' } },
      });
    });
  });
});
