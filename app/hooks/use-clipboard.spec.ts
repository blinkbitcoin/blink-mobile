import { useClipboard } from '@app/hooks/use-clipboard';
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
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('copyToClipboard', () => {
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

    it('clears a pending secret immediately when the consumer unmounts', async () => {
      mockGetString.mockResolvedValue('test');
      const { result, unmount } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'test' });
      });

      mockSetString.mockClear();
      await unmount();
      await flushMicrotasks();

      expect(mockSetString).toHaveBeenCalledWith('');
    });

    it('does not clear again after the delay when unmount already cleared', async () => {
      mockGetString.mockResolvedValue('test');
      const { result, unmount } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'test' });
      });

      await unmount();
      await flushMicrotasks();
      mockSetString.mockClear();

      await act(() => {
        jest.advanceTimersByTime(10_000);
      });
      await flushMicrotasks();

      expect(mockSetString).not.toHaveBeenCalled();
    });

    it('does not touch the clipboard on unmount when no timed copy is pending', async () => {
      mockGetString.mockResolvedValue('persistent');
      const { result, unmount } = await renderHook(() => useClipboard());

      await act(() => {
        result.current.copyToClipboard({ content: 'persistent' });
      });

      mockSetString.mockClear();
      await unmount();
      await flushMicrotasks();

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

    it('swallows a failed clipboard read during the unmount clear', async () => {
      mockGetString.mockRejectedValue(new Error('clipboard unavailable'));
      const { result, unmount } = await renderHook(() => useClipboard(5000));

      await act(() => {
        result.current.copyToClipboard({ content: 'secret' });
      });
      mockSetString.mockClear();

      await unmount();
      await flushMicrotasks();

      expect(mockGetString).toHaveBeenCalledTimes(1);
      expect(mockSetString).not.toHaveBeenCalled();
    });
  });
});
