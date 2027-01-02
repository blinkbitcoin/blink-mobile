import {
  RECOVERY_BUNDLE_SCHEMA,
  USDB_NOT_COVERED_STATUS,
} from '@app/self-custodial/recovery-bundle/types';

describe('recovery bundle constants', () => {
  it('names the bundle schema a reader checks before it trusts the rest', () => {
    expect(RECOVERY_BUNDLE_SCHEMA).toBe('spark.unilateral-exit-bundle.v1');
  });

  it('says the stable balance is not covered by the bitcoin unilateral exit', () => {
    expect(USDB_NOT_COVERED_STATUS).toBe('not-covered-by-bitcoin-unilateral-exit');
  });
});
