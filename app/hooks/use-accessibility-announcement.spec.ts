import { useAccessibilityAnnouncement } from '@app/hooks/use-accessibility-announcement';
import { it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

type Props = { message: string | null | undefined };

const announce = () => jest.mocked(AccessibilityInfo.announceForAccessibility);

const renderAnnouncement = (
  message: Props['message'],
  options?: Parameters<typeof useAccessibilityAnnouncement>[1],
) =>
  renderHook(({ message }: Props) => useAccessibilityAnnouncement(message, options), {
    initialProps: { message },
  });

describe('useAccessibilityAnnouncement', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    // React Native's jest setup already makes it a mock, so restoring never clears it.
    announce().mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('speaks the message it opens with', async () => {
    await renderAnnouncement('Low funds');
    await act(() => jest.runAllTimers());

    expect(announce()).toHaveBeenCalledWith('Low funds');
  });

  it('stays quiet about the opening message with skipInitial, and speaks the next one', async () => {
    const { rerender } = await renderAnnouncement('$5.00', { skipInitial: true });
    await act(() => jest.runAllTimers());

    expect(announce()).not.toHaveBeenCalled();

    await rerender({ message: '$5.50' });
    await act(() => jest.runAllTimers());

    expect(announce()).toHaveBeenCalledTimes(1);
    expect(announce()).toHaveBeenCalledWith('$5.50');
  });

  it.each([undefined, null, ''])('says nothing for an empty message (%p)', async (message) => {
    await renderAnnouncement(message);
    await act(() => jest.runAllTimers());

    expect(announce()).not.toHaveBeenCalled();
  });

  it('speaks a message again once it cleared and came back', async () => {
    const { rerender } = await renderAnnouncement('Low funds');
    await act(() => jest.runAllTimers());
    await rerender({ message: undefined });
    await act(() => jest.runAllTimers());
    await rerender({ message: 'Low funds' });
    await act(() => jest.runAllTimers());

    expect(announce()).toHaveBeenCalledTimes(2);
  });

  it('waits out delayMs before speaking', async () => {
    await renderAnnouncement('$5.00', { delayMs: 500 });

    await act(() => jest.advanceTimersByTime(499));
    expect(announce()).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(1));
    expect(announce()).toHaveBeenCalledWith('$5.00');
  });

  it('speaks a quick run of changes once, at its end', async () => {
    const { rerender } = await renderAnnouncement('$5', { delayMs: 500 });
    await act(() => jest.advanceTimersByTime(200));
    await rerender({ message: '$55' });
    await act(() => jest.advanceTimersByTime(200));
    await rerender({ message: '$555' });
    await act(() => jest.runAllTimers());

    expect(announce()).toHaveBeenCalledTimes(1);
    expect(announce()).toHaveBeenCalledWith('$555');
  });

  it('drops a pending announcement on unmount', async () => {
    const { unmount } = await renderAnnouncement('$5.00', { delayMs: 500 });
    await unmount();
    await act(() => jest.runAllTimers());

    expect(announce()).not.toHaveBeenCalled();
  });
});
