import {
  createCustodialClaimDeposit,
  createCustodialConvert,
  createCustodialListPendingDeposits,
  UnsupportedOperationError,
} from '@app/custodial/adapters/payment';
import { WalletCurrency } from '@app/graphql/generated';
import { ConvertDirection, PaymentResultStatus } from '@app/types/payment';

describe('createCustodialListPendingDeposits', () => {
  it('returns empty deposits', async () => {
    const result = await createCustodialListPendingDeposits();

    expect(result.deposits).toHaveLength(0);
    expect(result.errors).toBeUndefined();
  });
});

describe('createCustodialClaimDeposit', () => {
  it('getClaimFee throws UnsupportedOperationError', async () => {
    await expect(createCustodialClaimDeposit.getClaimFee({ depositId: 'd1' })).rejects.toThrow(
      UnsupportedOperationError,
    );
  });

  it('claimDeposit throws UnsupportedOperationError', async () => {
    await expect(createCustodialClaimDeposit.claimDeposit({ depositId: 'd1' })).rejects.toThrow(
      UnsupportedOperationError,
    );
  });

  it('refundDeposit throws UnsupportedOperationError naming the operation', async () => {
    const refund = createCustodialClaimDeposit.refundDeposit({
      depositId: 'd1',
      destinationAddress: 'bc1qexample',
      feeRateSatPerVb: 5,
    });

    await expect(refund).rejects.toThrow(UnsupportedOperationError);
    await expect(refund).rejects.toThrow('refundDeposit is not supported for custodial accounts');
  });
});

describe('UnsupportedOperationError', () => {
  it('names itself and the unsupported operation', () => {
    const error = new UnsupportedOperationError('getClaimFee');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('UnsupportedOperationError');
    expect(error.message).toBe('getClaimFee is not supported for custodial accounts');
  });
});

describe('createCustodialConvert', () => {
  it('returns failed status', async () => {
    const result = await createCustodialConvert({
      fromAmount: { amount: 1000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      toAmount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
      direction: ConvertDirection.BtcToUsd,
    });

    expect(result.status).toBe(PaymentResultStatus.Failed);
    expect(result.errors).toEqual([
      { message: 'Conversion not yet supported for custodial accounts' },
    ]);
  });
});
