import { PendingHourglass } from '@app/screens/receive-bitcoin-screen/incoming-transaction-splash/pending-hourglass';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';

let mockReducedMotion = false;
const mockLoopSet = jest.fn();
const mockCancelAnimation = jest.fn();
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<object>('react-native-reanimated'),
  __esModule: true,
  useReducedMotion: () => mockReducedMotion,
  // The worklets are not under test.
  useAnimatedStyle: () => ({}),
  useAnimatedProps: () => ({}),
  useSharedValue: (initial: number) => ({ value: initial, get: () => initial, set: mockLoopSet }),
  cancelAnimation: (...args: unknown[]) => mockCancelAnimation(...args),
  withRepeat: (animation: unknown, count: number) => ({ repeat: count, animation }),
  withTiming: (toValue: number, config: { duration: number }) => ({
    toValue,
    duration: config.duration,
  }),
}));

/** Each SVG element as a host element of its own name, so its props can be read. */
jest.mock('react-native-svg', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const host = (name: string) => {
    const Host = ({ children, ...props }: { children?: React.ReactNode }) =>
      ReactActual.createElement(name, props, children);
    Host.displayName = name;
    return Host;
  };
  return {
    __esModule: true,
    default: host('Svg'),
    ClipPath: host('ClipPath'),
    Defs: host('Defs'),
    G: host('G'),
    Line: host('Line'),
    Path: host('Path'),
    Rect: host('Rect'),
  };
});

describe('PendingHourglass', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReducedMotion = false;
  });

  it('draws the glass at the size and colour asked for', async () => {
    await render(<PendingHourglass size={56} color="#fff" />);

    const [svg] = screen.container.queryAll((node) => node.type === 'Svg');
    expect(svg.props).toMatchObject({ width: 56, height: 56, viewBox: '0 0 32 32' });
    const [frame] = screen.container.queryAll((node) => node.props.fillRule === 'evenodd');
    expect(frame.props.fill).toBe('#fff');
    // The two sand lines and the falling stream, in the same colour.
    const sand = screen.container.queryAll((node) => node.type === 'Rect');
    expect(sand.map((node) => node.props.fill)).toEqual(['#fff', '#fff']);
    const [stream] = screen.container.queryAll((node) => node.type === 'Line');
    expect(stream.props.stroke).toBe('#fff');
  });

  it('runs the sand in an endless four-second loop and stops it on unmount', async () => {
    const { unmount } = await render(<PendingHourglass size={56} color="#fff" />);

    expect(mockLoopSet).toHaveBeenCalledWith({
      repeat: -1,
      animation: { toValue: 1, duration: 4000 },
    });

    await unmount();
    expect(mockCancelAnimation).toHaveBeenCalledTimes(1);
  });

  it('holds the start state when reduce motion is on', async () => {
    mockReducedMotion = true;

    await render(<PendingHourglass size={56} color="#fff" />);

    expect(mockLoopSet).not.toHaveBeenCalled();
  });
});
