import {
  emitWalletSynced,
  hasWalletSynced,
  onWalletSynced,
  resetWalletSyncedForTests,
} from '@app/self-custodial/providers/wallet-synced';

describe('wallet synced', () => {
  beforeEach(() => {
    resetWalletSyncedForTests();
  });

  it('tells its listeners once per account and app session', () => {
    const listener = jest.fn();
    onWalletSynced(listener);

    emitWalletSynced('account-1');
    emitWalletSynced('account-1');
    emitWalletSynced('account-2');

    expect(listener.mock.calls).toEqual([['account-1'], ['account-2']]);
  });

  it('remembers which accounts have synced', () => {
    expect(hasWalletSynced('account-1')).toBe(false);

    emitWalletSynced('account-1');

    expect(hasWalletSynced('account-1')).toBe(true);
    expect(hasWalletSynced('account-2')).toBe(false);
  });

  it('stops telling a listener once it unsubscribes', () => {
    const listener = jest.fn();
    const unsubscribe = onWalletSynced(listener);

    unsubscribe();
    emitWalletSynced('account-1');

    expect(listener).not.toHaveBeenCalled();
  });

  it('forgets the synced accounts and the listeners on reset', () => {
    const listener = jest.fn();
    onWalletSynced(listener);
    emitWalletSynced('account-1');

    resetWalletSyncedForTests();
    emitWalletSynced('account-1');

    expect(hasWalletSynced('account-1')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
