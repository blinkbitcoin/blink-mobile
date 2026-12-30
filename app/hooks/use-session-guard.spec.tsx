import { useSessionGuard } from '@app/hooks/use-session-guard';
import { PersistentStateContext } from '@app/store/persistent-state';
import { renderHook } from '@testing-library/react-native';
import type React from 'react';
import type { PropsWithChildren } from 'react';

type Session = { blinkAuthToken: string; activeAccountId?: string };

let mockSession: Session = { blinkAuthToken: 'token-a' };

const Wrapper: React.FC<PropsWithChildren> = ({ children }) => (
  <PersistentStateContext.Provider
    value={{
      persistentState: {
        schemaVersion: 24,
        blinkInstance: { id: 'Main' },
        ...mockSession,
      },
      updateState: () => {},
      resetState: () => {},
      clearToken: async () => true,
    }}
  >
    {children}
  </PersistentStateContext.Provider>
);

const renderGuard = () => renderHook(() => useSessionGuard(), { wrapper: Wrapper });

describe('useSessionGuard', () => {
  beforeEach(() => {
    mockSession = { blinkAuthToken: 'token-a' };
  });

  it('lets the work go on under the session it began under', async () => {
    const { result, rerender } = await renderGuard();
    const isOwnSession = result.current.captureSession();

    await rerender({});

    expect(isOwnSession()).toBe(true);
  });

  it('stops it once another token is in use', async () => {
    const { result, rerender } = await renderGuard();
    const isOwnSession = result.current.captureSession();

    mockSession = { blinkAuthToken: 'token-b' };
    await rerender({});

    expect(isOwnSession()).toBe(false);
  });

  it('stops it once another profile is active on the same token', async () => {
    const { result, rerender } = await renderGuard();
    const isOwnSession = result.current.captureSession();

    mockSession = { blinkAuthToken: 'token-a', activeAccountId: 'self-custodial' };
    await rerender({});

    expect(isOwnSession()).toBe(false);
  });

  it('stops it once the screen is gone, whose session can no longer be told', async () => {
    const { result, unmount } = await renderGuard();
    const isOwnSession = result.current.captureSession();

    await unmount();

    expect(isOwnSession()).toBe(false);
  });

  it('takes the session anew on each capture', async () => {
    const { result, rerender } = await renderGuard();

    mockSession = { blinkAuthToken: 'token-b' };
    await rerender({});
    const isOwnSession = result.current.captureSession();

    expect(isOwnSession()).toBe(true);
  });
});
