import { getDevScenario } from '@app/config/dev-scenario';
import {
  type BreezSdkInterface,
  StableBalanceActiveLabel,
  UpdateUserSettingsRequest,
} from '@breeztech/breez-sdk-spark-react-native';

let devStableBalanceScenario: string | null = null;
let devStableBalanceActive: boolean | null = null;

/* istanbul ignore next -- __DEV__ E2E scenario hook */
const syncDevStableBalance = (): string | null => {
  const scenario = __DEV__ ? getDevScenario() : null;
  if (scenario !== devStableBalanceScenario) {
    devStableBalanceScenario = scenario;
    devStableBalanceActive = null;
  }
  return scenario;
};

/** Built through the generated factory rather than an object literal: the factory fills in
 *  every field the SDK adds with a "no change" default, which is what kept these two calls
 *  compiling across the 0.15 to 0.22 upgrade instead of breaking on a new required key. */
export const activateStableBalance = (sdk: BreezSdkInterface, label: string): Promise<void> => {
  /* istanbul ignore if -- __DEV__ E2E scenario hook */
  if (syncDevStableBalance()?.startsWith('sc:fund')) {
    devStableBalanceActive = true;
    return Promise.resolve();
  }
  return sdk.updateUserSettings(
    UpdateUserSettingsRequest.create({
      sparkPrivateModeEnabled: undefined,
      stableBalanceActiveLabel: new StableBalanceActiveLabel.Set({ label }),
    }),
  );
};

export const deactivateStableBalance = (sdk: BreezSdkInterface): Promise<void> => {
  /* istanbul ignore if -- __DEV__ E2E scenario hook */
  if (syncDevStableBalance()?.startsWith('sc:fund')) {
    devStableBalanceActive = false;
    return Promise.resolve();
  }
  return sdk.updateUserSettings(
    UpdateUserSettingsRequest.create({
      sparkPrivateModeEnabled: undefined,
      stableBalanceActiveLabel: new StableBalanceActiveLabel.Unset(),
    }),
  );
};

/** Returns the dev-scenario override for stable balance activation, or null when inactive. */
export const getDevStableBalanceActive = (): boolean | null => {
  /* istanbul ignore if -- __DEV__ E2E scenario hook */
  if (syncDevStableBalance()?.startsWith('sc:fund')) {
    return devStableBalanceActive;
  }
  return null;
};

/** With stable balance on, the SDK turns sats it receives back into dollars by itself. */
export const isStableBalanceActive = async (sdk: BreezSdkInterface): Promise<boolean> => {
  const devActive = getDevStableBalanceActive();
  /* istanbul ignore next -- __DEV__ E2E scenario hook */
  if (devActive !== null) {
    return devActive;
  }
  return (await sdk.getUserSettings()).stableBalanceActiveLabel !== undefined;
};
