import {
  LoginMethod,
  LoginMethodAddition,
  loginMethodOf,
  TwoFactorMethod,
  TwoFactorPrompt,
  TwoFactorReminderReason,
  TwoFactorSessionPrompt,
  TwoFactorTier,
} from '@app/types/two-factor-enforcement';

describe('TwoFactorTier', () => {
  it('orders the tiers from none to enforced, so a higher balance compares higher', () => {
    expect(TwoFactorTier).toEqual({ None: 0, Suggested: 1, Recommended: 2, Enforced: 3 });
  });
});

describe('TwoFactorMethod', () => {
  it('names the authenticator, the only factor the prompts ask for', () => {
    expect(TwoFactorMethod).toEqual({ Authenticator: 'authenticator' });
  });
});

describe('TwoFactorPrompt', () => {
  it('names each surface as the analytics events report it', () => {
    expect(TwoFactorPrompt).toEqual({
      HomeCard: 'home_card',
      SettingsBanner: 'settings_banner',
      ReminderBulletin: 'tier2_bulletin',
      SessionModal: 'session_modal',
      ProtectionRequiredScreen: 'protection_required_screen',
      NonCustodialScreen: 'non_custodial_screen',
    });
  });
});

describe('TwoFactorReminderReason', () => {
  it('names why the reminder bulletin is up, as its events report it', () => {
    expect(TwoFactorReminderReason).toEqual({
      FirstSessions: 'first_sessions',
      NewAllTimeHigh: 'new_ath',
    });
  });
});

describe('TwoFactorSessionPrompt', () => {
  it('names what a session start can owe the account', () => {
    expect(TwoFactorSessionPrompt).toEqual({
      None: 'none',
      SessionModal: 'session_modal',
      ProtectionRequired: 'protection_required',
    });
  });
});

describe('loginMethodOf', () => {
  const cases = [
    [LoginMethodAddition.Email, LoginMethod.Email],
    [LoginMethodAddition.EmailReverify, LoginMethod.Email],
    [LoginMethodAddition.Phone, LoginMethod.Phone],
  ] as const;

  for (const [addition, loginMethod] of cases) {
    it(`names ${loginMethod} for ${addition}`, () => {
      expect(loginMethodOf(addition)).toBe(loginMethod);
    });
  }
});
