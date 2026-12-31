import { CombinedGraphQLErrors, gql } from '@apollo/client';
import { HomeAuthedDocument, useCardCollateralWithdrawMutation } from '@app/graphql/generated';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { createInFlightGuard, InFlightStatus } from '@app/hooks/use-in-flight-guard';
import { useI18nContext } from '@app/i18n/i18n-react';
import { toBtcMoneyAmount } from '@app/types/amounts';
import { recordAppError, toError } from '@app/utils/error-reporting';
import { haptics } from '@app/utils/haptics';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Crypto from 'react-native-quick-crypto';

import { type CardMoveDeadline, type CardMoveOutcome, startCardMoveDeadline } from './card-move';
import {
  type CardWithdrawalAttempt,
  forgetCardWithdrawalAttempt,
  loadCardWithdrawalAttempt,
  saveCardWithdrawalAttempt,
  UnreadableCardMoveError,
} from './card-transfer-attempt';
import {
  onAnswer,
  onKeptUnreadable,
  onMinted,
  onOutcomeShown,
  onSwipe,
  type WithdrawalAnswer,
  type WithdrawalContext,
  type WithdrawalMessage,
  WithdrawalRefusal,
  type WithdrawalState,
  type WithdrawalTransition,
} from './card-withdrawal-machine';
import {
  type CardMoveAcknowledgement,
  type CardMoveConfirmation,
  EarlierMoveChoice,
  useCardMoveConfirmation,
} from './use-card-move-confirmation';
import { useCardMoveOwner } from './use-card-move-owner';

export { CARD_WITHDRAWAL_RETRY_MS } from './card-withdrawal-machine';

gql`
  mutation cardCollateralWithdraw($input: CardCollateralWithdrawInput!) {
    cardCollateralWithdraw(input: $input) {
      id
      amountSats
      status
      requestedAt
    }
  }
`;

type CardWithdrawalRequest = { amountSats: number };

export type CardWithdrawal = {
  execute: (request: CardWithdrawalRequest) => Promise<void>;
  loading: boolean;
  errorMessage?: string;
  /** A withdrawal held for the member's go-ahead, with what they're shown. */
  confirmation?: CardMoveConfirmation;
  /** Sends the held withdrawal, as the member confirmed it. */
  confirm: () => Promise<void>;
  /** Sends again, in place of the held withdrawal, the earlier one blink-card never
   *  answered. */
  retryEarlier: () => Promise<void>;
  /** Drops the held withdrawal: nothing is sent, and what's kept stays. */
  dismiss: () => void;
  /** The member saw how the last withdrawal ended, on its confirmation. */
  outcomeShown: () => Promise<void>;
};

/** One withdrawal at a time on this phone, whichever screen it was swiped on: a
 *  confirmation left and opened again while one is out could otherwise read nothing
 *  kept and send a second one. The move's deadline bounds how long it holds the turn. */
const withdrawalGuard = createInFlightGuard();

const FINAL_REFUSALS: readonly string[] = Object.values(WithdrawalRefusal);

/** A final refusal blink-card answered with, by its code, or undefined. */
const refusalCodeOf = (err: unknown): string | undefined => {
  if (!CombinedGraphQLErrors.is(err)) return undefined;
  const codes = err.errors.map(({ extensions }) => extensions?.code);
  return FINAL_REFUSALS.find((refusal) => codes.includes(refusal));
};

const isSameState = (a: WithdrawalState, b: WithdrawalState) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The messages of a withdrawal support is checking, which support should hear about. */
const IN_REVIEW_MESSAGES: readonly WithdrawalMessage['kind'][] = ['inReview', 'earlierInReview'];

const reportIfInReview = (message: WithdrawalMessage) => {
  if (IN_REVIEW_MESSAGES.includes(message.kind)) {
    recordAppError(new Error('Card withdrawal in review'));
  }
};

/**
 * Moves sats from the Card Balance back to the member's Bitcoin wallet, sat for sat.
 *
 * Each move goes out under its own key, kept on the phone with its amount from before
 * it's sent until blink-card has finished it and the member saw how it ended, so leaving
 * the screen or restarting the app doesn't lose it. What each answer leaves to do is
 * `card-withdrawal-machine`'s: this hook reads and keeps its state, and carries out its
 * steps.
 */
export const useCardWithdrawal = ({
  onSuccess,
  isInFront = () => true,
}: {
  onSuccess: (outcome: CardMoveOutcome) => void;
  /** The confirmation is in view, in front with the app in the foreground. It may wait
   *  for the app lock to decide whether to cover it. */
  isInFront?: () => boolean | Promise<boolean>;
}): CardWithdrawal => {
  const { LL } = useI18nContext();
  const { formatMoneyAmount } = useDisplayCurrency();
  const readOwner = useCardMoveOwner();
  const [withdraw, { loading: isWithdrawing }] = useCardCollateralWithdrawMutation();
  /** A withdrawal swiped on another screen and still out shows here as one in progress. */
  const isTurnTaken = useSyncExternalStore(withdrawalGuard.subscribe, withdrawalGuard.isRunning);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const held = useCardMoveConfirmation<CardWithdrawalRequest>();
  /** The key of the move this confirmation ended, whose outcome it shows. */
  const shownKey = useRef<string | undefined>(undefined);
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  /** The confirmation is mounted and in view once any lock being decided let it be. */
  const isInView = async () => {
    const isInFrontOnceDecided = await isInFront();
    return isInFrontOnceDecided && isMounted.current;
  };

  const fail = (message: string) => {
    setErrorMessage(message);
    haptics.error();
  };

  /** The kept move as the machine reads it, and whether it couldn't be read. */
  const load = async (
    ownerId: string,
  ): Promise<{ state: WithdrawalState; isUnreadable: boolean }> => {
    try {
      return {
        state: { current: await loadCardWithdrawalAttempt(ownerId) },
        isUnreadable: false,
      };
    } catch (err) {
      if (!(err instanceof UnreadableCardMoveError)) throw err;
      return { state: { current: null }, isUnreadable: true };
    }
  };

  /** Keeps what a transition left. A move about to go out is kept first, and a write that
   *  fails throws, so it doesn't go out unkept. Any other write that fails is reported:
   *  the next move then reads what was kept before. */
  const keep = async (
    ownerId: string,
    before: WithdrawalState,
    { state, step }: WithdrawalTransition,
  ) => {
    if (isSameState(before, state)) return;
    const write = () =>
      state.current
        ? saveCardWithdrawalAttempt(ownerId, state.current)
        : forgetCardWithdrawalAttempt(ownerId);
    if (step.kind === 'send') {
      await write();
      return;
    }
    try {
      await write();
    } catch (err) {
      recordAppError(toError(err));
    }
  };

  /** Asks for a move exactly as it kept it. A final refusal reads as its code; anything
   *  else without an answer is no answer, and the move stays kept. */
  const ask = async (
    { idempotencyKey, amountSats }: CardWithdrawalAttempt,
    deadline: CardMoveDeadline,
  ): Promise<WithdrawalAnswer> => {
    try {
      const { data, error } = await withdraw({
        variables: { input: { amountSats, idempotencyKey } },
        refetchQueries: [HomeAuthedDocument],
        context: deadline.context,
      });
      if (error) throw error;
      const status = data?.cardCollateralWithdraw.status;
      return status ? { kind: 'status', status } : { kind: 'empty' };
    } catch (err) {
      const code = refusalCodeOf(err);
      if (code) return { kind: 'refusal', code, message: '' };
      recordAppError(toError(err));
      const isGivenUpAfterSent = deadline.hasPassed();
      const failure = isGivenUpAfterSent ? undefined : toError(err).message;
      return { kind: 'noAnswer', isGivenUpAfterSent, failure };
    }
  };

  const formatSats = (amountSats: number) =>
    formatMoneyAmount({ moneyAmount: toBtcMoneyAmount(amountSats) });

  const messageOf = (message: WithdrawalMessage): string => {
    switch (message.kind) {
      case 'arrived':
        return LL.CardFlow.CardBalanceTransfer.earlierTransferArrived();
      case 'pending':
        return LL.CardFlow.CardBalanceTransfer.earlierTransferPending();
      case 'inReview':
        return LL.CardFlow.CardBalanceTransfer.inReview();
      case 'earlierInReview':
        return LL.CardFlow.CardBalanceTransfer.earlierTransferInReview({
          amount: formatSats(message.amountSats),
        });
      case 'reversed':
        return LL.CardFlow.CardBalanceTransfer.transferReversed();
      case 'earlierReversed':
        return LL.CardFlow.CardBalanceTransfer.earlierTransferReversed({
          amount: formatSats(message.amountSats),
        });
      case 'earlierRefusal': {
        const amount = formatSats(message.amountSats);
        if (message.code === WithdrawalRefusal.InsufficientBalance) {
          return LL.CardFlow.CardBalanceTransfer.earlierTransferShort({ amount });
        }
        if (message.code === WithdrawalRefusal.Disabled) {
          return LL.CardFlow.CardBalanceTransfer.unavailable();
        }
        return LL.CardFlow.CardBalanceTransfer.earlierTransferRefused({ amount });
      }
      case 'refusal':
        if (message.code === WithdrawalRefusal.InsufficientBalance) {
          return LL.CardFlow.CardBalanceTransfer.insufficient();
        }
        if (message.code === WithdrawalRefusal.Disabled) {
          return LL.CardFlow.CardBalanceTransfer.unavailable();
        }
        return LL.CardFlow.CardBalanceTransfer.refused();
      case 'failure':
        return message.text;
      case 'error':
        return LL.common.error();
    }
  };

  /** The next transition after a step that mints or sends, or undefined when the move
   *  ends on it. */
  const carryOut = async (
    { state, step }: WithdrawalTransition,
    ctx: WithdrawalContext,
    deadline: CardMoveDeadline,
  ): Promise<WithdrawalTransition | undefined> => {
    switch (step.kind) {
      case 'sendNew':
        /** Minted at the swipe, not while rendering: a throw from the native call is
         *  caught and shown, where during render it would unmount the app. */
        return onMinted({
          idempotencyKey: Crypto.randomUUID(),
          amountSats: ctx.amountSats,
          sentAtMs: Date.now(),
        });
      case 'send': {
        const answer = await ask(step.attempt, deadline);
        return onAnswer(state, { answer, phase: step.phase }, { ...ctx, nowMs: Date.now() });
      }
      case 'ask':
        held.hold({ amountSats: ctx.amountSats }, step.acknowledgement, {
          earlierAmountSats: step.earlierAmountSats,
        });
        haptics.error();
        return undefined;
      case 'succeed':
        shownKey.current = state.current?.idempotencyKey;
        haptics.success();
        onSuccess(step.outcome);
        return undefined;
      case 'tell':
        reportIfInReview(step.message);
        fail(messageOf(step.message));
        return undefined;
    }
  };

  /** Carries out the machine's steps until the move ends, keeping each state it leaves. */
  const move = async (ownerId: string, ctx: WithdrawalContext, deadline: CardMoveDeadline) => {
    const loaded = await load(ownerId);
    let before = loaded.state;
    let transition: WithdrawalTransition | undefined = loaded.isUnreadable
      ? onKeptUnreadable(ctx)
      : onSwipe(before, ctx);
    while (transition) {
      /** A message for a confirmation out of view, left, covered or with the app in the
       *  background, reaches nobody: what it would keep as told stays as it was, and the
       *  next swipe tells it again. Support still hears of a withdrawal in review. A
       *  question keeps nothing. */
      const { step } = transition;
      const isTell = step.kind === 'tell';
      const isToNobody = isTell && !(await isInView());
      if (isToNobody) {
        reportIfInReview(step.message);
        return;
      }
      await keep(ownerId, before, transition);
      before = transition.state;
      transition = await carryOut(transition, ctx, deadline);
    }
  };

  const run = async (
    { amountSats }: CardWithdrawalRequest,
    acknowledgement?: CardMoveAcknowledgement,
  ) => {
    setErrorMessage(undefined);
    const result = await withdrawalGuard.attempt(async () => {
      const deadline = startCardMoveDeadline();
      try {
        const ownerId = await readOwner(deadline.context);
        if (!ownerId) {
          fail(LL.common.error());
          return;
        }
        await move(ownerId, { amountSats, acknowledgement, nowMs: Date.now() }, deadline);
      } catch (err) {
        recordAppError(toError(err));
        fail(deadline.hasPassed() ? LL.common.error() : toError(err).message);
      } finally {
        deadline.clear();
      }
    });
    if (result.status === InFlightStatus.AlreadyRunning) {
      fail(LL.CardFlow.CardBalanceTransfer.earlierTransferPending());
    }
  };

  const execute = (request: CardWithdrawalRequest) => run(request);

  const confirm = async () => {
    const heldMove = held.release();
    if (heldMove) await run(heldMove.request, heldMove.acknowledgement);
  };

  const retryEarlier = async () => {
    const heldMove = held.release();
    if (heldMove?.acknowledgement.kind !== 'earlierWithdrawal') return;
    const retry = { ...heldMove.acknowledgement, choice: EarlierMoveChoice.Retry };
    await run(heldMove.request, retry);
  };

  /** Keeps that the member saw the outcome. A read or write that fails is reported: the
   *  next swipe then shows it again, and nothing moves on it. */
  const outcomeShown = async () => {
    try {
      const ownerId = await readOwner();
      if (!ownerId) return;
      const key = shownKey.current;
      if (!key) return;
      const { state, isUnreadable } = await load(ownerId);
      if (isUnreadable) return;
      const shown = onOutcomeShown(state, key);
      if (isSameState(state, shown)) return;
      if (shown.current) await saveCardWithdrawalAttempt(ownerId, shown.current);
      else await forgetCardWithdrawalAttempt(ownerId);
    } catch (err) {
      recordAppError(toError(err));
    }
  };

  const loading = isWithdrawing || isTurnTaken;
  return {
    execute,
    loading,
    errorMessage,
    confirmation: held.confirmation,
    confirm,
    retryEarlier,
    dismiss: held.drop,
    outcomeShown,
  };
};
