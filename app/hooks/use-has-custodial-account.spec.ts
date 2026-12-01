import { useHasCustodialAccount } from '@app/hooks/use-has-custodial-account';
import { renderHook } from '@testing-library/react-native';

const mockUsePersistentStateContext = jest.fn();

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => mockUsePersistentStateContext(),
}));

describe('useHasCustodialAccount', () => {
  it('returns true when galoyAuthToken is set', async () => {
    mockUsePersistentStateContext.mockReturnValue({
      persistentState: { galoyAuthToken: 'abc123' },
    });

    const { result } = await renderHook(() => useHasCustodialAccount());

    expect(result.current).toBe(true);
  });

  it('returns false when galoyAuthToken is empty', async () => {
    mockUsePersistentStateContext.mockReturnValue({
      persistentState: { galoyAuthToken: '' },
    });

    const { result } = await renderHook(() => useHasCustodialAccount());

    expect(result.current).toBe(false);
  });
});
