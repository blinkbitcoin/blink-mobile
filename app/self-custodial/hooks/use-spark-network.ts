import { useDevScenario } from '@app/config/dev-scenario';
import { FlagOverride, useFeatureFlagOverrides } from '@app/config/feature-flag-overrides';
import { useAppConfig } from '@app/hooks/use-app-config';
import type { Network } from '@breeztech/breez-sdk-spark-react-native';

import { hasDevSparkTokenScenario, hasSparkTokenFor, networkForInstance } from '../config';

export const useSparkNetwork = (): Network => {
  const { appConfig } = useAppConfig();
  return networkForInstance(appConfig.blinkInstance.id);
};

/** False on a network with no dollar token: Staging, unless the build names one. */
export const useHasSparkToken = (): boolean => {
  const network = useSparkNetwork();
  const devScenario = useDevScenario();
  const { restrictedRegion } = useFeatureFlagOverrides();
  if (__DEV__ && (hasDevSparkTokenScenario(devScenario) || restrictedRegion === FlagOverride.Off)) {
    return true;
  }
  return hasSparkTokenFor(network);
};
