import {
  SENT_HOLD_MS,
  SENT_TIMELINE_MS,
  useSentTransition,
} from '@app/screens/send-bitcoin-screen/review/use-sent-transition';
import { sentHeroGrowth } from '@app/screens/send-bitcoin-screen/send-hero';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import React, { useLayoutEffect } from 'react';
import {
  AccessibilityInfo,
  AppState,
  type AppStateStatus,
  BackHandler,
  type HostInstance,
  View,
} from 'react-native';
import Animated, { getAnimatedStyle } from 'react-native-reanimated';

import { measurableNativeViews } from '../../../../__tests__/helpers/native-view-refs';

type Listener = () => void;

const mockNavigation = {
  setOptions: jest.fn(),
  isFocused: jest.fn(() => true),
  listeners: {} as Record<string, Listener[]>,
  addListener: jest.fn((event: string, listener: Listener) => {
    mockNavigation.listeners[event] = mockNavigation.listeners[event] ?? [];
    const listeners = mockNavigation.listeners[event];
    listeners.push(listener);
    return () => listeners.splice(listeners.indexOf(listener), 1);
  }),
};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

/** What a hardware back hands its handlers on Android. */
const BACK_PRESS = { type: 'hardwareBackPress', timeStamp: 0 };

const AMOUNTS = { primaryAmount: '$10.00', hasSecondaryAmount: true };
/** The glow's bloom on Sent. */
const GLOW_BLOOM_MS = 600;

let appStateListeners: ((state: AppStateStatus) => void)[] = [];

const setAppState = async (state: AppStateStatus) => {
  Object.defineProperty(AppState, 'currentState', { value: state, configurable: true });
  await act(() => {
    for (const listener of appStateListeners) listener(state);
  });
};

const emitNavigation = async (event: 'focus' | 'blur') =>
  await act(() => {
    for (const listener of mockNavigation.listeners[event] ?? []) listener();
  });

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

// reanimated types getAnimatedStyle as taking no arguments, though it reads the
// animated style off the rendered node it is given
const readAnimatedStyle = getAnimatedStyle as unknown as (node: unknown) => object;

const progressOf = (transition: ReturnType<typeof useSentTransition>) => ({
  hero: transition.heroProgress.value,
  glow: transition.glowProgress.value,
});

describe('useSentTransition', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    /** React Native's mock is a bare jest.fn, which restoreAllMocks leaves as the last case
     *  set it: one case's screen reader would otherwise stay on for every case after it. */
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    mockNavigation.listeners = {};
    mockNavigation.isFocused.mockReturnValue(true);
    appStateListeners = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      appStateListeners.push(listener);
      return {
        remove: () => {
          appStateListeners = appStateListeners.filter((other) => other !== listener);
        },
      };
    });
    Object.defineProperty(AppState, 'currentState', {
      value: 'active',
      configurable: true,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const renderTransition = () => renderHook(() => useSentTransition());

  const playSent = async (result: { current: ReturnType<typeof useSentTransition> }) => {
    await act(async () => {
      await result.current.playSent(AMOUNTS);
    });
  };

  it('plays Sent through to the end while the app is in front', async () => {
    const { result } = await renderTransition();

    await playSent(result);
    expect(result.current.isSent).toBe(true);
    expect(result.current.sentPlay).toBeGreaterThan(0);

    await advance(SENT_TIMELINE_MS);
    expect(progressOf(result.current)).toEqual({ hero: 1, glow: 1 });
  });

  it('stops a play the app leaves mid-way, and shows Sent at its end on return', async () => {
    const { result } = await renderTransition();

    await playSent(result);
    const firstPlay = result.current.sentPlay;
    await advance(SENT_TIMELINE_MS / 4);

    await setAppState('background');
    await advance(SENT_TIMELINE_MS * 4);
    expect(result.current.isSent).toBe(true);
    expect(result.current.isAtEnd).toBe(false);

    await setAppState('active');
    await act(async () => {});
    expect(result.current.sentPlay).toBeGreaterThan(firstPlay);
    expect(result.current.isAtEnd).toBe(true);
    expect(progressOf(result.current)).toEqual({ hero: 1, glow: 1 });
  });

  it('leaves a settled Sent as it is when the app leaves', async () => {
    const { result } = await renderTransition();

    await playSent(result);
    await advance(SENT_TIMELINE_MS);
    const settledPlay = result.current.sentPlay;

    await setAppState('background');
    await setAppState('active');
    await act(async () => {});

    expect(result.current.sentPlay).toBe(settledPlay);
    expect(result.current.isAtEnd).toBe(false);
    expect(progressOf(result.current)).toEqual({ hero: 1, glow: 1 });
  });

  it('holds a payment that lands while the app is away, and shows it at its end on return', async () => {
    Object.defineProperty(AppState, 'currentState', {
      value: 'background',
      configurable: true,
    });
    const { result } = await renderTransition();

    await playSent(result);
    expect(result.current.isSent).toBe(true);
    expect(result.current.sentPlay).toBe(0);
    await advance(SENT_TIMELINE_MS);
    expect(progressOf(result.current)).toEqual({ hero: 0, glow: 0 });

    await setAppState('active');
    await act(async () => {});
    expect(result.current.sentPlay).toBeGreaterThan(0);
    expect(result.current.isAtEnd).toBe(true);
    expect(progressOf(result.current)).toEqual({ hero: 1, glow: 1 });
  });

  it('waits out the lock screen, then shows Sent at its end once review is back in front', async () => {
    const { result } = await renderTransition();

    await playSent(result);
    await advance(SENT_TIMELINE_MS / 4);

    await setAppState('background');
    mockNavigation.isFocused.mockReturnValue(false);
    await setAppState('active');
    await emitNavigation('blur');
    await act(async () => {});
    expect(result.current.isAtEnd).toBe(false);

    mockNavigation.isFocused.mockReturnValue(true);
    await emitNavigation('focus');
    await act(async () => {});
    expect(result.current.isAtEnd).toBe(true);
    expect(progressOf(result.current)).toEqual({ hero: 1, glow: 1 });
  });

  it('shows Sent at its end once a lock screen that covered it mid-way goes', async () => {
    const { result } = await renderTransition();

    await playSent(result);
    await advance(SENT_TIMELINE_MS / 4);

    mockNavigation.isFocused.mockReturnValue(false);
    await emitNavigation('blur');
    await advance(SENT_TIMELINE_MS * 4);
    expect(result.current.isAtEnd).toBe(false);

    mockNavigation.isFocused.mockReturnValue(true);
    await emitNavigation('focus');
    await act(async () => {});
    expect(result.current.isAtEnd).toBe(true);
    expect(progressOf(result.current)).toEqual({ hero: 1, glow: 1 });
  });

  describe('hand-over to the receipt', () => {
    const renderWithHold = async () => {
      const onHoldEnd = jest.fn();
      const rendered = await renderHook(() => useSentTransition({ onHoldEnd }));
      return { ...rendered, onHoldEnd };
    };

    it('opens the receipt once a settled Sent has held for the hold time', async () => {
      const { result, onHoldEnd } = await renderWithHold();

      await playSent(result);
      await advance(SENT_TIMELINE_MS + SENT_HOLD_MS - 1);
      expect(onHoldEnd).not.toHaveBeenCalled();

      await advance(1);
      expect(onHoldEnd).toHaveBeenCalledTimes(1);
    });

    it('stops the hold while the app is away, and starts it over on return', async () => {
      const { result, onHoldEnd } = await renderWithHold();

      await playSent(result);
      await advance(SENT_TIMELINE_MS + SENT_HOLD_MS / 2);

      await setAppState('background');
      await advance(SENT_HOLD_MS * 4);
      expect(onHoldEnd).not.toHaveBeenCalled();

      await setAppState('active');
      await advance(SENT_HOLD_MS - 1);
      expect(onHoldEnd).not.toHaveBeenCalled();

      await advance(1);
      expect(onHoldEnd).toHaveBeenCalledTimes(1);
    });

    it('stops the hold under the lock screen', async () => {
      const { result, onHoldEnd } = await renderWithHold();

      await playSent(result);
      await advance(SENT_TIMELINE_MS);

      mockNavigation.isFocused.mockReturnValue(false);
      await emitNavigation('blur');
      await advance(SENT_HOLD_MS * 2);
      expect(onHoldEnd).not.toHaveBeenCalled();

      mockNavigation.isFocused.mockReturnValue(true);
      await emitNavigation('focus');
      await advance(SENT_HOLD_MS);
      expect(onHoldEnd).toHaveBeenCalledTimes(1);
    });

    /** A timer would move the screen away while a screen-reader user finds Receipt and
     *  Close, so Sent holds until they tap. */
    it('holds for good while a screen reader is on', async () => {
      jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
      const { result, onHoldEnd } = await renderWithHold();
      await act(async () => {});

      await playSent(result);
      await advance(SENT_TIMELINE_MS + SENT_HOLD_MS * 10);

      expect(onHoldEnd).not.toHaveBeenCalled();
    });

    it('stops the hold when a screen reader is turned on during it', async () => {
      let onScreenReaderChanged: (isOn: boolean) => void = () => {};
      jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((
        event: string,
        listener: (isOn: boolean) => void,
      ) => {
        if (event === 'screenReaderChanged') onScreenReaderChanged = listener;
        return { remove: jest.fn() };
      }) as unknown as typeof AccessibilityInfo.addEventListener);
      const { result, onHoldEnd } = await renderWithHold();

      await playSent(result);
      await advance(SENT_TIMELINE_MS + SENT_HOLD_MS / 2);
      await act(() => onScreenReaderChanged(true));
      await advance(SENT_HOLD_MS * 10);

      expect(onHoldEnd).not.toHaveBeenCalled();
    });
  });
  describe('while Sent holds', () => {
    const backPressHandlers = () =>
      jest
        .mocked(BackHandler.addEventListener)
        .mock.calls.filter(([event]) => event === 'hardwareBackPress')
        .map(
          ([, handler]) =>
            () =>
              handler(BACK_PRESS),
        );

    beforeEach(() => {
      jest.spyOn(BackHandler, 'addEventListener');
    });

    /** A back the sender takes, as navigation hands it to `beforeRemove`. */
    const tryToLeave = async (type: string) => {
      const event = { data: { action: { type } }, preventDefault: jest.fn() };
      await act(() => {
        for (const listener of mockNavigation.listeners.beforeRemove ?? []) {
          (listener as unknown as (e: typeof event) => void)(event);
        }
      });
      return event.preventDefault;
    };

    it('leaves back alone on review', async () => {
      await renderTransition();

      expect(backPressHandlers().map((handler) => handler())).toEqual([false]);
      expect(await tryToLeave('GO_BACK')).not.toHaveBeenCalled();
      expect(mockNavigation.setOptions).not.toHaveBeenCalled();
    });

    /** Sent measures the screen before it draws, and a native measurement can be slow.
     *  The payment has landed by then, so back is shut the moment success is accepted. */
    it('shuts back the moment the payment is accepted, while Sent is still measuring', async () => {
      const { result } = await renderTransition();
      /** A view whose measurement never answers, so Sent stays measuring. */
      const unanswered = { measureInWindow: jest.fn() } as unknown as HostInstance;
      (result.current.stageRef as { current: HostInstance | null }).current = unanswered;

      await act(() => {
        result.current.playSent(AMOUNTS);
      });

      expect(result.current.isSent).toBe(false);
      expect(backPressHandlers().map((handler) => handler())).toEqual([true]);
      expect(await tryToLeave('GO_BACK')).toHaveBeenCalledTimes(1);
      expect(await tryToLeave('POP')).toHaveBeenCalledTimes(1);
      expect(mockNavigation.setOptions).toHaveBeenCalledWith({ gestureEnabled: false });
    });

    /** Receipt resets the stack and Close pops to Home: neither is a back. */
    it('lets Receipt and Close leave while Sent holds', async () => {
      const { result } = await renderTransition();

      await playSent(result);

      expect(await tryToLeave('RESET')).not.toHaveBeenCalled();
      expect(await tryToLeave('POP_TO_TOP')).not.toHaveBeenCalled();
    });

    /** The actions are the way out: back would land on a review that already paid. */
    it('blocks the swipe back and swallows the hardware back', async () => {
      const { result } = await renderTransition();

      await playSent(result);

      expect(mockNavigation.setOptions).toHaveBeenCalledWith({ gestureEnabled: false });
      const handlers = backPressHandlers();
      expect(handlers).toHaveLength(1);
      expect(handlers[0]()).toBe(true);
      expect(await tryToLeave('GO_BACK')).toHaveBeenCalledTimes(1);
    });

    it('lets the hardware back go once review is gone', async () => {
      const remove = jest.fn();
      jest.mocked(BackHandler.addEventListener).mockReturnValue({ remove });
      const { result, unmount } = await renderTransition();

      await playSent(result);
      await unmount();

      expect(remove).toHaveBeenCalledTimes(1);
    });

    it('does not open the receipt after review is gone', async () => {
      const onHoldEnd = jest.fn();
      const { result, unmount } = await renderHook(() => useSentTransition({ onHoldEnd }));

      await playSent(result);
      await unmount();
      await advance(SENT_TIMELINE_MS + SENT_HOLD_MS * 2);

      expect(onHoldEnd).not.toHaveBeenCalled();
    });
  });

  /** iOS sits in inactive under Control Centre, Siri, the app switcher and the start of a
   *  lock: review is covered there as much as in the background. */
  describe('while iOS covers review', () => {
    it('stops a play that inactive interrupts, and shows Sent at its end on return', async () => {
      const { result } = await renderTransition();

      await playSent(result);
      await advance(SENT_TIMELINE_MS / 4);
      await setAppState('inactive');
      expect(result.current.isAtEnd).toBe(false);

      await setAppState('active');
      await act(async () => {});
      expect(result.current.isAtEnd).toBe(true);
      expect(progressOf(result.current)).toEqual({ hero: 1, glow: 1 });
    });

    it('stops the hold while inactive, and starts it over on return', async () => {
      const onHoldEnd = jest.fn();
      const { result } = await renderHook(() => useSentTransition({ onHoldEnd }));

      await playSent(result);
      await advance(SENT_TIMELINE_MS + SENT_HOLD_MS / 2);
      await setAppState('inactive');
      await advance(SENT_HOLD_MS * 4);
      expect(onHoldEnd).not.toHaveBeenCalled();

      await setAppState('active');
      await advance(SENT_HOLD_MS - 1);
      expect(onHoldEnd).not.toHaveBeenCalled();
      await advance(1);
      expect(onHoldEnd).toHaveBeenCalledTimes(1);
    });
  });

  describe('Receipt and Close', () => {
    const ACTIONS_DELAY_MS = 500;

    it('stay out of reach on review', async () => {
      const { result } = await renderTransition();

      expect(result.current.areActionsLive).toBe(false);
    });

    it('go live as they start to fade in, not while invisible', async () => {
      const { result } = await renderTransition();

      await playSent(result);
      await advance(ACTIONS_DELAY_MS - 1);
      expect(result.current.areActionsLive).toBe(false);

      await advance(1);
      expect(result.current.areActionsLive).toBe(true);
    });

    it('are live the moment a cut-off Sent comes back at its end', async () => {
      const { result } = await renderTransition();

      await playSent(result);
      await advance(ACTIONS_DELAY_MS / 2);
      await setAppState('background');
      await setAppState('active');
      await act(async () => {});

      expect(result.current.areActionsLive).toBe(true);
    });

    it('stay out of reach while a payment that landed away waits for the sender', async () => {
      Object.defineProperty(AppState, 'currentState', {
        value: 'background',
        configurable: true,
      });
      const { result } = await renderTransition();

      await playSent(result);
      await advance(ACTIONS_DELAY_MS * 4);

      expect(result.current.isSent).toBe(true);
      expect(result.current.areActionsLive).toBe(false);

      await setAppState('active');
      await act(async () => {});
      expect(result.current.areActionsLive).toBe(true);
    });
  });

  /** Each platform hides from its own screen reader by its own prop, so both are read. */
  describe('what dissolves into Sent', () => {
    it('stays in the accessibility tree on review', async () => {
      const { result } = await renderTransition();

      expect(result.current.goneWhenSent.accessibilityElementsHidden).toBe(false);
      expect(result.current.goneWhenSent.importantForAccessibility).toBe('auto');
    });

    it('leaves the accessibility tree on both platforms once Sent plays', async () => {
      const { result } = await renderTransition();

      await playSent(result);

      expect(result.current.goneWhenSent.accessibilityElementsHidden).toBe(true);
      expect(result.current.goneWhenSent.importantForAccessibility).toBe('no-hide-descendants');
    });

    it('leaves it as soon as the payment lands, even while Sent waits for the sender', async () => {
      Object.defineProperty(AppState, 'currentState', {
        value: 'background',
        configurable: true,
      });
      const { result } = await renderTransition();

      await playSent(result);

      expect(result.current.sentPlay).toBe(0);
      expect(result.current.goneWhenSent.accessibilityElementsHidden).toBe(true);
      expect(result.current.goneWhenSent.importantForAccessibility).toBe('no-hide-descendants');
    });
  });

  describe('centring the hero', () => {
    const STAGE = { x: 0, y: 0, width: 360, height: 800 };
    const HERO = { x: 0, y: 120, width: 360, height: 110 };

    /** The hook's refs on real views, so the hero's travel can be read off its style. The
     *  glow mounts once its frame is set, as on review, and `onGlowCommit` runs as it does. */
    const renderStage = async ({ onGlowCommit }: { onGlowCommit?: () => void } = {}) => {
      const transition: { current?: ReturnType<typeof useSentTransition> } = {};
      const Glow = () => {
        useLayoutEffect(() => onGlowCommit?.(), []);
        return null;
      };
      const Stage = () => {
        const sent = useSentTransition();
        transition.current = sent;
        return React.createElement(
          View,
          { ref: sent.stageRef, testID: 'stage' },
          React.createElement(Animated.View, {
            ref: sent.heroRef,
            testID: 'hero',
            style: sent.heroStyle,
          }),
          sent.glowFrame ? React.createElement(Glow) : null,
        );
      };
      await render(React.createElement(Stage));
      return transition as { current: ReturnType<typeof useSentTransition> };
    };

    /** Each native view answers with its own frame, read off its test ID. */
    const answerMeasurements = () => {
      for (const { node, ref } of measurableNativeViews()) {
        const frame = node.props.testID === 'stage' ? STAGE : HERO;
        // Its own mock, not the one every mocked view shares on its prototype.
        ref.measureInWindow = jest.fn((callback) =>
          callback(frame.x, frame.y, frame.width, frame.height),
        );
      }
    };

    const measureCount = () =>
      measurableNativeViews().reduce(
        (count, { ref }) => count + ref.measureInWindow.mock.calls.length,
        0,
      );

    it("blooms the glow from the middle of the screen, out to the screen's height", async () => {
      const transition = await renderStage();
      answerMeasurements();

      await playSent(transition);

      expect(transition.current.glowFrame).toEqual({
        centerX: STAGE.width / 2,
        centerY: STAGE.height / 2,
        radius: STAGE.height,
      });
    });

    /** On a slow first play the commit that mounts the glow took most of the bloom, and the
     *  glow only flashed its end. */
    it('starts the bloom once the glow is on screen, however long its commit takes', async () => {
      const transition = await renderStage({
        onGlowCommit: () => jest.advanceTimersByTime(GLOW_BLOOM_MS),
      });
      answerMeasurements();

      await playSent(transition);
      expect(transition.current.glowProgress.value).toBeLessThan(0.01);

      await advance(GLOW_BLOOM_MS);
      expect(transition.current.glowProgress.value).toBe(1);
    });

    /** The hero has moved part of the way by then, so it is not measured again: its
     *  travel from the first measurement stands. */
    it('comes back from a cut-off play with the glow bloomed and the hero centred', async () => {
      const transition = await renderStage();
      answerMeasurements();

      await playSent(transition);
      await advance(GLOW_BLOOM_MS / 2);
      expect(transition.current.glowProgress.value).toBeLessThan(1);
      const measureCalls = measureCount();
      expect(measureCalls).toBeGreaterThan(0);

      await setAppState('background');
      await setAppState('active');
      await act(async () => {});

      expect(transition.current.glowProgress.value).toBe(1);
      const grownHeight = HERO.height + sentHeroGrowth(AMOUNTS);
      const travel = STAGE.height / 2 - (HERO.y - STAGE.y + grownHeight / 2);
      expect(readAnimatedStyle(screen.getByTestId('hero'))).toMatchObject({
        transform: [{ translateY: travel }],
      });
      expect(measureCount()).toBe(measureCalls);
    });

    /** The timeline counts from the commit that mounts the glow and the badge, so a commit
     *  slower than the whole timeline still leaves a play under way to be cut off. */
    it('still cuts off a play whose glow took longer than the timeline to mount', async () => {
      const transition = await renderStage({
        onGlowCommit: () => jest.advanceTimersByTime(SENT_TIMELINE_MS + 1),
      });
      answerMeasurements();

      await playSent(transition);
      await setAppState('background');
      await setAppState('active');
      await act(async () => {});

      expect(transition.current.isAtEnd).toBe(true);
      expect(transition.current.glowProgress.value).toBe(1);
    });

    it('lands the grown hero on the middle of the screen', async () => {
      const transition = await renderStage();
      answerMeasurements();

      await playSent(transition);
      await advance(SENT_TIMELINE_MS);

      const grownHeight = HERO.height + sentHeroGrowth(AMOUNTS);
      const travel = STAGE.height / 2 - (HERO.y - STAGE.y + grownHeight / 2);
      expect(readAnimatedStyle(screen.getByTestId('hero'))).toMatchObject({
        transform: [{ translateY: travel }],
      });
    });

    it('still plays Sent where the screen cannot be measured, with no glow', async () => {
      const { result } = await renderTransition();

      await playSent(result);
      await advance(SENT_TIMELINE_MS);

      expect(result.current.glowFrame).toBeUndefined();
      expect(progressOf(result.current)).toEqual({ hero: 1, glow: 1 });
    });
  });
});
