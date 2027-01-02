export {
  type SplashCandidate,
  SplashPaymentType,
} from '@app/hooks/use-incoming-transaction-splash';

/** From the start of the iris to the controls taking taps: the entrance is over. */
export const SPLASH_SETTLE_MS = 900;

export const SplashSuppressReason = {
  BelowMinimum: 'below_minimum',
  BlockedRoute: 'blocked_route',
  OptedOut: 'opted_out',
} as const;

export type SplashSuppressReason = (typeof SplashSuppressReason)[keyof typeof SplashSuppressReason];
