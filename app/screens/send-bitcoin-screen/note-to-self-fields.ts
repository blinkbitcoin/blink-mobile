import { PaymentType } from '@blinkbitcoin/blink-client';

import type { PaymentDetailType } from './payment-details/index.types';

type SendNoteFieldsParams = {
  paymentType: PaymentDetailType;
  canSetMemo: boolean;
  memo?: string;
  isSelfCustodial: boolean;
};

export type SendNoteFields = {
  /** The note that travels with the payment. A self-custodial on-chain send has none. */
  showsMemo: boolean;
  /** An on-chain memo reaches no one but the sender, so it reads as a note to self. Kept
   *  on custodial until the backend saves a note to self (blinkbitcoin/blink#263). */
  memoIsNoteToSelf: boolean;
  /** The invoice's own memo: read-only, without the edit icon. */
  isInvoiceMemo: boolean;
  /** The private note kept against the payment once it is sent. */
  asksNoteToSelf: boolean;
};

/** The note fields the amount step shows, by where the payment goes (blink-wip#2774). */
export const sendNoteFieldsOf = ({
  paymentType,
  canSetMemo,
  memo,
  isSelfCustodial,
}: SendNoteFieldsParams): SendNoteFields => {
  const isOnchain = paymentType === PaymentType.Onchain;
  const isInvoiceMemo = paymentType === PaymentType.Lightning && !canSetMemo && Boolean(memo);
  return {
    showsMemo: !(isOnchain && isSelfCustodial),
    memoIsNoteToSelf: isOnchain,
    isInvoiceMemo,
    asksNoteToSelf: isSelfCustodial && (isOnchain || isInvoiceMemo),
  };
};
