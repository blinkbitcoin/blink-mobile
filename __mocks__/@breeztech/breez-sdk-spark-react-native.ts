/* eslint-disable camelcase */
const SdkEvent_Tags = {
  Synced: 'Synced',
  PaymentSucceeded: 'PaymentSucceeded',
  PaymentPending: 'PaymentPending',
  PaymentFailed: 'PaymentFailed',
  PaymentMetadataUpdated: 'PaymentMetadataUpdated',
  ClaimedDeposits: 'ClaimedDeposits',
  UnclaimedDeposits: 'UnclaimedDeposits',
  AutoOptimization: 'AutoOptimization',
  LightningAddressChanged: 'LightningAddressChanged',
  NewDeposits: 'NewDeposits',
};

const PaymentDetails_Tags = {
  Spark: 'Spark',
  Token: 'Token',
  Lightning: 'Lightning',
  Withdraw: 'Withdraw',
  Deposit: 'Deposit',
};

/** The SDK's tagged values: what the mock's instanceOf checks read. */
type Tagged = { tag?: string } | null | undefined;

const createInstanceOf = (targetTag: string) => ({
  instanceOf: (obj: Tagged) => obj?.tag === targetTag,
});

const PaymentDetails = {
  Lightning: createInstanceOf('Lightning'),
  Spark: createInstanceOf('Spark'),
  Token: createInstanceOf('Token'),
  Deposit: createInstanceOf('Deposit'),
  Withdraw: createInstanceOf('Withdraw'),
};

const ConversionInfo = {
  Amm: createInstanceOf('Amm'),
  Orchestra: createInstanceOf('Orchestra'),
  Boltz: createInstanceOf('Boltz'),
};

const ConversionPurpose = {
  OngoingPayment: createInstanceOf('OngoingPayment'),
  SelfTransfer: createInstanceOf('SelfTransfer'),
  AutoConversion: createInstanceOf('AutoConversion'),
};

const SdkError_Tags = {
  SparkError: 'SparkError',
  InsufficientFunds: 'InsufficientFunds',
  InvalidUuid: 'InvalidUuid',
  InvalidInput: 'InvalidInput',
  NetworkError: 'NetworkError',
  StorageError: 'StorageError',
  ChainServiceError: 'ChainServiceError',
  MaxDepositClaimFeeExceeded: 'MaxDepositClaimFeeExceeded',
  MissingUtxo: 'MissingUtxo',
  LnurlError: 'LnurlError',
  Signer: 'Signer',
  OptimizationAlreadyRunning: 'OptimizationAlreadyRunning',
  OptimizationCancelled: 'OptimizationCancelled',
  InsufficientCpfpFunds: 'InsufficientCpfpFunds',
  DepositClaimInProgress: 'DepositClaimInProgress',
  RefundReplacementFeeTooLow: 'RefundReplacementFeeTooLow',
  CrossChainAmountOutOfRange: 'CrossChainAmountOutOfRange',
  CrossChainRouteUnavailable: 'CrossChainRouteUnavailable',
  CrossChainDisabled: 'CrossChainDisabled',
  DepositTooSmall: 'DepositTooSmall',
  TokenAllowance: 'TokenAllowance',
  ConversionAmountOutOfRange: 'ConversionAmountOutOfRange',
  Generic: 'Generic',
};

const SdkError = {
  instanceOf: (obj: Tagged) =>
    Boolean(obj) &&
    typeof obj === 'object' &&
    typeof obj?.tag === 'string' &&
    (Object.values(SdkError_Tags) as string[]).includes(obj.tag),
};

const mockModule = {
  connect: jest.fn(),
  defaultConfig: jest.fn().mockReturnValue({}),
  defaultExternalSigners: jest.fn().mockReturnValue({
    breezSigner: { uniffiDestroy: jest.fn() },
    sparkSigner: {
      getIdentityPublicKey: jest
        .fn()
        .mockResolvedValue({ bytes: Uint8Array.from([2, 26, 33]).buffer }),
      uniffiDestroy: jest.fn(),
    },
  }),
  initLogging: jest.fn(),
  BitcoinNetwork: { Bitcoin: 0, Testnet3: 1, Testnet4: 2, Signet: 3, Regtest: 4 },
  InputType_Tags: { SparkAddress: 'SparkAddress', BitcoinAddress: 'BitcoinAddress' },
  Network: { Mainnet: 0, Regtest: 1 },
  OnchainConfirmationSpeed: { Fast: 0, Medium: 1, Slow: 2 },
  FeePolicy: { FeesExcluded: 0, FeesIncluded: 1 },
  SendPaymentMethod_Tags: {
    BitcoinAddress: 'BitcoinAddress',
    Bolt11Invoice: 'Bolt11Invoice',
    SparkAddress: 'SparkAddress',
    SparkInvoice: 'SparkInvoice',
    CrossChainAddress: 'CrossChainAddress',
  },
  SendPaymentOptions: {
    BitcoinAddress: jest.fn().mockImplementation((args) => ({
      tag: 'BitcoinAddress',
      ...args,
    })),
    Bolt11Invoice: jest.fn().mockImplementation((args) => ({ tag: 'Bolt11Invoice', inner: args })),
  },
  Seed: { Mnemonic: jest.fn().mockImplementation((args) => args) },
  StableBalanceActiveLabel: {
    Set: jest.fn().mockImplementation((args) => ({ tag: 'Set', inner: args })),
    Unset: jest.fn().mockImplementation(() => ({ tag: 'Unset' })),
  },
  ConversionType: {
    FromBitcoin: jest.fn().mockImplementation(() => ({ tag: 'FromBitcoin' })),
    ToBitcoin: jest.fn().mockImplementation((args) => ({ tag: 'ToBitcoin', inner: args })),
  },
  AmountAdjustmentReason: {
    FlooredToMinLimit: 'FlooredToMinLimit',
    IncreasedToAvoidDust: 'IncreasedToAvoidDust',
  },
  PaymentRequest: {
    Input: jest.fn().mockImplementation((args) => ({ tag: 'Input', inner: args })),
  },
  GetPaymentRequest: { create: <T>(p: T) => p },
  ListPaymentsRequest: { create: <T>(p: T) => p },
  PrepareSendPaymentRequest: { create: <T>(p: T) => p },
  RegisterLightningAddressRequest: { create: <T>(p: T) => p },
  SendPaymentRequest: { create: <T>(p: T) => p },
  SyncWalletRequest: { create: <T>(p: T) => p },
  UpdateUserSettingsRequest: {
    create: <T extends object>(p: T) => ({
      stableBalanceActiveLabel: undefined,
      sparkMasterIdentityPublicKey: undefined,
      ...p,
    }),
  },
  ReceivePaymentRequest: { create: <T>(p: T) => p },
  Bolt11InvoiceDescription: {
    Memo: jest.fn().mockImplementation((args) => ({ tag: 'Memo', inner: args })),
  },
  ReceivePaymentMethod: {
    SparkAddress: jest.fn().mockImplementation(() => ({ tag: 'SparkAddress' })),
    SparkInvoice: jest.fn().mockImplementation((args) => ({ tag: 'SparkInvoice', inner: args })),
    Bolt11Invoice: jest.fn().mockImplementation((args) => ({ tag: 'Bolt11Invoice', inner: args })),
    BitcoinAddress: jest
      .fn()
      .mockImplementation((args) => ({ tag: 'BitcoinAddress', inner: args })),
  },
  SdkEvent_Tags,
  PaymentMethod: {
    Lightning: 0,
    Spark: 1,
    Token: 2,
    Deposit: 3,
    Withdraw: 4,
    Unknown: 5,
  },
  PaymentStatus: { Completed: 0, Pending: 1, Failed: 2 },
  PaymentType: { Send: 0, Receive: 1 },
  PaymentDetails_Tags,
  PaymentDetails,
  ConversionInfo,
  ConversionPurpose,
  ConversionStatus: { Pending: 0, Completed: 1, Failed: 2, RefundNeeded: 3, Refunded: 4 },
  SdkError,
  SdkError_Tags,
  ServiceStatus: {
    Operational: 0,
    Degraded: 1,
    Partial: 2,
    Unknown: 3,
    Major: 4,
  },
  GetSparkStatusRequest: {
    create: (record: Record<string, unknown>) => ({ proxy: undefined, ...record }),
  },
  getSparkStatus: jest.fn().mockResolvedValue({ status: 0, lastUpdated: BigInt(0) }),
};

export const {
  connect,
  defaultConfig,
  defaultExternalSigners,
  initLogging,
  BitcoinNetwork,
  InputType_Tags,
  Network,
  OnchainConfirmationSpeed,
  FeePolicy,
  SendPaymentMethod_Tags,
  SendPaymentOptions,
  Seed,
  StableBalanceActiveLabel,
  ConversionType,
  ConversionStatus,
  GetPaymentRequest,
  ListPaymentsRequest,
  AmountAdjustmentReason,
  PaymentRequest,
  PrepareSendPaymentRequest,
  RegisterLightningAddressRequest,
  SendPaymentRequest,
  SyncWalletRequest,
  UpdateUserSettingsRequest,
  ReceivePaymentRequest,
  Bolt11InvoiceDescription,
  ReceivePaymentMethod,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  ServiceStatus,
  GetSparkStatusRequest,
  getSparkStatus,
} = mockModule;

export {
  ConversionInfo,
  ConversionPurpose,
  PaymentDetails,
  PaymentDetails_Tags,
  SdkError,
  SdkError_Tags,
  SdkEvent_Tags,
};
export default mockModule;
