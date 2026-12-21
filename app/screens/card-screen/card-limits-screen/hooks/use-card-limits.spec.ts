import { useCardLimits } from '@app/screens/card-screen/card-limits-screen/hooks/use-card-limits';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { graphQLErrors } from '../../../../../__tests__/helpers/apollo-errors';

const mockMutate = jest.fn();
const mockToastShow = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardUpdateLimitsMutation: () => [mockMutate],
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
        CardLimits: {
          limitMustBePositive: () => 'Limit must be greater than zero',
          limitUpdateSuccess: () => 'Limit updated successfully',
          limitUpdateError: () => 'Failed to update limit',
          invalidLimitAmount: () => 'Enter a valid amount with up to 2 decimals',
        },
      },
    },
  }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly unknown[]) => mockToastShow(...args),
}));

describe('useCardLimits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMutate.mockResolvedValue({
      data: {
        cardUpdate: { id: 'card-1', dailyLimitCents: 100000, monthlyLimitCents: 500000 },
      },
      errors: undefined,
    });
  });

  it('returns handleUpdateDailyLimit, handleUpdateMonthlyLimit, and updatingField', async () => {
    const { result } = await renderHook(() => useCardLimits('card-1'));

    expect(typeof result.current.handleUpdateDailyLimit).toBe('function');
    expect(typeof result.current.handleUpdateMonthlyLimit).toBe('function');
    expect(result.current.updatingField).toBeNull();
  });

  describe('handleUpdateDailyLimit', () => {
    it('calls mutation with dailyLimitCents', async () => {
      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('1000');
      });

      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          variables: { input: { cardId: 'card-1', dailyLimitCents: 100000 } },
        }),
      );
    });

    it('shows success toast on successful update', async () => {
      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('1000');
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Limit updated successfully',
          type: 'success',
        }),
      );
    });

    it('sets updatingField to daily during mutation', async () => {
      let resolveMutation:
        | ((value: { data: { cardUpdate: { id: string } }; errors: undefined }) => void)
        | undefined;
      mockMutate.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveMutation = resolve;
          }),
      );

      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(() => {
        result.current.handleUpdateDailyLimit('1000');
      });

      expect(result.current.updatingField).toBe('daily');

      expect(resolveMutation).toBeDefined();
      await act(async () => {
        resolveMutation?.({
          data: { cardUpdate: { id: 'card-1' } },
          errors: undefined,
        });
      });

      expect(result.current.updatingField).toBeNull();
    });

    it('resets updatingField after mutation completes', async () => {
      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('1000');
      });

      expect(result.current.updatingField).toBeNull();
    });
  });

  describe('handleUpdateMonthlyLimit', () => {
    it('calls mutation with monthlyLimitCents', async () => {
      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateMonthlyLimit('5000');
      });

      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          variables: { input: { cardId: 'card-1', monthlyLimitCents: 500000 } },
        }),
      );
    });
  });

  describe('validation', () => {
    it('rejects zero value with toast', async () => {
      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('0');
      });

      expect(mockMutate).not.toHaveBeenCalled();
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Limit must be greater than zero' }),
      );
    });

    it.each<[string, string]>([
      ['a negative amount', '-100'],
      ['a numeric prefix', '100abc'],
      ['more than two decimals', '100.505'],
    ])('saves nothing for %s and says why', async (_case, dollars) => {
      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateMonthlyLimit(dollars);
      });

      expect(mockMutate).not.toHaveBeenCalled();
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Enter a valid amount with up to 2 decimals',
        }),
      );
    });

    it('takes a comma as the decimal separator', async () => {
      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('100,50');
      });

      expect(mockMutate).toHaveBeenCalledWith({
        variables: { input: { cardId: 'card-1', dailyLimitCents: 10050 } },
      });
    });
  });

  describe('error handling', () => {
    it('shows toast on GraphQL errors', async () => {
      mockMutate.mockResolvedValue({
        data: null,
        error: graphQLErrors('Forbidden'),
      });

      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('1000');
      });

      expect(mockToastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Forbidden' }));
    });

    it('shows toast when mutation returns no data', async () => {
      mockMutate.mockResolvedValue({ data: { cardUpdate: null }, errors: undefined });

      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('1000');
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Failed to update limit' }),
      );
    });

    it('shows toast on network error', async () => {
      mockMutate.mockRejectedValue(new Error('Network failure'));

      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('1000');
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Network failure' }),
      );
    });

    it('shows the generic update error when a non-Error value is thrown', async () => {
      mockMutate.mockRejectedValue('boom');

      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateMonthlyLimit('1000');
      });

      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Failed to update limit' }),
      );
      expect(result.current.updatingField).toBeNull();
    });

    it('shows the update error when the mutation resolves without data', async () => {
      mockMutate.mockResolvedValue({ data: undefined });

      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('1000');
      });

      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Failed to update limit' }),
      );
    });

    it('resets updatingField after error', async () => {
      mockMutate.mockRejectedValue(new Error('fail'));

      const { result } = await renderHook(() => useCardLimits('card-1'));

      await act(async () => {
        await result.current.handleUpdateDailyLimit('1000');
      });

      expect(result.current.updatingField).toBeNull();
    });
  });
});
