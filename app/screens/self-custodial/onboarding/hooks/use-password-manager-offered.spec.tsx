import { FlagOverride, setFeatureFlagOverride } from '@app/config/feature-flag-overrides';
import { defaultRemoteConfig, RemoteConfigContext } from '@app/config/feature-flags-context';
import { act, renderHook } from '@testing-library/react-native';
import type React from 'react';
import { Platform } from 'react-native';
import { usePasswordManagerOffered } from './use-password-manager-offered';

const offered = async (os: typeof Platform.OS, iosPasswordManagerEnabled: boolean) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  const wrapper: React.FC<React.PropsWithChildren> = ({ children }) => (
    <RemoteConfigContext.Provider value={{ ...defaultRemoteConfig, iosPasswordManagerEnabled }}>
      {children}
    </RemoteConfigContext.Provider>
  );
  return renderHook(() => usePasswordManagerOffered(), { wrapper });
};

describe('usePasswordManagerOffered', () => {
  const originalPlatform = Platform.OS;

  afterEach(async () => {
    await act(async () =>
      setFeatureFlagOverride({ iosPasswordManagerEnabled: FlagOverride.Default }),
    );
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
  });

  it.each([true, false])('follows the console on an iPhone (%s)', async (isEnabled) => {
    const { result } = await offered('ios', isEnabled);

    expect(result.current).toBe(isEnabled);
  });

  it('is offered on Android whatever the iPhone flag says', async () => {
    const { result } = await offered('android', false);

    expect(result.current).toBe(true);
  });

  it('lets a developer override the console, both ways', async () => {
    const { result } = await offered('ios', false);

    await act(async () => setFeatureFlagOverride({ iosPasswordManagerEnabled: FlagOverride.On }));
    expect(result.current).toBe(true);

    await act(async () => setFeatureFlagOverride({ iosPasswordManagerEnabled: FlagOverride.Off }));
    expect(result.current).toBe(false);
  });
});
