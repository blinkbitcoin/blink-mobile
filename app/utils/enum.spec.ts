import { AuthenticationScreenPurpose, PinScreenPurpose } from '@app/utils/enum';

describe('AuthenticationScreenPurpose', () => {
  it('uses each purpose name as its own value', () => {
    expect(AuthenticationScreenPurpose).toEqual({
      Authenticate: 'Authenticate',
      TurnOnAuthentication: 'TurnOnAuthentication',
    });
  });
});

describe('PinScreenPurpose', () => {
  it('uses each purpose name as its own value', () => {
    expect(PinScreenPurpose).toEqual({
      AuthenticatePin: 'AuthenticatePin',
      SetPin: 'SetPin',
      ChallengePin: 'ChallengePin',
    });
  });
});
