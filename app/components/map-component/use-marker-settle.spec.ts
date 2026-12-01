import { useMarkerSettle } from '@app/components/map-component/use-marker-settle';
import { act, renderHook } from '@testing-library/react-native';
import type { RefObject } from 'react';
import type { MapMarker } from 'react-native-maps';

jest.mock('react-native-maps', () => ({}));

// Stands in for the native marker the ref would hold on a device.
const attachMarker = (markerRef: RefObject<MapMarker | null>) => {
  const redraw = jest.fn();
  const ref = markerRef as { current: unknown };
  ref.current = { redraw };
  return redraw;
};

const advance = async (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useMarkerSettle', () => {
  it('tracks view changes at first, so the contents can paint once', async () => {
    const { result } = await renderHook(() => useMarkerSettle('cafe|#fc5805'));

    expect(result.current.tracksViewChanges).toBe(true);
    expect(result.current.markerRef.current).toBeNull();
  });

  it('stops tracking 400 ms after mounting', async () => {
    const { result } = await renderHook(() => useMarkerSettle('cafe|#fc5805'));

    await advance(399);
    expect(result.current.tracksViewChanges).toBe(true);

    await advance(1);
    expect(result.current.tracksViewChanges).toBe(false);
  });

  it('forces a redraw at 400 ms and again at 1200 ms', async () => {
    const { result } = await renderHook(() => useMarkerSettle('cafe|#fc5805'));
    const redraw = attachMarker(result.current.markerRef);

    await advance(399);
    expect(redraw).not.toHaveBeenCalled();

    await advance(1);
    expect(redraw).toHaveBeenCalledTimes(1);

    await advance(799);
    expect(redraw).toHaveBeenCalledTimes(1);

    await advance(1);
    expect(redraw).toHaveBeenCalledTimes(2);

    await advance(10_000);
    expect(redraw).toHaveBeenCalledTimes(2);
  });

  it('does nothing on a scheduled redraw when the marker is not attached', async () => {
    const { result } = await renderHook(() => useMarkerSettle('cafe|#fc5805'));

    await expect(advance(2000)).resolves.not.toThrow();
    expect(result.current.tracksViewChanges).toBe(false);
  });

  it('tracks again and restarts the schedule when the appearance changes', async () => {
    const { result, rerender } = await renderHook(
      ({ appearance }: { appearance: string }) => useMarkerSettle(appearance),
      { initialProps: { appearance: 'Engen' } },
    );
    const redraw = attachMarker(result.current.markerRef);
    await advance(2000);
    expect(result.current.tracksViewChanges).toBe(false);
    expect(redraw).toHaveBeenCalledTimes(2);

    await rerender({ appearance: 'Pick n Pay' });
    expect(result.current.tracksViewChanges).toBe(true);

    await advance(400);
    expect(result.current.tracksViewChanges).toBe(false);
    expect(redraw).toHaveBeenCalledTimes(3);

    await advance(800);
    expect(redraw).toHaveBeenCalledTimes(4);
  });

  it('keeps the same schedule when re-rendered with the same appearance', async () => {
    const { result, rerender } = await renderHook(
      ({ appearance }: { appearance: string }) => useMarkerSettle(appearance),
      { initialProps: { appearance: 'Engen' } },
    );
    const redraw = attachMarker(result.current.markerRef);

    await advance(300);
    await rerender({ appearance: 'Engen' });
    await advance(100);

    expect(result.current.tracksViewChanges).toBe(false);
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  it('cancels the pending timers of a superseded appearance', async () => {
    const { result, rerender } = await renderHook(
      ({ appearance }: { appearance: string }) => useMarkerSettle(appearance),
      { initialProps: { appearance: 'Engen' } },
    );
    const redraw = attachMarker(result.current.markerRef);

    await advance(300);
    await rerender({ appearance: 'Pick n Pay' });
    // 400 ms after the first appearance, but only 100 ms into the second.
    await advance(100);

    expect(result.current.tracksViewChanges).toBe(true);
    expect(redraw).not.toHaveBeenCalled();
  });

  it('leaves nothing scheduled once unmounted', async () => {
    // The renderer's own act() bookkeeping also sits in the fake timer queue, so
    // jest.getTimerCount() is not the hook's alone: track the hook's timeouts by id.
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    const { result, unmount } = await renderHook(() => useMarkerSettle('cafe|#fc5805'));
    const redraw = attachMarker(result.current.markerRef);
    const scheduled = setTimeoutSpy.mock.results.map(({ value }) => value);
    expect(scheduled).toHaveLength(3);

    await unmount();
    for (const timer of scheduled) expect(clearTimeoutSpy).toHaveBeenCalledWith(timer);
    await advance(2000);

    expect(redraw).not.toHaveBeenCalled();
  });
});
