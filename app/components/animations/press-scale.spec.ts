import { usePressScale } from '@app/components/animations/press-scale';
import { act, renderHook } from '@testing-library/react-native';

describe('usePressScale', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it('returns scaleValue, pressIn, and pressOut', async () => {
    const { result } = await renderHook(() => usePressScale());

    expect(result.current.scaleValue).toBeDefined();
    expect(typeof result.current.pressIn).toBe('function');
    expect(typeof result.current.pressOut).toBe('function');
  });

  it('initializes scale value', async () => {
    const { result } = await renderHook(() => usePressScale());

    expect(result.current.scaleValue).toBeTruthy();
  });

  it('pressIn does not throw', async () => {
    const { result } = await renderHook(() => usePressScale());

    await expect(
      act(() => {
        result.current.pressIn();
        jest.advanceTimersByTime(200);
      }),
    ).resolves.toBeUndefined();
  });

  it('pressOut does not throw', async () => {
    const { result } = await renderHook(() => usePressScale());

    await expect(
      act(() => {
        result.current.pressOut();
        jest.advanceTimersByTime(100);
      }),
    ).resolves.toBeUndefined();
  });

  it('accepts custom parameters', async () => {
    const { result } = await renderHook(() => usePressScale(0.9, 300, 150));

    expect(result.current.scaleValue).toBeDefined();
  });

  it('returns stable references across renders', async () => {
    const { result, rerender } = await renderHook(() => usePressScale());

    const firstPressIn = result.current.pressIn;
    const firstPressOut = result.current.pressOut;

    await rerender(undefined);

    expect(result.current.pressIn).toBe(firstPressIn);
    expect(result.current.pressOut).toBe(firstPressOut);
  });
});
