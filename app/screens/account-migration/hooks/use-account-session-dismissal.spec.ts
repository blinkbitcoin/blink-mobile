import { useAccountSessionDismissal } from '@app/screens/account-migration/hooks/use-account-session-dismissal';
import { act, renderHook } from '@testing-library/react-native';

let mockOwnerId: string | null = 'custodial-1';

jest.mock('@app/screens/account-migration/hooks/use-custodial-owner-id', () => ({
  useCustodialOwnerId: () => ({ ownerId: mockOwnerId, loading: false }),
}));

describe('useAccountSessionDismissal', () => {
  beforeEach(() => {
    mockOwnerId = 'custodial-1';
  });

  it('starts undismissed', async () => {
    const { result } = await renderHook(() => useAccountSessionDismissal());

    expect(result.current.isDismissedForSession).toBe(false);
  });

  it('dismisses for the active account', async () => {
    const { result } = await renderHook(() => useAccountSessionDismissal());

    await act(() => {
      result.current.dismissForSession();
    });

    expect(result.current.isDismissedForSession).toBe(true);
  });

  it('reopens after a dismissal', async () => {
    const { result } = await renderHook(() => useAccountSessionDismissal());

    await act(() => {
      result.current.dismissForSession();
    });
    await act(() => {
      result.current.reopen();
    });

    expect(result.current.isDismissedForSession).toBe(false);
  });

  it("keeps each account's dismissal isolated across switches", async () => {
    const { result, rerender } = await renderHook(() => useAccountSessionDismissal());

    await act(() => {
      result.current.dismissForSession();
    });

    mockOwnerId = 'custodial-2';
    await rerender({});
    expect(result.current.isDismissedForSession).toBe(false);

    mockOwnerId = 'custodial-1';
    await rerender({});
    expect(result.current.isDismissedForSession).toBe(true);
  });

  it('falls back to a session-global dismissal while the owner id has not resolved', async () => {
    mockOwnerId = null;

    const { result } = await renderHook(() => useAccountSessionDismissal());

    /** Before the fix a null owner made dismiss a no-op, so the prompt could never be
     *  closed for the session; now it dismisses against the session-global key. */
    await act(() => {
      result.current.dismissForSession();
    });
    expect(result.current.isDismissedForSession).toBe(true);

    await act(() => {
      result.current.reopen();
    });
    expect(result.current.isDismissedForSession).toBe(false);
  });
});
