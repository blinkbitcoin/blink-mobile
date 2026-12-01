import { act, renderHook } from '@testing-library/react-hooks';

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
});

describe('useBounceInAnimation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  type Props = { isFocused: boolean; visible: boolean; delay?: number };

  const setup = (initial: Props, scale: Scale = { value: 5 }) => {
    const hook = renderHook(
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

  it('renders after the delay and starts the bounce when focused and visible', () => {
    const { result, scale } = setup({ isFocused: true, visible: true });

    expect(result.current).toBe(false);

    act(() => {
      jest.advanceTimersByTime(99);
    });
    expect(result.current).toBe(false);

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);
    expect(scale.value).toEqual(bounceSequence(300));
  });

  it('stays hidden and resets the scale while the screen is not focused', () => {
    const { result, scale } = setup({ isFocused: false, visible: true });

    act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(false);
    expect(scale.value).toBe(1);
  });

  it('stays hidden and resets the scale while not visible', () => {
    const { result, scale } = setup({ isFocused: true, visible: false });

    act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(false);
    expect(scale.value).toBe(1);
  });

  it('bounces again when visibility is re-enabled on a focused screen', () => {
    const { result, rerender, scale } = setup({ isFocused: true, visible: true });

    act(() => {
      jest.runAllTimers();
    });
    expect(result.current).toBe(true);

    rerender({ isFocused: true, visible: false });
    expect(result.current).toBe(false);
    expect(scale.value).toBe(1);

    rerender({ isFocused: true, visible: true });
    expect(result.current).toBe(false);

    act(() => {
      jest.runAllTimers();
    });
    expect(result.current).toBe(true);
    expect(scale.value).toEqual(bounceSequence(300));
  });

  it('bounces when the screen regains focus', () => {
    const { result, rerender } = setup({ isFocused: false, visible: true });

    rerender({ isFocused: true, visible: true });
    act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(true);
  });

  it('does not restart the bounce when an unrelated dependency changes', () => {
    const { result, rerender, scale } = setup({ isFocused: true, visible: true });

    act(() => {
      jest.runAllTimers();
    });
    scale.value = 'settled';

    rerender({ isFocused: true, visible: true, delay: 500 });
    act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(true);
    expect(scale.value).toBe('settled');
  });

  it('cancels a pending bounce when hidden before the delay elapses', () => {
    const { result, rerender, scale } = setup({ isFocused: true, visible: true });

    rerender({ isFocused: true, visible: false });
    act(() => {
      jest.runAllTimers();
    });

    expect(result.current).toBe(false);
    expect(scale.value).toBe(1);
  });

  it('clears the pending timer on unmount', () => {
    const { unmount, scale } = setup({ isFocused: true, visible: true });

    unmount();
    act(() => {
      jest.runAllTimers();
    });

    expect(jest.getTimerCount()).toBe(0);
    expect(scale.value).toBe(5);
  });
});
