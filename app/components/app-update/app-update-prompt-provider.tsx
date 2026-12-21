import { loadJson, saveJson } from '@app/utils/storage';
import type React from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import {
  graceDismissalsSpent,
  isOptionalDismissedFor,
  type OptionalUpdateDismissal,
  remainingGraceDismissals,
  UpdatePrompt,
  withGraceDismissal,
} from './app-update.logic';
import { useAppUpdateStatus } from './use-app-update-status';

const GRACE_STORAGE_KEY = 'mandatoryUpdateGrace';
const OPTIONAL_STORAGE_KEY = 'optionalUpdateDismissal';

/** How far a payment's time may sit before the session's start and still be one this
 *  session saw land: the server's clock and the phone's rarely agree to the second. */
const PAYMENT_CLOCK_SKEW_SECONDS = 5 * 60;

/** How long the other prompts wait for the update's app-start answer. The version query
 *  has no timeout of its own, so a stalled one must not hold them for the whole session;
 *  an answer that lands later still raises the update, after whatever is up by then. */
export const APP_UPDATE_DECISION_WAIT_MS = 5_000;

const nowInSeconds = () => Math.floor(Date.now() / 1000);

export type LatestTransaction = { id: string; createdAt: number };

/**
 * What this session did with the prompts, kept in memory on purpose: a cold launch is a
 * new session. The optional prompt is owed at app start until it is first dismissed for
 * the current release, and again after each payment, a send or a receive, the home sees
 * land; the mandatory one is owed at every app start and counts a single dismissal per
 * session.
 */
const freshSession = () => ({
  startedAt: nowInSeconds(),
  /** Undefined until the app start has been decided against the stored dismissal. */
  isOptionalOwed: undefined as boolean | undefined,
  /** Whether the optional prompt is owed by the app start, which the other prompts wait
   *  for, rather than by a payment, which waits for whatever is up. */
  isOptionalOwedAtStart: false,
  isMandatoryDismissed: false,
  /** The newest transaction the home has shown, by account, so a new one, and not the
   *  first read or a switch of account, is what owes the optional prompt again. */
  lastTransaction: {
    accountId: undefined as string | undefined,
    id: undefined as string | undefined,
  },
});

const session = freshSession();

/** For tests: a fresh session, the one a cold launch starts with. */
export const resetAppUpdateSession = () => {
  Object.assign(session, freshSession());
};

type AppUpdatePromptContextValue = {
  prompt: UpdatePrompt;
  /** The popup is owed this session, whatever screen is in front. */
  isOwed: boolean;
  /** A mandatory update whose dismissals were all spent before this app start: the
   *  Update required screen stands in for the home, and the popup no longer shows. */
  isUpdateRequired: boolean;
  /** The update goes before every other prompt and before the two-factor blocking
   *  screen: they wait while its app-start answer is pending, and while the prompt that
   *  answer owes is unanswered. Once the session's dismissal is taken, they get their
   *  turn; a mandatory update with no dismissals left holds them for good. */
  isHolding: boolean;
  /** Only the app-start answer pending, which a cold start shows nothing for. */
  isPending: boolean;
  /** The mandatory update's dismissals left, the one the user is looking at included. */
  remainingDismissals: number;
  /** The X, the backdrop, the Android back and Later. */
  dismiss: () => void;
  /** Update now: answers the optional prompt, never the mandatory one. */
  openUpdate: () => void;
  /** The store, and nothing else: for a surface that is not the prompt. */
  openStore: () => void;
  /** The newest transaction the home shows, which owes the optional prompt again when a
   *  payment lands. */
  notePayment: (accountId: string, transaction: LatestTransaction) => void;
};

const noop = () => {};

const AppUpdatePromptContext = createContext<AppUpdatePromptContextValue>({
  prompt: UpdatePrompt.None,
  isOwed: false,
  isUpdateRequired: false,
  isHolding: false,
  isPending: false,
  remainingDismissals: 0,
  dismiss: noop,
  openUpdate: noop,
  openStore: noop,
  notePayment: noop,
});

export const useAppUpdate = () => useContext(AppUpdatePromptContext);

export const AppUpdatePromptProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { prompt, isAnswered, minSupported, currentSupported, openStore } = useAppUpdateStatus();

  /** Null while the stored dismissal is read at app start. */
  const [isOptionalOwed, setIsOptionalOwed] = useState<boolean | null>(
    session.isOptionalOwed ?? null,
  );
  const [isOptionalOwedAtStart, setIsOptionalOwedAtStart] = useState(session.isOptionalOwedAtStart);
  const [isMandatoryDismissed, setIsMandatoryDismissed] = useState(session.isMandatoryDismissed);
  /** Null while the stored dismissals are read: the modal waits, so it never shows an
   *  X it is about to lose. */
  const [graceSpent, setGraceSpent] = useState<number | null>(null);
  const [hasWaitedOut, setHasWaitedOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setHasWaitedOut(true), APP_UPDATE_DECISION_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  const setOptionalOwed = useCallback((isOwed: boolean, isAtStart: boolean) => {
    session.isOptionalOwed = isOwed;
    session.isOptionalOwedAtStart = isOwed && isAtStart;
    setIsOptionalOwed(isOwed);
    setIsOptionalOwedAtStart(isOwed && isAtStart);
  }, []);

  useEffect(() => {
    if (prompt !== UpdatePrompt.Optional || session.isOptionalOwed !== undefined) return;
    let isCurrent = true;
    loadJson(OPTIONAL_STORAGE_KEY).then((stored) => {
      if (!isCurrent || session.isOptionalOwed !== undefined) return;
      setOptionalOwed(!isOptionalDismissedFor(stored, currentSupported), true);
    });
    return () => {
      isCurrent = false;
    };
  }, [prompt, currentSupported, setOptionalOwed]);

  useEffect(() => {
    if (prompt !== UpdatePrompt.Mandatory) return;
    let isCurrent = true;
    loadJson(GRACE_STORAGE_KEY).then((stored) => {
      if (isCurrent) setGraceSpent(graceDismissalsSpent(stored, minSupported));
    });
    return () => {
      isCurrent = false;
    };
  }, [prompt, minSupported]);

  /** A payment from before the session, which a self-custodial wallet can list only
   *  once its first sync is done, landed while the app was closed: owing the prompt for
   *  it would raise it at app start. */
  const notePayment = useCallback(
    (accountId: string, transaction: LatestTransaction) => {
      const last = session.lastTransaction;
      const isNewPayment =
        last.accountId === accountId &&
        last.id !== transaction.id &&
        transaction.createdAt >= session.startedAt - PAYMENT_CLOCK_SKEW_SECONDS;
      session.lastTransaction = { accountId, id: transaction.id };
      if (isNewPayment) setOptionalOwed(true, false);
    },
    [setOptionalOwed],
  );

  const remainingDismissals = graceSpent === null ? 0 : remainingGraceDismissals(graceSpent);

  /** A dismissal, the last one included, takes the rest of the session: the screen that
   *  cannot be closed is the next app start's. */
  const isMandatoryOwed =
    prompt === UpdatePrompt.Mandatory && graceSpent !== null && !isMandatoryDismissed;
  const isUpdateRequired = isMandatoryOwed && remainingDismissals === 0;
  const isOptionalPromptOwed = prompt === UpdatePrompt.Optional && isOptionalOwed === true;
  const isOwed = (isMandatoryOwed && !isUpdateRequired) || isOptionalPromptOwed;

  const isDecisionPending =
    !isAnswered ||
    (prompt === UpdatePrompt.Optional && isOptionalOwed === null) ||
    (prompt === UpdatePrompt.Mandatory && graceSpent === null);
  const isPending = isDecisionPending && !hasWaitedOut;
  const isHolding = isPending || isMandatoryOwed || (isOptionalPromptOwed && isOptionalOwedAtStart);

  /** Answers the optional prompt for this release: no more app-start prompts for it,
   *  only payments bring it back. */
  const answerOptional = useCallback(() => {
    setOptionalOwed(false, false);
    const dismissal: OptionalUpdateDismissal = { currentSupported };
    saveJson(OPTIONAL_STORAGE_KEY, dismissal).catch((err) => {
      // biome-ignore lint/suspicious/noConsole: deliberate diagnostic when the optional update dismissal fails to save
      console.log({ err }, 'error saving the optional update dismissal');
    });
  }, [currentSupported, setOptionalOwed]);

  const dismiss = useCallback(() => {
    if (prompt === UpdatePrompt.Optional) {
      answerOptional();
      return;
    }
    if (prompt !== UpdatePrompt.Mandatory || graceSpent === null) return;
    if (remainingGraceDismissals(graceSpent) === 0) return;
    /** The count on screen stays as it was: the modal fades out with its X and its
     *  countdown, and the next app start reads the one saved here. A second tap while it
     *  fades counts from the same number, so it saves the same dismissal again. */
    const grace = withGraceDismissal(graceSpent, minSupported);
    session.isMandatoryDismissed = true;
    setIsMandatoryDismissed(true);
    saveJson(GRACE_STORAGE_KEY, grace).catch((err) => {
      // biome-ignore lint/suspicious/noConsole: deliberate diagnostic when the mandatory update grace fails to save
      console.log({ err }, 'error saving the mandatory update grace');
    });
  }, [prompt, graceSpent, minSupported, answerOptional]);

  /** Leaving for the store answers the optional prompt. The mandatory one stays: coming
   *  back without the update finds it still up. */
  const openUpdate = useCallback(() => {
    if (prompt === UpdatePrompt.Optional) answerOptional();
    openStore();
  }, [prompt, answerOptional, openStore]);

  const value = useMemo(
    () => ({
      prompt,
      isOwed,
      isUpdateRequired,
      isHolding,
      isPending,
      remainingDismissals,
      dismiss,
      openUpdate,
      openStore,
      notePayment,
    }),
    [
      prompt,
      isOwed,
      isUpdateRequired,
      isHolding,
      isPending,
      remainingDismissals,
      dismiss,
      openUpdate,
      openStore,
      notePayment,
    ],
  );

  return (
    <AppUpdatePromptContext.Provider value={value}>{children}</AppUpdatePromptContext.Provider>
  );
};
