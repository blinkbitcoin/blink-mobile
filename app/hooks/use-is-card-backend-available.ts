import { useDevScenario } from '@app/config/dev-scenario';
import { isDevScenarioAvailable } from '@app/graphql/dev-scenario-link';

import { useAppConfig } from './use-app-config';

/**
 * TODO(card): `cards` on ConsumerAccount only exists on the staging backend today, so
 * the card shows on staging only until the card service ships to every instance; then
 * drop this gate. Ref PR #3899. A `card:` dev scenario stands in for the backend
 * wherever dev scenarios run.
 */
export const useIsCardBackendAvailable = (): boolean => {
  const { appConfig } = useAppConfig();
  const devScenario = useDevScenario();
  const instanceId = appConfig.blinkInstance.id;
  const isCardScenario =
    isDevScenarioAvailable(instanceId) && (devScenario?.startsWith('card:') ?? false);
  return instanceId === 'Staging' || isCardScenario;
};
