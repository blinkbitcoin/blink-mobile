import { isSelfCustodialErrorCode, SelfCustodialErrorCode } from '@app/types/sdk-error-code';

describe('isSelfCustodialErrorCode', () => {
  it.each(Object.values(SelfCustodialErrorCode))('recognises %s', (code) => {
    expect(isSelfCustodialErrorCode(code)).toBe(true);
  });

  it('rejects a custodial GraphQL message and a missing value', () => {
    expect(isSelfCustodialErrorCode('Insufficient balance')).toBe(false);
    expect(isSelfCustodialErrorCode(undefined)).toBe(false);
  });
});
