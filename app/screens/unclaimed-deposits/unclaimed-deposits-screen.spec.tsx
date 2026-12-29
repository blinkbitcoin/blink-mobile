import { WalletCurrency } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import { SdkFeeError } from '@app/screens/send-bitcoin-screen/hooks/use-onchain-fee-tiers';
import { UnclaimedDepositsScreen } from '@app/screens/unclaimed-deposits/unclaimed-deposits-screen';
import { FeeTierOption, FeeUnit } from '@app/types/fee-tiers';
import { DepositStatus, type PendingDeposit } from '@app/types/payment';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';

const mockHandleRefund = jest.fn();
const mockHandleClaim = jest.fn();
const mockOpenMempoolTx = jest.fn();
let mockDeposits: PendingDeposit[] = [];
let mockIsBusy = false;
let mockIsProcessing: (id: string, action: string) => boolean = () => false;
let mockFeeTiers = {
  [FeeTierOption.Fast]: { feeAmount: 30, feeUnit: FeeUnit.SatPerVbyte, etaMinutes: 10 },
  [FeeTierOption.Medium]: { feeAmount: 20, feeUnit: FeeUnit.SatPerVbyte, etaMinutes: 30 },
  [FeeTierOption.Slow]: { feeAmount: 10, feeUnit: FeeUnit.SatPerVbyte, etaMinutes: 60 },
};
let mockFeeTiersError: SdkFeeError | null = null;
let mockHasFeeRateQuote = true;
let mockSdk: { id: string } | undefined = { id: 'sdk' };
const mockUseRecommendedFeeTiers = jest.fn();

jest.mock('@app/screens/unclaimed-deposits/hooks/use-deposit-actions', () => ({
  useDepositActions: () => ({
    deposits: mockDeposits,
    isBusy: mockIsBusy,
    isProcessing: (id: string, action: string) => mockIsProcessing(id, action),
    handleClaim: mockHandleClaim,
    handleRefund: mockHandleRefund,
    DepositActionType: { Claim: 'claim', Refund: 'refund' },
  }),
}));

jest.mock('@app/screens/unclaimed-deposits/utils', () => ({
  openMempoolTx: (...args: unknown[]) => mockOpenMempoolTx(...args),
  addressPlaceholderFor: () => 'bc1q...',
}));

jest.mock('@app/screens/unclaimed-deposits/hooks/use-recommended-fee-tiers', () => {
  const actual = jest.requireActual(
    '@app/screens/unclaimed-deposits/hooks/use-recommended-fee-tiers',
  );
  return {
    ...actual,
    useRecommendedFeeTiers: (...args: unknown[]) => {
      mockUseRecommendedFeeTiers(...args);
      return {
        tiers: mockFeeTiers,
        error: mockFeeTiersError,
        hasQuote: mockHasFeeRateQuote,
      };
    },
  };
});

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ sdk: mockSdk }),
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockSparkNetwork.Regtest,
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    locale: 'en',
    LL: {
      common: { cancel: () => 'Cancel' },
      SendBitcoinScreen: {
        fast: () => 'Priority',
        medium: () => 'Standard',
        slow: () => 'Economy',
      },
      UnclaimedDeposit: {
        cardTitle: ({ sats }: { sats: string }) => `Claim ${sats} sats`,
        immature: () => 'Waiting for confirmations...',
        claiming: () => 'Claiming...',
        claim: () => 'Claim now',
        refund: () => 'Refund',
        refundAddress: () => 'Bitcoin address for refund',
        feeRate: () => 'Network fee',
        feeRateUnit: ({ rate }: { rate: number }) => `${rate} sat/vB`,
        feeRateUnavailable: () => "Couldn't load network fees",
        refundNow: () => 'Refund now',
        error: () => 'Unable to claim this deposit',
        feeExceeded: () => 'Fee exceeded',
        belowDustLimit: () => 'Below dust',
        missingUtxo: () => 'Missing UTXO',
        genericError: () => 'Generic',
        claimFailed: () => 'Claim failed',
        refundFailed: () => 'Refund failed',
      },
    },
  }),
}));

const claimableDeposit: PendingDeposit = {
  id: 'deposit-1',
  txid: 'abcdef0123456789',
  vout: 0,
  amount: { amount: 10000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
  status: DepositStatus.Claimable,
  errorReason: null,
};

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <UnclaimedDepositsScreen />
    </ThemeProvider>,
  );

const enterRefundMode = async (utils: Awaited<ReturnType<typeof renderScreen>>) => {
  await fireEvent.press(utils.getByTestId(`refund-toggle-${claimableDeposit.id}`));
};

const setAddress = async (utils: Awaited<ReturnType<typeof renderScreen>>, address: string) => {
  await fireEvent.changeText(utils.getByTestId('refund-address-input'), address);
};

describe('UnclaimedDepositsScreen — refund fee gating', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeposits = [claimableDeposit];
    mockIsBusy = false;
    mockIsProcessing = () => false;
    mockFeeTiers = {
      [FeeTierOption.Fast]: {
        feeAmount: 30,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 10,
      },
      [FeeTierOption.Medium]: {
        feeAmount: 20,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 30,
      },
      [FeeTierOption.Slow]: {
        feeAmount: 10,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 60,
      },
    };
    mockFeeTiersError = null;
    mockHasFeeRateQuote = true;
    mockSdk = { id: 'sdk' };
  });

  it('carries the rate into each tier label once the rates are quoted', async () => {
    const utils = await renderScreen();
    await enterRefundMode(utils);

    // Each row reads "<label> <eta>", so the rate is matched at the head of the row.
    expect(utils.getByText(/^Priority \(30 sat\/vB\) /)).toBeTruthy();
    expect(utils.getByText(/^Standard \(20 sat\/vB\) /)).toBeTruthy();
    expect(utils.getByText(/^Economy \(10 sat\/vB\) /)).toBeTruthy();
  });

  it('labels the tiers without a rate until the rates are quoted', async () => {
    mockHasFeeRateQuote = false;
    const utils = await renderScreen();
    await enterRefundMode(utils);

    // A zeroed placeholder must not read as a rate the SDK actually returned.
    expect(utils.getByText(/^Standard ~/)).toBeTruthy();
    expect(utils.queryByText(/sat\/vB/)).toBeNull();
  });

  it('names the refund address field', async () => {
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    expect(utils.getByLabelText('Bitcoin address for refund').props.value).toBe('bc1qaddr');
  });

  it('enables Refund now when address is set, no error, tiers > 0', async () => {
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    const button = utils.getByTestId('refund-now-button');
    expect(button.props.accessibilityState?.disabled).toBe(false);
  });

  it('disables Refund now when fee tiers fetch failed (error surfaced)', async () => {
    mockFeeTiersError = SdkFeeError.NetworkError;
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    const button = utils.getByTestId('refund-now-button');
    expect(button.props.accessibilityState?.disabled).toBe(true);
  });

  it('renders feeRateUnavailable message when fee tiers fetch failed', async () => {
    mockFeeTiersError = SdkFeeError.NetworkError;
    const utils = await renderScreen();
    await enterRefundMode(utils);

    expect(utils.getByText("Couldn't load network fees")).toBeTruthy();
  });

  it('does NOT render error message when fee tiers loaded successfully', async () => {
    const utils = await renderScreen();
    await enterRefundMode(utils);

    expect(utils.queryByText("Couldn't load network fees")).toBeNull();
  });

  it('keeps Refund now disabled while no quote answers for the rates on hand', async () => {
    // The hook-level re-entry path is pinned in use-recommended-fee-tiers.spec.ts.
    mockHasFeeRateQuote = false;
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    // Submitting here would broadcast at a rate the labels are not showing.
    const button = utils.getByTestId('refund-now-button');
    expect(button.props.accessibilityState?.disabled).toBe(true);
  });

  it('disables Refund now when selected tier rate is 0 (regression)', async () => {
    mockFeeTiers = {
      [FeeTierOption.Fast]: {
        feeAmount: 0,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 10,
      },
      [FeeTierOption.Medium]: {
        feeAmount: 0,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 30,
      },
      [FeeTierOption.Slow]: {
        feeAmount: 0,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 60,
      },
    };
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    const button = utils.getByTestId('refund-now-button');
    expect(button.props.accessibilityState?.disabled).toBe(true);
  });

  it('disables Refund now while address is empty even when tiers are valid', async () => {
    const utils = await renderScreen();
    await enterRefundMode(utils);

    const button = utils.getByTestId('refund-now-button');
    expect(button.props.accessibilityState?.disabled).toBe(true);
  });

  it('forwards selected fee rate (medium default) to handleRefund', async () => {
    mockHandleRefund.mockResolvedValue(true);
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    await fireEvent.press(utils.getByTestId('refund-now-button'));

    expect(mockHandleRefund).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'deposit-1' }),
      'bc1qaddr',
      20, // medium tier feeAmount
    );

    await flushEffects();
  });

  it('forwards the fee rate of the tier the user picks', async () => {
    mockHandleRefund.mockResolvedValue(true);
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    await fireEvent.press(utils.getByText(/^Priority/));
    await fireEvent.press(utils.getByTestId('refund-now-button'));

    expect(mockHandleRefund).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'deposit-1' }),
      'bc1qaddr',
      30, // fast tier feeAmount
    );

    await flushEffects();
  });
});

describe('UnclaimedDepositsScreen — broader flows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeposits = [claimableDeposit];
    mockIsBusy = false;
    mockIsProcessing = () => false;
    mockFeeTiers = {
      [FeeTierOption.Fast]: {
        feeAmount: 30,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 10,
      },
      [FeeTierOption.Medium]: {
        feeAmount: 20,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 30,
      },
      [FeeTierOption.Slow]: {
        feeAmount: 10,
        feeUnit: FeeUnit.SatPerVbyte,
        etaMinutes: 60,
      },
    };
    mockFeeTiersError = null;
    mockHasFeeRateQuote = true;
    mockSdk = { id: 'sdk' };
  });

  it('renders empty-state copy when there are no deposits', async () => {
    mockDeposits = [];
    const { getByText, queryByTestId } = await renderScreen();

    expect(getByText('Unable to claim this deposit')).toBeTruthy();
    expect(queryByTestId('claim-deposit-1')).toBeNull();
  });

  it('calls handleClaim with the deposit when Claim is pressed', async () => {
    const utils = await renderScreen();

    await fireEvent.press(utils.getByTestId(`claim-${claimableDeposit.id}`));

    expect(mockHandleClaim).toHaveBeenCalledWith(
      expect.objectContaining({ id: claimableDeposit.id }),
    );
  });

  it('opens the mempool tx URL when the txid row is pressed', async () => {
    const utils = await renderScreen();

    await fireEvent.press(utils.getByText(claimableDeposit.txid));

    expect(mockOpenMempoolTx).toHaveBeenCalledWith(claimableDeposit.txid, mockSparkNetwork.Regtest);
  });

  it('shows the immature copy and hides claim/refund actions for Immature deposits', async () => {
    mockDeposits = [{ ...claimableDeposit, status: DepositStatus.Immature }];
    const utils = await renderScreen();

    expect(utils.getByText('Waiting for confirmations...')).toBeTruthy();
    expect(utils.queryByTestId(`claim-${claimableDeposit.id}`)).toBeNull();
    expect(utils.queryByTestId(`refund-toggle-${claimableDeposit.id}`)).toBeNull();
  });

  it('shows the claiming copy and hides claim/refund actions for deposits claimed early', async () => {
    mockDeposits = [{ ...claimableDeposit, status: DepositStatus.Claiming }];
    const utils = await renderScreen();

    expect(utils.getByText('Claiming...')).toBeTruthy();
    expect(utils.queryByText('Waiting for confirmations...')).toBeNull();
    expect(utils.queryByTestId(`claim-${claimableDeposit.id}`)).toBeNull();
    expect(utils.queryByTestId(`refund-toggle-${claimableDeposit.id}`)).toBeNull();
  });

  it('renders the claim spinner instead of the Claim button while a claim is in flight', async () => {
    mockIsProcessing = (_id, action) => action === 'claim';
    const utils = await renderScreen();

    expect(utils.queryByTestId(`claim-${claimableDeposit.id}`)).toBeNull();
    expect(utils.queryByTestId(`refund-toggle-${claimableDeposit.id}`)).toBeTruthy();
  });

  it('renders the refund spinner instead of Refund now while a refund is in flight', async () => {
    mockIsProcessing = (_id, action) => action === 'refund';
    const utils = await renderScreen();
    await enterRefundMode(utils);

    expect(utils.queryByTestId('refund-now-button')).toBeNull();
    expect(utils.queryByTestId('cancel-refund')).toBeTruthy();
  });

  it('disables the Claim button when isBusy is true', async () => {
    mockIsBusy = true;
    const utils = await renderScreen();

    const claimBtn = utils.getByTestId(`claim-${claimableDeposit.id}`);
    expect(claimBtn.props.accessibilityState?.disabled).toBe(true);
  });

  it('exits refund mode when Cancel is pressed', async () => {
    const utils = await renderScreen();
    await enterRefundMode(utils);

    expect(utils.queryByTestId('refund-now-button')).toBeTruthy();

    await fireEvent.press(utils.getByTestId('cancel-refund'));

    expect(utils.queryByTestId('refund-now-button')).toBeNull();
    expect(utils.queryByTestId(`refund-toggle-${claimableDeposit.id}`)).toBeTruthy();
  });

  it('hides the Claim button on the card currently in refund mode', async () => {
    const utils = await renderScreen();
    await enterRefundMode(utils);

    expect(utils.queryByTestId(`claim-${claimableDeposit.id}`)).toBeNull();
  });
});

describe('UnclaimedDepositsScreen — refund lifecycle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeposits = [claimableDeposit];
    mockIsBusy = false;
    mockIsProcessing = () => false;
    mockFeeTiersError = null;
    mockHasFeeRateQuote = true;
    mockSdk = { id: 'sdk' };
  });

  it('asks for fee tiers with the wallet sdk only once refund mode opens', async () => {
    const utils = await renderScreen();
    expect(mockUseRecommendedFeeTiers).toHaveBeenLastCalledWith({ id: 'sdk' }, false);

    await enterRefundMode(utils);

    expect(mockUseRecommendedFeeTiers).toHaveBeenLastCalledWith({ id: 'sdk' }, true);
  });

  it('passes a null sdk to the fee tiers hook when the wallet has none', async () => {
    mockSdk = undefined;
    await renderScreen();

    expect(mockUseRecommendedFeeTiers).toHaveBeenLastCalledWith(null, false);
  });

  it('leaves refund mode and resets the form after a successful refund', async () => {
    mockHandleRefund.mockResolvedValue(true);
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, '  bc1qaddr  ');
    await fireEvent.press(utils.getByText(/^Economy/));

    await fireEvent.press(utils.getByTestId('refund-now-button'));
    await flushEffects();

    expect(mockHandleRefund).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'deposit-1' }),
      'bc1qaddr',
      10,
    );
    expect(utils.queryByTestId('refund-now-button')).toBeNull();

    await enterRefundMode(utils);
    expect(utils.getByTestId('refund-address-input').props.value).toBe('');
    expect(mockUseRecommendedFeeTiers).toHaveBeenLastCalledWith({ id: 'sdk' }, true);
  });

  it('stays in refund mode with the address kept when the refund fails', async () => {
    mockHandleRefund.mockResolvedValue(false);
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    await fireEvent.press(utils.getByTestId('refund-now-button'));
    await flushEffects();

    expect(utils.getByTestId('refund-now-button')).toBeTruthy();
    expect(utils.getByTestId('refund-address-input').props.value).toBe('bc1qaddr');
  });

  it('does nothing when the deposit vanished from the list before Refund now ran', async () => {
    const utils = await renderScreen();
    await enterRefundMode(utils);
    await setAddress(utils, 'bc1qaddr');

    // Empty the same array the screen holds, without a re-render, so the lookup misses
    mockDeposits.length = 0;
    await fireEvent.press(utils.getByTestId('refund-now-button'));
    await flushEffects();

    expect(mockHandleRefund).not.toHaveBeenCalled();
  });
});
