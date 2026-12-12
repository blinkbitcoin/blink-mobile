import { useEffect } from 'react';

import { type LatestTransaction, useAppUpdate } from './app-update-prompt-provider';

type AppUpdatePromptInputs = {
  /** Something already on screen the prompt must not present over: the incoming payment
   *  splash, or a modal the user opened or that was up before the prompt was owed. Two
   *  native modals cannot present at once. */
  isBlocked: boolean;
  isFocused: boolean;
  accountId: string | undefined;
  /** The newest transaction on the home, a send or a receive, its time in seconds. */
  latestTransaction: LatestTransaction | undefined;
};

/** The home's side of the update prompt: it feeds the payments the home sees and shows
 *  the prompt the provider owes, while the home is in front. */
export const useAppUpdatePrompt = ({
  isBlocked,
  isFocused,
  accountId,
  latestTransaction,
}: AppUpdatePromptInputs) => {
  const {
    prompt,
    isOwed,
    isHolding,
    isDismissible,
    remainingDismissals,
    dismiss,
    openUpdate,
    notePayment,
  } = useAppUpdate();

  const latestTransactionId = latestTransaction?.id;
  const latestTransactionCreatedAt = latestTransaction?.createdAt;
  useEffect(() => {
    if (!accountId || !latestTransactionId || latestTransactionCreatedAt === undefined) return;
    notePayment(accountId, {
      id: latestTransactionId,
      createdAt: latestTransactionCreatedAt,
    });
  }, [accountId, latestTransactionId, latestTransactionCreatedAt, notePayment]);

  return {
    prompt,
    isVisible: isOwed && isFocused && !isBlocked,
    isHolding,
    isDismissible,
    remainingDismissals,
    dismiss,
    openUpdate,
  };
};
