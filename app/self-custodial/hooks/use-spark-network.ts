import { useAppConfig } from '@app/hooks/use-app-config';
import type { Network } from '@breeztech/breez-sdk-spark-react-native';

import { hasSparkTokenFor, networkForInstance } from '../config';

export const useSparkNetwork = (): Network => {
  const { appConfig } = useAppConfig();
  return networkForInstance(appConfig.blinkInstance.id);
};

/** False on a network with no dollar token: any but mainnet (Staging runs on regtest). */
export const useHasSparkToken = (): boolean => hasSparkTokenFor(useSparkNetwork());
