import SlideUpHandle from '@app/components/slide-up-handle';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

type PanEvent = { translationY: number };
type PanConfig = {
  enabled: boolean;
  onActivate: () => void;
  onUpdate: (event: PanEvent) => void;
  onDeactivate: (event: PanEvent) => void;
};

let mockPanConfig: PanConfig | undefined;

jest.mock('react-native-gesture-handler', () => ({
  usePanGesture: (config: PanConfig) => {
    mockPanConfig = config;
    return config;
  },
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}));

// Animated styles are evaluated on every render from plain shared values, so
// the computed styles can be read from the rendered tree.
jest.mock('react-native-reanimated', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const interpolate = (value: number, input: [number, number], output: [number, number]) => {
    const ratio = Math.min(Math.max((value - input[0]) / (input[1] - input[0]), 0), 1);
    return output[0] + ratio * (output[1] - output[0]);
  };
  return {
    __esModule: true,
    default: { View: RN.View },
    Extrapolation: { CLAMP: 'clamp' },
    interpolate,
    runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
    useAnimatedStyle: (updater: () => object) => updater(),
    useSharedValue: (initial: number) => ReactNs.useRef({ value: initial }).current,
    withSpring: (value: number) => value,
    withTiming: (value: number) => value,
  };
});

jest.mock('@rn-vui/themed', () => {
  const colors = { textMuted: '#999', textDisabled: '#666', surfaceInteractive: '#f5f5f5' };
  return {
    makeStyles: (fn: (...args: unknown[]) => Record<string, object>) => (props?: unknown) =>
      fn({ colors }, props ?? {}),
    useTheme: () => ({ theme: { colors, mode: 'light' } }),
  };
});

jest.mock('@app/components/atomic/blink-icon', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  return {
    BlinkIcon: ({ name, size, color }: { name: string; size: number; color: string }) =>
      ReactNs.createElement('View', { testID: `icon-${name}`, size, color }),
  };
});

type RecordedPressableProps = {
  disabled?: boolean;
  onPress: () => void;
  children: unknown;
};

/** Records the props SlideUpHandle hands its Pressable while still rendering the
 *  real one, so presses go through the real disabled/responder handling. */
const mockPressableProps = jest.fn<void, [RecordedPressableProps]>();
jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('react-native/Libraries/Components/Pressable/Pressable');
  const RecordingPressable = (props: RecordedPressableProps) => {
    mockPressableProps(props);
    return ReactNs.createElement(actual.default, props);
  };
  return { __esModule: true, default: RecordingPressable };
});

const defined = <T,>(value: T | null | undefined, what: string): T => {
  if (value === null || value === undefined) throw new Error(`${what} was not found`);
  return value;
};

const panConfig = (): PanConfig => {
  if (!mockPanConfig) throw new Error('usePanGesture was not called');
  return mockPanConfig;
};

// The jest preset mocks ActivityIndicator as an "ActivityIndicator" host element
// carrying its props.
const queryActivityIndicator = (): ReactTestInstance | null =>
  screen.container.queryAll((node) => node.type === 'ActivityIndicator')[0] ?? null;

const getActivityIndicator = (): ReactTestInstance =>
  defined(queryActivityIndicator(), 'ActivityIndicator');

// The props of the Pressable as last rendered
const pressable = (): { props: RecordedPressableProps } => ({
  props: defined(mockPressableProps.mock.lastCall?.[0], 'Pressable'),
});

// The Pressable's host View (the one with the press handlers), walking up from
// its content
const pressableHost = (): ReactTestInstance => {
  let node: ReactTestInstance | null =
    screen.queryByTestId('icon-caret-up') ?? getActivityIndicator();
  while (node && typeof node.props.onClick !== 'function') {
    node = node.parent;
  }
  return defined(node, 'Pressable host');
};

// What Home passes: the screen the handle opens.
const LABEL = 'Transaction history';

const flatStyle = (style: unknown) => StyleSheet.flatten(style as never) ?? {};

describe('SlideUpHandle', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockPanConfig = undefined;
    mockPressableProps.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders the caret icon and positions the overlay 20 above the bottom by default', async () => {
    const { toJSON } = await render(
      <SlideUpHandle accessibilityLabel={LABEL} onAction={jest.fn()} />,
    );

    const icon = screen.getByTestId('icon-caret-up');
    expect(icon.props.size).toBe(18);
    expect(icon.props.color).toBe('#999');
    expect(queryActivityIndicator()).toBeNull();

    const root = toJSON() as unknown as {
      props: { style: unknown; pointerEvents: string };
    };
    expect(root.props.pointerEvents).toBe('box-none');
    expect(flatStyle(root.props.style)).toMatchObject({
      position: 'absolute',
      bottom: 20,
    });
    expect(panConfig().enabled).toBe(true);
  });

  it('is a button named for what it opens, so a screen reader or an E2E flow can find it', async () => {
    await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={jest.fn()} />);

    expect(screen.getByRole('button', { name: LABEL })).toBeTruthy();
  });

  it('uses a custom bottom offset', async () => {
    const { toJSON } = await render(
      <SlideUpHandle accessibilityLabel={LABEL} onAction={jest.fn()} bottomOffset={64} />,
    );

    const root = toJSON() as unknown as { props: { style: unknown } };
    expect(flatStyle(root.props.style)).toMatchObject({ bottom: 64 });
  });

  it('runs the action and shows a spinner for one second when pressed', async () => {
    const onAction = jest.fn();
    await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

    await fireEvent.press(pressableHost());

    expect(onAction).toHaveBeenCalledTimes(1);
    const spinner = getActivityIndicator();
    expect(spinner.props.size).toBe('small');
    expect(spinner.props.color).toBe('#999');
    expect(screen.queryByTestId('icon-caret-up')).toBeNull();
    expect(panConfig().enabled).toBe(false);

    await act(() => {
      jest.advanceTimersByTime(999);
    });
    expect(queryActivityIndicator()).not.toBeNull();

    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(queryActivityIndicator()).toBeNull();
    expect(screen.getByTestId('icon-caret-up')).toBeTruthy();
    expect(panConfig().enabled).toBe(true);
  });

  it('ignores presses while loading', async () => {
    const onAction = jest.fn();
    await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

    await fireEvent.press(pressableHost());
    expect(pressable().props.disabled).toBe(true);
    // The Pressable is disabled, so call its handler directly to reach the guard
    await act(() => {
      pressable().props.onPress();
    });

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('clears the loading timer on unmount', async () => {
    const onAction = jest.fn();
    const { unmount } = await render(
      <SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />,
    );
    // The renderer keeps timers of its own pending under fake timers, so follow the
    // component's own one-second loading timer rather than the global timer count.
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');

    await fireEvent.press(pressableHost());
    const loadingTimerCall = setTimeoutSpy.mock.calls.findIndex(([, delay]) => delay === 1000);
    expect(loadingTimerCall).toBeGreaterThanOrEqual(0);
    const loadingTimer = setTimeoutSpy.mock.results[loadingTimerCall].value;
    expect(clearTimeoutSpy).not.toHaveBeenCalledWith(loadingTimer);
    await unmount();

    expect(clearTimeoutSpy).toHaveBeenCalledWith(loadingTimer);
  });

  it('does nothing on press and disables the gesture when disabled', async () => {
    const onAction = jest.fn();
    await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} disabled />);

    expect(panConfig().enabled).toBe(false);
    expect(pressable().props.disabled).toBe(true);

    await fireEvent.press(pressableHost());
    await act(() => {
      pressable().props.onPress();
    });

    expect(onAction).not.toHaveBeenCalled();
    expect(queryActivityIndicator()).toBeNull();
  });

  it('adds the pressed background to the icon container only while pressed', async () => {
    await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={jest.fn()} />);
    const renderContent = pressable().props.children as (state: {
      pressed: boolean;
    }) => React.ReactElement<{ style: unknown }>;

    expect(flatStyle(renderContent({ pressed: true }).props.style)).toMatchObject({
      width: 40,
      height: 40,
      backgroundColor: '#f5f5f5',
      borderRadius: 20,
    });
    expect(flatStyle(renderContent({ pressed: false }).props.style)).not.toHaveProperty(
      'borderRadius',
    );
  });

  describe('progress indicator', () => {
    const fill = () =>
      defined(
        screen.container
          .queryAll((node) => node.type === 'View')
          .find((node) => flatStyle(node.props.style).backgroundColor === '#666'),
        'progress fill',
      );
    const track = () => defined(fill().parent, 'progress track');
    // Only host elements are in the tree, so the icon's parent is the container's View
    const iconContainer = () =>
      defined(screen.getByTestId('icon-caret-up').parent, 'icon container');

    it('starts hidden and empty', async () => {
      await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={jest.fn()} />);

      expect(flatStyle(fill().props.style)).toMatchObject({ height: 0, width: '100%' });
      expect(flatStyle(track().props.style)).toMatchObject({ opacity: 0, height: 64 });
    });

    it('fills completely while loading', async () => {
      await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={jest.fn()} />);

      await fireEvent.press(pressableHost());

      expect(flatStyle(fill().props.style)).toMatchObject({ height: 64 });
    });

    it('follows the drag distance and lifts and grows the icon while active', async () => {
      const onAction = jest.fn();
      const { rerender } = await render(
        <SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />,
      );

      await act(() => {
        panConfig().onActivate();
        panConfig().onUpdate({ translationY: -40 });
      });
      await rerender(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

      expect(flatStyle(fill().props.style)).toMatchObject({ height: 32 });
      expect(flatStyle(track().props.style)).toMatchObject({ opacity: 1 });
      expect(flatStyle(iconContainer().props.style).transform).toEqual([
        { translateY: -14 },
        { scale: 1.06 },
      ]);
    });

    it('caps the drag at the full swipe distance', async () => {
      const onAction = jest.fn();
      const { rerender } = await render(
        <SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />,
      );

      await act(() => {
        panConfig().onUpdate({ translationY: -500 });
      });
      await rerender(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

      expect(flatStyle(fill().props.style)).toMatchObject({ height: 64 });
      expect(flatStyle(iconContainer().props.style).transform).toEqual([
        { translateY: -28 },
        { scale: 1 },
      ]);
    });

    it('snaps back to empty and hidden when released', async () => {
      const onAction = jest.fn();
      const { rerender } = await render(
        <SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />,
      );

      await act(() => {
        panConfig().onActivate();
        panConfig().onUpdate({ translationY: -40 });
        panConfig().onDeactivate({ translationY: -40 });
      });
      await rerender(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

      expect(flatStyle(fill().props.style)).toMatchObject({ height: 0 });
      expect(flatStyle(track().props.style)).toMatchObject({ opacity: 0 });
    });
  });

  describe('swipe gesture', () => {
    it('runs the action after a full upward swipe', async () => {
      const onAction = jest.fn();
      await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

      await act(() => {
        panConfig().onActivate();
        panConfig().onUpdate({ translationY: -120 });
        panConfig().onDeactivate({ translationY: -120 });
      });

      expect(onAction).toHaveBeenCalledTimes(1);
      expect(getActivityIndicator()).toBeTruthy();
    });

    it('counts a swipe within the completion tolerance as full', async () => {
      const onAction = jest.fn();
      await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

      await act(() => {
        panConfig().onActivate();
        panConfig().onUpdate({ translationY: -75 });
        panConfig().onDeactivate({ translationY: -75 });
      });

      expect(onAction).toHaveBeenCalledTimes(1);
    });

    it('does not run the action for a partial upward swipe', async () => {
      const onAction = jest.fn();
      await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

      await act(() => {
        panConfig().onActivate();
        panConfig().onUpdate({ translationY: -74 });
        panConfig().onDeactivate({ translationY: -74 });
      });

      expect(onAction).not.toHaveBeenCalled();
      expect(queryActivityIndicator()).toBeNull();
    });

    it('resets the drag when moving downward and does not run the action', async () => {
      const onAction = jest.fn();
      await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

      await act(() => {
        panConfig().onActivate();
        panConfig().onUpdate({ translationY: -120 });
        panConfig().onUpdate({ translationY: 10 });
        panConfig().onDeactivate({ translationY: 10 });
      });

      expect(onAction).not.toHaveBeenCalled();
    });

    it('does not run the action when released downward after a full drag', async () => {
      const onAction = jest.fn();
      await render(<SlideUpHandle accessibilityLabel={LABEL} onAction={onAction} />);

      await act(() => {
        panConfig().onUpdate({ translationY: -120 });
        panConfig().onDeactivate({ translationY: 0 });
      });

      expect(onAction).not.toHaveBeenCalled();
    });
  });
});
