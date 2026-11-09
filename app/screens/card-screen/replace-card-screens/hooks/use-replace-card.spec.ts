import { loadLocale } from '@app/i18n/i18n-util.sync';
import { useReplaceCard } from '@app/screens/card-screen/replace-card-screens/hooks/use-replace-card';
import { act, renderHook } from '@testing-library/react-native';

const mockMutate = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  useCardReplaceMutation: () => [mockMutate, { loading: false }],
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
        ReplaceCard: {
          errors: {
            replaceFailed: () => 'Failed to replace card. Please try again.',
          },
        },
      },
    },
  }),
}));

import { toastShow } from '@app/utils/toast';
import { graphQLErrors } from '../../../../../__tests__/helpers/apollo-errors';

describe('useReplaceCard', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  it('returns card data on successful replace', async () => {
    mockMutate.mockResolvedValue({
      data: {
        cardReplace: {
          lastFour: '4321',
          cardType: 'VIRTUAL',
          id: 'new-id',
          status: 'ACTIVE',
        },
      },
      errors: undefined,
    });

    const { result } = await renderHook(() => useReplaceCard());

    let replaceResult: { id: string; lastFour: string; cardType: string } | null = null;
    await act(async () => {
      replaceResult = await result.current.replaceCard('card-123');
    });

    expect(replaceResult).toEqual({ id: 'new-id', lastFour: '4321', cardType: 'VIRTUAL' });
    expect(mockMutate).toHaveBeenCalledWith({
      variables: { input: { cardId: 'card-123' } },
    });
  });

  it('shows toast on GraphQL errors', async () => {
    mockMutate.mockResolvedValue({
      data: null,
      error: graphQLErrors('Some error'),
    });

    const { result } = await renderHook(() => useReplaceCard());

    let replaceResult: { id: string; lastFour: string; cardType: string } | null = {
      id: '',
      lastFour: '',
      cardType: '',
    };
    await act(async () => {
      replaceResult = await result.current.replaceCard('card-123');
    });

    expect(replaceResult).toBeNull();
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Some error' }));
  });

  it('shows toast when cardReplace is null', async () => {
    mockMutate.mockResolvedValue({
      data: { cardReplace: null },
      errors: undefined,
    });

    const { result } = await renderHook(() => useReplaceCard());

    let replaceResult: { id: string; lastFour: string; cardType: string } | null = {
      id: '',
      lastFour: '',
      cardType: '',
    };
    await act(async () => {
      replaceResult = await result.current.replaceCard('card-123');
    });

    expect(replaceResult).toBeNull();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to replace card. Please try again.',
      }),
    );
  });

  it('shows toast on network error', async () => {
    mockMutate.mockRejectedValue(new Error('Network error'));

    const { result } = await renderHook(() => useReplaceCard());

    let replaceResult: { id: string; lastFour: string; cardType: string } | null = {
      id: '',
      lastFour: '',
      cardType: '',
    };
    await act(async () => {
      replaceResult = await result.current.replaceCard('card-123');
    });

    expect(replaceResult).toBeNull();
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Network error' }));
  });

  it('returns null without a toast when the mutation rejects with a non-Error value', async () => {
    mockMutate.mockRejectedValue('boom');

    const { result } = await renderHook(() => useReplaceCard());

    let replaceResult: { lastFour: string; cardType: string } | null = {
      lastFour: '',
      cardType: '',
    };
    await act(async () => {
      replaceResult = await result.current.replaceCard('card-123');
    });

    expect(replaceResult).toBeNull();
    expect(toastShow).not.toHaveBeenCalled();
  });
});
