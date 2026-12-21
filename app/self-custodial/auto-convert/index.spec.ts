import * as autoConvert from '@app/self-custodial/auto-convert';
import * as executor from '@app/self-custodial/auto-convert/executor';
import * as storage from '@app/self-custodial/auto-convert/storage';
import * as types from '@app/self-custodial/auto-convert/types';

// The barrel the hooks import from hands out the modules' own functions and enums.
describe('auto-convert barrel', () => {
  it('re-exports the executor', () => {
    expect(autoConvert.executeAutoConvert).toBe(executor.executeAutoConvert);
    expect(autoConvert.fetchAutoConvertMinSats).toBe(executor.fetchAutoConvertMinSats);
    expect(autoConvert.findRecentConversionId).toBe(executor.findRecentConversionId);
    expect(autoConvert.waitForPaymentCompleted).toBe(executor.waitForPaymentCompleted);
  });

  it('re-exports the storage, the attempt release among it', () => {
    expect(autoConvert.addPendingAutoConvert).toBe(storage.addPendingAutoConvert);
    expect(autoConvert.findPendingAutoConvert).toBe(storage.findPendingAutoConvert);
    expect(autoConvert.listAutoConvertPairings).toBe(storage.listAutoConvertPairings);
    expect(autoConvert.listPendingAutoConverts).toBe(storage.listPendingAutoConverts);
    expect(autoConvert.markAutoConvertPairing).toBe(storage.markAutoConvertPairing);
    expect(autoConvert.pruneExpiredAutoConvertPairings).toBe(
      storage.pruneExpiredAutoConvertPairings,
    );
    expect(autoConvert.pruneExpiredAutoConverts).toBe(storage.pruneExpiredAutoConverts);
    expect(autoConvert.recordAutoConvertAttempt).toBe(storage.recordAutoConvertAttempt);
    expect(autoConvert.releaseAutoConvertAttempt).toBe(storage.releaseAutoConvertAttempt);
    expect(autoConvert.removePendingAutoConvert).toBe(storage.removePendingAutoConvert);
  });

  it('re-exports the enums', () => {
    expect(autoConvert.AutoConvertStatus).toBe(types.AutoConvertStatus);
    expect(autoConvert.ReceiveAssetMode).toBe(types.ReceiveAssetMode);
    expect(autoConvert.ReceiveRail).toBe(types.ReceiveRail);
  });
});
