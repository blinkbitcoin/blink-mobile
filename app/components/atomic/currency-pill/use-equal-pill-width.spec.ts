import { useEqualPillWidth } from '@app/components/atomic/currency-pill/use-equal-pill-width';
import { fonts } from '@app/rne-theme/fonts';
import { act, renderHook } from '@testing-library/react-native';
import type { LayoutChangeEvent } from 'react-native';
import rnTextSize from 'react-native-text-size-latest';

const flushMeasure = async () =>
  act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  });

const layoutEvent = (width: number) =>
  ({
    nativeEvent: { layout: { width } },
  }) as LayoutChangeEvent;

describe('useEqualPillWidth', () => {
  it('keeps width undefined until both pill widths are known', async () => {
    const { result } = await renderHook(() => useEqualPillWidth());

    await act(() => {
      result.current.onPillLayout('BTC')(layoutEvent(80));
    });

    expect(result.current.widthStyle).toBeUndefined();
  });

  it('uses the larger pill width once both are measured', async () => {
    const { result } = await renderHook(() => useEqualPillWidth());

    await act(() => {
      result.current.onPillLayout('BTC')(layoutEvent(80));
      result.current.onPillLayout('USD')(layoutEvent(120));
    });

    expect(result.current.widthStyle).toEqual({ minWidth: 120 });
  });

  it('widens every pill to the card pill when it is the widest', async () => {
    const { result } = await renderHook(() => useEqualPillWidth());

    await act(() => {
      result.current.onPillLayout('BTC')(layoutEvent(80));
      result.current.onPillLayout('USD')(layoutEvent(120));
      result.current.onPillLayout('CARD')(layoutEvent(150));
    });

    expect(result.current.widthStyle).toEqual({ minWidth: 150 });
  });

  it('updates when a wider pill is measured later', async () => {
    const { result } = await renderHook(() => useEqualPillWidth());

    await act(() => {
      result.current.onPillLayout('BTC')(layoutEvent(80));
      result.current.onPillLayout('USD')(layoutEvent(120));
    });

    await act(() => {
      result.current.onPillLayout('BTC')(layoutEvent(140));
    });

    expect(result.current.widthStyle).toEqual({ minWidth: 140 });
  });

  it('keeps the larger width when a pill re-reports the same width', async () => {
    const { result } = await renderHook(() => useEqualPillWidth());

    await act(() => {
      result.current.onPillLayout('BTC')(layoutEvent(80));
      result.current.onPillLayout('USD')(layoutEvent(60));
    });
    await act(() => {
      result.current.onPillLayout('BTC')(layoutEvent(80));
    });

    expect(result.current.widthStyle).toEqual({ minWidth: 80 });
  });

  describe('with labels', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('measures the widest label and adds padding and border', async () => {
      const measure = jest.spyOn(rnTextSize, 'measure');
      const { result } = await renderHook(() =>
        useEqualPillWidth({ labels: { BTC: 'Bitcoin', USD: 'Dollar' } }),
      );

      await flushMeasure();

      // The text-size mock reports length * fontSize * 0.5: "Bitcoin" is 49 wide.
      expect(result.current.widthStyle).toEqual({ minWidth: 49 + 8 * 2 + 1 * 2 });
      expect(measure).toHaveBeenCalledWith({
        text: 'Bitcoin',
        fontSize: 14,
        fontFamily: fonts.bold,
        usePreciseWidth: true,
        allowFontScaling: true,
      });
      expect(measure).toHaveBeenCalledTimes(2);
    });

    it('measures only the labels that are provided', async () => {
      const measure = jest.spyOn(rnTextSize, 'measure');
      const { result } = await renderHook(() => useEqualPillWidth({ labels: { USD: 'USD' } }));

      await flushMeasure();

      expect(measure).toHaveBeenCalledTimes(1);
      expect(result.current.widthStyle).toEqual({ minWidth: 21 + 18 });
    });

    it('prefers a wider laid-out pill over the measured label', async () => {
      const { result } = await renderHook(() => useEqualPillWidth({ labels: { BTC: 'B' } }));
      await flushMeasure();

      await act(() => {
        result.current.onPillLayout('BTC')(layoutEvent(100));
        result.current.onPillLayout('USD')(layoutEvent(90));
      });

      expect(result.current.widthStyle).toEqual({ minWidth: 100 });
    });

    it('drops the measured width when measuring fails', async () => {
      jest.spyOn(rnTextSize, 'measure').mockRejectedValue(new Error('no font'));
      const { result, rerender } = await renderHook(
        ({ label }: { label: string }) => useEqualPillWidth({ labels: { BTC: label } }),
        { initialProps: { label: 'Bitcoin' } },
      );

      await flushMeasure();
      expect(result.current.widthStyle).toBeUndefined();

      jest.restoreAllMocks();
      await rerender({ label: 'Sats' });
      await flushMeasure();
      expect(result.current.widthStyle).toEqual({ minWidth: 28 + 18 });

      jest.spyOn(rnTextSize, 'measure').mockRejectedValue(new Error('no font'));
      await rerender({ label: 'Bitcoin' });
      await flushMeasure();
      expect(result.current.widthStyle).toBeUndefined();
    });

    it('resets the measured width when the labels are removed', async () => {
      const { result, rerender } = await renderHook(
        ({ labels }: { labels?: { BTC: string } }) => useEqualPillWidth({ labels }),
        { initialProps: { labels: { BTC: 'Bitcoin' } } as { labels?: { BTC: string } } },
      );
      await flushMeasure();
      expect(result.current.widthStyle).toEqual({ minWidth: 67 });

      await rerender({ labels: undefined });

      expect(result.current.widthStyle).toBeUndefined();
    });

    it('ignores a measurement that resolves after unmount', async () => {
      let resolveMeasure: (size: { width: number }) => void = () => undefined;
      jest.spyOn(rnTextSize, 'measure').mockReturnValue(
        new Promise((resolve) => {
          resolveMeasure = resolve as typeof resolveMeasure;
        }) as ReturnType<typeof rnTextSize.measure>,
      );
      const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const { result, unmount } = await renderHook(() =>
        useEqualPillWidth({ labels: { BTC: 'Bitcoin' } }),
      );

      await unmount();
      await act(async () => {
        resolveMeasure({ width: 500 });
        await Promise.resolve();
      });

      expect(result.current.widthStyle).toBeUndefined();
      expect(errors).not.toHaveBeenCalled();
    });

    it('ignores a measurement failure after unmount', async () => {
      let rejectMeasure: (error: Error) => void = () => undefined;
      jest.spyOn(rnTextSize, 'measure').mockReturnValue(
        new Promise((_, reject) => {
          rejectMeasure = reject;
        }) as ReturnType<typeof rnTextSize.measure>,
      );
      const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const { unmount } = await renderHook(() => useEqualPillWidth({ labels: { BTC: 'Bitcoin' } }));

      await unmount();
      await act(async () => {
        rejectMeasure(new Error('late'));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(errors).not.toHaveBeenCalled();
    });
  });
});
