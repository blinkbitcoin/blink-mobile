import { CardStatus } from '@app/graphql/generated';
import { useCardFreeze } from '@app/screens/card-screen/card-dashboard-screen/hooks/use-card-freeze';
import { act, renderHook } from '@testing-library/react-native';
import { graphQLErrors } from '../../../../../__tests__/helpers/apollo-errors';

const mockMutate = jest.fn();
const mockToastShow = jest.fn();
const mockForgetFlowLock = jest.fn();

jest.mock('@app/screens/card-screen/replace-card-screens/hooks/use-replace-card-flow', () => ({
  forgetFlowLock: (cardId: string) => mockForgetFlowLock(cardId),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardUpdateMutation: () => [mockMutate, { loading: false }],
}));

jest.mock('@app/graphql/utils', () => ({
  getErrorMessages: (
    input: readonly { message: string }[] | { errors: readonly { message: string }[] },
  ) => ('errors' in input ? input.errors : input).map((e) => e.message).join(', '),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        CardDashboard: {
          cardUpdateError: () => 'Could not update card status',
        },
      },
    },
  }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly unknown[]) => mockToastShow(...args),
}));

describe('useCardFreeze', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMutate.mockResolvedValue({
      data: { cardUpdate: { id: 'card-1', status: 'LOCKED' } },
      errors: undefined,
    });
  });

  it('returns handleFreeze and loading', async () => {
    const { result } = await renderHook(() => useCardFreeze());

    expect(typeof result.current.handleFreeze).toBe('function');
    expect(result.current.loading).toBe(false);
  });

  /** The member's own freeze takes the card over from a replacement flow left mid-way. */
  it("takes the card over from the replacement flow's lock once the change is made", async () => {
    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockForgetFlowLock).toHaveBeenCalledWith('card-1');
  });

  it("leaves the replacement flow's lock when the change fails", async () => {
    mockMutate.mockResolvedValue({ data: { cardUpdate: null }, errors: undefined });
    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockForgetFlowLock).not.toHaveBeenCalled();
  });

  it("leaves the replacement flow's lock when blink-card answers another status", async () => {
    mockMutate.mockResolvedValue({
      data: { cardUpdate: { id: 'card-1', status: 'ACTIVE' } },
      errors: undefined,
    });
    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockForgetFlowLock).not.toHaveBeenCalled();
    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Could not update card status' }),
    );
  });

  it('calls mutation with Locked status when card is Active', async () => {
    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { input: { cardId: 'card-1', status: CardStatus.Locked } },
      }),
    );
  });

  it('calls mutation with Active status when card is Locked', async () => {
    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Locked);
    });

    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { input: { cardId: 'card-1', status: CardStatus.Active } },
      }),
    );
  });

  it('includes optimistic response', async () => {
    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        optimisticResponse: {
          __typename: 'Mutation',
          cardUpdate: { __typename: 'Card', id: 'card-1', status: CardStatus.Locked },
        },
      }),
    );
  });

  it('shows toast on GraphQL errors', async () => {
    mockMutate.mockResolvedValue({
      data: null,
      error: graphQLErrors('Forbidden'),
    });

    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockToastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Forbidden' }));
  });

  it('shows toast when mutation returns no data', async () => {
    mockMutate.mockResolvedValue({ data: { cardUpdate: null }, errors: undefined });

    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Could not update card status' }),
    );
  });

  it('shows no toast when the card update succeeds', async () => {
    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockToastShow).not.toHaveBeenCalled();
  });

  it('shows the update error toast when the mutation returns no data at all', async () => {
    mockMutate.mockResolvedValue({ data: undefined });

    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Could not update card status' }),
    );
  });

  it('swallows a thrown value that is not an Error without a toast', async () => {
    // Looks off: the user gets no feedback here, while use-card-limits shows a generic toast for the same case
    mockMutate.mockRejectedValue('boom');

    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await expect(
        result.current.handleFreeze('card-1', CardStatus.Active),
      ).resolves.toBeUndefined();
    });

    expect(mockToastShow).not.toHaveBeenCalled();
  });

  it('shows toast on network error', async () => {
    mockMutate.mockRejectedValue(new Error('Network failure'));

    const { result } = await renderHook(() => useCardFreeze());

    await act(async () => {
      await result.current.handleFreeze('card-1', CardStatus.Active);
    });

    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Network failure' }),
    );
  });
});
