import { WalletCurrency } from '@app/graphql/generated';
import { IncomingTransactionSplashContext } from '@app/hooks/use-incoming-transaction-splash';
import { SelfCustodialSplashMount } from '@app/self-custodial/components/self-custodial-splash-mount';
import { emitNewDeposits } from '@app/self-custodial/providers/new-deposits';
import {
  emitSucceededPayment,
  notePendingPayment,
} from '@app/self-custodial/providers/succeeded-payments';
import { toWalletMoneyAmount } from '@app/types/amounts';
import {
  type NormalizedTransaction,
  PaymentType,
  TransactionDirection,
  TransactionStatus,
} from '@app/types/transaction';
import { AccountType } from '@app/types/wallet';
import type { DepositInfo, Payment } from '@breeztech/breez-sdk-spark-react-native';
import { it } from '@jest/globals';
import { act, render } from '@testing-library/react-native';

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    getCrashlytics: jest.fn(),
    log: jest.fn(),
    recordError: jest.fn(),
  }),
);

let mockIsSelfCustodial = true;
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: mockIsSelfCustodial }),
}));
/** No price until a test loads one. A stable function, so it changes only when set. */
let mockConvert: ((amount: { amount: number }) => object) | undefined;
jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({ convertMoneyAmount: mockConvert, displayCurrency: 'USD' }),
}));
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ fractionDigits: 2 }),
}));

let mockListed: NormalizedTransaction[] = [];
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ allTransactions: mockListed }),
}));

/** The SDK payment is stood in for by the transaction it maps to. */
let mockIsKnownPayment = true;
jest.mock('@app/self-custodial/mappers/transaction', () => ({
  isKnownPayment: () => mockIsKnownPayment,
  mapSelfCustodialTransaction: (payment: unknown) => payment,
}));

const NOW_S = Math.floor(Date.now() / 1000);

const lightningReceive = (id: string): NormalizedTransaction => ({
  id,
  amount: toWalletMoneyAmount(5_000, WalletCurrency.Btc),
  direction: TransactionDirection.Receive,
  status: TransactionStatus.Completed,
  timestamp: NOW_S,
  paymentType: PaymentType.Lightning,
  sourceAccountType: AccountType.SelfCustodial,
});

const deposit = (txid: string, extra: Partial<DepositInfo> = {}) =>
  ({ txid, vout: 0, amountSats: BigInt(5_000), isMature: false, ...extra }) as DepositInfo;

describe('SelfCustodialSplashMount', () => {
  const showSplash = jest.fn(() => true);
  const showSplashes = jest.fn();
  const refresh = jest.fn();

  const mount = async () => {
    const tree = () => (
      <IncomingTransactionSplashContext.Provider
        value={{
          showSplash,
          showSplashes,
          refresh,
          isSplashShownForHash: () => false,
          isSplashOnScreen: false,
        }}
      >
        <SelfCustodialSplashMount />
      </IncomingTransactionSplashContext.Provider>
    );
    const view = await render(tree());
    return { renderAgain: async () => await view.rerender(tree()) };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    showSplash.mockImplementation(() => true);
    mockListed = [];
    mockConvert = undefined;
    mockIsSelfCustodial = true;
    mockIsKnownPayment = true;
  });

  it('hands a batch of deposits over together, so none is lost', async () => {
    await mount();

    await act(() =>
      emitNewDeposits([deposit('a'), deposit('refunded', { refundTxId: 'r' }), deposit('b')]),
    );

    expect(showSplashes).toHaveBeenCalledTimes(1);
    const [candidates] = showSplashes.mock.calls[0] as unknown as [
      { transaction: { id: string }; unclaimedDeposit: boolean }[],
    ];
    expect(candidates.map((candidate) => candidate.transaction.id)).toEqual(['a:0', 'b:0']);
    expect(candidates.every((candidate) => candidate.unclaimedDeposit)).toBe(true);
    expect(showSplash).not.toHaveBeenCalled();
  });

  it('shows a payment at once, with Details off until the wallet lists it', async () => {
    const { renderAgain } = await mount();
    const tx = lightningReceive('ln-1');

    await act(() => emitSucceededPayment(tx as unknown as Payment));

    expect(showSplash).toHaveBeenCalledWith(
      expect.objectContaining({ detailsPending: true, unpriced: true }),
    );
    expect(refresh).not.toHaveBeenCalled();

    mockListed = [tx];
    await renderAgain();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.calls[0]).toEqual([
      expect.objectContaining({ transaction: expect.objectContaining({ id: 'ln-1' }) }),
    ]);
    expect(refresh.mock.calls[0][0]).not.toHaveProperty('detailsPending', true);
  });

  it('leaves Details on for a payment the wallet already lists', async () => {
    const tx = lightningReceive('ln-2');
    mockListed = [tx];
    await mount();

    await act(() => emitSucceededPayment(tx as unknown as Payment));

    expect(showSplash).toHaveBeenCalledWith(expect.objectContaining({ detailsPending: false }));
  });

  it('keeps refreshing the payment on screen when a later one is rejected', async () => {
    const { renderAgain } = await mount();
    const shown = lightningReceive('shown');
    const rejected = lightningReceive('rejected');

    await act(() => emitSucceededPayment(shown as unknown as Payment));
    showSplash.mockImplementationOnce(() => false);
    await act(() => emitSucceededPayment(rejected as unknown as Payment));

    mockListed = [shown];
    await renderAgain();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.calls[0][0]).toEqual(
      expect.objectContaining({ transaction: expect.objectContaining({ id: 'shown' }) }),
    );
    expect(refresh.mock.calls[0][0]).not.toHaveProperty('detailsPending', true);
  });

  it('prices a listed payment shown without a price once the price loads', async () => {
    const tx = lightningReceive('ln-3');
    mockListed = [tx];
    const { renderAgain } = await mount();

    await act(() => emitSucceededPayment(tx as unknown as Payment));
    expect(showSplash).toHaveBeenCalledWith(expect.objectContaining({ unpriced: true }));
    expect(refresh).not.toHaveBeenCalled();

    mockConvert = ({ amount }) => ({ amount, currency: 'DisplayCurrency' });
    await renderAgain();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        unpriced: false,
        transaction: expect.objectContaining({ id: 'ln-3' }),
      }),
    );

    await renderAgain();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('marks a payment live only when the SDK reported it pending first', async () => {
    await mount();
    const live = lightningReceive('live');
    const replayed = lightningReceive('replayed');

    await act(() => {
      notePendingPayment(live as unknown as Payment);
      emitSucceededPayment(live as unknown as Payment);
      emitSucceededPayment(replayed as unknown as Payment);
      emitSucceededPayment(live as unknown as Payment);
    });

    const flags = (showSplash.mock.calls as unknown as [{ claimSeenLive: boolean }][]).map(
      ([candidate]) => candidate.claimSeenLive,
    );
    expect(flags).toEqual([true, false, false]);
  });

  it('offers neither a pending payment nor a claimed deposit', async () => {
    await mount();

    await act(() => {
      emitSucceededPayment({
        ...lightningReceive('pending'),
        status: TransactionStatus.Pending,
      } as unknown as Payment);
      emitSucceededPayment({
        ...lightningReceive('claim'),
        paymentType: PaymentType.Onchain,
      } as unknown as Payment);
    });

    expect(showSplash).not.toHaveBeenCalled();
  });

  it('listens to nothing on a custodial account', async () => {
    mockIsSelfCustodial = false;
    await mount();

    await act(() => {
      emitNewDeposits([deposit('a')]);
      emitSucceededPayment(lightningReceive('ln-1') as unknown as Payment);
    });

    expect(showSplashes).not.toHaveBeenCalled();
    expect(showSplash).not.toHaveBeenCalled();
  });

  it('offers no payment the app cannot read', async () => {
    mockIsKnownPayment = false;
    await mount();

    await act(() => emitSucceededPayment(lightningReceive('ln-1') as unknown as Payment));

    expect(showSplash).not.toHaveBeenCalled();
  });

  it('waits for the wallet to list the payment on screen before refreshing it', async () => {
    const { renderAgain } = await mount();
    const tx = lightningReceive('ln-1');
    await act(() => emitSucceededPayment(tx as unknown as Payment));

    mockListed = [lightningReceive('other')];
    await renderAgain();
    expect(refresh).not.toHaveBeenCalled();

    mockListed = [lightningReceive('other'), tx];
    await renderAgain();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes a listed payment once, not again when nothing about it changed', async () => {
    const { renderAgain } = await mount();
    const tx = lightningReceive('ln-1');
    await act(() => emitSucceededPayment(tx as unknown as Payment));

    mockListed = [tx];
    await renderAgain();
    mockListed = [tx, lightningReceive('later')];
    await renderAgain();

    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
