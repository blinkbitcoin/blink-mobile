import { useSecretMenuTrigger } from '@app/hooks/use-secret-menu-trigger';
import { act, renderHook } from '@testing-library/react-native';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

describe('useSecretMenuTrigger', () => {
  const originalDev = __DEV__;
  const setDev = (value: boolean) => {
    (global as unknown as { __DEV__: boolean }).__DEV__ = value;
  };

  beforeEach(() => {
    mockNavigate.mockClear();
  });

  afterEach(() => {
    setDev(originalDev);
  });

  const tapTimes = async (times: number) => {
    const { result } = await renderHook(() => useSecretMenuTrigger());
    for (let i = 0; i < times; i += 1) {
      await act(() => result.current());
    }
  };

  it('navigates to the developer screen after three taps in development builds', async () => {
    setDev(true);

    await tapTimes(3);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('developerScreen');
  });

  it('does not navigate before the third tap in development builds', async () => {
    setDev(true);

    await tapTimes(2);

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('does not navigate after three taps in release builds', async () => {
    setDev(false);

    await tapTimes(3);

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('resets the tap count after navigating, so the next tap does not re-trigger', async () => {
    setDev(true);

    await tapTimes(4);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });
});
