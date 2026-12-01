import {
  AutoConvertStatus,
  AutoConvertStatusProvider,
  useAutoConvertStatus,
  useAutoConvertStatusActions,
} from '@app/self-custodial/providers/auto-convert-status';
import { act, renderHook } from '@testing-library/react-native';
import type React from 'react';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AutoConvertStatusProvider>{children}</AutoConvertStatusProvider>
);

describe('AutoConvertStatusProvider', () => {
  describe('default value', () => {
    it('returns undefined for any invoice when no status has been marked', async () => {
      const { result } = await renderHook(() => useAutoConvertStatus('invoice-1'), { wrapper });

      expect(result.current).toBeUndefined();
    });

    it('returns undefined when the invoice argument itself is undefined', async () => {
      const { result } = await renderHook(() => useAutoConvertStatus(undefined), { wrapper });

      expect(result.current).toBeUndefined();
    });
  });

  describe('markConverting / markSettled', () => {
    it('transitions an invoice to Converting and surfaces the status to readers', async () => {
      const { result } = await renderHook(
        () => ({
          status: useAutoConvertStatus('invoice-1'),
          actions: useAutoConvertStatusActions(),
        }),
        { wrapper },
      );

      expect(result.current.status).toBeUndefined();

      await act(() => {
        result.current.actions.markConverting('invoice-1');
      });

      expect(result.current.status).toBe(AutoConvertStatus.Converting);
    });

    it('transitions an invoice from Converting to Settled', async () => {
      const { result } = await renderHook(
        () => ({
          status: useAutoConvertStatus('invoice-1'),
          actions: useAutoConvertStatusActions(),
        }),
        { wrapper },
      );

      await act(() => result.current.actions.markConverting('invoice-1'));
      await act(() => result.current.actions.markSettled('invoice-1'));

      expect(result.current.status).toBe(AutoConvertStatus.Settled);
    });
  });

  describe('multi-invoice isolation', () => {
    it('keeps statuses independent across invoices when one is marked Converting', async () => {
      const { result } = await renderHook(
        () => ({
          a: useAutoConvertStatus('invoice-A'),
          b: useAutoConvertStatus('invoice-B'),
          actions: useAutoConvertStatusActions(),
        }),
        { wrapper },
      );

      await act(() => result.current.actions.markConverting('invoice-A'));

      expect(result.current.a).toBe(AutoConvertStatus.Converting);
      expect(result.current.b).toBeUndefined();
    });

    it('supports independent transitions across two invoices in mixed states', async () => {
      const { result } = await renderHook(
        () => ({
          a: useAutoConvertStatus('invoice-A'),
          b: useAutoConvertStatus('invoice-B'),
          actions: useAutoConvertStatusActions(),
        }),
        { wrapper },
      );

      await act(() => result.current.actions.markConverting('invoice-A'));
      await act(() => result.current.actions.markSettled('invoice-B'));

      expect(result.current.a).toBe(AutoConvertStatus.Converting);
      expect(result.current.b).toBe(AutoConvertStatus.Settled);
    });

    it("settles invoice A without changing invoice B's Converting state", async () => {
      const { result } = await renderHook(
        () => ({
          a: useAutoConvertStatus('invoice-A'),
          b: useAutoConvertStatus('invoice-B'),
          actions: useAutoConvertStatusActions(),
        }),
        { wrapper },
      );

      await act(() => result.current.actions.markConverting('invoice-A'));
      await act(() => result.current.actions.markConverting('invoice-B'));
      await act(() => result.current.actions.markSettled('invoice-A'));

      expect(result.current.a).toBe(AutoConvertStatus.Settled);
      expect(result.current.b).toBe(AutoConvertStatus.Converting);
    });
  });

  describe('identity preservation on no-op updates', () => {
    it('does not re-render readers when an invoice is marked with the same status twice', async () => {
      let renderCount = 0;
      const { result } = await renderHook(
        () => {
          renderCount += 1;
          return {
            status: useAutoConvertStatus('invoice-1'),
            actions: useAutoConvertStatusActions(),
          };
        },
        { wrapper },
      );

      const initialRenderCount = renderCount;

      await act(() => result.current.actions.markConverting('invoice-1'));
      const renderCountAfterFirstMark = renderCount;

      await act(() => result.current.actions.markConverting('invoice-1'));
      const renderCountAfterDuplicate = renderCount;

      expect(renderCountAfterFirstMark).toBeGreaterThan(initialRenderCount);
      expect(renderCountAfterDuplicate).toBe(renderCountAfterFirstMark);
    });

    it('does re-render when an invoice transitions to a different status', async () => {
      let renderCount = 0;
      const { result } = await renderHook(
        () => {
          renderCount += 1;
          return {
            status: useAutoConvertStatus('invoice-1'),
            actions: useAutoConvertStatusActions(),
          };
        },
        { wrapper },
      );

      await act(() => result.current.actions.markConverting('invoice-1'));
      const renderCountAfterConverting = renderCount;

      await act(() => result.current.actions.markSettled('invoice-1'));

      expect(renderCount).toBeGreaterThan(renderCountAfterConverting);
    });
  });

  describe('bounded map size', () => {
    it('evicts the oldest invoice when the tracked-invoice cap is exceeded', async () => {
      const { result } = await renderHook(
        () => ({
          oldest: useAutoConvertStatus('invoice-0'),
          newest: useAutoConvertStatus('invoice-100'),
          actions: useAutoConvertStatusActions(),
        }),
        { wrapper },
      );

      await act(() => {
        for (let i = 0; i < 101; i += 1) {
          result.current.actions.markConverting(`invoice-${i}`);
        }
      });

      expect(result.current.oldest).toBeUndefined();
      expect(result.current.newest).toBe(AutoConvertStatus.Converting);
    });

    it("refreshes an invoice's position when re-marked, so it survives later eviction sweeps", async () => {
      const { result } = await renderHook(
        () => ({
          refreshed: useAutoConvertStatus('invoice-0'),
          actions: useAutoConvertStatusActions(),
        }),
        { wrapper },
      );

      await act(() => {
        for (let i = 0; i < 100; i += 1) {
          result.current.actions.markConverting(`invoice-${i}`);
        }
        result.current.actions.markSettled('invoice-0');
        result.current.actions.markConverting('invoice-100');
      });

      expect(result.current.refreshed).toBe(AutoConvertStatus.Settled);
    });
  });

  describe('useAutoConvertStatusActions stability', () => {
    it('returns stable markConverting and markSettled references across renders', async () => {
      const { result, rerender } = await renderHook(() => useAutoConvertStatusActions(), {
        wrapper,
      });

      const firstActions = result.current;
      rerender({});

      expect(result.current.markConverting).toBe(firstActions.markConverting);
      expect(result.current.markSettled).toBe(firstActions.markSettled);
    });
  });

  describe('usage outside the provider (defaultContextValue)', () => {
    it('returns undefined and no-op actions when no provider is mounted', async () => {
      const { result } = await renderHook(() => ({
        status: useAutoConvertStatus('invoice-1'),
        actions: useAutoConvertStatusActions(),
      }));

      expect(result.current.status).toBeUndefined();

      await act(() => {
        result.current.actions.markConverting('invoice-1');
        result.current.actions.markSettled('invoice-1');
      });

      expect(result.current.status).toBeUndefined();
    });
  });
});
