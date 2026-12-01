import { NetworkErrorCode } from '@app/graphql/error-code';

describe('NetworkErrorCode', () => {
  it('maps InvalidAuthentication to the code the server sends', () => {
    expect(NetworkErrorCode.InvalidAuthentication).toBe('INVALID_AUTHENTICATION');
  });

  it('defines no other codes', () => {
    expect(Object.values(NetworkErrorCode)).toEqual(['INVALID_AUTHENTICATION']);
  });
});
