import type { TransactionFragment } from '@app/graphql/generated';
import { createContext, useContext } from 'react';

export const SplashPaymentType = {
  Lightning: 'lightning',
  IntraLedger: 'intraledger',
  Onchain: 'onchain',
} as const;

export type SplashPaymentType = (typeof SplashPaymentType)[keyof typeof SplashPaymentType];

/** An incoming payment offered to the splash: settled for Lightning and intraledger,
 *  detected and still pending for on-chain. Custodial updates and self-custodial
 *  payments both arrive as a TransactionFragment, the shape the transaction details
 *  screen reads from the cache. */
export type SplashCandidate = {
  transaction: TransactionFragment;
  paymentType: SplashPaymentType;
  /** Lightning only: lets Receive skip its own haptic for the invoice shown in the splash. */
  paymentHash?: string;
  /** Checks it against the moment the app came to the foreground even for on-chain. Set
   *  for self-custodial payments, so a wallet sync replaying old ones never fires. */
  createdAtIsSettlement?: boolean;
  /** Self-custodial: the SDK reported this payment pending earlier in this session, so it
   *  settled live. Its time is when the SDK's operators created the inbound transfer, not
   *  when it settled, and that can be before the app last came to the foreground: the
   *  user leaves the app to pay from another wallet and comes back. */
  claimSeenLive?: boolean;
  /** A self-custodial deposit the SDK has seen but not claimed. It is not a transaction
   *  yet, so Details opens the unclaimed deposits screen instead. */
  unclaimedDeposit?: boolean;
  /** Self-custodial: the payment is not in the wallet's transaction list yet, so the
   *  details screen could not find it. Details stays inactive until it is. */
  detailsPending?: boolean;
  /** Self-custodial, before a price has loaded: the display amount is the raw sats, not
   *  a display-currency value, so the screen shows sats alone. */
  unpriced?: boolean;
};

/** The incoming transaction splash's contract, apart from its provider (in the receive
 *  screen), so the screens, hooks and account namespaces that offer payments do not load
 *  the navigation container and the overlay with it. */
type IncomingTransactionSplashContextValue = {
  /** Whether it went on screen. */
  showSplash: (candidate: SplashCandidate) => boolean;
  /** Several payments from one event: one at a time, the next on Close. */
  showSplashes: (candidates: readonly SplashCandidate[]) => void;
  /** Newer data for the payment on screen, such as a sender's note that landed after it,
   *  or the wallet list catching up so Details can open it. */
  refresh: (candidate: SplashCandidate) => void;
  /** Whether this Lightning payment hash got the splash, so Receive skips its own haptic. */
  isSplashShownForHash: (paymentHash: string) => boolean;
  /** Whether a splash is up, so a modal that would present over it waits for it. */
  isSplashOnScreen: boolean;
};

export const IncomingTransactionSplashContext =
  createContext<IncomingTransactionSplashContextValue>({
    showSplash: () => false,
    showSplashes: () => {},
    refresh: () => {},
    isSplashShownForHash: () => false,
    isSplashOnScreen: false,
  });

export const useIncomingTransactionSplash = () => useContext(IncomingTransactionSplashContext);
