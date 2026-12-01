import {
  ACCOUNT_MODE_NAMES,
  AccountMode,
  AccountTypeMode,
  CreationBlockReason,
} from '@app/types/account';

describe('AccountTypeMode', () => {
  it('holds the create and restore modes', () => {
    expect(AccountTypeMode).toEqual({ Create: 'create', Restore: 'restore' });
  });
});

describe('AccountMode', () => {
  it('stores Enhanced and Anon under their persisted values', () => {
    expect(AccountMode).toEqual({ Enhanced: 'enhanced', Anon: 'anon' });
  });
});

describe('ACCOUNT_MODE_NAMES', () => {
  it('names every account mode', () => {
    expect(Object.keys(ACCOUNT_MODE_NAMES).sort()).toEqual(Object.values(AccountMode).sort());
  });

  it('shows Anon as Incognito while the stored value stays anon', () => {
    expect(ACCOUNT_MODE_NAMES[AccountMode.Anon]).toBe('Incognito');
    expect(ACCOUNT_MODE_NAMES[AccountMode.Enhanced]).toBe('Enhanced');
  });
});

describe('CreationBlockReason', () => {
  it('holds the three refusal reasons', () => {
    expect(CreationBlockReason).toEqual({
      Region: 'region',
      FirstCustodialSignup: 'firstCustodialSignup',
      UnknownRegion: 'unknownRegion',
    });
  });
});
