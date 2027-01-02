import { useIsMounted } from '@app/hooks/use-is-mounted';
import { renderHook } from '@testing-library/react-native';

describe('useIsMounted', () => {
  it('answers true while the component is on screen', async () => {
    const { result } = await renderHook(() => useIsMounted());

    expect(result.current()).toBe(true);
  });

  it('answers false once the component is gone', async () => {
    const { result, unmount } = await renderHook(() => useIsMounted());
    const isMounted = result.current;

    await unmount();

    // The handler that captured it keeps answering after the screen was left.
    expect(isMounted()).toBe(false);
  });

  it('keeps the same function across renders, so a handler cannot capture a stale one', async () => {
    const { result, rerender } = await renderHook(() => useIsMounted());
    const first = result.current;

    await rerender({});

    expect(result.current).toBe(first);
  });
});
