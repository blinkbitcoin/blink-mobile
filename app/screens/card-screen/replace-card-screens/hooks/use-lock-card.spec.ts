import { loadLocale } from '@app/i18n/i18n-util.sync';
import { useLockCard } from '@app/screens/card-screen/replace-card-screens/hooks/use-lock-card';
import { act, renderHook } from '@testing-library/react-native';

const mockMutate = jest.fn();
let mockLoading = false;
const mockReadCardStatus = jest.fn();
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
    mockReadCardStatus.mockResolvedValue('ACTIVE');
  });

  it('exposes the mutation loading state', async () => {
    mockLoading = true;

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    expect(result.current.loading).toBe(true);
  });

  it('is done when blink-card answers the card locked', async () => {
    mockMutate.mockResolvedValue({
      data: {
        cardUpdate: { id: 'card-123', status: 'LOCKED', __typename: 'Card' },
      },
      errors: undefined,
    });

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('done');
    expect(mockMutate).toHaveBeenCalledWith({
      variables: { input: { cardId: 'card-123', status: 'LOCKED' } },
    });
  });

  it('shows the error and fails on GraphQL errors', async () => {
    mockMutate.mockResolvedValue({
      data: null,
      error: graphQLErrors('Lock error'),
    });

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('failed');
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Lock error' }));
  });

  it('shows the error and fails when no card comes back', async () => {
    mockMutate.mockResolvedValue({
      data: { cardUpdate: null },
      errors: undefined,
    });

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('failed');
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to lock your card. Please try again.',
      }),
    );
  });

  it("reads the card back and fails with the error when a lost answer didn't lock it", async () => {
    mockMutate.mockRejectedValue(new Error('Network error'));

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('failed');
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Network error' }));
  });

  it('fails with the lock-failed message when something other than an Error is thrown', async () => {
    mockMutate.mockRejectedValue('boom');

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('failed');
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Failed to lock your card. Please try again.' }),
    );
  });

  it('shows the lock-failed toast when the mutation returns no data', async () => {
    mockMutate.mockResolvedValue({ data: undefined });

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('failed');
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

      const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

      let unlockResult = '';
      await act(async () => {
        unlockResult = await result.current.unlockCard('card-123');
      });

      expect(unlockResult).toBe('done');
      expect(mockMutate).toHaveBeenCalledWith({
        variables: { input: { cardId: 'card-123', status: 'ACTIVE' } },
      });
    });

    it("says the card couldn't be updated when no card comes back", async () => {
      mockMutate.mockResolvedValue({ data: { cardUpdate: null }, errors: undefined });

      const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

      let unlockResult = '';
      await act(async () => {
        unlockResult = await result.current.unlockCard('card-123');
      });

      expect(unlockResult).toBe('failed');
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Could not update card status' }),
      );
    });

    it("shows the server's error and fails on GraphQL errors", async () => {
      mockMutate.mockResolvedValue({ data: null, error: graphQLErrors('Unlock error') });

      const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

      let unlockResult = '';
      await act(async () => {
        unlockResult = await result.current.unlockCard('card-123');
      });

      expect(unlockResult).toBe('failed');
      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Unlock error' }));
    });
  });

  /** A card answered with another status wasn't changed as asked. */
  it('fails when blink-card answers with another status', async () => {
    mockMutate.mockResolvedValue({
      data: { cardUpdate: { id: 'card-123', status: 'ACTIVE', __typename: 'Card' } },
      errors: undefined,
    });

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('failed');
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Failed to lock your card. Please try again.' }),
    );
  });

  /** A lost answer, such as a timeout, may hide a change blink-card made. */
  it('reads the card back and is done, with no error, when a lost answer locked it', async () => {
    mockMutate.mockRejectedValue(new Error('Network error'));
    mockReadCardStatus.mockResolvedValue('LOCKED');

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(mockReadCardStatus).toHaveBeenCalledWith('card-123');
    expect(lockResult).toBe('done');
    expect(toastShow).not.toHaveBeenCalled();
  });

  /** blink-card refused it: nothing changed, so there is nothing to read back. */
  it("fails with blink-card's error when it refuses the change", async () => {
    mockMutate.mockRejectedValue(graphQLErrors('Card is canceled'));

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('failed');
    expect(mockReadCardStatus).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Card is canceled' }),
    );
  });

  /** The answer was lost and blink-card can't be reached to read the card back. */
  it("can't confirm a lost answer when the card can't be read back", async () => {
    mockMutate.mockRejectedValue(new Error('Network error'));
    mockReadCardStatus.mockResolvedValue(undefined);

    const { result } = await renderHook(() => useLockCard(mockReadCardStatus));

    let lockResult = '';
    await act(async () => {
      lockResult = await result.current.lockCard('card-123');
    });

    expect(lockResult).toBe('unconfirmed');
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Network error' }));
  });
});
