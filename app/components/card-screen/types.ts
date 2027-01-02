import type { IconNamesType } from '@app/components/atomic/blink-icon';

export const CardTransactionUiStatus = {
  Pending: 'pending',
  Completed: 'completed',
  Declined: 'declined',
  Reversed: 'reversed',
} as const;

export type CardTransactionUiStatus =
  (typeof CardTransactionUiStatus)[keyof typeof CardTransactionUiStatus];

type CardTransactionDisplay = {
  id: string;
  icon: IconNamesType;
  merchantName: string;
  timeAgo: string;
  amount: string;
  status: CardTransactionUiStatus;
};

export type CardTransactionGroup = {
  date: string;
  transactions: CardTransactionDisplay[];
};
