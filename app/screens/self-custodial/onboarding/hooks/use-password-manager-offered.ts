import { applyFlagOverride, useFeatureFlagOverrides } from '@app/config/feature-flag-overrides';
import { useRemoteConfig } from '@app/config/feature-flags-context';
import { Platform } from 'react-native';

/**
 * Whether this phone offers its password manager for a wallet's phrase, to save it and to
 * restore from it alike. Android always does; an iPhone once `iosPasswordManagerEnabled` is
 * on, in Remote Config or by a developer's override.
 */
export const usePasswordManagerOffered = (): boolean => {
  const { iosPasswordManagerEnabled } = useRemoteConfig();
  const { iosPasswordManagerEnabled: override } = useFeatureFlagOverrides();
  return Platform.OS !== 'ios' || applyFlagOverride(iosPasswordManagerEnabled, override);
};
