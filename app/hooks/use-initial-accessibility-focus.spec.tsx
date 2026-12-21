import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import {
  INITIAL_FOCUS_DELAY_MS,
  useInitialAccessibilityFocus,
} from '@app/hooks/use-initial-accessibility-focus';
import { act, render, renderHook } from '@testing-library/react-native';
import { createRef, type RefObject, useRef } from 'react';
import { AccessibilityInfo, type HostInstance } from 'react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(callback, [callback]);
  },
}));

jest.mock('@rn-vui/themed', () => ({
  ...jest.requireActual('@rn-vui/themed'),
  useTheme: () => ({ theme: { colors: { white: '#fff' } } }),
  makeStyles: () => () => ({}),
}));

const mockIsScreenReaderEnabled = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled');
const mockSendAccessibilityEvent = jest
  .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
  .mockImplementation(() => undefined);

/** A ref holding a stand-in for the native node the screen reader moves to. */
const nodeRef = (name: string) => ({ current: { name } as unknown as HostInstance });

/** Runs out the delay, then lets the screen reader check resolve. */
const passDelay = async () => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(INITIAL_FOCUS_DELAY_MS);
  });
};

describe('useInitialAccessibilityFocus', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockIsScreenReaderEnabled.mockResolvedValue(true);
    mockSendAccessibilityEvent.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('moves screen reader focus to the target once the screen has settled', async () => {
    const target = nodeRef('next');
    await renderHook(() => useInitialAccessibilityFocus(target));

    expect(mockSendAccessibilityEvent).not.toHaveBeenCalled();
    await passDelay();

    expect(mockSendAccessibilityEvent).toHaveBeenCalledTimes(1);
    expect(mockSendAccessibilityEvent).toHaveBeenCalledWith(target.current, 'focus');
  });

  it('leaves focus alone when no screen reader runs', async () => {
    mockIsScreenReaderEnabled.mockResolvedValue(false);
    await renderHook(() => useInitialAccessibilityFocus(nodeRef('next')));

    await passDelay();

    expect(mockSendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it("does nothing when the target isn't on screen", async () => {
    await renderHook(() => useInitialAccessibilityFocus({ current: null }));

    await passDelay();

    expect(mockSendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('keeps the first target when it changes before the delay ends', async () => {
    const keypad = nodeRef('keypad');
    const { rerender } = await renderHook(
      ({ target }: { target: RefObject<HostInstance | null> }) =>
        useInitialAccessibilityFocus(target),
      { initialProps: { target: keypad } },
    );

    await rerender({ target: nodeRef('next') });
    await passDelay();

    expect(mockSendAccessibilityEvent).toHaveBeenCalledTimes(1);
    expect(mockSendAccessibilityEvent).toHaveBeenCalledWith(keypad.current, 'focus');
  });

  it('takes the first target the screen gives once it has loaded', async () => {
    const keypad = nodeRef('keypad');
    const { rerender } = await renderHook(
      ({ target }: { target: RefObject<HostInstance | null> | undefined }) =>
        useInitialAccessibilityFocus(target),
      { initialProps: { target: undefined as RefObject<HostInstance | null> | undefined } },
    );

    await rerender({ target: keypad });
    await rerender({ target: nodeRef('next') });
    await passDelay();

    expect(mockSendAccessibilityEvent).toHaveBeenCalledTimes(1);
    expect(mockSendAccessibilityEvent).toHaveBeenCalledWith(keypad.current, 'focus');
  });

  it('focuses a target that only arrives after the delay', async () => {
    const keypad = nodeRef('keypad');
    const { rerender } = await renderHook(
      ({ target }: { target: RefObject<HostInstance | null> | undefined }) =>
        useInitialAccessibilityFocus(target),
      { initialProps: { target: undefined as RefObject<HostInstance | null> | undefined } },
    );
    await passDelay();

    await rerender({ target: keypad });
    await passDelay();
    await rerender({ target: nodeRef('next') });
    await passDelay();

    expect(mockSendAccessibilityEvent).toHaveBeenCalledTimes(1);
    expect(mockSendAccessibilityEvent).toHaveBeenCalledWith(keypad.current, 'focus');
  });

  it("doesn't pull focus again when the target changes later", async () => {
    const { rerender } = await renderHook(
      ({ target }: { target: RefObject<HostInstance | null> }) =>
        useInitialAccessibilityFocus(target),
      { initialProps: { target: nodeRef('keypad') } },
    );
    await passDelay();

    await rerender({ target: nodeRef('next') });
    await passDelay();

    expect(mockSendAccessibilityEvent).toHaveBeenCalledTimes(1);
  });

  it('is cancelled when the screen goes before the delay ends', async () => {
    const { unmount } = await renderHook(() => useInitialAccessibilityFocus(nodeRef('next')));

    await unmount();
    await passDelay();

    expect(mockSendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('leaves focus alone when the screen goes while the screen reader check runs', async () => {
    let answer: (isOn: boolean) => void = () => undefined;
    mockIsScreenReaderEnabled.mockReturnValue(
      new Promise<boolean>((resolve) => {
        answer = resolve;
      }),
    );
    const { unmount } = await renderHook(() => useInitialAccessibilityFocus(nodeRef('next')));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(INITIAL_FOCUS_DELAY_MS);
    });

    await unmount();
    await act(async () => answer(true));

    expect(mockSendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('can focus a primary button through its pressableRef', async () => {
    const pressableRef = createRef<HostInstance>();
    const Screen = () => {
      const ref = useRef<HostInstance>(null);
      useInitialAccessibilityFocus(ref);
      return (
        <BlinkPrimaryButton
          title="Next"
          pressableRef={(node: HostInstance | null) => {
            ref.current = node;
            (pressableRef as { current: HostInstance | null }).current = node;
          }}
        />
      );
    };
    await render(<Screen />);

    await passDelay();

    // The native view itself, not the touchable wrapper's class instance.
    expect(typeof pressableRef.current?.measure).toBe('function');
    expect(mockSendAccessibilityEvent).toHaveBeenCalledWith(pressableRef.current, 'focus');
  });
});
