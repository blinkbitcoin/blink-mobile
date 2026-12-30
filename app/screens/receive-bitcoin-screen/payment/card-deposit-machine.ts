import { CardCollateralDepositIntentStatus, type WalletCurrency } from '@app/graphql/generated';
import type { CardDepositIntent, CardDepositIntentError } from '@app/hooks/use-card-deposit-intent';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';

/**
 * Receive into the Card Balance as one pure state machine. blink-card mints a
 * deposit per rail (a Lightning invoice, an on-chain address) for an amount, and
 * reports where each one stands. Every state × event is decided here; the hook only
 * runs the effects this asks for (a mint, a wait, a status read).
 */

export const DepositRail = {
  Invoice: 'invoice',
  Address: 'address',
} as const;
export type DepositRail = (typeof DepositRail)[keyof typeof DepositRail];

export const RAILS: readonly DepositRail[] = [DepositRail.Invoice, DepositRail.Address];

/** blink-card's codes the machine acts on. */
export const RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED';
export const TOO_MANY_PENDING_DEPOSIT_INTENTS = 'TOO_MANY_PENDING_DEPOSIT_INTENTS';
/** blink-card's wait between two deposits of one account, when it names none. */
export const FALLBACK_RETRY_SECONDS = 30;
/** A wait blink-card names rounds down, so a wait of nothing is waited a second. */
export const MIN_RETRY_SECONDS = 1;

/** Where one rail's deposit stands. */
export type RailState =
  /** Not wanted: no amount, or the address page wasn't opened for this amount. */
  | { kind: 'idle' }
  /** Wanted, and waiting for the other rail's mint to answer first. */
  | { kind: 'queued' }
  /** One mint on its way; `mintId` tells its answer from an earlier one's. */
  | { kind: 'minting'; mintId: number }
  /** Minted and waiting for a payment: the only state that hands the deposit out. */
  | { kind: 'open'; intent: CardDepositIntent }
  /** Ran out. `isConfirmed` once blink-card was read at or after the end, so a
   *  payment that landed just in time shows instead of a new deposit. */
  | { kind: 'expired'; intent: CardDepositIntent; isConfirmed: boolean }
  | { kind: 'refused'; error: CardDepositIntentError }
  | { kind: 'crediting'; intent: CardDepositIntent }
  | { kind: 'credited'; intent: CardDepositIntent; creditedSats: number | null }
  /** A payment reached it and blink-card couldn't credit it, or said something this
   *  build doesn't know about a deposit it was following. Support takes it from here. */
  | { kind: 'creditFailed'; intent: CardDepositIntent };

/** The amount the member set, with its sats counted then: a price that moves
 *  afterwards doesn't mint the deposits again under a payer using them. */
export type RequestedAmount = {
  unitOfAccountAmount: MoneyAmount<WalletOrDisplayCurrency>;
  settlementAmount: MoneyAmount<WalletCurrency>;
};

export type CardDepositState = {
  requestedAmount?: RequestedAmount;
  /** The sats counted when the member set the amount; 0 before one is set. */
  amountSats: number;
  /** The page the member is on. */
  visibleRail: DepositRail;
  /** The address page was opened for this amount. */
  isAddressWanted: boolean;
  rails: Record<DepositRail, RailState>;
  /** A payment reached a deposit. It never goes back: from then on nothing is handed
   *  out, minted or edited, whatever blink-card says next. */
  hasPaymentArrived: boolean;
  /** The mint blink-card hasn't answered yet, also one for an amount changed since: it
   *  still takes the account's turn to mint, so no other mint starts before it answers. */
  mintInFlightId?: number;
  /** Until when blink-card asked the account to wait before it mints again. It holds
   *  for every mint, on both pages and for any amount, until it's over. */
  mintCooldownUntilMs?: number;
};

export type CardDepositEvent =
  | { type: 'AMOUNT_SET'; amount: RequestedAmount }
  | { type: 'PAGE_SHOWN'; rail: DepositRail }
  | { type: 'MINT_STARTED'; rail: DepositRail; mintId: number }
  | {
      type: 'MINT_ANSWERED';
      rail: DepositRail;
      mintId: number;
      intent?: CardDepositIntent;
      error?: CardDepositIntentError;
      answeredAtMs: number;
    }
  /** The wait blink-card asked for is over: `untilMs` tells it from a later one. */
  | { type: 'COOLDOWN_ENDED'; untilMs: number }
  | {
      type: 'STATUS_READ';
      rail: DepositRail;
      intentId: string;
      status: CardCollateralDepositIntentStatus | string;
      creditedSats?: number | null;
      /** When the read went out, to tell one sent at or after the deposit's own end.
       *  Unknown for a regular look, which may have gone out before it. */
      sentAtMs?: number;
    }
  | { type: 'COUNTDOWN_ENDED'; rail: DepositRail; intentId: string }
  | { type: 'MINT_AGAIN'; rail: DepositRail };

export const initialCardDepositState: CardDepositState = {
  amountSats: 0,
  visibleRail: DepositRail.Invoice,
  isAddressWanted: false,
  rails: {
    [DepositRail.Invoice]: { kind: 'idle' },
    [DepositRail.Address]: { kind: 'idle' },
  },
  hasPaymentArrived: false,
};

const IDLE: RailState = { kind: 'idle' };
const QUEUED: RailState = { kind: 'queued' };

const withRail = (
  state: CardDepositState,
  rail: DepositRail,
  next: RailState,
): CardDepositState => ({ ...state, rails: { ...state.rails, [rail]: next } });

/** The deposit a rail holds, if it was minted. */
export const intentOf = (rail: RailState): CardDepositIntent | undefined => {
  switch (rail.kind) {
    case 'open':
    case 'expired':
    case 'crediting':
    case 'credited':
    case 'creditFailed':
      return rail.intent;
    default:
      return undefined;
  }
};

const ARRIVED_KINDS: ReadonlySet<RailState['kind']> = new Set([
  'crediting',
  'credited',
  'creditFailed',
]);
const isArrivedRail = (rail: RailState): boolean => ARRIVED_KINDS.has(rail.kind);

/** A refusal trying again can fix: not the cap on waiting deposits, which holds until
 *  one of them runs out. */
export const canMintAgainAfter = (error: CardDepositIntentError): boolean =>
  error.code !== TOO_MANY_PENDING_DEPOSIT_INTENTS;

const isAddress = (rail: DepositRail): boolean => rail === DepositRail.Address;

/** The rail is wanted for the amount: the invoice always, the address once its page
 *  was opened for this amount. */
const isWanted = (state: CardDepositState, rail: DepositRail): boolean => {
  const hasAmount = state.amountSats > 0;
  const isRailAsked = !isAddress(rail) || state.isAddressWanted;
  return hasAmount && isRailAsked && !state.hasPaymentArrived;
};

const latchIfArrived = (state: CardDepositState): CardDepositState => {
  const hasArrivedRail = RAILS.some((rail) => isArrivedRail(state.rails[rail]));
  if (!hasArrivedRail || state.hasPaymentArrived) return state;
  /** Nothing still on its way for the other rail is minted. */
  const settle = (rail: RailState): RailState => {
    const isStillAsking = rail.kind === 'queued' || rail.kind === 'minting';
    return isStillAsking ? IDLE : rail;
  };
  return {
    ...state,
    hasPaymentArrived: true,
    rails: {
      [DepositRail.Invoice]: settle(state.rails[DepositRail.Invoice]),
      [DepositRail.Address]: settle(state.rails[DepositRail.Address]),
    },
  };
};

/** The rail's next state for a status blink-card reported about the deposit it holds.
 *  A status never moves a deposit back: once a payment reached it, a later PENDING
 *  keeps it where it was. */
type StatusFacts = {
  rail: RailState;
  intent: CardDepositIntent;
  status: string;
  creditedSats: number | null | undefined;
  /** The read went out at or after the deposit's own end, so a payment that landed in
   *  time was already there for blink-card to see. */
  isSentAtOrAfterEnd: boolean;
};

const railAfterStatus = ({
  rail,
  intent,
  status,
  creditedSats,
  isSentAtOrAfterEnd,
}: StatusFacts): RailState => {
  const hasArrived = isArrivedRail(rail);
  switch (status) {
    case CardCollateralDepositIntentStatus.Pending: {
      if (hasArrived) return rail;
      if (rail.kind === 'expired') return { ...rail, isConfirmed: isSentAtOrAfterEnd };
      return rail;
    }
    case CardCollateralDepositIntentStatus.Processing:
      if (rail.kind === 'credited' || rail.kind === 'creditFailed') return rail;
      return { kind: 'crediting', intent };
    case CardCollateralDepositIntentStatus.Consumed:
      return { kind: 'credited', intent, creditedSats: creditedSats ?? null };
    case CardCollateralDepositIntentStatus.Expired:
      /** A deposit a payment had reached that then expires lost that payment on the
       *  way; support takes it from there. */
      if (rail.kind === 'crediting') return { kind: 'creditFailed', intent };
      if (hasArrived) return rail;
      return { kind: 'expired', intent, isConfirmed: true };
    case CardCollateralDepositIntentStatus.Failed:
      if (rail.kind === 'credited') return rail;
      return { kind: 'creditFailed', intent };
    default:
      /** A status this build doesn't know closes the deposit rather than leaving it
       *  open to pay. */
      if (rail.kind === 'credited') return rail;
      return { kind: 'creditFailed', intent };
  }
};

type MintAnswer = Extract<CardDepositEvent, { type: 'MINT_ANSWERED' }>;

const isRateLimited = (error: CardDepositIntentError | undefined): boolean =>
  error?.code === RATE_LIMIT_EXCEEDED;

/** blink-card's wait between two deposits holds for the whole account, whichever mint it
 *  answered, one for an amount changed since too, and a later wait never shortens it. */
const withCooldownOf = (state: CardDepositState, event: MintAnswer): CardDepositState => {
  if (!isRateLimited(event.error)) return state;
  const seconds = Math.max(
    MIN_RETRY_SECONDS,
    event.error?.retryAfterSeconds ?? FALLBACK_RETRY_SECONDS,
  );
  const untilMs = event.answeredAtMs + seconds * 1000;
  const mintCooldownUntilMs = Math.max(state.mintCooldownUntilMs ?? 0, untilMs);
  return { ...state, mintCooldownUntilMs };
};

/** A mint's answer lands only on the rail still minting it: one for an amount changed
 *  since is dropped. One blink-card asked to wait is minted again once the wait is over,
 *  while it's still wanted. */
const onMintAnswered = (state: CardDepositState, event: MintAnswer): CardDepositState => {
  const rail = state.rails[event.rail];
  const isThisMint = rail.kind === 'minting' && rail.mintId === event.mintId;
  if (!isThisMint) return state;
  if (state.hasPaymentArrived) return withRail(state, event.rail, IDLE);
  if (event.intent) {
    return withRail(state, event.rail, { kind: 'open', intent: event.intent });
  }
  if (isRateLimited(event.error)) {
    const next = isWanted(state, event.rail) ? QUEUED : IDLE;
    return withRail(state, event.rail, next);
  }
  const error = event.error ?? { message: 'No deposit was minted' };
  return withRail(state, event.rail, { kind: 'refused', error });
};

export const cardDepositReducer = (
  state: CardDepositState,
  event: CardDepositEvent,
): CardDepositState => {
  switch (event.type) {
    case 'AMOUNT_SET': {
      if (state.hasPaymentArrived) return state;
      const isAddressWanted = state.visibleRail === DepositRail.Address;
      const next: CardDepositState = {
        ...state,
        requestedAmount: event.amount,
        amountSats: event.amount.settlementAmount.amount,
        isAddressWanted,
      };
      return {
        ...next,
        rails: {
          [DepositRail.Invoice]: isWanted(next, DepositRail.Invoice) ? QUEUED : IDLE,
          [DepositRail.Address]: isWanted(next, DepositRail.Address) ? QUEUED : IDLE,
        },
      };
    }

    case 'PAGE_SHOWN': {
      const shown = { ...state, visibleRail: event.rail };
      const isOpeningAddress = isAddress(event.rail) && !state.isAddressWanted;
      if (!isOpeningAddress || state.hasPaymentArrived) return shown;
      const next = { ...shown, isAddressWanted: true };
      const isAddressIdle = next.rails[DepositRail.Address].kind === 'idle';
      const shouldQueue = isAddressIdle && isWanted(next, DepositRail.Address);
      return shouldQueue ? withRail(next, DepositRail.Address, QUEUED) : next;
    }

    case 'MINT_STARTED': {
      const isQueued = state.rails[event.rail].kind === 'queued';
      const isMintInFlight = state.mintInFlightId !== undefined;
      if (!isQueued || isMintInFlight) return state;
      const started = { ...state, mintInFlightId: event.mintId };
      return withRail(started, event.rail, { kind: 'minting', mintId: event.mintId });
    }

    case 'MINT_ANSWERED': {
      const isMintInFlight = state.mintInFlightId === event.mintId;
      const answered = isMintInFlight ? { ...state, mintInFlightId: undefined } : state;
      return onMintAnswered(withCooldownOf(answered, event), event);
    }

    case 'COOLDOWN_ENDED': {
      const isThisCooldown = state.mintCooldownUntilMs === event.untilMs;
      if (!isThisCooldown) return state;
      return { ...state, mintCooldownUntilMs: undefined };
    }

    case 'STATUS_READ': {
      const rail = state.rails[event.rail];
      const intent = intentOf(rail);
      const isThisDeposit = intent?.intentId === event.intentId;
      if (!intent || !isThisDeposit) return state;
      const { sentAtMs } = event;
      const isSentAtOrAfterEnd = sentAtMs !== undefined && sentAtMs >= Date.parse(intent.expiresAt);
      const next = railAfterStatus({
        rail,
        intent,
        status: event.status,
        creditedSats: event.creditedSats,
        isSentAtOrAfterEnd,
      });
      return latchIfArrived(withRail(state, event.rail, next));
    }

    case 'COUNTDOWN_ENDED': {
      const rail = state.rails[event.rail];
      const isOpenDeposit = rail.kind === 'open' && rail.intent.intentId === event.intentId;
      if (!isOpenDeposit) return state;
      return withRail(state, event.rail, {
        kind: 'expired',
        intent: rail.intent,
        isConfirmed: false,
      });
    }

    case 'MINT_AGAIN': {
      const rail = state.rails[event.rail];
      const isConfirmedExpiry = rail.kind === 'expired' && rail.isConfirmed;
      const isRetryableRefusal = rail.kind === 'refused' && canMintAgainAfter(rail.error);
      const canMintAgain = isConfirmedExpiry || isRetryableRefusal;
      if (!canMintAgain || !isWanted(state, event.rail)) return state;
      return withRail(state, event.rail, QUEUED);
    }
  }
};

/** The rail to mint next: one at a time, the page the member sees first, since an
 *  account may mint one deposit every few seconds, and none while blink-card asked the
 *  account to wait. */
export const nextRailToMint = (state: CardDepositState): DepositRail | undefined => {
  const isRailMinting = RAILS.some((rail) => state.rails[rail].kind === 'minting');
  const isMintInFlight = isRailMinting || state.mintInFlightId !== undefined;
  const isCoolingDown = state.mintCooldownUntilMs !== undefined;
  if (isMintInFlight || isCoolingDown) return undefined;
  const otherRail = isAddress(state.visibleRail) ? DepositRail.Invoice : DepositRail.Address;
  const order = [state.visibleRail, otherRail];
  return order.find((rail) => state.rails[rail].kind === 'queued');
};

/** Where the payment that reached a deposit stands, on both pages. */
export type ArrivedOutcome = 'credited' | 'crediting' | 'creditFailed';

export const arrivedOutcome = (state: CardDepositState): ArrivedOutcome | undefined => {
  if (!state.hasPaymentArrived) return undefined;
  const kinds = RAILS.map((rail) => state.rails[rail].kind);
  if (kinds.includes('credited')) return 'credited';
  if (kinds.includes('crediting')) return 'crediting';
  return 'creditFailed';
};

/** The credited deposit, for the sats blink-card credited. */
export const creditedRail = (
  state: CardDepositState,
): Extract<RailState, { kind: 'credited' }> | undefined => {
  const credited = RAILS.map((rail) => state.rails[rail]).find((rail) => rail.kind === 'credited');
  return credited?.kind === 'credited' ? credited : undefined;
};

/** The deposit a rail hands out to pay: only an open one, and only until a payment
 *  reached either deposit. */
export const payableIntent = (
  state: CardDepositState,
  rail: DepositRail,
): CardDepositIntent | undefined => {
  const railState = state.rails[rail];
  if (state.hasPaymentArrived || railState.kind !== 'open') return undefined;
  return railState.intent;
};

/** The deposit whose status is read: any minted one not yet settled for good. */
export const followedIntentId = (
  state: CardDepositState,
  rail: DepositRail,
): string | undefined => {
  const railState = state.rails[rail];
  const isSettled = railState.kind === 'credited' || railState.kind === 'creditFailed';
  if (isSettled) return undefined;
  return intentOf(railState)?.intentId;
};
