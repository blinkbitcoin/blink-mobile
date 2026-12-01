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

const advance = (ms: number) =>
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
  it('tracks view changes at first, so the contents can paint once', () => {
    const { result } = renderHook(() => useMarkerSettle('cafe|#fc5805'));

    expect(result.current.tracksViewChanges).toBe(true);
    expect(result.current.markerRef.current).toBeNull();
  });

  it('stops tracking 400 ms after mounting', () => {
    const { result } = renderHook(() => useMarkerSettle('cafe|#fc5805'));

    advance(399);
    expect(result.current.tracksViewChanges).toBe(true);

    advance(1);
    expect(result.current.tracksViewChanges).toBe(false);
  });

  it('forces a redraw at 400 ms and again at 1200 ms', () => {
    const { result } = renderHook(() => useMarkerSettle('cafe|#fc5805'));
    const redraw = attachMarker(result.current.markerRef);

    advance(399);
    expect(redraw).not.toHaveBeenCalled();

    advance(1);
    expect(redraw).toHaveBeenCalledTimes(1);

    advance(799);
    expect(redraw).toHaveBeenCalledTimes(1);

    advance(1);
    expect(redraw).toHaveBeenCalledTimes(2);

    advance(10_000);
    expect(redraw).toHaveBeenCalledTimes(2);
  });

  it('does nothing on a scheduled redraw when the marker is not attached', () => {
    const { result } = renderHook(() => useMarkerSettle('cafe|#fc5805'));

    expect(() => advance(2000)).not.toThrow();
    expect(result.current.tracksViewChanges).toBe(false);
  });

  it('tracks again and restarts the schedule when the appearance changes', () => {
    const { result, rerender } = renderHook(
      ({ appearance }: { appearance: string }) => useMarkerSettle(appearance),
      { initialProps: { appearance: 'Engen' } },
    );
    const redraw = attachMarker(result.current.markerRef);
    advance(2000);
    expect(result.current.tracksViewChanges).toBe(false);
    expect(redraw).toHaveBeenCalledTimes(2);

    rerender({ appearance: 'Pick n Pay' });
    expect(result.current.tracksViewChanges).toBe(true);

    advance(400);
    expect(result.current.tracksViewChanges).toBe(false);
    expect(redraw).toHaveBeenCalledTimes(3);

    advance(800);
    expect(redraw).toHaveBeenCalledTimes(4);
  });

  it('keeps the same schedule when re-rendered with the same appearance', () => {
    const { result, rerender } = renderHook(
      ({ appearance }: { appearance: string }) => useMarkerSettle(appearance),
      { initialProps: { appearance: 'Engen' } },
    );
    const redraw = attachMarker(result.current.markerRef);

    advance(300);
    rerender({ appearance: 'Engen' });
    advance(100);

    expect(result.current.tracksViewChanges).toBe(false);
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  it('cancels the pending timers of a superseded appearance', () => {
    const { result, rerender } = renderHook(
      ({ appearance }: { appearance: string }) => useMarkerSettle(appearance),
      { initialProps: { appearance: 'Engen' } },
    );
    const redraw = attachMarker(result.current.markerRef);

    advance(300);
    rerender({ appearance: 'Pick n Pay' });
    // 400 ms after the first appearance, but only 100 ms into the second.
    advance(100);

    expect(result.current.tracksViewChanges).toBe(true);
    expect(redraw).not.toHaveBeenCalled();
  });

  it('leaves nothing scheduled once unmounted', () => {
    const { result, unmount } = renderHook(() => useMarkerSettle('cafe|#fc5805'));
    const redraw = attachMarker(result.current.markerRef);

    unmount();
    expect(jest.getTimerCount()).toBe(0);
    advance(2000);

    expect(redraw).not.toHaveBeenCalled();
  });
});
