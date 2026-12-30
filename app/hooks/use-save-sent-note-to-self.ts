import { createSelfCustodialTransactionNoteToSelfStore } from '@app/self-custodial/adapters/transaction-note-to-self';
import { AccountType } from '@app/types/wallet';
import { reportError } from '@app/utils/error-logging';
import { sanitizeTransactionNoteToSelf } from '@app/utils/transaction-note-to-self';
import { useCallback } from 'react';
import { useAccountRegistry } from './use-account-registry';

/**
 * Keeps the note to self typed in the send flow against the payment it went out as. Only a
 * self-custodial account has somewhere to keep it yet; a custodial one waits for the backend
 * (blinkbitcoin/blink#263). Never awaited by the send: a note that fails to save is lost,
 * and the payment is not touched.
 */
export const useSaveSentNoteToSelf = () => {
  const { activeAccount } = useAccountRegistry();
  const accountId =
    activeAccount?.type === AccountType.SelfCustodial ? activeAccount.id : undefined;

  return useCallback(
    (paymentId: string | undefined, noteToSelf: string | undefined) => {
      if (!accountId || !paymentId || !noteToSelf) return;
      const cleaned = sanitizeTransactionNoteToSelf(noteToSelf);
      if (!cleaned) return;
      createSelfCustodialTransactionNoteToSelfStore(accountId)
        .save(paymentId, cleaned)
        .then((isSaved) => {
          if (!isSaved) reportError('send:save-note-to-self', new Error('Not stored'));
        })
        .catch((err) => reportError('send:save-note-to-self', err));
    },
    [accountId],
  );
};
