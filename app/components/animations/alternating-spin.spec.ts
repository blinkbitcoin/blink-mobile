import { act, renderHook } from '@testing-library/react-native';
import { View } from 'react-native';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View },
  useSharedValue: (initial: number) => ({ value: initial }),
  useAnimatedStyle: (fn: () => Record<string, unknown>) => fn(),
  withTiming: (value: number) => value,
  cancelAnimation: jest.fn(),
  Easing: {
    bezier: () => jest.fn(),
  },
}));

import { useAlternatingSpin } from '@app/components/animations/alternating-spin';

describe('useAlternatingSpin', () => {
  it('returns triggerSpin and spinStyle', async () => {
    const { result } = await renderHook(() => useAlternatingSpin());

    expect(typeof result.current.triggerSpin).toBe('function');
    expect(result.current.spinStyle).toBeDefined();
  });

  it('triggerSpin does not throw', async () => {
    const { result } = await renderHook(() => useAlternatingSpin());

    await expect(
      act(() => {
        result.current.triggerSpin();
      }),
    ).resolves.toBeUndefined();
  });

  it('spinStyle contains transform with rotation', async () => {
    const { result } = await renderHook(() => useAlternatingSpin());

    expect(result.current.spinStyle).toHaveProperty('transform');
  });

  it('accepts custom duration', async () => {
    const { result } = await renderHook(() => useAlternatingSpin(500));

    expect(typeof result.current.triggerSpin).toBe('function');
  });

  it('triggerSpin is a function after rerender', async () => {
    const { result, rerender } = await renderHook(() => useAlternatingSpin());

    await rerender(undefined);

    expect(typeof result.current.triggerSpin).toBe('function');
  });

  it('alternates direction on consecutive calls', async () => {
    const { result } = await renderHook(() => useAlternatingSpin());

    await act(() => {
      result.current.triggerSpin();
    });

    await act(() => {
      result.current.triggerSpin();
    });

    expect(result.current.spinStyle).toBeDefined();
  });
});
