import { useDropInOutAnimation } from '@app/components/animations/drop-in-out-animation';
import { act, renderHook } from '@testing-library/react-native';
import { Animated, Easing } from 'react-native';

type Composite = {
  kind: string;
  children?: unknown[];
  start: jest.Mock;
  stop: jest.Mock;
};

type Value = Animated.Value & { _value: number };

const readValue = (value: Animated.Value) => (value as Value)._value;

describe('useDropInOutAnimation', () => {
  let parallels: Composite[];

  beforeEach(() => {
    parallels = [];
    jest
      .spyOn(Animated, 'timing')
      .mockImplementation(
        (value, config) =>
          ({ kind: 'timing', value, config }) as unknown as Animated.CompositeAnimation,
      );
    jest
      .spyOn(Animated, 'spring')
      .mockImplementation(
        (value, config) =>
          ({ kind: 'spring', value, config }) as unknown as Animated.CompositeAnimation,
      );
    jest
      .spyOn(Animated, 'sequence')
      .mockImplementation(
        (children) => ({ kind: 'sequence', children }) as unknown as Animated.CompositeAnimation,
      );
    jest.spyOn(Animated, 'parallel').mockImplementation((children) => {
      const composite: Composite = {
        kind: 'parallel',
        children,
        start: jest.fn(),
        stop: jest.fn(),
      };
      parallels.push(composite);
      return composite as unknown as Animated.CompositeAnimation;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const finishEntry = async (composite: Composite) => {
    const onDone = composite.start.mock.calls[0][0] as () => void;
    await act(() => onDone());
  };

  it('uses the default options when called without arguments', async () => {
    const { result } = await renderHook(() => useDropInOutAnimation());

    expect(readValue(result.current.opacity)).toBe(0);
    expect(readValue(result.current.translateY)).toBe(-56);
    expect(parallels).toHaveLength(1);

    const [fade, drop] = parallels[0].children as [
      { config: Animated.TimingAnimationConfig },
      { children: [{ config: Animated.TimingAnimationConfig }, { config: object }] },
    ];
    expect(fade.config).toEqual({
      toValue: 1,
      duration: 144,
      delay: 0,
      easing: expect.any(Function),
      useNativeDriver: true,
    });
    expect(drop.children[0].config).toEqual({
      toValue: 5,
      duration: 180,
      delay: 0,
      easing: expect.any(Function),
      useNativeDriver: true,
    });
    expect(drop.children[1].config).toEqual({
      toValue: 0,
      stiffness: 200,
      damping: 18,
      mass: 0.6,
      velocity: 0.4,
      useNativeDriver: true,
    });
    expect(parallels[0].start).toHaveBeenCalledTimes(1);
  });

  it('passes custom options through to the entry animation', async () => {
    await renderHook(() =>
      useDropInOutAnimation({
        delay: 40,
        distance: 20,
        durationIn: 100,
        overshoot: 3,
        springStiffness: 50,
        springDamping: 7,
        springVelocity: 1,
      }),
    );

    const [fade, drop] = parallels[0].children as [
      { config: Animated.TimingAnimationConfig },
      { children: [{ config: Animated.TimingAnimationConfig }, { config: object }] },
    ];
    expect(fade.config).toMatchObject({ toValue: 1, duration: 80, delay: 40 });
    expect(drop.children[0].config).toMatchObject({
      toValue: 3,
      duration: 100,
      delay: 40,
    });
    expect(drop.children[1].config).toMatchObject({
      stiffness: 50,
      damping: 7,
      velocity: 1,
    });
  });

  it('snaps to the hidden position without animating when it was never shown', async () => {
    const { result } = await renderHook(() =>
      useDropInOutAnimation({ visible: false, distance: 30 }),
    );

    expect(parallels).toHaveLength(0);
    expect(readValue(result.current.opacity)).toBe(0);
    expect(readValue(result.current.translateY)).toBe(-30);
  });

  it('plays the exit animation when hidden after the entry finished', async () => {
    const { rerender } = await renderHook(
      ({ visible }: { visible: boolean }) =>
        useDropInOutAnimation({ visible, distance: 40, durationOut: 90 }),
      { initialProps: { visible: true } },
    );
    await finishEntry(parallels[0]);

    await rerender({ visible: false });

    expect(parallels).toHaveLength(2);
    const exit = parallels[1];
    const [fadeOut, rise] = exit.children as [
      { config: Animated.TimingAnimationConfig },
      { config: Animated.TimingAnimationConfig },
    ];
    expect(fadeOut.config).toEqual({
      toValue: 0,
      duration: 90,
      easing: expect.any(Function),
      useNativeDriver: true,
    });
    expect(rise.config).toEqual({
      toValue: -40,
      duration: 90,
      easing: expect.any(Function),
      useNativeDriver: true,
    });
    expect(exit.start).toHaveBeenCalledTimes(1);
    // Changing visibility tears down the previous entry animation.
    expect(parallels[0].stop).toHaveBeenCalledTimes(1);
  });

  it('snaps instead of animating out when hidden before the entry finished', async () => {
    const { result, rerender } = await renderHook(
      ({ visible }: { visible: boolean }) => useDropInOutAnimation({ visible }),
      { initialProps: { visible: true } },
    );

    await rerender({ visible: false });

    expect(parallels).toHaveLength(1);
    expect(readValue(result.current.translateY)).toBe(-56);
  });

  it('does not animate out twice in a row', async () => {
    const { rerender } = await renderHook(
      ({ visible, delay }: { visible: boolean; delay: number }) =>
        useDropInOutAnimation({ visible, delay }),
      { initialProps: { visible: true, delay: 0 } },
    );
    await finishEntry(parallels[0]);

    await rerender({ visible: false, delay: 0 });
    await rerender({ visible: false, delay: 10 });

    expect(parallels).toHaveLength(2);
  });

  it('uses cubic and quad easings for the entry', async () => {
    const outSpy = jest.spyOn(Easing, 'out');
    const inSpy = jest.spyOn(Easing, 'in');

    await renderHook(() => useDropInOutAnimation());

    expect(outSpy).toHaveBeenCalledWith(Easing.cubic);
    expect(inSpy).toHaveBeenCalledWith(Easing.quad);
  });

  it('stops the entry animation on unmount', async () => {
    const { unmount } = await renderHook(() => useDropInOutAnimation());

    await unmount();

    expect(parallels[0].stop).toHaveBeenCalledTimes(1);
  });
});
