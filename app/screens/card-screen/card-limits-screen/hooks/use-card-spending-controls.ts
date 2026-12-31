import { type ApolloCache, type ApolloClient, type DefaultContext, gql } from '@apollo/client';
import {
  type CardSpendingControlsFragment,
  CardSpendingControlsFragmentDoc,
  type SpendingCategory,
  type SpendingPeriod,
  useCardSpendingControlsQuery,
  useCardSpendingLimitRemoveMutation,
  useCardSpendingLimitSetMutation,
  useCardSpendingToggleSetMutation,
  WalletCurrency,
} from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { isNetworkFailure } from '@app/graphql/transport-error';
import { getErrorMessages } from '@app/graphql/utils';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useI18nContext } from '@app/i18n/i18n-react';
import { parseDollarsToCents, toMajorUnit } from '@app/utils/helper';
import { toastShow } from '@app/utils/toast';
import { withTimeout } from '@app/utils/with-timeout';
import { useCallback, useEffect, useRef, useState } from 'react';

import { createCurrencyFormatters } from '../../utils';

gql`
  fragment CardSpendingControls on Card {
    id
    spendingControls {
      windows {
        category
        period
        spentCents
        limitCents
        maximumCents
      }
      toggles {
        category
        enabled
      }
    }
  }

  query cardSpendingControls {
    me {
      id
      defaultAccount {
        id
        ... on ConsumerAccount {
          cards {
            ...CardSpendingControls
          }
        }
      }
    }
  }

  mutation cardSpendingLimitSet($input: CardSpendingLimitSetInput!) {
    cardSpendingLimitSet(input: $input) {
      limit {
        category
        period
        limitCents
      }
    }
  }

  mutation cardSpendingLimitRemove($input: CardSpendingLimitRemoveInput!) {
    cardSpendingLimitRemove(input: $input) {
      removedLimit {
        category
        period
      }
    }
  }

  mutation cardSpendingToggleSet($input: CardSpendingToggleSetInput!) {
    cardSpendingToggleSet(input: $input) {
      toggle {
        category
        enabled
      }
    }
  }
`;

type CardControls = CardSpendingControlsFragment;
type CardWindow = CardControls['spendingControls']['windows'][number];
type CardToggle = CardControls['spendingControls']['toggles'][number];

/** What a limit applies to: every card payment, ATM withdrawals included, or ATM
 *  withdrawals alone. */
export type LimitCategory = typeof SpendingCategory.Spending | typeof SpendingCategory.Atm;

/** What a toggle turns on or off. */
export type ToggleCategory =
  | typeof SpendingCategory.Online
  | typeof SpendingCategory.Atm
  | typeof SpendingCategory.Contactless;

export type LimitSlot = { category: LimitCategory; period: SpendingPeriod };

/** A window as the server names it. */
type WindowSlot = Pick<CardWindow, 'category' | 'period'>;

/** One rolling window of the card, as the screen shows it. */
export type LimitWindow = Pick<CardWindow, 'spentCents' | 'limitCents' | 'maximumCents'>;

const isSameSlot = (window: CardWindow, slot: WindowSlot) =>
  window.category === slot.category && window.period === slot.period;

const findWindow = (card: CardControls | undefined, slot: WindowSlot) =>
  card?.spendingControls.windows.find((window) => isSameSlot(window, slot));

const withLimit =
  (slot: WindowSlot, limitCents: number | null) =>
  (card: CardControls): CardControls => ({
    ...card,
    spendingControls: {
      ...card.spendingControls,
      windows: card.spendingControls.windows.map((window) =>
        isSameSlot(window, slot) ? { ...window, limitCents } : window,
      ),
    },
  });

const withToggle =
  (toggle: CardToggle) =>
  (card: CardControls): CardControls => ({
    ...card,
    spendingControls: {
      ...card.spendingControls,
      toggles: [
        ...card.spendingControls.toggles.filter(({ category }) => category !== toggle.category),
        toggle,
      ],
    },
  });

/** The mutations answer with the saved control alone, not the card, so each answer
 *  is written into the cached card and the screen reads it back from there. */
const updateCachedCard = (
  cache: ApolloCache,
  cardId: string,
  update: (card: CardControls) => CardControls,
) =>
  cache.updateFragment<CardControls>(
    {
      id: cache.identify({ __typename: 'Card', id: cardId }),
      fragment: CardSpendingControlsFragmentDoc,
    },
    (card) => (card ? update(card) : card),
  );

/** A read of the controls has no deadline of its own, so one stalled on a broken
 *  connection would hold the screen on its loader for good. The bound leaves room for the
 *  transport's own retries of a query that fails on the network, and applies to the
 *  screen's first read as well as to the ones the hook asks for. */
const CONTROLS_READ_TIMEOUT_MS = 20_000;

/** A save has no deadline of its own either, and while one is out every control is
 *  locked. One past this bound may still land, so it counts as lost: the controls are
 *  read again to learn what the server holds. */
const CONTROLS_SAVE_TIMEOUT_MS = 20_000;

const SAVE_TIMED_OUT = 'saveTimedOut' as const;

/** The save's answer, or `SAVE_TIMED_OUT` once `ms` pass without one. */
const answerWithin = <T>(save: Promise<T>, ms: number): Promise<T | typeof SAVE_TIMED_OUT> =>
  new Promise((resolve, reject) => {
    const deadline = setTimeout(() => resolve(SAVE_TIMED_OUT), ms);
    save.then(
      (answer) => {
        clearTimeout(deadline);
        resolve(answer);
      },
      (err) => {
        clearTimeout(deadline);
        reject(err);
      },
    );
  });

/** Where a read of the controls the hook asked for itself stands: after a save that got
 *  no answer, or from the retry. "settled" means no such read is out or failed. */
type ControlsRead = 'settled' | 'reading' | 'failed';

type PendingToggles = Partial<Record<ToggleCategory, boolean>>;

/** What a save's request carries, for its answer to be told apart from a newer save's. */
type SaveContext = { save: number };

/** The latest save of each card's controls, kept across screens: a save past its
 *  deadline on a screen left since can still land after one made on the screen opened
 *  again, and only the latest save's answer is written into the cache. */
const latestSaveByCard = new Map<string, number>();

export const useCardSpendingControls = (cardId: string) => {
  const isAuthed = useIsAuthed();
  const { LL } = useI18nContext();
  const { getCurrencySymbol } = useDisplayCurrency();
  const [updatingLimit, setUpdatingLimit] = useState<LimitSlot | null>(null);
  const [pendingToggles, setPendingToggles] = useState<PendingToggles>({});
  const [controlsRead, setControlsRead] = useState<ControlsRead>('settled');
  const [hasFirstReadTimedOut, setHasFirstReadTimedOut] = useState(false);
  /** Set the moment a save starts, so a second tap in the same frame starts nothing: one
   *  save at a time, since a lost one hides every control until they are read again. */
  const isSavingRef = useRef(false);
  /** Mirrors `controlsRead` the moment it changes, so a save tapped in the same frame as
   *  the failure that held the controls back is refused too, before any render. */
  const controlsReadRef = useRef<ControlsRead>('settled');
  const latestReadRef = useRef(0);
  const isOvertakenSave = useCallback(
    (context: DefaultContext | undefined) => {
      const save = context?.save;
      return save !== undefined && save !== latestSaveByCard.get(cardId);
    },
    [cardId],
  );
  /** A read owed while a save is out waits for it to settle: answered before the server
   *  takes that save, it could write over the save's answer. */
  const isReadOwedRef = useRef(false);
  const markControlsRead = useCallback((state: ControlsRead) => {
    controlsReadRef.current = state;
    setControlsRead(state);
  }, []);

  /** notifyOnNetworkStatusChange reopens `loading` for a retry, so the screen shows it
   *  running instead of leaving the failure on screen until the answer. A retry goes out
   *  on its own rather than joining a read past its deadline that is still out, which
   *  Apollo would otherwise wait on again; the read it replaces is dropped. */
  const { data, loading, observable } = useCardSpendingControlsQuery({
    skip: !isAuthed,
    fetchPolicy: 'network-only',
    nextFetchPolicy: 'cache-first',
    notifyOnNetworkStatusChange: true,
    context: { queryDeduplication: false },
  });
  const [cardSpendingLimitSet] = useCardSpendingLimitSetMutation({
    update: (cache, { data: result }, options) => {
      const limit = result?.cardSpendingLimitSet.limit;
      const isWritten = limit && !isOvertakenSave(options?.context);
      if (isWritten) updateCachedCard(cache, cardId, withLimit(limit, limit.limitCents));
    },
  });
  const [cardSpendingLimitRemove] = useCardSpendingLimitRemoveMutation({
    update: (cache, { data: result }, options) => {
      const removedLimit = result?.cardSpendingLimitRemove.removedLimit;
      const isWritten = removedLimit && !isOvertakenSave(options?.context);
      if (isWritten) updateCachedCard(cache, cardId, withLimit(removedLimit, null));
    },
  });
  const [cardSpendingToggleSet] = useCardSpendingToggleSetMutation({
    update: (cache, { data: result }, options) => {
      const toggle = result?.cardSpendingToggleSet.toggle;
      const isWritten = toggle && !isOvertakenSave(options?.context);
      if (isWritten) updateCachedCard(cache, cardId, withToggle(toggle));
    },
  });

  const card = data?.me?.defaultAccount?.cards?.find(({ id }) => id === cardId);
  /** The windows and toggles below only mean something once an answer holds the card. A
   *  failed request, or one that answered without the card, is a failure the screen
   *  offers to retry, never a card with no limits. While a read the hook asked for is
   *  out or failed, the card it holds may no longer be what the server has, so the
   *  controls are held back the same way. */
  const hasCard = card !== undefined;
  const isControlsReadSettled = controlsRead === 'settled';
  const isControlsReadOut = controlsRead === 'reading';
  const hasControlsReadFailed = controlsRead === 'failed';
  const hasControls = hasCard && isControlsReadSettled;
  const isAwaitingFirstAnswer = loading && !hasCard;
  const isInitialReadLoading = isAwaitingFirstAnswer && !hasFirstReadTimedOut;
  const isControlsLoading = isInitialReadLoading || isControlsReadOut;
  /** Without a session nothing was asked, so there is nothing to have failed. A read that
   *  is out is loading, not failed, even before Apollo reports it loading. A first read
   *  past its deadline has failed: the retry asks again, and a late answer still shows. */
  const hasInitialReadEnded = !loading || hasFirstReadTimedOut;
  const hasInitialReadFailed = isAuthed && !hasCard && hasInitialReadEnded;
  const hasReadFailed = hasInitialReadFailed || hasControlsReadFailed;
  const hasControlsFailed = hasReadFailed && !isControlsLoading;

  useEffect(() => {
    if (!isAwaitingFirstAnswer) return undefined;
    const deadline = setTimeout(() => setHasFirstReadTimedOut(true), CONTROLS_READ_TIMEOUT_MS);
    return () => clearTimeout(deadline);
  }, [isAwaitingFirstAnswer]);

  const windowOf = useCallback(
    (slot: LimitSlot): LimitWindow | undefined => findWindow(card, slot),
    [card],
  );

  /** A card answered without a toggle was never restricted, and the backend lets those
   *  payments through. While a change is saving the switch holds the requested value,
   *  and a failed save drops it so the switch goes back to the saved one. */
  const isToggleEnabled = useCallback(
    (category: ToggleCategory) => {
      const savedToggle = card?.spendingControls.toggles.find(
        (toggle) => toggle.category === category,
      );
      return pendingToggles[category] ?? savedToggle?.enabled ?? true;
    },
    [card, pendingToggles],
  );

  const hasPendingToggle = Object.keys(pendingToggles).length > 0;
  const isSaving = updatingLimit !== null || hasPendingToggle;

  /** The controls come back only once the server has answered this read, and only the
   *  latest read settles them, so one that was superseded cannot show what an older answer
   *  held. A read that fails stays failed, with the retry, rather than falling back to
   *  values the server may no longer hold; the client's error link has already recorded a
   *  transport failure. */
  const readControlsAgain = useCallback(async () => {
    latestReadRef.current += 1;
    const read = latestReadRef.current;
    markControlsRead('reading');
    try {
      /** Through reobserve, not refetch: Apollo Client 4 runs a refetch beside the read
       *  still out and writes whichever answer lands last, while reobserve drops that read,
       *  so its late answer cannot write over this one. */
      await withTimeout(
        observable.reobserve({ fetchPolicy: 'network-only' }),
        CONTROLS_READ_TIMEOUT_MS,
        'Card spending controls read',
      );
      if (read === latestReadRef.current) markControlsRead('settled');
    } catch {
      if (read === latestReadRef.current) markControlsRead('failed');
    }
  }, [observable, markControlsRead]);

  /** No save starts while the controls are held back or another save is out. */
  const isSaveRefused = () => controlsReadRef.current !== 'settled' || isSavingRef.current;

  const owesRead = () => {
    isReadOwedRef.current = true;
  };
  const readOnceSaved = useCallback(() => {
    if (isSavingRef.current) {
      owesRead();
      return;
    }
    readControlsAgain();
  }, [readControlsAgain]);
  const endSave = useCallback(() => {
    isSavingRef.current = false;
    if (!isReadOwedRef.current) return;
    isReadOwedRef.current = false;
    readControlsAgain();
  }, [readControlsAgain]);

  /** A refusal from the server leaves the controls as they were. A save lost on the
   *  network, answered with nothing or past its deadline may still have landed, so the
   *  controls are held back until the server says what it holds, and the save settles
   *  only after that read: no stale value shows as current, and no later save can start
   *  before it. */
  const applyUpdate = useCallback(
    async <T>(
      mutate: (context: SaveContext) => Promise<ApolloClient.MutateResult<T>>,
      failureMessage: string,
    ): Promise<boolean> => {
      const context = { save: (latestSaveByCard.get(cardId) ?? 0) + 1 };
      latestSaveByCard.set(cardId, context.save);
      const saving = mutate(context);
      try {
        const answer = await answerWithin(saving, CONTROLS_SAVE_TIMEOUT_MS);
        const isTimedOut = answer === SAVE_TIMED_OUT;
        if (isTimedOut) {
          toastShow({ message: failureMessage, LL });
          /** Settling after a newer save, it wrote nothing, and its answer may be lost:
           *  the controls are read again, since the server may have taken it last. */
          const readIfOvertaken = () => {
            if (isOvertakenSave(context)) readOnceSaved();
          };
          saving.then(readIfOvertaken, readIfOvertaken);
        } else {
          const { data: result, error } = answer;
          if (error) {
            toastShow({ message: getErrorMessages(error), LL });
            return false;
          }
          if (result) return true;
          toastShow({ message: failureMessage, LL });
        }
      } catch (err) {
        toastShow({ message: err instanceof Error ? err.message : failureMessage, LL });
        /** The client's error policy throws a refusal rather than returning it: only a
         *  request lost on the network leaves the outcome unknown. */
        if (!isNetworkFailure(err)) return false;
      }
      await readControlsAgain();
      return false;
    },
    [LL, cardId, readControlsAgain, isOvertakenSave, readOnceSaved],
  );

  const saveLimit = useCallback(
    async <T>(
      slot: LimitSlot,
      mutate: (context: SaveContext) => Promise<ApolloClient.MutateResult<T>>,
    ) => {
      isSavingRef.current = true;
      setUpdatingLimit(slot);
      const isSaved = await applyUpdate(mutate, LL.CardFlow.CardLimits.limitUpdateError());
      setUpdatingLimit(null);
      endSave();

      if (isSaved) {
        toastShow({
          message: LL.CardFlow.CardLimits.limitUpdateSuccess(),
          LL,
          type: 'success',
        });
      }
    },
    [applyUpdate, LL, endSave],
  );

  /** An emptied field lifts the limit, since a limit is optional and the backend only
   *  accepts amounts above zero and up to the window's maximum. */
  const updateLimit = useCallback(
    async (slot: LimitSlot, dollars: string) => {
      if (isSaveRefused()) return;
      const window = findWindow(card, slot);
      const currentLimitCents = window?.limitCents ?? null;
      const input = { cardId, ...slot };

      const isCleared = dollars.trim() === '';
      if (isCleared) {
        if (currentLimitCents === null) return;
        await saveLimit(slot, (context) =>
          cardSpendingLimitRemove({ variables: { input }, context }),
        );
        return;
      }

      const limitCents = parseDollarsToCents(dollars);
      if (limitCents === null) {
        toastShow({ message: LL.CardFlow.CardLimits.invalidLimitAmount(), LL });
        return;
      }
      if (limitCents === currentLimitCents) return;

      const isPositive = limitCents > 0;
      if (!isPositive) {
        toastShow({ message: LL.CardFlow.CardLimits.limitMustBePositive(), LL });
        return;
      }

      const maximumCents = window?.maximumCents ?? null;
      const isAboveMaximum = maximumCents !== null && limitCents > maximumCents;
      if (isAboveMaximum) {
        const { formatAmount } = createCurrencyFormatters(
          getCurrencySymbol({ currency: WalletCurrency.Usd }),
        );
        toastShow({
          message: LL.CardFlow.CardLimits.limitAboveMaximum({
            maximum: formatAmount(toMajorUnit(maximumCents).toString()),
          }),
          LL,
        });
        return;
      }

      await saveLimit(slot, (context) =>
        cardSpendingLimitSet({ variables: { input: { ...input, limitCents } }, context }),
      );
    },
    [card, cardId, saveLimit, cardSpendingLimitRemove, cardSpendingLimitSet, getCurrencySymbol, LL],
  );

  const setToggle = useCallback(
    async (category: ToggleCategory, enabled: boolean) => {
      if (isSaveRefused()) return;
      isSavingRef.current = true;
      setPendingToggles((pending) => ({ ...pending, [category]: enabled }));
      await applyUpdate(
        (context) =>
          cardSpendingToggleSet({
            variables: { input: { cardId, category, enabled } },
            context,
          }),
        LL.CardFlow.CardLimits.toggleUpdateError(),
      );
      setPendingToggles((pending) => {
        const stillPending = { ...pending };
        delete stillPending[category];
        return stillPending;
      });
      endSave();
    },
    [applyUpdate, cardSpendingToggleSet, cardId, LL, endSave],
  );

  return {
    windowOf,
    isToggleEnabled,
    isSaving,
    hasControls,
    isControlsLoading,
    hasControlsFailed,
    retryControls: readControlsAgain,
    updatingLimit,
    updateLimit,
    setToggle,
  };
};
