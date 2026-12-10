import { loadLocale } from '@app/i18n/i18n-util.sync';
import { useLockCard } from '@app/screens/card-screen/replace-card-screens/hooks/use-lock-card';
import { act, renderHook } from '@testing-library/react-native';

const mockMutate = jest.fn();
let mockLoading = false;
jest.mock('@app/graphql/generated', () => ({
  CardStatus: { Locked: 'LOCKED', Active: 'ACTIVE' },
  useCardUpdateMutation: () => [mockMutate, { loading: mockLoading }],
}));

jest.mock('@app/graphql/utils', () => ({
  getErrorMessages: (
    input: readonly { message: string }[] | { errors: readonly { message: string }[] },
  ) => ('errors' in input ? input.errors : input).map((e) => e.message).join(', '),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        CardDashboard: {
          cardUpdateError: () => 'Could not update card status',
        },
        ReplaceCard: {
          errors: {
            lockFailed: () => 'Failed to lock your card. Please try again.',
          },
        },
      },
    },
  }),
}));

import { toastShow } from '@app/utils/toast';
import { graphQLErrors } from '../../../../../__tests__/helpers/apollo-errors';

describe('useLockCard', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockLoading = false;
  });

  it('exposes the mutation loading state', async () => {
    mockLoading = true;

    const { result } = await renderHook(() => useLockCard());

    expect(result.current.loading).toBe(true);
  });

  it('returns true on successful lock', async () => {
    mockMutate.mockResolvedValue({
      data: {
        cardUpdate: { id: 'card-123', status: 'LOCKED', __typename: 'Card' },
      },
      errors: undefined,
    });

    const { result } = await renderHook(() => useLockCard());

    let lockResult = false;
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe(true);
    expect(mockMutate).toHaveBeenCalledWith({
      variables: { input: { cardId: 'card-123', status: 'LOCKED' } },
    });
  });

  it('shows toast and returns false on GraphQL errors', async () => {
    mockMutate.mockResolvedValue({
      data: null,
      error: graphQLErrors('Lock error'),
    });

    const { result } = await renderHook(() => useLockCard());

    let lockResult = true;
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Lock error' }));
  });

  it('shows toast and returns false when cardUpdate is null', async () => {
    mockMutate.mockResolvedValue({
      data: { cardUpdate: null },
      errors: undefined,
    });

    const { result } = await renderHook(() => useLockCard());

    let lockResult = true;
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to lock your card. Please try again.',
      }),
    );
  });

  it('shows toast and returns false on network error', async () => {
    mockMutate.mockRejectedValue(new Error('Network error'));

    const { result } = await renderHook(() => useLockCard());

    let lockResult = true;
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Network error' }));
  });

  it('returns false without a toast when something other than an Error is thrown', async () => {
    mockMutate.mockRejectedValue('boom');

    const { result } = await renderHook(() => useLockCard());

    let lockResult = true;
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe(false);
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('shows the lock-failed toast when the mutation returns no data', async () => {
    mockMutate.mockResolvedValue({ data: undefined });

    const { result } = await renderHook(() => useLockCard());

    let lockResult = true;
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to lock your card. Please try again.',
      }),
    );
  });

  /** Going back from lost or stolen to damaged gives the member their card back. */
  describe('unlockCard', () => {
    it('makes the card active again', async () => {
      mockMutate.mockResolvedValue({
        data: { cardUpdate: { id: 'card-123', status: 'ACTIVE', __typename: 'Card' } },
        errors: undefined,
      });

      const { result } = await renderHook(() => useLockCard());

      let unlockResult = false;
      await act(async () => {
        unlockResult = await result.current.unlockCard('card-123');
      });

      expect(unlockResult).toBe(true);
      expect(mockMutate).toHaveBeenCalledWith({
        variables: { input: { cardId: 'card-123', status: 'ACTIVE' } },
      });
    });

    it("says the card couldn't be updated when no card comes back", async () => {
      mockMutate.mockResolvedValue({ data: { cardUpdate: null }, errors: undefined });

      const { result } = await renderHook(() => useLockCard());

      let unlockResult = true;
      await act(async () => {
        unlockResult = await result.current.unlockCard('card-123');
      });

      expect(unlockResult).toBe(false);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Could not update card status' }),
      );
    });

    it("shows the server's error and fails on GraphQL errors", async () => {
      mockMutate.mockResolvedValue({ data: null, error: graphQLErrors('Unlock error') });

      const { result } = await renderHook(() => useLockCard());

      let unlockResult = true;
      await act(async () => {
        unlockResult = await result.current.unlockCard('card-123');
      });

      expect(unlockResult).toBe(false);
      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Unlock error' }));
    });
  });
});
