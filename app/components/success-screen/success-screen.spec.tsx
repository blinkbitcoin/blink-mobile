import { SUCCESS_BADGE_DURATION_MS } from '@app/components/success-badge';
import {
  SUCCESS_HOLD_MS,
  SUCCESS_SCREEN_EXIT_MS,
  SUCCESS_SCREEN_TEST_ID,
  SUCCESS_SHORT_HOLD_MS,
  SuccessScreen,
} from '@app/components/success-screen';
import { it } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { AccessibilityInfo, StyleSheet, Text, type ViewStyle } from 'react-native';
import { trigger as triggerHapticFeedback } from 'react-native-haptic-feedback';
import { getAnimatedStyle } from 'react-native-reanimated';
import type { TestInstance } from 'test-renderer';

import { ContextForScreen } from '../../../__tests__/screens/helper';

/** Reduce Motion is read once at startup, so each test sets it before rendering. */
const mockReduceMotion = { enabled: false };
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    ...actual,
    __esModule: true,
    default: actual.default,
    useReducedMotion: () => mockReduceMotion.enabled,
  };
});

/** The real badge, inside a probe that records the props it was given: only host
 *  elements are rendered. */
const mockBadgeProps = jest.fn();
jest.mock('@app/components/success-badge', () => {
  const actual = jest.requireActual('@app/components/success-badge');
  const { createElement } = jest.requireActual('react');
  return {
    ...actual,
    SuccessBadge: (props: Record<string, unknown>) => {
      mockBadgeProps(props);
      return createElement(actual.SuccessBadge, props);
    },
  };
});

const TITLE = 'Your backup phrase is correct';

const renderScreen = (props: Partial<React.ComponentProps<typeof SuccessScreen>> = {}) =>
  render(
    <ContextForScreen>
      <SuccessScreen title={TITLE} {...props} />
    </ContextForScreen>,
  );

/** The view the glow's gradient is drawn on, once there is one. */
const bloom = () =>
  screen.container.queryAll(
    (node: TestInstance) =>
      StyleSheet.flatten(node.props.style)?.experimental_backgroundImage !== undefined,
  )[0];

// reanimated types getAnimatedStyle as taking no arguments, though it reads the animated
// style off the rendered node it is given
const readAnimatedStyle = getAnimatedStyle as unknown as (node: TestInstance) => ViewStyle;

/** Matches the glow's bloom on Sent. */
const GLOW_BLOOM_MS = 600;

const layOut = async ({ width, height } = { width: 360, height: 800 }) =>
  await fireEvent(screen.getByTestId(SUCCESS_SCREEN_TEST_ID), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width, height } },
  });

const bloomScale = () => {
  const node = bloom();
  if (!node) throw new Error('no glow on screen');
  const [{ scale }] = readAnimatedStyle(node).transform as [{ scale: number }];
  return scale;
};

/** The view that slides the title and extras in. */
const slidingText = () => {
  let node = screen.getByText(TITLE).parent;
  while (node && readAnimatedStyle(node)?.opacity === undefined) node = node.parent;
  if (!node) throw new Error('no sliding view above the title');
  return node;
};

describe('SuccessScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(triggerHapticFeedback).mockClear();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    mockReduceMotion.enabled = false;
  });

  it('shows the badge, the title, the subtitle and the body', async () => {
    await renderScreen({ subtitle: 'satoshi@blink.sv', children: <Text>Body</Text> });

    expect(mockBadgeProps).toHaveBeenLastCalledWith(expect.objectContaining({ size: 49 }));
    expect(screen.getByText(TITLE)).toBeTruthy();
    expect(screen.getByText('satoshi@blink.sv')).toBeTruthy();
    expect(screen.getByText('Body')).toBeTruthy();
  });

  it('reads the title and subtitle as one header', async () => {
    await renderScreen({ subtitle: 'satoshi@blink.sv' });

    const headers = screen.getAllByRole('header');
    expect(headers).toHaveLength(1);
    expect(headers[0].props).toMatchObject({
      accessible: true,
      accessibilityLabel: `${TITLE}, satoshi@blink.sv`,
    });
  });

  it('reads the title alone as the header when there is no subtitle', async () => {
    await renderScreen();

    expect(screen.getByRole('header').props.accessibilityLabel).toBe(TITLE);
  });

  /** In a centred column Android measures a bold line at its natural width and clipped
   *  the word it wrapped: "Your backup phrase is correct" lost "correct" on device. */
  it('runs the title and subtitle the full width, so no wrapped word is clipped', async () => {
    await renderScreen({ subtitle: 'satoshi@blink.sv' });

    for (const text of [TITLE, 'satoshi@blink.sv']) {
      expect(StyleSheet.flatten(screen.getByText(text).props.style)).toMatchObject({
        width: '100%',
        textAlign: 'center',
      });
    }
  });

  it('buzzes the success haptic once as it opens, not on re-render', async () => {
    await renderScreen();
    await screen.rerender(
      <ContextForScreen>
        <SuccessScreen title={TITLE} subtitle="again" />
      </ContextForScreen>,
    );

    expect(triggerHapticFeedback).toHaveBeenCalledTimes(1);
    expect(triggerHapticFeedback).toHaveBeenCalledWith('notificationSuccess', {
      ignoreAndroidSystemSettings: true,
    });
  });

  it('stays silent when the caller already buzzed for this success', async () => {
    await renderScreen({ withHaptic: false });

    expect(triggerHapticFeedback).not.toHaveBeenCalled();
  });

  it('speaks the title and subtitle together, once', async () => {
    await renderScreen({ subtitle: 'satoshi@blink.sv' });
    await act(() => jest.runOnlyPendingTimers());

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      `${TITLE}, satoshi@blink.sv`,
    );
  });

  it('speaks the title alone when there is no subtitle', async () => {
    await renderScreen();
    await act(() => jest.runOnlyPendingTimers());

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(TITLE);
  });

  it('holds 3 s from the badge settling, not from opening', async () => {
    expect(SUCCESS_HOLD_MS).toBe(3000);
    expect(SUCCESS_SCREEN_EXIT_MS).toBe(SUCCESS_BADGE_DURATION_MS + SUCCESS_HOLD_MS);

    const onHoldEnd = jest.fn();
    await renderScreen({ onHoldEnd });

    await act(() => jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS - 1));
    expect(onHoldEnd).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(1));
    expect(onHoldEnd).toHaveBeenCalledTimes(1);
  });

  it('holds 3 s from opening with Reduce Motion, as the badge lands at once', async () => {
    mockReduceMotion.enabled = true;
    const onHoldEnd = jest.fn();
    await renderScreen({ onHoldEnd });

    await act(() => jest.advanceTimersByTime(SUCCESS_HOLD_MS - 1));
    expect(onHoldEnd).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(1));
    expect(onHoldEnd).toHaveBeenCalledTimes(1);
  });

  it("holds for the caller's hold when it sets one", async () => {
    expect(SUCCESS_SHORT_HOLD_MS).toBe(2000);

    const onHoldEnd = jest.fn();
    await renderScreen({ onHoldEnd, holdMs: SUCCESS_SHORT_HOLD_MS });

    await act(() =>
      jest.advanceTimersByTime(SUCCESS_BADGE_DURATION_MS + SUCCESS_SHORT_HOLD_MS - 1),
    );
    expect(onHoldEnd).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(1));
    expect(onHoldEnd).toHaveBeenCalledTimes(1);
  });

  it("holds the caller's hold from opening with Reduce Motion", async () => {
    mockReduceMotion.enabled = true;
    const onHoldEnd = jest.fn();
    await renderScreen({ onHoldEnd, holdMs: SUCCESS_SHORT_HOLD_MS });

    await act(() => jest.advanceTimersByTime(SUCCESS_SHORT_HOLD_MS - 1));
    expect(onHoldEnd).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(1));
    expect(onHoldEnd).toHaveBeenCalledTimes(1);
  });

  it('keeps the hold running with a screen reader on, with no Continue button', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const onHoldEnd = jest.fn();
    await renderScreen({ onHoldEnd });
    await act(async () => {});

    expect(screen.queryByRole('button')).toBeNull();

    await act(() => jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS));
    expect(onHoldEnd).toHaveBeenCalledTimes(1);
  });

  it('calls the latest handler when the caller re-renders mid-hold', async () => {
    const first = jest.fn();
    const latest = jest.fn();
    await renderScreen({ onHoldEnd: first });
    await screen.rerender(
      <ContextForScreen>
        <SuccessScreen title={TITLE} onHoldEnd={latest} />
      </ContextForScreen>,
    );

    await act(() => jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS));

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it('waits for a tap when it has actions', async () => {
    const onHoldEnd = jest.fn();
    await renderScreen({ onHoldEnd, actions: <Text>Okay</Text> });

    expect(screen.getByText('Okay')).toBeTruthy();

    await act(() => jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS * 2));
    expect(onHoldEnd).not.toHaveBeenCalled();
  });

  it('never moves on once it has left the screen', async () => {
    const onHoldEnd = jest.fn();
    await renderScreen({ onHoldEnd });
    await screen.unmount();

    await act(() => jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS));
    expect(onHoldEnd).not.toHaveBeenCalled();
  });

  it('blooms the glow from the middle of the screen once it is laid out', async () => {
    await renderScreen();
    expect(bloom()).toBeUndefined();

    await layOut();

    expect(StyleSheet.flatten(bloom()?.props.style)).toMatchObject({
      left: 180 - 800,
      top: 400 - 800,
      width: 1600,
      height: 1600,
    });
  });

  /** On a slow first open the layout landed after a bloom started at mount had run its
   *  course, and the glow only flashed. */
  it('starts the bloom when the glow is laid out, however late that is', async () => {
    await renderScreen();
    await act(() => jest.advanceTimersByTime(GLOW_BLOOM_MS));
    await layOut();

    expect(bloomScale()).toBeLessThan(0.01);

    await act(() => jest.advanceTimersByTime(GLOW_BLOOM_MS));
    expect(bloomScale()).toBe(1);
  });

  it('does not restart the bloom when the screen is laid out again', async () => {
    await renderScreen();
    await layOut();
    await act(() => jest.advanceTimersByTime(GLOW_BLOOM_MS));
    await layOut({ width: 360, height: 760 });

    expect(bloomScale()).toBe(1);
  });

  it('slides the title up 16 px into place once the check lands', async () => {
    await renderScreen();

    expect(readAnimatedStyle(slidingText())).toMatchObject({
      opacity: 0,
      transform: [{ translateY: 16 }],
    });

    await act(() => jest.advanceTimersByTime(SUCCESS_BADGE_DURATION_MS));

    expect(readAnimatedStyle(slidingText())).toMatchObject({
      opacity: 1,
      transform: [{ translateY: 0 }],
    });
  });
});
