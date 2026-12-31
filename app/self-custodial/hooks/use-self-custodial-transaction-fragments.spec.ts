import { TxStatus, WalletCurrency } from '@app/graphql/generated';
import { useSelfCustodialTransactionFragments } from '@app/self-custodial/hooks/use-self-custodial-transaction-fragments';
import {
  type NormalizedTransaction,
  PaymentType,
  TransactionDirection,
  TransactionStatus,
} from '@app/types/transaction';
import { act, renderHook } from '@testing-library/react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';

const mockWriteFragment = jest.fn();
const mockBatch = jest.fn(({ update }: { update: (cache: unknown) => void }) =>
  update({
    identify: ({ id }: { id: string }) => `Transaction:${id}`,
    writeFragment: mockWriteFragment,
  }),
);

/** The hook defers its cache write with runWhenIdle. Under Jest that falls back to
 *  setTimeout(0), whose order against flushEffects' setImmediate Node leaves open, so the
 *  tasks are queued here and run on purpose; cancel() drops one, as the real handle does. */
const mockIdleTasks = new Set<() => void>();
jest.mock('@app/utils/run-when-idle', () => ({
  runWhenIdle: (task: () => void) => {
    mockIdleTasks.add(task);
    return { cancel: () => mockIdleTasks.delete(task) };
  },
}));

const runIdleTasks = async () =>
  act(() => {
    for (const task of mockIdleTasks) task();
    mockIdleTasks.clear();
  });

jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => ({ cache: { batch: mockBatch } }),
}));

const mockConvertMoneyAmount = jest.fn();

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({
    convertMoneyAmount: mockConvertMoneyAmount(),
    displayCurrency: 'USD',
  }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ fractionDigits: 2 }),
}));

/** Real translations: the description resolver reaches deep into `LL` and a hand-rolled
 *  stub would only prove the stub matches itself. */
jest.mock('@app/i18n/i18n-react', () => {
  const { loadLocale } = jest.requireActual('@app/i18n/i18n-util.sync');
  const { i18nObject } = jest.requireActual('@app/i18n/i18n-util');
  loadLocale('en');

  return { useI18nContext: () => ({ LL: i18nObject('en') }) };
});

const makeTransaction = (
  overrides: Partial<NormalizedTransaction> = {},
): NormalizedTransaction => ({
  id: 'tx-1',
  amount: { amount: 1000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
  direction: TransactionDirection.Send,
  status: TransactionStatus.Completed,
  timestamp: 1747691078,
  paymentType: PaymentType.Lightning,
  ...overrides,
});

describe('useSelfCustodialTransactionFragments', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIdleTasks.clear();
    mockConvertMoneyAmount.mockReturnValue(undefined);
  });

  it('maps self-custodial transactions to the shared fragment shape', async () => {
    const { result } = await renderHook(() =>
      useSelfCustodialTransactionFragments([makeTransaction()]),
    );

    expect(result.current).toHaveLength(1);
    expect(result.current[0]).toMatchObject({
      __typename: 'Transaction',
      id: 'tx-1',
      status: TxStatus.Success,
    });
  });

  it("keeps the payment's own memo, never the list's label", async () => {
    const { result } = await renderHook(() =>
      useSelfCustodialTransactionFragments([
        makeTransaction({ id: 'none' }),
        makeTransaction({ id: 'memo', memo: 'Thanks for lunch' }),
      ]),
    );

    expect(result.current.map((tx) => tx.memo)).toEqual([null, 'Thanks for lunch']);
  });

  it('drops failed payments so they never reach a history list', async () => {
    const { result } = await renderHook(() =>
      useSelfCustodialTransactionFragments([
        makeTransaction({ id: 'ok' }),
        makeTransaction({ id: 'failed', status: TransactionStatus.Failed }),
      ]),
    );

    expect(result.current.map((tx) => tx.id)).toEqual(['ok']);
  });

  it('primes the cache so the shared transaction item can read each fragment', async () => {
    await renderHook(() => useSelfCustodialTransactionFragments([makeTransaction()]));
    await flushEffects();
    await runIdleTasks();

    expect(mockBatch).toHaveBeenCalledTimes(1);
    expect(mockWriteFragment).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'Transaction:tx-1' }),
    );
  });

  it('skips the cache write when there is nothing to prime', async () => {
    await renderHook(() => useSelfCustodialTransactionFragments([]));
    await flushEffects();
    await runIdleTasks();

    expect(mockBatch).not.toHaveBeenCalled();
  });

  it('still maps when no price conversion is available yet', async () => {
    mockConvertMoneyAmount.mockReturnValue(undefined);

    const { result } = await renderHook(() =>
      useSelfCustodialTransactionFragments([makeTransaction()]),
    );

    expect(result.current).toHaveLength(1);
    expect(result.current[0].settlementDisplayCurrency).toBe('BTC');
  });

  it('formats display amounts once the price conversion is ready', async () => {
    mockConvertMoneyAmount.mockReturnValue((amount: { amount: number }) => ({
      amount: amount.amount,
      currency: 'DisplayCurrency',
      currencyCode: 'USD',
    }));

    const { result } = await renderHook(() =>
      useSelfCustodialTransactionFragments([makeTransaction()]),
    );

    expect(result.current[0].settlementDisplayCurrency).toBe('USD');
  });

  it('never writes to the cache once it has unmounted', async () => {
    const { unmount } = await renderHook(() =>
      useSelfCustodialTransactionFragments([makeTransaction()]),
    );
    unmount();
    await flushEffects();
    await runIdleTasks();

    expect(mockBatch).not.toHaveBeenCalled();
  });
});
