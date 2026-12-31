import { getDevScenario } from '@app/config/dev-scenario';
import { toBtcMoneyAmount } from '@app/types/amounts';
import {
  type ClaimDepositAdapter,
  type ClaimDepositResult,
  DepositClaimDeferral,
  DepositErrorReason,
  DepositStatus,
  type ListPendingDepositsAdapter,
  type PaymentAdapterResult,
  PaymentResultStatus,
  type PendingDeposit,
} from '@app/types/payment';
import {
  type BreezSdkInterface,
  SdkError,
  SdkError_Tags as SdkErrorTags,
} from '@breeztech/breez-sdk-spark-react-native';

import {
  type ClaimOutcome,
  claimDeposit,
  listDeposits,
  type MappedDeposit,
  refundDeposit,
} from '../bridge';

const failed = (message: string): PaymentAdapterResult => ({
  status: PaymentResultStatus.Failed,
  errors: [{ message }],
});

const resolveStatus = ({
  isMature,
  claimError,
  hasRefund,
  earlyClaim,
}: MappedDeposit): DepositStatus => {
  if (hasRefund) return DepositStatus.Refunded;
  if (earlyClaim === 'settling') return DepositStatus.Claiming;
  if (!isMature) return DepositStatus.Immature;
  if (claimError?.reason === 'fee_exceeded') return DepositStatus.FeeExceeded;
  if (claimError) return DepositStatus.Error;
  return DepositStatus.Claimable;
};

const resolveErrorReason = (claimError: MappedDeposit['claimError']): DepositErrorReason | null => {
  if (!claimError) return null;
  if (claimError.reason === 'fee_exceeded') return DepositErrorReason.FeeExceeded;
  if (claimError.reason === 'missing_utxo') return DepositErrorReason.MissingUtxo;
  if (claimError.reason === 'below_dust') return DepositErrorReason.BelowDust;
  return DepositErrorReason.Generic;
};

const mapToPendingDeposit = (deposit: MappedDeposit): PendingDeposit => ({
  id: `${deposit.txid}:${deposit.vout}`,
  txid: deposit.txid,
  vout: deposit.vout,
  amount: toBtcMoneyAmount(deposit.amountSats),
  status: resolveStatus(deposit),
  errorReason: resolveErrorReason(deposit.claimError),
  requiredFeeSats: deposit.claimError?.requiredFeeSats,
  errorMessage: deposit.claimError?.message,
});

const toClaimResult = (outcome: ClaimOutcome): ClaimDepositResult => {
  if (outcome.status === 'settled') return { status: PaymentResultStatus.Success };
  /** An early claim on its way: the transfer that credits it settles later. */
  if (outcome.status === 'submitted') return { status: PaymentResultStatus.Pending };
  if (outcome.reason === 'fee_exceeded') {
    return {
      ...failed(`Claim needs ${outcome.requiredFeeSats} sats in fees`),
      deferral: DepositClaimDeferral.FeeExceeded,
      requiredFeeSats: outcome.requiredFeeSats,
    };
  }
  if (outcome.reason === 'awaiting_confirmations') {
    return {
      ...failed('Deposit cannot be claimed before it confirms'),
      deferral: DepositClaimDeferral.AwaitingConfirmations,
    };
  }
  return { ...failed(outcome.message), deferral: DepositClaimDeferral.ProviderDeclined };
};

const isClaimInProgress = (err: unknown): boolean =>
  SdkError.instanceOf(err) && err.tag === SdkErrorTags.DepositClaimInProgress;

const isDepositTooSmall = (err: unknown): boolean =>
  SdkError.instanceOf(err) && err.tag === SdkErrorTags.DepositTooSmall;

export const parseDepositId = (depositId: string): { txid: string; vout: number } | null => {
  const lastColon = depositId.lastIndexOf(':');
  if (lastColon <= 0) return null;
  const txid = depositId.substring(0, lastColon);
  const voutStr = depositId.substring(lastColon + 1);
  if (!txid || !/^\d+$/.test(voutStr)) return null;
  const vout = Number(voutStr);
  if (!Number.isSafeInteger(vout) || vout < 0) return null;
  return { txid, vout };
};

let lastUnclaimedScenario: string | null = null;
const claimedScenarioIds = new Set<string>();
const refundedScenarioIds = new Set<string>();

/* istanbul ignore next -- __DEV__ E2E scenario helper */
const syncUnclaimedScenario = (scenario: string): void => {
  if (scenario !== lastUnclaimedScenario) {
    lastUnclaimedScenario = scenario;
    claimedScenarioIds.clear();
    refundedScenarioIds.clear();
  }
};

export const getDevScenarioDeposits = (): PendingDeposit[] | null => {
  /* istanbul ignore if -- __DEV__ E2E scenario helper */
  if (__DEV__ && getDevScenario()?.startsWith('sc:unclaimed')) {
    const scenario = getDevScenario() as string;
    syncUnclaimedScenario(scenario);

    const txA = 'a'.repeat(64);
    const txB = 'b'.repeat(64);
    let base: PendingDeposit[];
    if (scenario === 'sc:unclaimed:empty') {
      base = [];
    } else if (scenario === 'sc:unclaimed:fee') {
      base = [
        {
          id: `${txA}:0`,
          txid: txA,
          vout: 0,
          amount: toBtcMoneyAmount(50_000),
          status: DepositStatus.FeeExceeded,
          errorReason: DepositErrorReason.FeeExceeded,
          requiredFeeSats: 3_000,
        },
      ];
    } else if (scenario === 'sc:unclaimed:immature') {
      base = [
        {
          id: `${txA}:0`,
          txid: txA,
          vout: 0,
          amount: toBtcMoneyAmount(50_000),
          status: DepositStatus.Immature,
          errorReason: null,
        },
      ];
    } else if (scenario === 'sc:unclaimed:claiming') {
      base = [
        {
          id: `${txA}:0`,
          txid: txA,
          vout: 0,
          amount: toBtcMoneyAmount(50_000),
          status: DepositStatus.Claiming,
          errorReason: null,
        },
        {
          id: `${txB}:0`,
          txid: txB,
          vout: 0,
          amount: toBtcMoneyAmount(2_000),
          status: DepositStatus.Claimable,
          errorReason: null,
        },
      ];
    } else if (scenario === 'sc:unclaimed:dust') {
      base = [
        {
          id: `${txA}:0`,
          txid: txA,
          vout: 0,
          amount: toBtcMoneyAmount(500),
          status: DepositStatus.Error,
          errorReason: DepositErrorReason.BelowDust,
        },
      ];
    } else if (scenario === 'sc:unclaimed:missing-utxo') {
      base = [
        {
          id: `${txA}:0`,
          txid: txA,
          vout: 0,
          amount: toBtcMoneyAmount(50_000),
          status: DepositStatus.Error,
          errorReason: DepositErrorReason.MissingUtxo,
        },
      ];
    } else if (scenario === 'sc:unclaimed:generic-error') {
      base = [
        {
          id: `${txA}:0`,
          txid: txA,
          vout: 0,
          amount: toBtcMoneyAmount(50_000),
          status: DepositStatus.Error,
          errorReason: DepositErrorReason.Generic,
        },
      ];
    } else if (scenario === 'sc:unclaimed:refunded') {
      base = [
        {
          id: `${txA}:0`,
          txid: txA,
          vout: 0,
          amount: toBtcMoneyAmount(50_000),
          status: DepositStatus.Refunded,
          errorReason: null,
        },
        {
          id: `${txB}:0`,
          txid: txB,
          vout: 0,
          amount: toBtcMoneyAmount(2_000),
          status: DepositStatus.Claimable,
          errorReason: null,
        },
      ];
    } else {
      base = [
        {
          id: `${txA}:0`,
          txid: txA,
          vout: 0,
          amount: toBtcMoneyAmount(50_000),
          status: DepositStatus.Claimable,
          errorReason: null,
        },
        {
          id: `${txB}:0`,
          txid: txB,
          vout: 0,
          amount: toBtcMoneyAmount(2_000),
          status: DepositStatus.Claimable,
          errorReason: null,
        },
      ];
    }

    return base
      .filter((d) => !claimedScenarioIds.has(d.id))
      .map((d) => (refundedScenarioIds.has(d.id) ? { ...d, status: DepositStatus.Refunded } : d));
  }
  return null;
};

export const createListPendingDeposits = (sdk: BreezSdkInterface): ListPendingDepositsAdapter => {
  return async () => {
    const devDeposits = getDevScenarioDeposits();
    /* istanbul ignore next -- __DEV__ E2E scenario hook */
    if (devDeposits !== null) return { deposits: devDeposits };
    try {
      const deposits = await listDeposits(sdk);
      return {
        deposits: deposits
          .filter(({ earlyClaim }) => earlyClaim !== 'credited')
          .map(mapToPendingDeposit),
      };
    } catch (err) {
      return {
        deposits: [],
        errors: [
          {
            message: err instanceof Error ? err.message : `List deposits failed: ${err}`,
          },
        ],
      };
    }
  };
};

export const createClaimDeposit = (sdk: BreezSdkInterface): ClaimDepositAdapter => ({
  // null signals "fee unknown" to the UI; SDK has no standalone claim-fee quote.
  getClaimFee: async ({ depositId }) => {
    if (!parseDepositId(depositId)) return null;
    return null;
  },

  claimDeposit: async ({ depositId, maxFeeSats }) => {
    const parsed = parseDepositId(depositId);
    if (!parsed) return failed(`Invalid depositId: ${depositId}`);
    const scenario = getDevScenario();
    /* istanbul ignore next -- __DEV__ E2E scenario hook */
    if (__DEV__ && scenario?.startsWith('sc:unclaimed')) {
      syncUnclaimedScenario(scenario);
      if (scenario === 'sc:unclaimed:claim-fail') return failed('timeout');
      if (scenario === 'sc:unclaimed:claim-pending') return new Promise(() => {});
      if (scenario === 'sc:unclaimed:fee') {
        return {
          ...failed('Claim needs 3000 sats in fees'),
          deferral: DepositClaimDeferral.FeeExceeded,
          requiredFeeSats: 3_000,
        };
      }
      claimedScenarioIds.add(depositId);
      return { status: PaymentResultStatus.Success };
    }
    try {
      return toClaimResult(await claimDeposit({ sdk, ...parsed, maxFeeSats }));
    } catch (err) {
      /** The SDK's sync loop is already claiming this deposit; that claim settles it. */
      if (isClaimInProgress(err)) return { status: PaymentResultStatus.Pending };
      if (isDepositTooSmall(err)) {
        return {
          ...failed('Deposit is too small to claim after fees'),
          errorReason: DepositErrorReason.BelowDust,
        };
      }
      return failed(err instanceof Error ? err.message : `Claim failed: ${err}`);
    }
  },

  refundDeposit: async ({ depositId, destinationAddress, feeRateSatPerVb }) => {
    const parsed = parseDepositId(depositId);
    if (!parsed) return failed(`Invalid depositId: ${depositId}`);
    const scenario = getDevScenario();
    /* istanbul ignore next -- __DEV__ E2E scenario hook */
    if (__DEV__ && scenario?.startsWith('sc:unclaimed')) {
      syncUnclaimedScenario(scenario);
      refundedScenarioIds.add(depositId);
      return { status: PaymentResultStatus.Success };
    }
    try {
      await refundDeposit({ sdk, ...parsed, destinationAddress, feeRateSatPerVb });
      return { status: PaymentResultStatus.Success };
    } catch (err) {
      return failed(err instanceof Error ? err.message : `Refund failed: ${err}`);
    }
  },
});
