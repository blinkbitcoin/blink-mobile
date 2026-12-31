import { createSelfCustodialTransactionNoteToSelfStore } from '@app/self-custodial/adapters/transaction-note-to-self';
import type { TransactionNotesToSelf } from '@app/self-custodial/storage/transaction-notes-to-self';

let mockNotesToSelf: TransactionNotesToSelf | undefined;
const mockListeners = new Set<(accountId: string) => void>();
jest.mock('@app/self-custodial/storage/transaction-notes-to-self', () => ({
  readTransactionNotesToSelf: async () => mockNotesToSelf,
  peekTransactionNotesToSelf: () => mockNotesToSelf,
  writeTransactionNoteToSelf: async () => true,
  subscribeTransactionNotesToSelf: (listener: (accountId: string) => void) => {
    mockListeners.add(listener);
    return () => mockListeners.delete(listener);
  },
}));

describe('self-custodial transaction note to self store', () => {
  const store = createSelfCustodialTransactionNoteToSelfStore('account-1');

  beforeEach(async () => {
    mockNotesToSelf = {
      version: 2,
      notes: {
        'tx-1': { text: 'Rent', updatedAt: 1 },
        'tx-cleared': { text: '', updatedAt: 2 },
      },
    };
  });

  it("answers the payment's own note to self, or none", async () => {
    expect(await store.load('tx-1')).toBe('Rent');
    expect(await store.load('tx-2')).toBe('');
    expect(store.cached('tx-1')).toBe('Rent');
  });

  it('reads a cleared note to self as none', async () => {
    expect(await store.load('tx-cleared')).toBe('');
  });

  it("never reads the map's prototype as a note to self", async () => {
    mockNotesToSelf = {
      version: 1,
      notes: Object.create({ 'tx-9': { text: 'inherited', updatedAt: 1 } }),
    };

    expect(await store.load('tx-9')).toBe('');
    expect(await store.load('constructor')).toBe('');
    expect(store.cached('toString')).toBe('');
  });

  it("is undefined while the notes to self can't be read, or aren't in memory yet", async () => {
    mockNotesToSelf = undefined;
    expect(await store.load('tx-1')).toBeUndefined();
    expect(store.cached('tx-1')).toBeUndefined();
    expect(await store.loadAll()).toBeUndefined();
    expect(store.cachedAll()).toBeUndefined();
  });

  it('lists every note to self with text, leaving a cleared one out', async () => {
    expect([...((await store.loadAll()) ?? [])]).toEqual([['tx-1', 'Rent']]);
    expect([...(store.cachedAll() ?? [])]).toEqual([['tx-1', 'Rent']]);
  });

  it("lists only the map's own entries", async () => {
    mockNotesToSelf = {
      version: 1,
      notes: Object.create({ 'tx-9': { text: 'inherited', updatedAt: 1 } }),
    };

    expect((await store.loadAll())?.size).toBe(0);
  });

  it("tells its subscriber about its own account's changes only, until unsubscribed", () => {
    const onChange = jest.fn();
    const unsubscribe = store.subscribe(onChange);

    for (const listener of mockListeners) listener('account-2');
    expect(onChange).not.toHaveBeenCalled();

    for (const listener of mockListeners) listener('account-1');
    expect(onChange).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(mockListeners.size).toBe(0);
  });
});
