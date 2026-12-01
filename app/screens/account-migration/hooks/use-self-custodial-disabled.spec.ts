import { useSelfCustodialDisabled } from '@app/screens/account-migration/hooks/use-self-custodial-disabled';
import { renderHook } from '@testing-library/react-native';

let mockFlags = { nonCustodialEnabled: true, remoteConfigReady: true };

jest.mock('@app/config/feature-flags-context', () => ({
  useFeatureFlags: () => mockFlags,
}));

describe('useSelfCustodialDisabled', () => {
  it('reports disabled once the loaded remote config turns the stack off', async () => {
    mockFlags = { nonCustodialEnabled: false, remoteConfigReady: true };

    const { result } = await renderHook(() => useSelfCustodialDisabled());

    expect(result.current).toBe(true);
  });

  it('reports enabled while the loaded remote config keeps the stack on', async () => {
    mockFlags = { nonCustodialEnabled: true, remoteConfigReady: true };

    const { result } = await renderHook(() => useSelfCustodialDisabled());

    expect(result.current).toBe(false);
  });

  /** A default flag before the remote config lands must not trip the kill-switch. */
  it('does not report disabled before the remote config has loaded', async () => {
    mockFlags = { nonCustodialEnabled: false, remoteConfigReady: false };

    const { result } = await renderHook(() => useSelfCustodialDisabled());

    expect(result.current).toBe(false);
  });

  it('follows the flags when they change between renders', async () => {
    mockFlags = { nonCustodialEnabled: true, remoteConfigReady: false };
    const { result, rerender } = await renderHook(() => useSelfCustodialDisabled());
    expect(result.current).toBe(false);

    mockFlags = { nonCustodialEnabled: false, remoteConfigReady: true };
    await rerender({});

    expect(result.current).toBe(true);
  });
});
