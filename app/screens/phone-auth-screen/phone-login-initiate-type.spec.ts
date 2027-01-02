import { PhoneLoginInitiateType } from '@app/screens/phone-auth-screen/phone-login-initiate-type';

describe('PhoneLoginInitiateType', () => {
  it('carries the wire value for each way into the phone flow', () => {
    expect(PhoneLoginInitiateType).toEqual({
      Login: 'Login',
      CreateAccount: 'CreateAccount',
    });
  });

  it('uses each key as its own value', () => {
    Object.entries(PhoneLoginInitiateType).forEach(([key, value]) => {
      expect(value).toBe(key);
    });
  });
});
