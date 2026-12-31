import { useI18nContext } from '@app/i18n/i18n-react';
import { getTransactionDescription } from '@app/self-custodial/mappers/transaction-description';
import type { NormalizedTransaction } from '@app/types/transaction';
import { useMemo } from 'react';

/**
 * The history row's text for each self-custodial transaction, by id: the memo, or
 * "Lightning Payment", "Spark Transfer" and the like when there is none. It is kept
 * apart from the fragment so the fragment's `memo` stays the payment's own memo.
 */
export const useSelfCustodialTransactionDescriptions = (
  transactions: readonly NormalizedTransaction[],
): ReadonlyMap<string, string> => {
  const { LL } = useI18nContext();

  return useMemo(
    () => new Map(transactions.map((tx) => [tx.id, getTransactionDescription(tx, LL)])),
    [transactions, LL],
  );
};
