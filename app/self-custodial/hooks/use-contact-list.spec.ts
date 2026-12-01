import { useSelfCustodialContactList } from '@app/self-custodial/hooks/use-contact-list';
import type { Contact, ContactListResult } from '@app/types/contact';
import { AccountType } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';

const mockList = jest.fn<Promise<ContactListResult>, []>();

/**
 * Stands in for a screen that is focused from mount onwards: react-navigation runs the
 * effect in a real useEffect and honours the cleanup it returns.
 */
jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual('react');
  return {
    useFocusEffect: (effect: () => (() => void) | undefined) => {
      ReactActual.useEffect(effect, [effect]);
    },
  };
});

jest.mock('@app/hooks/use-contacts', () => ({
  useContacts: () => ({ list: mockList }),
}));

const contact = (overrides: Partial<Contact> = {}): Contact => ({
  id: 'c-1',
  displayName: 'Alice',
  paymentIdentifier: 'alice@blink.sv',
  transactionsCount: 3,
  sourceAccountType: AccountType.SelfCustodial,
  ...overrides,
});

const deferred = () => {
  let resolve: (value: ContactListResult) => void = () => {};
  const promise = new Promise<ContactListResult>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

describe('useSelfCustodialContactList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns an empty list and never asks the adapter while disabled', async () => {
    const { result } = await renderHook(() => useSelfCustodialContactList(false));

    await act(async () => {});

    expect(result.current).toEqual([]);
    expect(mockList).not.toHaveBeenCalled();
  });

  it('lists contacts on focus and maps them to UserContact entries', async () => {
    mockList.mockResolvedValue({
      contacts: [
        contact(),
        contact({ id: 'c-2', displayName: 'Bob', paymentIdentifier: 'bob@x.io' }),
      ],
    });

    const { result } = await renderHook(() => useSelfCustodialContactList(true));

    await act(async () => {});

    expect(mockList).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual([
      {
        __typename: 'UserContact',
        id: 'c-1',
        handle: 'alice@blink.sv',
        username: 'alice@blink.sv',
        alias: 'Alice',
        transactionsCount: 3,
      },
      {
        __typename: 'UserContact',
        id: 'c-2',
        handle: 'bob@x.io',
        username: 'bob@x.io',
        alias: 'Bob',
        transactionsCount: 3,
      },
    ]);
  });

  it('ignores a list that resolves after the focus effect was cleaned up', async () => {
    const pending = deferred();
    mockList.mockReturnValueOnce(pending.promise);

    const { result, rerender } = await renderHook(
      ({ enabled }: { enabled: boolean }) => useSelfCustodialContactList(enabled),
      { initialProps: { enabled: true } },
    );

    await rerender({ enabled: false });
    await act(async () => {
      pending.resolve({ contacts: [contact()] });
    });

    expect(result.current).toEqual([]);
  });

  it('lists again when it becomes enabled', async () => {
    mockList.mockResolvedValue({ contacts: [contact({ id: 'late' })] });

    const { result, rerender } = await renderHook(
      ({ enabled }: { enabled: boolean }) => useSelfCustodialContactList(enabled),
      { initialProps: { enabled: false } },
    );
    await act(async () => {});
    expect(mockList).not.toHaveBeenCalled();

    await rerender({ enabled: true });
    await act(async () => {});

    expect(mockList).toHaveBeenCalledTimes(1);
    expect(result.current.map((c) => c.id)).toEqual(['late']);
  });
});
