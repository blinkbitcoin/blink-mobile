import { cancelPendingClipboardClear, useClipboard } from '@app/hooks/use-clipboard';
import { haptics } from '@app/utils/haptics';
import { act, renderHook } from '@testing-library/react-native';

const mockSetString = jest.fn();
const mockGetString = jest.fn(() => Promise.resolve(''));
const mockToastShow = jest.fn();

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: (content: string) => mockSetString(content),
  getString: () => mockGetString(),
}));

const flushMicrotasks = async () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

jest.mock('@app/utils/haptics', () => ({ haptics: { select: jest.fn() } }));

jest.mock('@app/utils/toast', () => ({
  toastShow: (params: { type: string; message: string }) => mockToastShow(params),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        copied: () => 'Copied to clipboard',
      },
    },
  }),
}));

describe('useClipboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    cancelPendingClipboardClear();
  });

  afterEach(() => {
    cancelPendingClipboardClear();
    jest.useRealTimers();
  });

  describe('copyToClipboard', () => {
    it('fires the select haptic once per copy, with the toast', async () => {
      const order: string[] = [];
      mockSetString.mockImplementationOnce(() => order.push('copy'));
      jest.mocked(haptics.select).mockImplementationOnce(() => order.push('haptic'));
      mockToastShow.mockImplementationOnce(() => order.push('toast'));
      const { result } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({ content: 'test content' });
      });

      expect(haptics.select).toHaveBeenCalledTimes(1);
      expect(order).toEqual(['copy', 'haptic', 'toast']);
    });

    it("doesn't fire the haptic again when the clipboard auto-clears", async () => {
      mockGetString.mockResolvedValueOnce('secret');
      const { result } = await renderHook(() => useClipboard(1000));

      await act(() => {
        result.current.copyToClipboard({ content: 'secret' });
      });
      await act(() => {
        jest.advanceTimersByTime(1000);
      });
      await flushMicrotasks();

      expect(mockSetString).toHaveBeenLastCalledWith('');
      expect(haptics.select).toHaveBeenCalledTimes(1);
    });

    it('copies content to clipboard', async () => {
      const { result } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({ content: 'test content' });
      });

      expect(mockSetString).toHaveBeenCalledWith('test content');
    });

    it('shows default toast message when no custom message provided', async () => {
      const { result } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({ content: 'test content' });
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'success',
          message: 'Copied to clipboard',
        }),
      );
    });

    it('shows custom toast message when provided', async () => {
      const { result } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({
          content: 'test content',
          message: 'Custom message',
        });
      });

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'success',
          message: 'Custom message',
        }),
      );
    });

    it('copies different content values correctly', async () => {
      const { result } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({ content: 'first' });
      });

      await act(() => {
        result.current.copyToClipboard({ content: 'second' });
      });

      expect(mockSetString).toHaveBeenNthCalledWith(1, 'first');
      expect(mockSetString).toHaveBeenNthCalledWith(2, 'second');
    });

    it('handles empty string content', async () => {
      const { result } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({ content: '' });
      });

      expect(mockSetString).toHaveBeenCalledWith('');
      expect(mockToastShow).toHaveBeenCalled();
    });

    it('handles content with special characters', async () => {
      const { result } = await renderHook(() => useClipboard());
      const specialContent = 'test@#$%^&*()_+={}[]|\\:";<>?,./';

      await act(() => {
        result.current.copyToClipboard({ content: specialContent });
      });

      expect(mockSetString).toHaveBeenCalledWith(specialContent);
    });
  });

  describe('auto-clear', () => {
    it('clears clipboard after specified delay when it still holds the copied content', async () => {
      mockGetString.mockResolvedValue('secret');
      const { result } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'secret' });
      });

      expect(mockSetString).toHaveBeenCalledWith('secret');
      mockSetString.mockClear();

      await act(() => {
        jest.advanceTimersByTime(5000);
      });
      await flushMicrotasks();

      expect(mockSetString).toHaveBeenCalledWith('');
    });

    it('leaves the clipboard alone when the user has since copied something else', async () => {
      mockGetString.mockResolvedValue('something else entirely');
      const { result } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'secret' });
      });
      mockSetString.mockClear();

      await act(() => {
        jest.advanceTimersByTime(5000);
      });
      await flushMicrotasks();

      expect(mockSetString).not.toHaveBeenCalled();
    });

    it('does not clear clipboard when clearAfterMs is not provided', async () => {
      const { result } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({ content: 'persistent' });
      });

      mockSetString.mockClear();

      await act(() => {
        jest.advanceTimersByTime(120_000);
      });

      expect(mockSetString).not.toHaveBeenCalled();
    });

    it('resets timer on subsequent copy', async () => {
      mockGetString.mockResolvedValue('second');
      const { result } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'first' });
      });

      await act(() => {
        jest.advanceTimersByTime(3000);
      });

      await act(() => {
        result.current.copyToClipboard({ content: 'second' });
      });

      mockSetString.mockClear();

      await act(() => {
        jest.advanceTimersByTime(3000);
      });
      await flushMicrotasks();

      expect(mockSetString).not.toHaveBeenCalled();

      await act(() => {
        jest.advanceTimersByTime(2000);
      });
      await flushMicrotasks();

      expect(mockSetString).toHaveBeenCalledWith('');
    });

    it('still clears the clipboard after unmount (auto-clear is a security guarantee)', async () => {
      mockGetString.mockResolvedValue('secret');
      const { result, unmount } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'secret' });
      });

      mockSetString.mockClear();
      await unmount();
      expect(mockSetString).not.toHaveBeenCalled();

      await act(() => {
        jest.advanceTimersByTime(5000);
      });
      await flushMicrotasks();

      expect(mockSetString).toHaveBeenCalledWith('');
    });

    it("does not let a departed screen's pending clear wipe a newer copy from another instance", async () => {
      const secretScreen = await renderHook(() => useClipboard(5000));
      const otherScreen = await renderHook(() => useClipboard());

      await act(() => {
        secretScreen.result.current.copyToClipboard({ content: 'secret' });
      });
      await secretScreen.unmount();

      await act(() => {
        jest.advanceTimersByTime(3000);
      });
      await act(() => {
        otherScreen.result.current.copyToClipboard({ content: 'tx-id' });
      });

      mockSetString.mockClear();
      await act(() => {
        jest.advanceTimersByTime(60_000);
      });

      // The stale 5s clear from the secret screen must have been cancelled by
      // the newer copy; nothing may blank the clipboard now.
      expect(mockSetString).not.toHaveBeenCalledWith('');
    });

    it('cancelPendingClipboardClear protects clipboard writes that bypass the hook', async () => {
      // Callers that use Clipboard.setString directly (receive screen,
      // developer screen) cancel the pending clear first, so a secret copied
      // a minute earlier cannot wipe their content.
      const secretScreen = await renderHook(() => useClipboard(5000));

      await act(() => {
        secretScreen.result.current.copyToClipboard({ content: 'secret' });
      });
      await secretScreen.unmount();

      await act(() => {
        jest.advanceTimersByTime(3000);
      });
      // Direct-call site: cancel, then write outside the hook.
      cancelPendingClipboardClear();
      mockSetString.mockClear();

      await act(() => {
        jest.advanceTimersByTime(60_000);
      });

      expect(mockSetString).not.toHaveBeenCalled();
    });

    it('does not touch the clipboard on unmount when no timed copy is pending', async () => {
      const { result, unmount } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({ content: 'persistent' });
      });

      mockSetString.mockClear();
      await unmount();

      expect(mockSetString).not.toHaveBeenCalled();
    });
  });
  describe('clipboard read failures', () => {
    it('swallows a failed clipboard read when the timed clear fires', async () => {
      mockGetString.mockRejectedValue(new Error('clipboard unavailable'));
      const { result } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'secret' });
      });
      mockSetString.mockClear();

      await act(() => {
        jest.advanceTimersByTime(5000);
      });
      await flushMicrotasks();

      expect(mockGetString).toHaveBeenCalledTimes(1);
      expect(mockSetString).not.toHaveBeenCalled();
    });

    it('swallows a failed clipboard read when the clear fires after unmount', async () => {
      mockGetString.mockRejectedValue(new Error('clipboard unavailable'));
      const { result, unmount } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'secret' });
      });
      mockSetString.mockClear();

      await unmount();
      await act(() => {
        jest.advanceTimersByTime(5000);
      });
      await flushMicrotasks();

      expect(mockGetString).toHaveBeenCalledTimes(1);
      expect(mockSetString).not.toHaveBeenCalled();
    });
  });
});
