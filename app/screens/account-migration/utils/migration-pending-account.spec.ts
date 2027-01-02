import { resolveReusablePendingAccount } from '@app/screens/account-migration/utils/migration-pending-account';

describe('resolveReusablePendingAccount', () => {
  const accounts = [{ id: 'sc-1' }, { id: 'sc-2' }];

  it('returns the pending wallet when it still exists on the device', () => {
    expect(resolveReusablePendingAccount('sc-2', accounts)).toBe('sc-2');
  });

  it('returns null when the pending wallet is no longer on the device', () => {
    expect(resolveReusablePendingAccount('sc-gone', accounts)).toBeNull();
  });

  it('returns null when there is no pending record', () => {
    expect(resolveReusablePendingAccount(null, accounts)).toBeNull();
  });

  it('returns null for an empty pending id even if an account carries that id', () => {
    expect(resolveReusablePendingAccount('', [{ id: '' }])).toBeNull();
  });

  it('returns null when the device holds no accounts', () => {
    expect(resolveReusablePendingAccount('sc-1', [])).toBeNull();
  });
});
