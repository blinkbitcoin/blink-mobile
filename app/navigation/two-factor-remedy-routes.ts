import type { TotpCodeCheckParams } from '@app/types/two-factor-enforcement';

import { isMigrationRoute, type MigrationRouteName } from './migration-routes';
import type { RootStackParamList } from './stack-param-lists';
import { isUnlockInProgress } from './unlock-routes';

/** Every screen of the authenticator registration, from the onboarding to its done
 *  screen, carries this prefix. */
const TOTP_REGISTRATION_PREFIX = 'totpRegistration';

/**
 * The routes the two-factor gate opens itself, or that its remedies start on: the setup
 * and the non-custodial screens, the authenticator registration and the migration. The
 * email and phone registrations are no remedy, since neither is a second factor: one of
 * those above the home is the user's own, and the gate waits for it. A stack
 * that starts with one of these above the home is one the gate's own flows built, and
 * the gate stays armed beneath it, whatever the flow pushed after it. Matched by
 * prefix, as the migration flow is, so a step a flow adds under its own name is covered
 * without being listed.
 */
const TWO_FACTOR_REMEDY_ROUTE_PREFIXES = ['twoFactor', TOTP_REGISTRATION_PREFIX] as const;

type RemedyRoutePrefix = (typeof TWO_FACTOR_REMEDY_ROUTE_PREFIXES)[number];

export type TwoFactorRemedyRouteName =
  | Extract<keyof RootStackParamList, `${RemedyRoutePrefix}${string}`>
  | MigrationRouteName;

export const isTwoFactorRemedyRoute = (name: string): name is TwoFactorRemedyRouteName =>
  TWO_FACTOR_REMEDY_ROUTE_PREFIXES.some((prefix) => name.startsWith(prefix)) ||
  isMigrationRoute(name);

const HOME_ROUTE = 'Primary' satisfies keyof RootStackParamList;

export const isTotpRegistrationRoute = (name: string): boolean =>
  name.startsWith(TOTP_REGISTRATION_PREFIX);

type StackRoute = { name: string };

const CODE_ROUTE = 'totpRegistrationValidate' satisfies keyof RootStackParamList;
const SETUP_KEY_BACKUP_ROUTE = 'totpRegistrationBackup' satisfies keyof RootStackParamList;

/**
 * Whether the authenticator's setup key is at stake: the registration's own top screen,
 * whatever covers it, is the code screen while a code is checked, whose answer brings up
 * the backup only while that screen is there, or the backup, the key's one chance to be
 * kept. Nothing may close either. Before a code is sent nothing is at stake: no
 * authenticator is on yet.
 */
export const isSetupKeyAtStake = (
  routes: readonly (StackRoute & { params?: object })[],
): boolean => {
  const registrationTop = [...routes]
    .reverse()
    .find((route) => isTotpRegistrationRoute(route.name));
  if (registrationTop?.name === SETUP_KEY_BACKUP_ROUTE) return true;
  if (registrationTop?.name !== CODE_ROUTE) return false;
  const params: TotpCodeCheckParams | undefined = registrationTop.params;
  return params?.isChecking === true;
};

/** Where the authenticator registration that runs up to `lastIndex`, the top of the
 *  stack unless told otherwise, begins: the index of its first screen, or the one past
 *  `lastIndex` when that route is no part of one. What lies below it is where the
 *  registration was started from. */
export const totpRegistrationStart = (
  routes: readonly StackRoute[],
  lastIndex = routes.length - 1,
): number => {
  const routesToLast = routes.slice(0, lastIndex + 1);
  const registrationDepth = [...routesToLast]
    .reverse()
    .findIndex((route) => !isTotpRegistrationRoute(route.name));
  return registrationDepth === -1 ? 0 : routesToLast.length - registrationDepth;
};

/** Whether a screen of the user's own sits between the home and the gate's remedies: a
 *  payment, a scan, the settings, anything that is not the unlock that covers the app.
 *  From the first remedy up the stack is the gate's own, whatever the flow pushed after
 *  it. The gate stands in for the home only while there is no such screen, so it never
 *  tears one down; it waits for the user to come back. */
export const hasWorkingScreenAboveHome = (routes: readonly StackRoute[]): boolean => {
  const homeIndex = routes.findIndex((route) => route.name === HOME_ROUTE);
  if (homeIndex === -1) return false;
  const routesAboveHome = routes.slice(homeIndex + 1);
  const firstRemedyIndex = routesAboveHome.findIndex((route) => isTwoFactorRemedyRoute(route.name));
  const hasRemedy = firstRemedyIndex !== -1;
  const routesBelowRemedies = hasRemedy
    ? routesAboveHome.slice(0, firstRemedyIndex)
    : routesAboveHome;
  return routesBelowRemedies.some((route) => !isUnlockInProgress(route));
};
