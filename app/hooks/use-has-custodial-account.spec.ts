import { useHasCustodialAccount } from '@app/hooks/use-has-custodial-account';
import { renderHook } from '@testing-library/react-native';

const mockUsePersistentStateContext = jest.fn();

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => mockUsePersistentStateContext(),
}));

describe('useHasCustodialAccount', () => {
  it('returns true when blinkAuthToken is set', async () => {
    mockUsePersistentStateContext.mockReturnValue({
      persistentState: { blinkAuthToken: 'abc123' },
    });

    const { result } = await renderHook(() => useHasCustodialAccount());

    expect(result.current).toBe(true);
  });

  it('returns false when blinkAuthToken is empty', async () => {
    mockUsePersistentStateContext.mockReturnValue({
      persistentState: { blinkAuthToken: '' },
    });

    const { result } = await renderHook(() => useHasCustodialAccount());

    expect(result.current).toBe(false);
  });
});
