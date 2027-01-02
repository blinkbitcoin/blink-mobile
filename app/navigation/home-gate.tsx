import {
  AppUpdatePromptProvider,
  useAppUpdate,
} from '@app/components/app-update/app-update-prompt-provider';
import { useTwoFactorEnforcement } from '@app/custodial/providers/two-factor-enforcement';
import { useMigrationBlocker } from '@app/screens/account-migration/hooks/use-migration-blocker';
import { MigrationGate } from '@app/screens/account-migration/to-non-custodial/migration-gate';
import { AppUpdateRequiredScreen } from '@app/screens/app-update-required';
import { TwoFactorProtectionRequiredScreen } from '@app/screens/two-factor-enforcement';
import { useNavigationState } from '@react-navigation/native';
import type React from 'react';
import { useState } from 'react';

import { hasWorkingScreenAboveHome } from './two-factor-remedy-routes';

/**
 * What stands in for the home, in order of precedence: the account-closed gate; then the
 * Update required screen, once a mandatory update has spent its dismissals, which arms
 * on the home as the blocking screen below does; then nothing, for the frames the
 * two-factor record read takes before the home has first shown, so a cold start never shows the home before a prompt that replaces it, while
 * a switch to another account keeps the home up through that account's record read,
 * as it already is through the account's own load, rather than flash a blank between
 * the two; then the high-balance blocking screen. That screen arms only while the user
 * is on the home, with no screen of their own above it in the root stack; the tabs,
 * and whatever is open within them, are the home. A block that comes to be owed while
 * they are in a payment or a scan waits for them to come back, rather than tear the
 * screen down, and the frames of a record read after the home has shown are not
 * blanked either. The update prompt goes before the blocking screen, which waits while
 * the update's app-start answer is pending and while the prompt it owes is unanswered:
 * a mandatory update with no dismissals left keeps it away for good, since the update
 * may be what the remedy needs. The update prompt's state lives here, above the gate it
 * holds off, so the home and its tabs read the same session.
 */
export const HomeGate: React.FC<React.PropsWithChildren> = ({ children }) => (
  <AppUpdatePromptProvider>
    <HomeGateContent>{children}</HomeGateContent>
  </AppUpdatePromptProvider>
);

const HomeGateContent: React.FC<React.PropsWithChildren> = ({ children }) => {
  const migrationBlocker = useMigrationBlocker();
  const twoFactor = useTwoFactorEnforcement();
  const appUpdate = useAppUpdate();
  const hasWorkingScreenAbove = useNavigationState((state) =>
    hasWorkingScreenAboveHome(state.routes),
  );
  /** Latched while rendering the first time the home shows: a later record read keeps it. */
  const [hasHomeShown, setHasHomeShown] = useState(false);

  const isGateOwed = twoFactor.isProtectionGateActive && !hasWorkingScreenAbove;
  /** An update answer still pending may yet hold the gate off: a cold start shows
   *  nothing until it lands, rather than the gate the update then takes down. */
  const isPreparingBeforeFirstShow =
    (twoFactor.isPreparingSessionStart || (isGateOwed && appUpdate.isPending)) && !hasHomeShown;
  const isGateArmed = isGateOwed && !appUpdate.isHolding;
  const isUpdateRequiredArmed = appUpdate.isUpdateRequired && !hasWorkingScreenAbove;
  const isHomeShown =
    !migrationBlocker.isVisible &&
    !isUpdateRequiredArmed &&
    !isPreparingBeforeFirstShow &&
    !isGateArmed;

  if (isHomeShown && !hasHomeShown) setHasHomeShown(true);

  if (migrationBlocker.isVisible) return <MigrationGate />;
  if (isUpdateRequiredArmed) return <AppUpdateRequiredScreen />;
  if (isPreparingBeforeFirstShow) return null;
  if (isGateArmed) return <TwoFactorProtectionRequiredScreen />;
  return <>{children}</>;
};
