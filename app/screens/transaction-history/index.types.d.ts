import { TransactionFragment } from '../../graphql/generated';

export type SectionTransactions = {
  data: TransactionFragment[];
  title: string;
  /** Keeps a row's list key when a filter empties an earlier date group. */
  key: string;
};
