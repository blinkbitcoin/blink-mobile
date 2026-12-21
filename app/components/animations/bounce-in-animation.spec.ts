import { act, renderHook } from '@testing-library/react-native';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  withTiming: (toValue: number, config: Record<string, unknown>) => ({
    kind: 'timing',
    toValue,
    config,
  }),
  withSpring: (toValue: number, config: Record<string, unknown>) => ({
    kind: 'spring',
    toValue,
    config,
  }),
  withSequence: (...steps: unknown[]) => ({ kind: 'sequence', steps }),
  Easing: {
    quad: 'quad',
    out: (easing: string) => `out(${easing})`,
    inOut: (easing: string) => `inOut(${easing})`,
  },
}));

import {
  bounceInAnimation,
  useBounceInAnimation,
} from '@app/components/animations/bounce-in-animation';

type Scale = { value: unknown };

const bounceSequence = (duration: number) => ({
  kind: 'sequence',
  steps: [
    { kind: 'timing', toValue: 1.22, config: { duration, easing: 'out(quad)' } },
    { kind: 'spring', toValue: 1, config: { damping: 12, stiffness: 200 } },
  ],
});

describe('bounceInAnimation', () => {
  it('shrinks the scale then sets a timing-then-spring bounce sequence', () => {
    const writes: unknown[] = [];
    let current: unknown = 1;
    const scale = {
      get value() {
        return current;
      },
      set value(next: unknown) {
        writes.push(next);
        current = next;
      },
    };

    bounceInAnimation({ scale: scale as never, duration: 250 });

    expect(writes[0]).toBe(0.88);
    expect(writes[1]).toEqual(bounceSequence(250));
  });

  it('grows from a shrink and springs back by default', () => {
    const scale = { value: 1 };

    bounceInAnimation({ scale: scale as never, duration: 120 });

    expect(scale.value).toEqual(bounceSequence(120));
  });

  it('grows, shrinks and comes back to size once for a single bounce', () => {
    const scale = { value: 1 };

    bounceInAnimation({
      scale: scale as never,
      duration: 80,
      isSingleBounce: true,
      peak: 1.3,
    });

    const step = { duration: 80, easing: 'inOut(quad)' };
    expect(scale.value).toEqual({
      kind: 'sequence',
      steps: [
        { kind: 'timing', toValue: 1.3, config: step },
        { kind: 'timing', toValue: 0.88, config: step },
        { kind: 'timing', toValue: 1, config: step },
      ],
    });
  });
});

describe('useBounceInAnimation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  type Props = { isFocused: boolean; visible: boolean; delay?: number };

  const setup = async (initial: Props, scale: Scale = { value: 5 }) => {
    const hook = await renderHook(
      ({ isFocused, visible, delay = 100 }: Props) =>
        useBounceInAnimation({
          isFocused,
          visible,
          scale: scale as never,
          delay,
          duration: 300,
        }),
      { initialProps: initial },
    );
    return { ...hook, scale };
  };

  it('renders after the delay and starts the bounce when focused and visible', async () => {
    const { result, scale } = await setup({ isFocused: true, visible: true });

    expect(result.current).toBe(false);

    await act(() => {
      jest.advanceTimersByTime(99);
    });
    expect(result.current).toBe(false);

    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);
    expect(scale.value).toEqual(bounceSequence(300));
  });

  it('stays hidden and resets the scale while the screen is not focused', async () => {
    const { result, scale } = await setup({ isFocused: false, visible: true });

    await act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(false);
    expect(scale.value).toBe(1);
  });

  it('stays hidden and resets the scale while not visible', async () => {
    const { result, scale } = await setup({ isFocused: true, visible: false });

    await act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(false);
    expect(scale.value).toBe(1);
  });

  it('bounces again when visibility is re-enabled on a focused screen', async () => {
    const { result, rerender, scale } = await setup({ isFocused: true, visible: true });

    await act(() => {
      jest.runAllTimers();
    });
    expect(result.current).toBe(true);

    await rerender({ isFocused: true, visible: false });
    expect(result.current).toBe(false);
    expect(scale.value).toBe(1);

    await rerender({ isFocused: true, visible: true });
    expect(result.current).toBe(false);

    await act(() => {
      jest.runAllTimers();
    });
    expect(result.current).toBe(true);
    expect(scale.value).toEqual(bounceSequence(300));
  });

  it('bounces when the screen regains focus', async () => {
    const { result, rerender } = await setup({ isFocused: false, visible: true });

    await rerender({ isFocused: true, visible: true });
    await act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(true);
  });

  it('does not restart the bounce when an unrelated dependency changes', async () => {
    const { result, rerender, scale } = await setup({ isFocused: true, visible: true });

    await act(() => {
      jest.runAllTimers();
    });
    scale.value = 'settled';

    await rerender({ isFocused: true, visible: true, delay: 500 });
    await act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(true);
    expect(scale.value).toBe('settled');
  });

  it('cancels a pending bounce when hidden before the delay elapses', async () => {
    const { result, rerender, scale } = await setup({ isFocused: true, visible: true });

    await rerender({ isFocused: true, visible: false });
    await act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(false);
    expect(scale.value).toBe(1);
  });

  it('clears the pending timer on unmount', async () => {
    const { unmount, scale } = await setup({ isFocused: true, visible: true });

    await unmount();
    // Nothing is mounted any more, so no act(): v14's async act schedules its own
    // flush timers, which would be counted below.
    jest.runAllTimers();

    expect(jest.getTimerCount()).toBe(0);
    expect(scale.value).toBe(5);
  });
});
