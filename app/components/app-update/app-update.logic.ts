import type { Platform } from 'react-native';

export const isUpdateAvailableOrRequired = ({
  buildNumber,
  mobileVersions,
  OS,
}: {
  buildNumber: number;
  mobileVersions:
    | readonly ({
        readonly platform: string;
        readonly currentSupported: number;
        readonly minSupported: number;
      } | null)[]
    | null
    | undefined;
  OS: Platform['OS'];
}) => {
  if (!mobileVersions) {
    return {
      required: false,
      available: false,
      minSupported: NaN,
      currentSupported: NaN,
    };
  }

  // we need to use the modulo because the build number is not the same across ABI
  // and we are multiple by a factor of 10000000 to differentiate between platforms
  // https://github.com/GaloyMoney/galoy-mobile/blob/c971ace92e420e8f90cab209cb9e2c341b71ab42/android/app/build.gradle#L145
  const buildNumberNoAbi = buildNumber % 10000000;

  const minSupportedVersion =
    mobileVersions.find((mobileVersion) => mobileVersion?.platform === OS)?.minSupported ?? NaN;

  const currentSupportedVersion =
    mobileVersions.find((mobileVersion) => mobileVersion?.platform === OS)?.currentSupported ?? NaN;

  return {
    required: buildNumberNoAbi < minSupportedVersion,
    available: buildNumberNoAbi < currentSupportedVersion,
    minSupported: minSupportedVersion,
    currentSupported: currentSupportedVersion,
  };
};

export const UpdatePrompt = {
  None: 'none',
  Optional: 'optional',
  Mandatory: 'mandatory',
} as const;
export type UpdatePrompt = (typeof UpdatePrompt)[keyof typeof UpdatePrompt];

export const resolveUpdatePrompt = ({
  available,
  required,
}: {
  available: boolean;
  required: boolean;
}): UpdatePrompt => {
  if (required) return UpdatePrompt.Mandatory;
  if (available) return UpdatePrompt.Optional;
  return UpdatePrompt.None;
};

/** How many times a mandatory update's modal can be waved away, one per session, before
 *  it stops taking the X, the backdrop and the Android back. */
export const MANDATORY_UPDATE_GRACE_DISMISSALS = 2;

/** The dismissals spent on a mandatory update, for the minimum supported build that made
 *  it mandatory: a later bump of that build is a new update and starts from zero. */
export type MandatoryUpdateGrace = {
  minSupported: number;
  dismissals: number;
};

const isGrace = (value: unknown): value is MandatoryUpdateGrace =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as MandatoryUpdateGrace).minSupported === 'number' &&
  typeof (value as MandatoryUpdateGrace).dismissals === 'number';

/** What a stored value spent on this build's update: nothing for another build, or for a
 *  value that is not a grace record. */
export const graceDismissalsSpent = (stored: unknown, minSupported: number): number =>
  isGrace(stored) && stored.minSupported === minSupported
    ? Math.min(MANDATORY_UPDATE_GRACE_DISMISSALS, Math.max(0, stored.dismissals))
    : 0;

export const remainingGraceDismissals = (spent: number): number =>
  Math.max(0, MANDATORY_UPDATE_GRACE_DISMISSALS - spent);

/** One more dismissal for this build's update, never past the allowance. */
export const withGraceDismissal = (spent: number, minSupported: number): MandatoryUpdateGrace => ({
  minSupported,
  dismissals: Math.min(MANDATORY_UPDATE_GRACE_DISMISSALS, spent + 1),
});

/** The release an optional update was dismissed for. Once dismissed, the optional
 *  update no longer opens at app start, only after a payment, until a later release
 *  becomes the current one. */
export type OptionalUpdateDismissal = {
  currentSupported: number;
};

export const isOptionalDismissedFor = (stored: unknown, currentSupported: number): boolean =>
  typeof stored === 'object' &&
  stored !== null &&
  (stored as OptionalUpdateDismissal).currentSupported === currentSupported;
