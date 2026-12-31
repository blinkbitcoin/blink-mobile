import { CardCollateralDepositMethod, WalletCurrency } from '@app/graphql/generated';
import { requestSignalContext } from '@app/graphql/request-signal-link';
import {
  type CardDepositIntent,
  type CardDepositIntentError,
  useCardDepositIntentCreate,
  useCardDepositIntentStatus,
} from '@app/hooks/use-card-deposit-intent';
import { useCountdown } from '@app/hooks/use-countdown';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { usePriceConversion } from '@app/hooks/use-price-conversion';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import {
  CARD,
  type MoneyAmount,
  toBtcMoneyAmount,
  type WalletOrDisplayCurrency,
} from '@app/types/amounts';
import { toastShow } from '@app/utils/toast';
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';

import {
  type ArrivedOutcome,
  arrivedOutcome,
  type CardDepositEvent,
  type CardDepositState,
  canMintAgainAfter,
  cardDepositReducer,
  creditedRail,
  DepositRail,
  followedIntentId,
  initialCardDepositState,
  intentOf,
  nextRailToMint,
  payableIntent,
  type RailState,
  TOO_MANY_PENDING_DEPOSIT_INTENTS,
} from '../payment/card-deposit-machine';
import { getPaymentRequestFullUri } from '../payment/helpers';
import { Invoice, PaymentRequestState, type PaymentRequestStateType } from '../payment/index.types';
import type {
  ReceiveInvoiceInfo,
  ReceivePaymentRequestState,
} from '../payment/request-state.types';

const noop = (): void => undefined;

type UriParams = { uppercase?: boolean; prefix?: boolean };
type Dispatch = (event: CardDepositEvent) => void;

const METHOD_BY_RAIL: Record<DepositRail, CardCollateralDepositMethod> = {
  [DepositRail.Invoice]: CardCollateralDepositMethod.Lightning,
  [DepositRail.Address]: CardCollateralDepositMethod.Onchain,
};

const STATE_BY_OUTCOME: Record<ArrivedOutcome, PaymentRequestStateType> = {
  credited: PaymentRequestState.Paid,
  crediting: PaymentRequestState.Converting,
  creditFailed: PaymentRequestState.Error,
};

/** What a rail's page shows while no payment has reached either deposit. An expiry
 *  waits for blink-card's read before it offers a new deposit, so a payment that landed
 *  just in time shows instead. */
const pageStateOf = (rail: RailState): PaymentRequestStateType => {
  switch (rail.kind) {
    case 'idle':
      return PaymentRequestState.Idle;
    case 'queued':
    case 'minting':
      return PaymentRequestState.Loading;
    case 'open':
      return PaymentRequestState.Created;
    case 'expired':
      return rail.isConfirmed ? PaymentRequestState.Expired : PaymentRequestState.Loading;
    case 'refused':
      return PaymentRequestState.Error;
    case 'crediting':
      return PaymentRequestState.Converting;
    case 'credited':
      return PaymentRequestState.Paid;
    case 'creditFailed':
      return PaymentRequestState.Error;
  }
};

/** Why a rail's mint was refused, when blink-card says more than that. */
const refusalMessage = (
  rail: RailState,
  LL: TranslationFunctions,
  otherwise: string | undefined,
): string | undefined => {
  if (rail.kind !== 'refused') return undefined;
  const isTooManyWaiting = rail.error.code === TOO_MANY_PENDING_DEPOSIT_INTENTS;
  return isTooManyWaiting ? LL.CardFlow.CardBalanceTransfer.tooManyPending() : otherwise;
};

const isRetryableRefusal = (rail: RailState): boolean =>
  rail.kind === 'refused' && canMintAgainAfter(rail.error);

/** How long a mint waits for blink-card. No other mint starts before one answers, so a
 *  mint that never did would hold every later one, the edited amount's too. Given up,
 *  it reads as refused, and the member can ask again. */
const MINT_TIMEOUT_MS = 30_000;

/** What a mint given up at its deadline answers. */
const MINT_GIVEN_UP = { error: { message: 'The deposit got no answer in time' } };

/** Mints the rail the machine asks for, one at a time. Each mint has its own id, so
 *  an answer that comes back after the request moved on is told apart and dropped. */
const useMintRunner = (state: CardDepositState, dispatch: Dispatch) => {
  const { create } = useCardDepositIntentCreate();
  const mintIdRef = useRef(0);
  const startedMintIdsRef = useRef(new Set<number>());
  const isMountedRef = useRef(true);
  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  const railToMint = nextRailToMint(state);
  useEffect(() => {
    if (!railToMint) return;
    mintIdRef.current += 1;
    dispatch({ type: 'MINT_STARTED', rail: railToMint, mintId: mintIdRef.current });
  }, [railToMint, dispatch]);

  const { amountSats } = state;
  const invoiceRail = state.rails[DepositRail.Invoice];
  const addressRail = state.rails[DepositRail.Address];
  useEffect(() => {
    const mintingRails = [
      { rail: DepositRail.Invoice, railState: invoiceRail },
      { rail: DepositRail.Address, railState: addressRail },
    ];
    mintingRails.forEach(({ rail, railState }) => {
      if (railState.kind !== 'minting') return;
      const { mintId } = railState;
      if (startedMintIdsRef.current.has(mintId)) return;
      startedMintIdsRef.current.add(mintId);
      /** Answered once: by blink-card, or by the deadline, whether or not the request
       *  gives up when told to. An answer after the deadline is dropped. */
      let isAnswered = false;
      const answer = (result: { intent?: CardDepositIntent; error?: CardDepositIntentError }) => {
        if (isAnswered) return;
        isAnswered = true;
        clearTimeout(deadline);
        if (!isMountedRef.current) return;
        dispatch({
          type: 'MINT_ANSWERED',
          rail,
          mintId,
          intent: result.intent,
          error: result.error,
          answeredAtMs: Date.now(),
        });
      };
      const controller = new AbortController();
      const deadline = setTimeout(() => {
        controller.abort();
        answer(MINT_GIVEN_UP);
      }, MINT_TIMEOUT_MS);
      const context = requestSignalContext(controller.signal);
      create(amountSats, METHOD_BY_RAIL[rail], context).then(answer);
    });
  }, [invoiceRail, addressRail, amountSats, create, dispatch]);
};

/** Waits out the time blink-card asked the account to wait before it mints again. */
const useMintCooldown = (untilMs: number | undefined, dispatch: Dispatch) => {
  useEffect(() => {
    if (untilMs === undefined) return undefined;
    const msLeft = Math.max(0, untilMs - Date.now());
    const timer = setTimeout(() => dispatch({ type: 'COOLDOWN_ENDED', untilMs }), msLeft);
    return () => clearTimeout(timer);
  }, [untilMs, dispatch]);
};

/** How often an expiry is read again until blink-card answers. */
const EXPIRY_READ_RETRY_MS = 5000;

/** How long one read of its own waits for blink-card before it counts as no answer. */
const FRESH_READ_TIMEOUT_MS = 10_000;

/** How often a deposit a payment reached is read afresh while blink-card credits it. The
 *  regular look goes out again only once the last one answered, so one that never does
 *  would leave both pages on crediting, even after the credit landed. */
const CREDITING_READ_MS = 15_000;

/** A read that gives no answer in time is no answer, whether or not the request gives
 *  up when told to. */
const readWithin = async <T>(
  read: (signal: AbortSignal) => Promise<T | undefined>,
  ms: number,
): Promise<T | undefined> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(undefined);
    }, ms);
  });
  const answer = await Promise.race([read(controller.signal), timeout]);
  clearTimeout(timer);
  return answer;
};

/** Follows the deposit a rail holds. When its own time runs out (the invoice's
 *  countdown, here), it reads blink-card again until it answers, so a payment that
 *  landed just in time shows instead of a new deposit. */
type RailStatusParams = {
  rail: DepositRail;
  state: CardDepositState;
  dispatch: Dispatch;
  /** When the deposit's own time runs out here; none for an address. */
  endsAt: Date | null;
};

const useRailStatus = ({ rail, state, dispatch, endsAt }: RailStatusParams) => {
  const intentId = followedIntentId(state, rail);
  const { status, creditedSats, readIntentId, read } = useCardDepositIntentStatus(intentId);

  /** A regular look may have gone out before the deposit's end, so it never confirms
   *  the end by itself. */
  useEffect(() => {
    if (!readIntentId || !status) return;
    dispatch({
      type: 'STATUS_READ',
      rail,
      intentId: readIntentId,
      status,
      creditedSats,
    });
  }, [rail, readIntentId, status, creditedSats, dispatch]);

  const { isExpired } = useCountdown(endsAt);
  useEffect(() => {
    if (!isExpired || !intentId) return;
    dispatch({ type: 'COUNTDOWN_ENDED', rail, intentId });
  }, [isExpired, intentId, rail, dispatch]);

  /** The latest read, so a new one doesn't start the expiry's reads over. */
  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  });
  const railState = state.rails[rail];
  const isAwaitingExpiryRead = railState.kind === 'expired' && !railState.isConfirmed;
  const awaitedExpiresAt = isAwaitingExpiryRead ? railState.intent.expiresAt : undefined;
  useEffect(() => {
    if (awaitedExpiresAt === undefined) return undefined;
    const endsAtMs = Date.parse(awaitedExpiresAt);
    let isActive = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const readExpiry = async () => {
      const sentAtMs = Date.now();
      const fresh = await readWithin(readRef.current, FRESH_READ_TIMEOUT_MS);
      if (!isActive) return;
      if (!fresh) {
        retryTimer = setTimeout(readExpiry, EXPIRY_READ_RETRY_MS);
        return;
      }
      dispatch({
        type: 'STATUS_READ',
        rail,
        intentId: fresh.intentId,
        status: fresh.status,
        creditedSats: fresh.creditedSats,
        sentAtMs,
      });
      /** The countdown reads zero for the last part of its last second, so a read sent
       *  then can't tell the deposit ran out, however late it answers: another one goes
       *  out at its real end. */
      const isSentBeforeEnd = sentAtMs < endsAtMs;
      if (isSentBeforeEnd) {
        retryTimer = setTimeout(readExpiry, Math.max(0, endsAtMs - Date.now()));
      }
    };
    readExpiry();
    return () => {
      isActive = false;
      clearTimeout(retryTimer);
    };
  }, [awaitedExpiresAt, rail, dispatch]);

  /** The same deposit is read again, every read under its own deadline, until the credit
   *  settles: nothing is paid or minted again. */
  const creditingIntentId = railState.kind === 'crediting' ? railState.intent.intentId : undefined;
  useEffect(() => {
    if (creditingIntentId === undefined) return undefined;
    let isActive = true;
    let nextReadTimer: ReturnType<typeof setTimeout> | undefined;
    const readCredit = async () => {
      const fresh = await readWithin(readRef.current, FRESH_READ_TIMEOUT_MS);
      if (!isActive) return;
      if (fresh) {
        dispatch({
          type: 'STATUS_READ',
          rail,
          intentId: fresh.intentId,
          status: fresh.status,
          creditedSats: fresh.creditedSats,
        });
      }
      nextReadTimer = setTimeout(readCredit, CREDITING_READ_MS);
    };
    nextReadTimer = setTimeout(readCredit, CREDITING_READ_MS);
    return () => {
      isActive = false;
      clearTimeout(nextReadTimer);
    };
  }, [creditingIntentId, rail, dispatch]);
};

/**
 * Receive into the Card Balance. blink-card mints the Lightning invoice and the on-chain
 * address for the card, never the member's wallets or their Lightning address, since a
 * payment to those lands in a wallet. It mints them only for an amount, and the address
 * only once its page is opened for that amount, because each one holds one of the few
 * deposits an account may have waiting. The machine in `card-deposit-machine.ts`
 * decides every move; this hook runs its effects and reads it out for the screen.
 */
export const useCardDepositRequest = (): ReceivePaymentRequestState | null => {
  const { LL } = useI18nContext();
  const { convertMoneyAmount } = usePriceConversion();
  const { formatMoneyAmount } = useDisplayCurrency();
  const [state, dispatch] = useReducer(cardDepositReducer, initialCardDepositState);

  useMintRunner(state, dispatch);
  useMintCooldown(state.mintCooldownUntilMs, dispatch);
  const invoiceRail = state.rails[DepositRail.Invoice];
  const addressRail = state.rails[DepositRail.Address];

  /** Only the invoice is counted down here. An address has no countdown of its own: it
   *  ends only when blink-card reports it expired. */
  const invoiceIntent = intentOf(invoiceRail);
  const isInvoiceCountingDown = invoiceRail.kind === 'open';
  const invoiceEndsAt = useMemo(
    () => (invoiceIntent && isInvoiceCountingDown ? new Date(invoiceIntent.expiresAt) : null),
    [invoiceIntent, isInvoiceCountingDown],
  );
  useRailStatus({ rail: DepositRail.Invoice, state, dispatch, endsAt: invoiceEndsAt });
  useRailStatus({ rail: DepositRail.Address, state, dispatch, endsAt: null });
  const { remainingSeconds } = useCountdown(invoiceEndsAt);

  const { requestedAmount, amountSats, hasPaymentArrived } = state;
  const setAmount = useCallback(
    (amount: MoneyAmount<WalletOrDisplayCurrency>) => {
      if (!convertMoneyAmount) return;
      dispatch({
        type: 'AMOUNT_SET',
        amount: {
          unitOfAccountAmount: amount,
          settlementAmount: convertMoneyAmount(amount, WalletCurrency.Btc),
        },
      });
    },
    [convertMoneyAmount],
  );
  const onPageShown = useCallback((isOnChainPage: boolean) => {
    const rail = isOnChainPage ? DepositRail.Address : DepositRail.Invoice;
    dispatch({ type: 'PAGE_SHOWN', rail });
  }, []);

  const outcome = arrivedOutcome(state);
  const credited = creditedRail(state);
  const hasAnnouncedCreditRef = useRef(false);
  useEffect(() => {
    if (!credited || hasAnnouncedCreditRef.current) return;
    hasAnnouncedCreditRef.current = true;
    const sats = credited.creditedSats ?? amountSats;
    const amount = formatMoneyAmount({ moneyAmount: toBtcMoneyAmount(sats) });
    toastShow({ type: 'success', message: LL.CardFlow.Deposit.credited({ amount }), LL });
  }, [credited, amountSats, formatMoneyAmount, LL]);

  const invoice = payableIntent(state, DepositRail.Invoice)?.destination;
  const info = useMemo<{ data: ReceiveInvoiceInfo } | undefined>(() => {
    if (!invoice) return undefined;
    return {
      data: {
        invoiceType: Invoice.Lightning,
        paymentRequest: invoice,
        getFullUriFn: ({ uppercase, prefix }: UriParams) =>
          getPaymentRequestFullUri({
            input: invoice,
            uppercase,
            prefix,
            type: Invoice.Lightning,
          }),
        getCopyableInvoiceFn: () => invoice,
      },
    };
  }, [invoice]);

  const address = payableIntent(state, DepositRail.Address)?.destination;
  const getOnchainFullUriFn = useMemo(() => {
    if (!address) return undefined;
    return ({ uppercase, prefix }: UriParams) =>
      getPaymentRequestFullUri({
        input: address,
        amount: amountSats,
        uppercase,
        prefix,
        type: Invoice.OnChain,
      });
  }, [address, amountSats]);
  const getOnchainCopyableFn = useMemo(() => {
    if (!getOnchainFullUriFn) return undefined;
    return () => getOnchainFullUriFn({});
  }, [getOnchainFullUriFn]);

  const mintInvoiceAgain = useCallback(
    () => dispatch({ type: 'MINT_AGAIN', rail: DepositRail.Invoice }),
    [],
  );
  const mintAddressAgain = useCallback(
    () => dispatch({ type: 'MINT_AGAIN', rail: DepositRail.Address }),
    [],
  );

  if (!convertMoneyAmount) return null;

  /** Both pages say where the payment stands, whichever deposit it reached. */
  const arrivedState = outcome ? STATE_BY_OUTCOME[outcome] : undefined;
  const invoicePageState = arrivedState ?? pageStateOf(invoiceRail);
  const onchainState = arrivedState ?? pageStateOf(addressRail);
  const canSetAmount = !hasPaymentArrived;
  const regenerateInvoice = hasPaymentArrived ? noop : mintInvoiceAgain;
  /** A refused mint, or an expired address, can be minted again for the same amount
   *  until a payment arrives. */
  const isAddressExpired = onchainState === PaymentRequestState.Expired;
  const canRetryInvoice = isRetryableRefusal(invoiceRail) && !hasPaymentArrived;
  const canMintAddressAgain = isRetryableRefusal(addressRail) || isAddressExpired;
  const canRetryAddress = canMintAddressAgain && !hasPaymentArrived;
  const retryInvoice = canRetryInvoice ? mintInvoiceAgain : undefined;
  const retryOnchainAddress = canRetryAddress ? mintAddressAgain : undefined;
  const hasAmount = amountSats > 0;
  const amountPrompt = hasAmount ? undefined : LL.CardFlow.Deposit.setAmount();
  const isAddressRefused = addressRail.kind === 'refused';
  /** A payment blink-card couldn't credit reads as failed on both pages. */
  const isCreditFailed = outcome === 'creditFailed';
  const creditFailedMessage = isCreditFailed ? LL.CardFlow.Deposit.failed() : undefined;
  const invoiceExpiresIn = isInvoiceCountingDown ? remainingSeconds : null;

  return {
    type: Invoice.Lightning,
    state: invoicePageState,
    setType: noop,
    setMemo: noop,
    setAmount,
    switchReceivingWallet: noop,
    setExpirationTime: noop,
    regenerateInvoice,
    expiresInSeconds: invoiceExpiresIn,
    canSetExpirationTime: false,
    memoChangeText: LL.CardFlow.Deposit.note(),
    setMemoChangeText: noop,
    convertMoneyAmount,
    settlementAmount: requestedAmount?.settlementAmount,
    unitOfAccountAmount: requestedAmount?.unitOfAccountAmount,
    receivingWalletDescriptor: { id: CARD, currency: WalletCurrency.Btc },
    canSetAmount,
    canSetMemo: false,
    canUsePaycode: false,
    lnAddressHostname: '',
    feesInformation: undefined,
    info,
    onchainAddress: address,
    onchainAddressFailed: isAddressRefused,
    onchainState,
    getOnchainFullUriFn,
    getOnchainCopyableFn,
    pr: { state: invoicePageState, info },
    destination: CARD,
    amountPrompt,
    convertingMessage: LL.CardFlow.Deposit.crediting(),
    errorMessage: creditFailedMessage ?? refusalMessage(invoiceRail, LL, undefined),
    onchainErrorMessage:
      creditFailedMessage ?? refusalMessage(addressRail, LL, LL.CardFlow.Deposit.addressFailed()),
    onPageShown,
    retryInvoice,
    retryOnchainAddress,
  };
};
