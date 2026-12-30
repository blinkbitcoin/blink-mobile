import { useCustodialContactAdapter } from '@app/custodial/contact-adapter';

import { AccountType } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';

const mockUseContactsQuery = jest.fn();
const mockUseUpdateAlias = jest.fn();
const mockUseIsAuthed = jest.fn();
const mockRefetch = jest.fn();
const mockUpdateAlias = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  useContactsQuery: (...args: unknown[]) => mockUseContactsQuery(...args),
  useUserContactUpdateAliasMutation: () => mockUseUpdateAlias(),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

const rawContacts = [
  { id: 'c1', handle: 'alice', username: 'alice', alias: 'Alice', transactionsCount: 3 },
  { id: 'c2', handle: 'bob', username: 'bob', alias: '  ', transactionsCount: 1 },
  { id: 'c3', handle: 'carol', username: 'carol', alias: null, transactionsCount: 0 },
];

describe('useCustodialContactAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsAuthed.mockReturnValue(true);
    mockUseContactsQuery.mockReturnValue({
      data: { me: { contacts: rawContacts } },
      loading: false,
      refetch: mockRefetch,
    });
    mockUseUpdateAlias.mockReturnValue([mockUpdateAlias]);
  });

  it('falls back to username when alias is empty or missing', async () => {
    const { result } = await renderHook(() => useCustodialContactAdapter());

    const { contacts } = await result.current.list();

    expect(contacts).toEqual([
      {
        id: 'c1',
        displayName: 'Alice',
        paymentIdentifier: 'alice',
        transactionsCount: 3,
        sourceAccountType: AccountType.Custodial,
      },
      {
        id: 'c2',
        displayName: 'bob',
        paymentIdentifier: 'bob',
        transactionsCount: 1,
        sourceAccountType: AccountType.Custodial,
      },
      {
        id: 'c3',
        displayName: 'carol',
        paymentIdentifier: 'carol',
        transactionsCount: 0,
        sourceAccountType: AccountType.Custodial,
      },
    ]);
  });

  it('exposes capabilities reflecting that custodial is read-only for write operations', async () => {
    const { result } = await renderHook(() => useCustodialContactAdapter());

    expect(result.current.capabilities).toEqual({
      canAdd: false,
      canDelete: false,
      canEditPaymentIdentifier: false,
    });
  });

  it('rejects adding a contact', async () => {
    const { result } = await renderHook(() => useCustodialContactAdapter());

    await expect(result.current.add({} as never)).rejects.toThrow(/do not support adding/);
  });

  it('rejects deleting a contact', async () => {
    const { result } = await renderHook(() => useCustodialContactAdapter());

    await expect(result.current.delete('c1')).rejects.toThrow(/do not support deleting/);
  });

  it('rejects editing the payment identifier', async () => {
    const { result } = await renderHook(() => useCustodialContactAdapter());

    await expect(result.current.update('c1', { paymentIdentifier: 'new' })).rejects.toThrow(
      /do not support editing the payment identifier/,
    );
  });

  it('returns the same contacts list when update has no displayName change', async () => {
    const { result } = await renderHook(() => useCustodialContactAdapter());

    const updated = await result.current.update('c1', {});

    expect(updated.contacts).toHaveLength(3);
    expect(mockUpdateAlias).not.toHaveBeenCalled();
  });

  it('calls the alias mutation and refetches when displayName changes', async () => {
    mockRefetch.mockResolvedValue({ data: { me: { contacts: rawContacts } } });
    const { result } = await renderHook(() => useCustodialContactAdapter());

    await act(async () => {
      await result.current.update('c1', { displayName: 'New Alice' });
    });

    expect(mockUpdateAlias).toHaveBeenCalledWith({
      variables: { input: { username: 'alice', alias: 'New Alice' } },
    });
    expect(mockRefetch).toHaveBeenCalled();
  });

  it('answers with an empty list when the refetch comes back without contacts', async () => {
    // A rename whose refetch answers with nothing leaves the caller an empty list to
    // render rather than reading `contacts` off undefined data.
    mockRefetch.mockResolvedValue({ data: undefined });
    const { result } = await renderHook(() => useCustodialContactAdapter());

    let updated: Awaited<ReturnType<typeof result.current.update>> | undefined;
    await act(async () => {
      updated = await result.current.update('c1', { displayName: 'New Alice' });
    });

    expect(updated).toEqual({ contacts: [] });
  });

  it('rejects updating an unknown contact id', async () => {
    const { result } = await renderHook(() => useCustodialContactAdapter());

    await expect(result.current.update('missing', { displayName: 'x' })).rejects.toThrow(
      /Contact missing not found/,
    );
  });

  it('returns an exhausted empty page (the contact query backs this instead)', async () => {
    const { result } = await renderHook(() => useCustodialContactAdapter());

    const page = await result.current.getTransactions('c1');

    expect(page).toEqual({ transactions: [], nextCursor: null });
  });

  it('propagates the loading flag from the underlying query', async () => {
    mockUseContactsQuery.mockReturnValue({
      data: undefined,
      loading: true,
      refetch: mockRefetch,
    });
    const { result } = await renderHook(() => useCustodialContactAdapter());

    expect(result.current.loading).toBe(true);
  });
});
