import { WalletCurrency } from '@app/graphql/generated';
import { useSelfCustodialTransactionDescriptions } from '@app/self-custodial/hooks/use-self-custodial-transaction-descriptions';
import {
  type NormalizedTransaction,
  PaymentType,
  TransactionDirection,
  TransactionStatus,
} from '@app/types/transaction';
import { renderHook } from '@testing-library/react-native';

/** Real translations, resolved once so `LL` keeps the stable identity the real context hands out. */
jest.mock('@app/i18n/i18n-react', () => {
  const { loadLocale } = jest.requireActual('@app/i18n/i18n-util.sync');
  const { i18nObject } = jest.requireActual('@app/i18n/i18n-util');
  loadLocale('en');
  const LL = i18nObject('en');

  return { useI18nContext: () => ({ LL }) };
});

const makeTransaction = (
  overrides: Partial<NormalizedTransaction> = {},
): NormalizedTransaction => ({
  id: 'tx-1',
  amount: { amount: 1000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
  direction: TransactionDirection.Receive,
  status: TransactionStatus.Completed,
  timestamp: 1747691078,
  paymentType: PaymentType.Lightning,
  ...overrides,
});

describe('useSelfCustodialTransactionDescriptions', () => {
  it('labels a payment without a memo by its rail', async () => {
    const { result } = await renderHook(() =>
      useSelfCustodialTransactionDescriptions([
        makeTransaction({ id: 'ln' }),
        makeTransaction({ id: 'spark', paymentType: PaymentType.Spark }),
      ]),
    );

    expect(result.current.get('ln')).toBe('Lightning Payment');
    expect(result.current.get('spark')).toBe('Spark Transfer');
  });

  it('labels a payment with a memo by its memo', async () => {
    const { result } = await renderHook(() =>
      useSelfCustodialTransactionDescriptions([
        makeTransaction({ paymentType: PaymentType.Spark, memo: 'Thanks for lunch' }),
      ]),
    );

    expect(result.current.get('tx-1')).toBe('Thanks for lunch');
  });

  it('keeps the same map while the transactions do not change', async () => {
    const transactions = [makeTransaction()];
    const { result, rerender } = await renderHook(() =>
      useSelfCustodialTransactionDescriptions(transactions),
    );
    const first = result.current;

    await rerender({});

    expect(result.current).toBe(first);
  });
});
