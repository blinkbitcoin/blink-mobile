import { WalletCurrency } from '@app/graphql/generated';
import { createGetConversionQuote, mapAmountAdjustment } from '@app/self-custodial/bridge/convert';
import {
  measureObservedPayment,
  resetMeasuredOnceKeys,
  resetMeasurementContext,
  resetSettlementTracking,
  setMeasurementContext,
} from '@app/self-custodial/measurement';
import { AccountMode } from '@app/types/account';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import {
  ConvertAmountAdjustment,
  ConvertDirection,
  ConvertErrorCode,
  type ConvertQuote,
} from '@app/types/payment';
import { AmountAdjustmentReason } from '@breeztech/breez-sdk-spark-react-native';

const mockFetchLimits = jest.fn();
const mockRequireTokenId = jest.fn(() => 'usdb-token-id');
const mockRecordError = jest.fn();

jest.mock('@app/self-custodial/analytics-identity', () => ({
  /** The identity owner's own spec covers when delivery is safe; here it is in place. */
  isEnhancedIdentityApplied: () => true,
  onEnhancedIdentityApplied: () => () => undefined,
}));

const mockCrashLog = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    __esModule: true,
    default: () => ({ recordError: mockRecordError, log: mockCrashLog }),
  }),
);

const mockLogEvent = jest.fn();
jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', () => ({
    logEvent: (...args: unknown[]) => mockLogEvent(...args),
  })),
);

jest.mock('@app/self-custodial/bridge/limits', () => {
  const actual = jest.requireActual('@app/self-custodial/bridge/limits');
  return {
    ...actual,
    fetchConversionLimits: (...args: unknown[]) => mockFetchLimits(...args),
  };
});

jest.mock('@app/self-custodial/config', () => ({
  MAX_SLIPPAGE_BPS: 50,
  requireSparkTokenIdentifier: () => mockRequireTokenId(),
  sparkTokenIdentifier: () => mockRequireTokenId(),
  SparkToken: { Label: 'USDB', DefaultDecimals: 6 },
}));

const executeQuote = (quote: ConvertQuote | null) => {
  if (!quote) throw new Error('expected a conversion quote');
  return quote.execute();
};

const createSdk = () => ({
  prepareSendPayment: jest.fn().mockResolvedValue({
    paymentMethod: {},
    conversionEstimate: {
      fee: BigInt(50000),
      amountAdjustment: undefined,
    },
  }),
  sendPayment: jest.fn().mockResolvedValue(undefined),
  syncWallet: jest.fn().mockResolvedValue(undefined),
  receivePayment: jest.fn().mockResolvedValue({ paymentRequest: 'sp1own-spark-address' }),
  getInfo: jest.fn().mockResolvedValue({
    balanceSats: 1_000_000_000n,
    tokenBalances: {
      'usdb-token-id': {
        balance: 1_000_000_000n,
        tokenMetadata: { identifier: 'usdb-token-id', decimals: 6 },
      },
    },
  }),
});

describe('createGetConversionQuote — BTC → USD', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prepares a payment to own spark address with FromBitcoin conversion and USDB destination amount in token base units', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: 1000, minToAmount: 0 });
    const sdk = createSdk();

    const quote = await createGetConversionQuote(sdk as never)({
      fromAmount: toBtcMoneyAmount(5000),
      toAmount: toUsdMoneyAmount(137),
      direction: ConvertDirection.BtcToUsd,
    });

    expect(quote).not.toBeNull();
    expect(sdk.receivePayment).toHaveBeenCalled();
    // Exact-input algorithm runs at least one prepare call (discovery); the
    // destination amount is dynamic based on rate, so we only assert the
    // SDK contract (token id + conversion options) is wired correctly.
    const prepArg = sdk.prepareSendPayment.mock.calls[0][0];
    expect(prepArg.paymentRequest).toEqual({
      tag: 'Input',
      inner: { input: 'sp1own-spark-address' },
    });
    expect(prepArg.tokenIdentifier).toBe('usdb-token-id');
    expect(prepArg.conversionOptions.conversionType).toEqual({ tag: 'FromBitcoin' });
    expect(prepArg.conversionOptions.maxSlippageBps).toBe(50);
  });

  it('execute() sends the prepared payment and returns success', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: 1000, minToAmount: 0 });
    const sdk = createSdk();

    const quote = await createGetConversionQuote(sdk as never)({
      fromAmount: toBtcMoneyAmount(5000),
      toAmount: toUsdMoneyAmount(137),
      direction: ConvertDirection.BtcToUsd,
    });

    const result = await executeQuote(quote);

    expect(result.status).toBe('success');
    expect(sdk.sendPayment).toHaveBeenCalled();
  });

  it('exposes the estimated fee converted to a USD MoneyAmount in cents', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: 0, minToAmount: 0 });
    const sdk = createSdk();

    const quote = await createGetConversionQuote(sdk as never)({
      fromAmount: toBtcMoneyAmount(5000),
      toAmount: toUsdMoneyAmount(137),
      direction: ConvertDirection.BtcToUsd,
    });

    expect(quote?.feeAmount.currency).toBe(WalletCurrency.Usd);
    expect(quote?.feeAmount.amount).toBe(5);
  });

  it('throws BelowMinimum and records to crashlytics when fromAmount is under the SDK minimum', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: 10000, minToAmount: 0 });
    const sdk = createSdk();

    await expect(
      createGetConversionQuote(sdk as never)({
        fromAmount: toBtcMoneyAmount(5000),
        toAmount: toUsdMoneyAmount(137),
        direction: ConvertDirection.BtcToUsd,
      }),
    ).rejects.toMatchObject({ code: ConvertErrorCode.BelowMinimum });

    expect(mockRecordError).toHaveBeenCalled();
    expect(sdk.prepareSendPayment).not.toHaveBeenCalled();
  });

  it('throws LimitsUnavailable and records to crashlytics when fetchConversionLimits throws', async () => {
    mockFetchLimits.mockRejectedValue(new Error('limits unavailable'));
    const sdk = createSdk();

    await expect(
      createGetConversionQuote(sdk as never)({
        fromAmount: toBtcMoneyAmount(5000),
        toAmount: toUsdMoneyAmount(137),
        direction: ConvertDirection.BtcToUsd,
      }),
    ).rejects.toMatchObject({ code: ConvertErrorCode.LimitsUnavailable });

    expect(mockRecordError).toHaveBeenCalled();
    expect(sdk.prepareSendPayment).not.toHaveBeenCalled();
  });

  it('skips minimum check when minFromAmount is null (no limit)', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: null, minToAmount: null });
    const sdk = createSdk();

    const quote = await createGetConversionQuote(sdk as never)({
      fromAmount: toBtcMoneyAmount(100),
      toAmount: toUsdMoneyAmount(7),
      direction: ConvertDirection.BtcToUsd,
    });

    expect(quote).not.toBeNull();
  });

  it('clamps the discovery destination up to minToAmount when it dominates', async () => {
    // Target=2000 cents → halfDestination=1000; minFromAmount=0 → fromMin=0;
    // minToAmount=1500 dominates the Math.max so the discovery destination
    // is the to-side floor (1500 cents → 15_000_000 token base units at 6 decimals).
    mockFetchLimits.mockResolvedValue({ minFromAmount: 0, minToAmount: 1500 });
    const sdk = createSdk();

    await createGetConversionQuote(sdk as never)({
      fromAmount: toBtcMoneyAmount(5000),
      toAmount: toUsdMoneyAmount(2000),
      direction: ConvertDirection.BtcToUsd,
    });

    const prepArg = sdk.prepareSendPayment.mock.calls[0][0];
    expect(prepArg.amount).toBe(BigInt(1500 * 10 ** 4));
  });
});

describe('createGetConversionQuote — USD → BTC', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prepares a payment with ToBitcoin conversion and sat destination amount', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: 10, minToAmount: 500 });
    const sdk = createSdk();

    const quote = await createGetConversionQuote(sdk as never)({
      fromAmount: toUsdMoneyAmount(100),
      toAmount: toBtcMoneyAmount(1300),
      direction: ConvertDirection.UsdToBtc,
    });

    expect(quote).not.toBeNull();
    const arg = sdk.prepareSendPayment.mock.calls[0][0];
    expect(arg.paymentRequest).toEqual({
      tag: 'Input',
      inner: { input: 'sp1own-spark-address' },
    });
    expect(arg.tokenIdentifier).toBeUndefined();
    expect(arg.conversionOptions.conversionType).toEqual({
      tag: 'ToBitcoin',
      inner: { fromTokenIdentifier: 'usdb-token-id' },
    });
    expect(arg.conversionOptions.maxSlippageBps).toBe(50);
  });
});

describe('createGetConversionQuote — error handling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchLimits.mockResolvedValue({ minFromAmount: null, minToAmount: null });
  });

  it('re-throws and records to crashlytics when prepareSendPayment fails', async () => {
    const sdk = {
      prepareSendPayment: jest.fn().mockRejectedValue(new Error('prepare failed')),
      sendPayment: jest.fn(),
      receivePayment: jest.fn().mockResolvedValue({ paymentRequest: 'sp1own-spark-address' }),
      getInfo: jest.fn().mockResolvedValue({ tokenBalances: {} }),
    };

    await expect(
      createGetConversionQuote(sdk as never)({
        fromAmount: toBtcMoneyAmount(5000),
        toAmount: toUsdMoneyAmount(137),
        direction: ConvertDirection.BtcToUsd,
      }),
    ).rejects.toThrow('prepare failed');

    expect(mockRecordError).toHaveBeenCalled();
    expect(sdk.sendPayment).not.toHaveBeenCalled();
    /** The breadcrumb names the direction only: amounts are payment data. */
    expect(mockCrashLog).toHaveBeenCalledWith(expect.stringContaining('[Convert]'));
    const breadcrumbs = mockCrashLog.mock.calls.map(([line]) => String(line)).join('\n');
    expect(breadcrumbs).not.toMatch(/5000|137/);
  });

  it('execute() records to crashlytics and returns failed when sendPayment throws', async () => {
    const sdk = {
      prepareSendPayment: jest.fn().mockResolvedValue({
        paymentMethod: {},
        conversionEstimate: { fee: BigInt(0), amountAdjustment: undefined },
      }),
      sendPayment: jest.fn().mockRejectedValue(new Error('send failed')),
      receivePayment: jest.fn().mockResolvedValue({ paymentRequest: 'sp1own-spark-address' }),
      getInfo: jest.fn().mockResolvedValue({ tokenBalances: {} }),
    };

    const quote = await createGetConversionQuote(sdk as never)({
      fromAmount: toBtcMoneyAmount(5000),
      toAmount: toUsdMoneyAmount(137),
      direction: ConvertDirection.BtcToUsd,
    });
    const result = await executeQuote(quote);

    expect(result.status).toBe('failed');
    expect(result.errors?.[0].message).toBe('send failed');
    expect(mockRecordError).toHaveBeenCalled();
  });

  it('bails out of the correction step when the SDK signals IncreasedToAvoidDust on the final quote, surfacing the all-balance quote unchanged (Bug #2)', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: 50, minToAmount: null });
    const balance = BigInt(2_996_706);
    const sdk = {
      prepareSendPayment: jest
        .fn()
        .mockResolvedValueOnce({
          paymentMethod: {},
          conversionEstimate: {
            amountIn: BigInt(1_251_471),
            amountOut: BigInt(1_524),
            fee: BigInt(1_252),
            amountAdjustment: undefined,
          },
        })
        .mockResolvedValueOnce({
          paymentMethod: {},
          conversionEstimate: {
            amountIn: balance,
            amountOut: BigInt(3_651),
            fee: BigInt(2_998),
            amountAdjustment: AmountAdjustmentReason.IncreasedToAvoidDust,
          },
        }),
      sendPayment: jest.fn().mockResolvedValue(undefined),
      syncWallet: jest.fn().mockResolvedValue(undefined),
      receivePayment: jest.fn().mockResolvedValue({ paymentRequest: 'sp1own-spark-address' }),
      getInfo: jest.fn().mockResolvedValue({
        balanceSats: 0n,
        tokenBalances: {
          'usdb-token-id': {
            balance,
            tokenMetadata: { identifier: 'usdb-token-id', decimals: 6 },
          },
        },
      }),
    };

    const quote = await createGetConversionQuote(sdk as never)({
      fromAmount: toUsdMoneyAmount(249),
      toAmount: toBtcMoneyAmount(3_032),
      direction: ConvertDirection.UsdToBtc,
    });

    expect(sdk.prepareSendPayment).toHaveBeenCalledTimes(2);
    expect(quote?.amountAdjustment).toBe(ConvertAmountAdjustment.IncreasedToAvoidDust);
  });

  it('rethrows when the corrected re-quote rejects after an overshoot, never executing the discovery quote', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: null, minToAmount: null });
    const sdk = {
      prepareSendPayment: jest
        .fn()
        .mockResolvedValueOnce({
          paymentMethod: {},
          conversionEstimate: {
            amountIn: BigInt(2500),
            amountOut: BigInt(60),
            fee: BigInt(50),
            amountAdjustment: undefined,
          },
        })
        .mockResolvedValueOnce({
          paymentMethod: {},
          conversionEstimate: {
            amountIn: BigInt(7500),
            amountOut: BigInt(180),
            fee: BigInt(50),
            amountAdjustment: undefined,
          },
        })
        .mockRejectedValueOnce(new Error('corrected quote rejected')),
      sendPayment: jest.fn(),
      receivePayment: jest.fn().mockResolvedValue({ paymentRequest: 'sp1own-spark-address' }),
      getInfo: jest.fn().mockResolvedValue({
        balanceSats: BigInt(1_000_000_000),
        tokenBalances: {
          'usdb-token-id': {
            balance: BigInt(1_000_000_000),
            tokenMetadata: { identifier: 'usdb-token-id', decimals: 6 },
          },
        },
      }),
    };

    await expect(
      createGetConversionQuote(sdk as never)({
        fromAmount: toBtcMoneyAmount(5000),
        toAmount: toUsdMoneyAmount(180),
        direction: ConvertDirection.BtcToUsd,
      }),
    ).rejects.toThrow('corrected quote rejected');

    expect(sdk.prepareSendPayment).toHaveBeenCalledTimes(3);
    expect(sdk.sendPayment).not.toHaveBeenCalled();
    expect(mockRecordError).toHaveBeenCalled();
  });

  it('propagates the configuration error when SPARK_TOKEN_IDENTIFIER is missing', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: 0, minToAmount: 0 });
    mockRequireTokenId.mockImplementationOnce(() => {
      throw new Error('SPARK_TOKEN_IDENTIFIER is not configured for this build');
    });
    const sdk = createSdk();

    await expect(
      createGetConversionQuote(sdk as never)({
        fromAmount: toBtcMoneyAmount(5000),
        toAmount: toUsdMoneyAmount(137),
        direction: ConvertDirection.BtcToUsd,
      }),
    ).rejects.toThrow('SPARK_TOKEN_IDENTIFIER is not configured for this build');

    expect(mockRecordError).toHaveBeenCalled();
    expect(sdk.prepareSendPayment).not.toHaveBeenCalled();
    expect(sdk.sendPayment).not.toHaveBeenCalled();
  });
});

describe('mapAmountAdjustment', () => {
  it('maps undefined to undefined', () => {
    expect(mapAmountAdjustment(undefined)).toBeUndefined();
  });

  it('maps FlooredToMinLimit to the benign FlooredToMin adjustment', () => {
    expect(mapAmountAdjustment(AmountAdjustmentReason.FlooredToMinLimit)).toBe(
      ConvertAmountAdjustment.FlooredToMin,
    );
  });

  it('maps IncreasedToAvoidDust to the dust-gate adjustment', () => {
    expect(mapAmountAdjustment(AmountAdjustmentReason.IncreasedToAvoidDust)).toBe(
      ConvertAmountAdjustment.IncreasedToAvoidDust,
    );
  });
});

describe('createGetConversionQuote — quote refinement paths', () => {
  const estimate = (amountIn: bigint, amountOut: bigint, fee: bigint) => ({
    paymentMethod: {},
    conversionEstimate: { amountIn, amountOut, fee, amountAdjustment: undefined },
  });

  const sdkWith = (
    prepareResponses: unknown[],
    info: Record<string, unknown> = {
      balanceSats: 1_000_000_000n,
      tokenBalances: {
        'usdb-token-id': {
          balance: 1_000_000_000n,
          tokenMetadata: { identifier: 'usdb-token-id', decimals: 6 },
        },
      },
    },
  ) => {
    const prepareSendPayment = jest.fn();
    prepareResponses.forEach((response) => {
      prepareSendPayment.mockResolvedValueOnce(response);
    });
    return {
      prepareSendPayment,
      sendPayment: jest.fn().mockResolvedValue(undefined),
      receivePayment: jest.fn().mockResolvedValue({ paymentRequest: 'sp1own-spark-address' }),
      getInfo: jest.fn().mockResolvedValue(info),
    };
  };

  const btcToUsd = {
    fromAmount: toBtcMoneyAmount(5000),
    toAmount: toUsdMoneyAmount(180),
    direction: ConvertDirection.BtcToUsd,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchLimits.mockResolvedValue({ minFromAmount: null, minToAmount: null });
  });

  it('throws BelowMinimum when the destination amount is under minToAmount', async () => {
    mockFetchLimits.mockResolvedValue({ minFromAmount: null, minToAmount: 500 });
    const sdk = sdkWith([]);

    await expect(
      createGetConversionQuote(sdk as never)({
        fromAmount: toBtcMoneyAmount(5000),
        toAmount: toUsdMoneyAmount(137),
        direction: ConvertDirection.BtcToUsd,
      }),
    ).rejects.toMatchObject({
      code: ConvertErrorCode.BelowMinimum,
      message: 'Destination amount is below the conversion minimum',
    });
    expect(sdk.prepareSendPayment).not.toHaveBeenCalled();
  });

  it('returns null when the discovery quote carries no conversion estimate', async () => {
    const sdk = sdkWith([{ paymentMethod: {}, conversionEstimate: undefined }]);

    const quote = await createGetConversionQuote(sdk as never)(btcToUsd);

    expect(quote).toBeNull();
    expect(sdk.prepareSendPayment).toHaveBeenCalledTimes(1);
  });

  it('keeps the discovery quote when its amountOut projects to a zero target', async () => {
    const sdk = sdkWith([estimate(2500n, 0n, 70000n)]);

    const quote = await createGetConversionQuote(sdk as never)(btcToUsd);

    expect(sdk.prepareSendPayment).toHaveBeenCalledTimes(1);
    expect(quote?.feeAmount.amount).toBe(7);
  });

  it('caps the input at the actual balance and keeps the final quote when it does not overshoot', async () => {
    const sdk = sdkWith([estimate(2500n, 600_000n, 10_000n), estimate(4000n, 960_000n, 20_000n)], {
      balanceSats: 4000n,
      tokenBalances: {},
    });

    const quote = await createGetConversionQuote(sdk as never)(btcToUsd);

    expect(sdk.prepareSendPayment).toHaveBeenCalledTimes(2);
    // 600_000 * 4000 (balance, not the requested 5000) / 2500
    expect(sdk.prepareSendPayment.mock.calls[1][0].amount).toBe(960_000n);
    expect(quote?.feeAmount.amount).toBe(2);
  });

  it('returns null when the final quote carries no conversion estimate', async () => {
    const sdk = sdkWith([
      estimate(2500n, 60n, 10_000n),
      { paymentMethod: {}, conversionEstimate: undefined },
    ]);

    const quote = await createGetConversionQuote(sdk as never)(btcToUsd);

    expect(sdk.prepareSendPayment).toHaveBeenCalledTimes(2);
    expect(quote).toBeNull();
  });

  it('re-quotes once with the ratio-corrected target when the final quote overshoots', async () => {
    const sdk = sdkWith([
      estimate(2500n, 60n, 10_000n),
      estimate(7500n, 180n, 20_000n),
      estimate(5000n, 80n, 30_000n),
    ]);

    const quote = await createGetConversionQuote(sdk as never)(btcToUsd);

    expect(sdk.prepareSendPayment).toHaveBeenCalledTimes(3);
    expect(sdk.prepareSendPayment.mock.calls[1][0].amount).toBe(120n);
    // 120 * 5000 / 7500
    expect(sdk.prepareSendPayment.mock.calls[2][0].amount).toBe(80n);
    expect(quote?.feeAmount.amount).toBe(3);
  });

  it('falls back to the discovery quote when the corrected target rounds to zero', async () => {
    const sdk = sdkWith([estimate(5000n, 1n, 40_000n), estimate(10_000n, 1n, 20_000n)]);

    const quote = await createGetConversionQuote(sdk as never)(btcToUsd);

    expect(sdk.prepareSendPayment).toHaveBeenCalledTimes(2);
    expect(quote?.feeAmount.amount).toBe(4);
  });

  it('treats a missing USDB token as a zero balance on USD → BTC and uses the requested input', async () => {
    const sdk = sdkWith([estimate(1_000_000n, 1300n, 0n), estimate(1_000_000n, 1300n, 0n)], {
      balanceSats: 0n,
      tokenBalances: {},
    });

    const quote = await createGetConversionQuote(sdk as never)({
      fromAmount: toUsdMoneyAmount(100),
      toAmount: toBtcMoneyAmount(1300),
      direction: ConvertDirection.UsdToBtc,
    });

    expect(quote).not.toBeNull();
    // 100 cents at the default 6 decimals = 1_000_000 base units, so the target stays at 1300 sats
    expect(sdk.prepareSendPayment.mock.calls[1][0].amount).toBe(1300n);
  });

  it('execute() reports a non-Error rejection with a generic message', async () => {
    const sdk = sdkWith([estimate(2500n, 0n, 0n)]);
    sdk.sendPayment.mockRejectedValue('boom');

    const quote = await createGetConversionQuote(sdk as never)(btcToUsd);
    const result = await executeQuote(quote);

    expect(result).toEqual({
      status: 'failed',
      errors: [{ message: 'Conversion failed: boom', code: undefined }],
    });
    expect(mockRecordError).toHaveBeenCalled();
  });
});

describe('swap telemetry', () => {
  const COMPLETED = 0;
  const PENDING = 1;
  const FAILED = 2;
  const SEND = 0;

  const loggedEvents = () => mockLogEvent.mock.calls.map(([name]) => name);
  const params = {
    fromAmount: toBtcMoneyAmount(5000),
    toAmount: toUsdMoneyAmount(137),
    direction: ConvertDirection.BtcToUsd,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    resetMeasuredOnceKeys();
    resetSettlementTracking();
    setMeasurementContext({
      accountId: 'sc-1',
      mode: AccountMode.Enhanced,
      network: 'mainnet',
    });
    mockFetchLimits.mockResolvedValue({ minFromAmount: 1000, minToAmount: 0 });
  });

  afterAll(() => {
    resetMeasurementContext();
  });

  it('logs nothing for fetching a quote: a fetched quote is not a shown one', async () => {
    await createGetConversionQuote(createSdk() as never)(params);

    expect(mockLogEvent).not.toHaveBeenCalled();
  });

  it('reports a conversion the SDK completed, with its source', async () => {
    const sdk = createSdk();
    sdk.sendPayment.mockResolvedValue({ payment: { id: 'cv-1', status: COMPLETED } });

    const quote = await createGetConversionQuote(sdk as never)({
      ...params,
      source: 'auto_convert',
    });
    await quote?.execute();

    expect(mockLogEvent).toHaveBeenCalledWith('sc_swap_completed', {
      network: 'mainnet',
      direction: ConvertDirection.BtcToUsd,
      source: 'auto_convert',
    });
  });

  it('holds a pending conversion until the SDK says how it ended', async () => {
    const sdk = createSdk();
    sdk.sendPayment.mockResolvedValue({ payment: { id: 'cv-1', status: PENDING } });

    const quote = await createGetConversionQuote(sdk as never)(params);
    const result = await quote?.execute();

    expect(result?.status).toBe('success');
    expect(mockLogEvent).not.toHaveBeenCalled();

    measureObservedPayment({
      id: 'cv-1',
      status: FAILED,
      paymentType: SEND,
      method: 0,
    } as never);

    expect(loggedEvents()).toEqual(['sc_swap_failed']);
  });

  it('does not report a quote made for one account but executed after a switch', async () => {
    const sdk = createSdk();
    sdk.sendPayment.mockResolvedValue({ payment: { id: 'cv-1', status: COMPLETED } });
    const quote = await createGetConversionQuote(sdk as never)(params);

    setMeasurementContext({
      accountId: 'sc-2',
      mode: AccountMode.Enhanced,
      network: 'mainnet',
    });
    await quote?.execute();

    expect(mockLogEvent).not.toHaveBeenCalled();
  });

  it('does not report a rejection that arrives after a switch to another account', async () => {
    const sdk = createSdk();
    let rejectSend: (err: unknown) => void = () => undefined;
    sdk.sendPayment.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectSend = reject;
        }),
    );
    const quote = await createGetConversionQuote(sdk as never)(params);

    const executing = quote?.execute();
    setMeasurementContext({
      accountId: 'sc-2',
      mode: AccountMode.Enhanced,
      network: 'mainnet',
    });
    rejectSend(new Error('send failed'));
    await executing;

    expect(mockLogEvent).not.toHaveBeenCalled();
  });

  it('reports a thrown conversion as failed', async () => {
    const sdk = createSdk();
    sdk.sendPayment.mockRejectedValue(new Error('send failed'));

    const quote = await createGetConversionQuote(sdk as never)(params);
    await quote?.execute();

    expect(loggedEvents()).toEqual(['sc_swap_failed']);
  });
});
