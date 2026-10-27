import { useTwoFactorEnforcement } from '@app/custodial/providers/two-factor-enforcement';
import {
  TwoFactorPrompt,
  TwoFactorSessionPrompt,
  TwoFactorTier,
} from '@app/types/two-factor-enforcement';
import { logTwoFactorPromptShown } from '@app/utils/analytics';
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useState } from 'react';

type TwoFactorSessionPromptOptions = {
  /** Another home modal is up or may still arrive: the session start waits for it,
   *  since two native modals cannot present at once. */
  isBlocked: boolean;
};

type TwoFactorSessionPromptState = {
  isModalOpen: boolean;
  /** The tier the open modal was raised for, so its dismissal is charged to that tier
   *  even if the balance moves while it is up. */
  promptTier: TwoFactorTier;
};

type ModalState = {
  isOpen: boolean;
  tier: TwoFactorTier;
};

const CLOSED: ModalState = { isOpen: false, tier: TwoFactorTier.None };

/**
 * Takes the session start from the home, and only while it is focused: a prompt must
 * never land on top of a payment or a scan. A start that owes nothing is taken at once,
 * so a balance that crosses a threshold later in the session waits for the next one. A
 * start that owes the countdown modal stays pending for as long as the modal is up,
 * and the modal stays up, hidden with the home, while the user is away in a flow it
 * opened: a fresher read in the meantime can still call for the full-screen prompt and
 * have the navigator stand it in for the home. The modal comes down once the start is
 * taken, by the dismissal the modal or the flow reports, or once the account complies.
 * A start the navigator stands the full-screen prompt in for is left to it; one whose
 * full-screen prompt yielded to the wind-down is taken here with no prompt, since the
 * wind-down's push is what the home shows for it. The yield and the push are judged
 * from the session's one wind-down read, so they cannot disagree.
 */
export const useTwoFactorSessionPrompt = ({
  isBlocked,
}: TwoFactorSessionPromptOptions): TwoFactorSessionPromptState => {
  const isFocused = useIsFocused();
  const {
    isSessionStartPending,
    isProtectionGateActive,
    requiredPrompt,
    unmetTier,
    consumeSessionStart,
  } = useTwoFactorEnforcement();
  const [modal, setModal] = useState<ModalState>(CLOSED);

  const isStartDue = isFocused && !isBlocked && isSessionStartPending;
  const isStartForHome = isStartDue && !isProtectionGateActive && !modal.isOpen;

  /** A start owing the countdown modal raises it while rendering; one owing nothing is
   *  taken in the effect, as the provider's state is not this hook's to set. */
  const isModalDue = isStartForHome && requiredPrompt === TwoFactorSessionPrompt.RequiredModal;
  if (isModalDue) setModal({ isOpen: true, tier: unmetTier });

  useEffect(() => {
    if (isStartForHome && requiredPrompt !== TwoFactorSessionPrompt.RequiredModal) {
      consumeSessionStart();
    }
  }, [isStartForHome, requiredPrompt, consumeSessionStart]);

  /** The modal is logged as shown when it is raised, not when it is visible: it is
   *  hidden and shown again with the home's focus while it stays up. Each raise sets a
   *  fresh state, so each is logged once. */
  useEffect(() => {
    if (modal.isOpen) {
      logTwoFactorPromptShown({ tier: modal.tier, prompt: TwoFactorPrompt.SessionModal });
    }
  }, [modal]);

  /** The modal was raised for the start as read at session start, and has nothing left
   *  to ask once that start is taken, or once a fresher read says the modal no longer
   *  applies: the start is then taken above, or by the navigator. */
  const isStartTaken = !isSessionStartPending;
  const isModalOutgrown = requiredPrompt !== TwoFactorSessionPrompt.RequiredModal;
  const isModalStale = modal.isOpen && (isStartTaken || isModalOutgrown);
  if (isModalStale) setModal(CLOSED);

  return { isModalOpen: modal.isOpen, promptTier: modal.tier };
};
