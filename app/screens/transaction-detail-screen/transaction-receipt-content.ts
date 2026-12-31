import type { DeepPartialObject } from '@app/components/transaction-item/index.types';
import { type InitiationVia, type SettlementVia, TxStatus } from '@app/graphql/generated';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import type { PaymentDetailType } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import type { ReceiptProps } from '@app/screens/send-bitcoin-screen/receipt';
import { PaymentType } from '@app/types/transaction';
import { PaymentType as ReceiptPaymentType } from '@blinkbitcoin/blink-client';

/**
 * The message the other side sent with the payment, and only that: a payment without
 * one is empty, never the list's "Invoice" or "From <username>" stand-in.
 */
export const messageOf = (memo?: string | null): string => memo?.trim() ?? '';

/**
 * Product ruling: an on-chain payment shows no message, on the screen or on the shared
 * receipt, even when the custodial send flow sent one as its memo. The send flow will ask
 * for a note to self there instead (blink-wip#2774).
 */
export const showsMessage = (
  settlementVia: SettlementVia | DeepPartialObject<SettlementVia>,
): boolean => settlementVia.__typename !== 'SettlementViaOnChain';

/** Only a settled payment has a receipt to share; pending and failed ones don't. */
export const canShareReceipt = (status?: TxStatus | null): boolean => status === TxStatus.Success;

/** Why Share is greyed out: a failed payment never settles, any other is still pending. */
export const shareUnavailableMessage =
  (status?: TxStatus | null) =>
  (translations: TranslationFunctions): string =>
    status === TxStatus.Failure
      ? translations.TransactionDetailScreen.failedToSettle()
      : translations.TransactionDetailScreen.stillPending();

type ReceiptContentInput = {
  isReceive: boolean;
  initiationVia?: InitiationVia | DeepPartialObject<InitiationVia> | null;
  settlementVia: SettlementVia | DeepPartialObject<SettlementVia>;
  /** The intraledger username, or "" off the ledger */
  counterParty: string;
  selfCustodialPaymentType?: PaymentType;
  displayAmount: string;
  secondaryAmount?: string;
  feeAmount?: string;
  secondaryFeeAmount?: string;
  createdAt: number;
  memo?: string | null;
};

/**
 * The invoice or address the payment was made to, as the payer saw it, or undefined for
 * a payment between Blink usernames.
 */
const paidToOf = (initiationVia: ReceiptContentInput['initiationVia']): string | undefined => {
  if (
    initiationVia?.__typename === 'InitiationViaOnChain' &&
    'address' in initiationVia &&
    initiationVia.address
  ) {
    return initiationVia.address;
  }
  if (
    initiationVia?.__typename === 'InitiationViaLn' &&
    'paymentRequest' in initiationVia &&
    initiationVia.paymentRequest
  ) {
    return initiationVia.paymentRequest;
  }
  return undefined;
};

const receiptPaymentType = (
  settlementVia: ReceiptContentInput['settlementVia'],
  selfCustodialPaymentType?: PaymentType,
): PaymentDetailType => {
  if (selfCustodialPaymentType === PaymentType.Spark) return PaymentType.Spark;
  switch (settlementVia.__typename) {
    case 'SettlementViaOnChain':
      return ReceiptPaymentType.Onchain;
    case 'SettlementViaIntraLedger':
      return ReceiptPaymentType.Intraledger;
    default:
      return ReceiptPaymentType.Lightning;
  }
};

/**
 * The shared receipt's content, filled from a transaction. Amounts stay unsigned. A send
 * goes to the invoice or address it paid, else the username. A receive keeps the invoice
 * or address the payer paid, so it reads like the payer's own receipt, and names the
 * payer only when it is a Blink username.
 */
export const receiptContentOf = ({
  isReceive,
  initiationVia,
  settlementVia,
  counterParty,
  selfCustodialPaymentType,
  displayAmount,
  secondaryAmount,
  feeAmount,
  secondaryFeeAmount,
  createdAt,
  memo,
}: ReceiptContentInput): ReceiptProps => {
  const paidTo = paidToOf(initiationVia);
  return {
    isReceive,
    currencyAmount: displayAmount,
    satAmount: secondaryAmount,
    currencyFeeAmount: feeAmount,
    satFeeAmount: feeAmount ? secondaryFeeAmount : undefined,
    counterParty: isReceive ? counterParty || undefined : paidTo || counterParty,
    paidTo: isReceive ? paidTo : undefined,
    createdAt,
    paymentType: receiptPaymentType(settlementVia, selfCustodialPaymentType),
    message: (showsMessage(settlementVia) && messageOf(memo)) || undefined,
  };
};
