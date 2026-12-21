import type {
  Contact,
  ContactAdapter,
  ContactListResult,
  ContactTransactionsPage,
} from '@app/types/contact';
import { AccountType } from '@app/types/wallet';

// contact.ts declares types only, so these tests pin the contract an adapter follows:
// an in-memory adapter written against it, paging transactions through an opaque cursor.
const createInMemoryAdapter = (initial: Contact[]): ContactAdapter => {
  let contacts = [...initial];
  const result = (): Promise<ContactListResult> => Promise.resolve({ contacts });
  const pages: Record<string, ContactTransactionsPage> = {
    start: { transactions: [], nextCursor: 'page-2' },
    'page-2': { transactions: [], nextCursor: null },
  };

  return {
    capabilities: { canAdd: true, canDelete: true, canEditPaymentIdentifier: false },
    list: result,
    add: (contact) => {
      contacts = [
        ...contacts,
        {
          ...contact,
          id: contact.paymentIdentifier,
          transactionsCount: 0,
          sourceAccountType: AccountType.SelfCustodial,
        },
      ];
      return result();
    },
    update: (id, patch) => {
      contacts = contacts.map((c) => (c.id === id ? { ...c, ...patch } : c));
      return result();
    },
    delete: (id) => {
      contacts = contacts.filter((c) => c.id !== id);
      return result();
    },
    getTransactions: (_paymentIdentifier, cursor) => Promise.resolve(pages[cursor ?? 'start']),
  };
};

const alice: Contact = {
  id: 'alice',
  displayName: 'Alice',
  paymentIdentifier: 'alice@blink.sv',
  transactionsCount: 3,
  sourceAccountType: AccountType.Custodial,
};

describe('ContactAdapter contract', () => {
  it('adds a contact, letting the adapter assign id, count and source', async () => {
    const adapter = createInMemoryAdapter([alice]);

    const { contacts } = await adapter.add({
      displayName: 'Bob',
      paymentIdentifier: 'bob@blink.sv',
    });

    expect(contacts).toEqual([
      alice,
      {
        id: 'bob@blink.sv',
        displayName: 'Bob',
        paymentIdentifier: 'bob@blink.sv',
        transactionsCount: 0,
        sourceAccountType: AccountType.SelfCustodial,
      },
    ]);
  });

  it('updates and deletes by contact id', async () => {
    const adapter = createInMemoryAdapter([alice]);

    expect((await adapter.update('alice', { displayName: 'Al' })).contacts).toEqual([
      { ...alice, displayName: 'Al' },
    ]);
    expect((await adapter.delete('alice')).contacts).toEqual([]);
  });

  it('pages transactions until the cursor comes back null', async () => {
    const adapter = createInMemoryAdapter([alice]);

    const first = await adapter.getTransactions(alice.paymentIdentifier);
    const second = await adapter.getTransactions(alice.paymentIdentifier, first.nextCursor);

    expect(first.nextCursor).toBe('page-2');
    expect(second).toEqual({ transactions: [], nextCursor: null });
  });

  it('exposes its capabilities and lists without errors', async () => {
    const adapter = createInMemoryAdapter([alice]);

    expect(adapter.capabilities.canEditPaymentIdentifier).toBe(false);
    expect(await adapter.list()).toEqual({ contacts: [alice] });
  });
});
