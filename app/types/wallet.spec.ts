import {
  AccountStatus,
  AccountType,
  ActiveWalletStatus,
  DefaultAccountId,
  toWalletId,
} from '@app/types/wallet';

describe('AccountType', () => {
  it('holds custodial and self-custodial', () => {
    expect(AccountType).toEqual({
      Custodial: 'custodial',
      SelfCustodial: 'self-custodial',
    });
  });
});

describe('DefaultAccountId', () => {
  it('derives each default id from its account type', () => {
    expect(DefaultAccountId).toEqual({
      Custodial: 'custodial-default',
      SelfCustodial: 'self-custodial-default',
    });
  });
});

describe('AccountStatus', () => {
  it('holds available, requires_restore and error', () => {
    expect(AccountStatus).toEqual({
      Available: 'available',
      RequiresRestore: 'requires_restore',
      Error: 'error',
    });
  });
});

describe('ActiveWalletStatus', () => {
  it('holds every active wallet status', () => {
    expect(ActiveWalletStatus).toEqual({
      Ready: 'ready',
      Loading: 'loading',
      Error: 'error',
      Offline: 'offline',
      Degraded: 'degraded',
      Unavailable: 'unavailable',
    });
  });
});

describe('toWalletId', () => {
  it('brands the string without changing it', () => {
    const id = toWalletId('wallet-123');

    expect(id).toBe('wallet-123');
    expect(typeof id).toBe('string');
  });

  it('passes an empty string through unchanged', () => {
    expect(toWalletId('')).toBe('');
  });
});
