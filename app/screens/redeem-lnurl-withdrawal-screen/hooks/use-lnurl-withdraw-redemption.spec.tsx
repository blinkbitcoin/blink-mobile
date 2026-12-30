import { useLnurlWithdrawRedemption } from '@app/screens/redeem-lnurl-withdrawal-screen/hooks/use-lnurl-withdraw-redemption';
import { PaymentResultStatus } from '@app/types/payment';
import { AccountType } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';

import { flushEffects } from '../../../../__tests__/helpers/flush-effects';

const mockUsePayments = jest.fn();
const mockTranslateSdkError = jest.fn();
const mockRedeemingError = jest.fn(() => 'fallback-redeeming-error');
const mockGenericError = jest.fn(() => 'generic-error');
const mockSubmissionError = jest.fn(() => 'submission-error');
const mockWalletNotConnected = jest.fn(() => 'wallet-not-connected');
const mockLnInvoiceCreate = jest.fn();
const mockApolloRefetch = jest.fn();
const mockUseLnUpdateHashPaid = jest.fn(() => 'no-match-hash');
const mockFetch = jest.fn();

jest.mock('@app/hooks/use-payments', () => ({
  usePayments: () => mockUsePayments(),
}));

jest.mock('@app/self-custodial/hooks', () => ({
  useTranslateSdkError: () => mockTranslateSdkError,
}));

jest.mock('@app/i18n/i18n-react', () => {
  let cached: {
    LL: {
      RedeemBitcoinScreen: {
        redeemingError: () => string;
        error: () => string;
        submissionError: () => string;
        walletNotConnected: () => string;
        title: () => string;
      };
    };
  };
  return {
    useI18nContext: () => {
      if (!cached) {
        cached = {
          LL: {
            RedeemBitcoinScreen: {
              redeemingError: mockRedeemingError,
              error: mockGenericError,
              submissionError: mockSubmissionError,
              walletNotConnected: mockWalletNotConnected,
              title: () => 'Redeem Bitcoin',
            },
          },
        };
      }
      return cached;
    },
  };
});

jest.mock('@app/graphql/generated', () => {
  const actual = jest.requireActual('@app/graphql/generated');
  return {
    ...actual,
    useLnInvoiceCreateMutation: () => [mockLnInvoiceCreate, { loading: false }],
  };
});

jest.mock('@app/graphql/ln-update-context', () => ({
  useLnUpdateHashPaid: () => mockUseLnUpdateHashPaid(),
}));

jest.mock('@apollo/client/react', () => {
  const actual = jest.requireActual('@apollo/client/react');
  return {
    ...actual,
    useApolloClient: () => ({ refetchQueries: mockApolloRefetch }),
  };
});

jest.mock('cross-fetch', () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockFetch(...args),
}));

const defaultParams = {
  walletId: 'btc-wallet-id',
  amountSats: 1500,
  callback: 'https://example.com/lnurl/withdraw',
  k1: 'random_k1_value',
  defaultDescription: 'Redeem',
  minWithdrawableSatoshis: 100,
  maxWithdrawableSatoshis: 5000,
};

describe('useLnurlWithdrawRedemption — self-custodial branch', () => {
  const mockLnurlWithdraw = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePayments.mockReturnValue({
      accountType: AccountType.SelfCustodial,
      lnurlWithdraw: mockLnurlWithdraw,
    });
    mockTranslateSdkError.mockImplementation((code: string | undefined) =>
      code ? `translated:${code}` : undefined,
    );
  });

  it('surfaces a wallet-not-connected error after the bounded wait when the SDK never connects (C1)', async () => {
    jest.useFakeTimers();
    try {
      mockUsePayments.mockReturnValue({
        accountType: AccountType.SelfCustodial,
        lnurlWithdraw: undefined,
      });

      const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

      expect(result.current.errorMessage).toBe('');

      await act(() => {
        jest.advanceTimersByTime(10_000);
      });

      expect(mockLnurlWithdraw).not.toHaveBeenCalled();
      expect(result.current.paid).toBe(false);
      expect(result.current.errorMessage).toBe('wallet-not-connected');
    } finally {
      jest.useRealTimers();
    }
  });

  it('sets paid=true when the self-custodial adapter resolves with Success', async () => {
    mockLnurlWithdraw.mockResolvedValue({ status: PaymentResultStatus.Success });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.paid).toBe(true);
    expect(result.current.errorMessage).toBe('');
  });

  it('forwards sats limits as msats (sats * 1000) plus passes through callback / k1 / description / amount and an AbortSignal', async () => {
    mockLnurlWithdraw.mockResolvedValue({ status: PaymentResultStatus.Success });

    await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(mockLnurlWithdraw).toHaveBeenCalledTimes(1);
    const arg = mockLnurlWithdraw.mock.calls[0][0];
    expect(arg.amountSats).toBe(defaultParams.amountSats);
    expect(arg.callback).toBe(defaultParams.callback);
    expect(arg.k1).toBe(defaultParams.k1);
    expect(arg.defaultDescription).toBe(defaultParams.defaultDescription);
    expect(arg.minWithdrawableMsats).toBe(100_000);
    expect(arg.maxWithdrawableMsats).toBe(5_000_000);
    expect(arg.signal).toBeInstanceOf(AbortSignal);
  });

  it('sets the translated SDK error code when the self-custodial adapter resolves Failed', async () => {
    mockLnurlWithdraw.mockResolvedValue({
      status: PaymentResultStatus.Failed,
      errors: [{ message: 'sc_insufficient_funds' }],
    });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.errorMessage).toBe('translated:sc_insufficient_funds');
    expect(result.current.paid).toBe(false);
  });

  it('falls back to LL.RedeemBitcoinScreen.redeemingError() when the SDK error translator returns undefined', async () => {
    mockTranslateSdkError.mockReturnValue(undefined);
    mockLnurlWithdraw.mockResolvedValue({
      status: PaymentResultStatus.Failed,
      errors: [{ message: 'unknown_code' }],
    });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.errorMessage).toBe('fallback-redeeming-error');
  });

  it('aborts the self-custodial AbortController on unmount', async () => {
    let observedSignal: AbortSignal | undefined;
    mockLnurlWithdraw.mockImplementationOnce(
      (params: { signal?: AbortSignal }) =>
        new Promise(() => {
          observedSignal = params.signal;
        }),
    );

    const { unmount } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(observedSignal?.aborted).toBe(false);
    await unmount();
    expect(observedSignal?.aborted).toBe(true);
  });

  it('ignores the self-custodial Failed branch when the hook unmounts before the adapter resolves (cancellation guard)', async () => {
    let resolveAdapter: (value: {
      status: typeof PaymentResultStatus.Failed;
      errors: { message: string }[];
    }) => void = () => {};
    mockLnurlWithdraw.mockImplementationOnce(
      () =>
        new Promise<{
          status: typeof PaymentResultStatus.Failed;
          errors: { message: string }[];
        }>((resolve) => {
          resolveAdapter = resolve;
        }),
    );

    const { unmount } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));
    await flushEffects();

    await unmount();

    await act(async () => {
      resolveAdapter({
        status: PaymentResultStatus.Failed,
        errors: [{ message: 'sc_insufficient_funds' }],
      });
      await flushEffects();
    });

    expect(mockTranslateSdkError).not.toHaveBeenCalled();
    expect(mockRedeemingError).not.toHaveBeenCalled();
  });

  it('sets pending=true (no error) when the self-custodial adapter resolves Pending (C2)', async () => {
    mockLnurlWithdraw.mockResolvedValue({ status: PaymentResultStatus.Pending });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.pending).toBe(true);
    expect(result.current.paid).toBe(false);
    expect(result.current.errorMessage).toBe('');
  });

  it('threads the adapter error reason into lnServiceErrorReason (I2)', async () => {
    mockLnurlWithdraw.mockResolvedValue({
      status: PaymentResultStatus.Failed,
      errors: [{ message: 'sc_invalid_input', reason: 'Voucher already claimed' }],
    });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.lnServiceErrorReason).toBe('Voucher already claimed');
  });

  it('ignores a stale first resolution after amountSats changes mid-flight (stale resolution)', async () => {
    let resolveFirst: (value: {
      status: typeof PaymentResultStatus.Failed;
      errors: { message: string }[];
    }) => void = () => {};
    mockLnurlWithdraw
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ status: PaymentResultStatus.Success });

    const { result, rerender } = await renderHook(
      (props: typeof defaultParams) => useLnurlWithdrawRedemption(props),
      { initialProps: defaultParams },
    );
    await flushEffects();

    await rerender({ ...defaultParams, amountSats: 3000 });
    await flushEffects();

    await act(async () => {
      resolveFirst({
        status: PaymentResultStatus.Failed,
        errors: [{ message: 'sc_network_error' }],
      });
      await flushEffects();
    });

    expect(result.current.errorMessage).toBe('');
    expect(mockLnurlWithdraw).toHaveBeenCalledTimes(2);
    expect(mockLnurlWithdraw.mock.calls[1][0].amountSats).toBe(3000);
  });
});

describe('useLnurlWithdrawRedemption — self-custodial failures', () => {
  const mockLnurlWithdraw = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePayments.mockReturnValue({
      accountType: AccountType.SelfCustodial,
      lnurlWithdraw: mockLnurlWithdraw,
    });
    mockTranslateSdkError.mockReturnValue(undefined);
  });

  it('falls back to the redeeming error when the adapter rejects', async () => {
    mockLnurlWithdraw.mockRejectedValue(new Error('bridge crashed'));

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.errorMessage).toBe('fallback-redeeming-error');
    expect(result.current.paid).toBe(false);
    expect(result.current.pending).toBe(false);
  });

  it('ignores a rejection that lands after the hook unmounted', async () => {
    let rejectAdapter: (err: Error) => void = () => undefined;
    mockLnurlWithdraw.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectAdapter = reject;
        }),
    );

    const { unmount } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));
    await flushEffects();
    await unmount();

    await act(async () => {
      rejectAdapter(new Error('aborted'));
      await flushEffects();
    });

    expect(mockRedeemingError).not.toHaveBeenCalled();
  });

  it('translates an undefined code and leaves the reason empty when the failure carries no errors', async () => {
    mockLnurlWithdraw.mockResolvedValue({ status: PaymentResultStatus.Failed });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(mockTranslateSdkError).toHaveBeenCalledWith(undefined);
    expect(result.current.errorMessage).toBe('fallback-redeeming-error');
    expect(result.current.lnServiceErrorReason).toBe('');
  });
});

describe('useLnurlWithdrawRedemption — custodial branch', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockUsePayments.mockReturnValue({
      accountType: AccountType.Custodial,
      lnurlWithdraw: undefined,
    });
    mockUseLnUpdateHashPaid.mockReturnValue('no-match-hash');
    mockLnInvoiceCreate.mockResolvedValue({
      data: { lnInvoiceCreate: { invoice: null, errors: [] } },
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('does not attempt the custodial mutation when walletId is missing', async () => {
    await renderHook(() => useLnurlWithdrawRedemption({ ...defaultParams, walletId: undefined }));

    await flushEffects();

    expect(mockLnInvoiceCreate).not.toHaveBeenCalled();
  });

  it('dispatches the custodial lnInvoiceCreate mutation with walletId, amountSats and the description as memo', async () => {
    await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(mockLnInvoiceCreate).toHaveBeenCalledTimes(1);
    expect(mockLnInvoiceCreate.mock.calls[0][0]).toEqual({
      variables: {
        input: {
          walletId: 'btc-wallet-id',
          amount: 1500,
          memo: 'Redeem',
        },
      },
    });
  });

  it('POSTs the generated invoice to the LNURL callback URL with k1 and pr query params', async () => {
    const invoice = {
      paymentRequest: 'lnbc-bolt11-string',
      paymentHash: 'hash-A',
    };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: [] } },
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: 'OK' }),
    });

    await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();
    await flushEffects();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const fetchedUrl = mockFetch.mock.calls[0][0] as string;
    expect(fetchedUrl).toContain('k1=random_k1_value');
    expect(fetchedUrl).toContain('pr=lnbc-bolt11-string');
  });

  it('refuses a non-https callback and never fetches it', async () => {
    const invoice = {
      paymentRequest: 'lnbc-bolt11-string',
      paymentHash: 'hash-A',
    };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: [] } },
    });

    const { result } = await renderHook(() =>
      useLnurlWithdrawRedemption({
        ...defaultParams,
        callback: 'http://example.com/lnurl/withdraw',
      }),
    );

    await flushEffects();
    await flushEffects();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.current.errorMessage).toBe('fallback-redeeming-error');
    expect(result.current.paid).toBe(false);
  });

  it('flips paid=true when the LN update hash matches the generated invoice paymentHash, and refetches the Home query', async () => {
    const invoice = { paymentRequest: 'lnbc-bolt11-string', paymentHash: 'hash-A' };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: [] } },
    });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'OK' }) });
    mockUseLnUpdateHashPaid.mockReturnValue('hash-A');

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();
    await flushEffects();

    expect(result.current.paid).toBe(true);
    expect(mockApolloRefetch).toHaveBeenCalledTimes(1);
  });

  it('sets the localized error message when the mutation returns errors[]', async () => {
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice: null, errors: [{ message: 'boom' }] } },
    });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.errorMessage).toBe('generic-error');
    expect(mockGenericError).toHaveBeenCalled();
  });

  it('sets the redeemingError + lnServiceErrorReason when the LNURL callback responds with status != OK and a reason', async () => {
    const invoice = { paymentRequest: 'lnbc-bolt11-string', paymentHash: 'hash-A' };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: [] } },
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: 'ERROR', reason: 'voucher already used' }),
    });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();
    await flushEffects();

    expect(result.current.errorMessage).toBe('fallback-redeeming-error');
    expect(result.current.lnServiceErrorReason).toBe('voucher already used');
  });

  it('sets the submissionError when the LNURL callback HTTP request itself fails', async () => {
    const invoice = { paymentRequest: 'lnbc-bolt11-string', paymentHash: 'hash-A' };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: [] } },
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      text: async () => '500',
    });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();
    await flushEffects();

    expect(result.current.errorMessage).toBe('submission-error');
  });

  it('resets a stale errorMessage when a new attempt starts and then succeeds (stale-error reset)', async () => {
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice: null, errors: [{ message: 'boom' }] } },
    });

    const { result, rerender } = await renderHook(
      (props: typeof defaultParams) => useLnurlWithdrawRedemption(props),
      { initialProps: defaultParams },
    );
    await flushEffects();
    expect(result.current.errorMessage).toBe('generic-error');

    const invoice = { paymentRequest: 'lnbc-bolt11-string', paymentHash: 'hash-B' };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: [] } },
    });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'OK' }) });
    mockUseLnUpdateHashPaid.mockReturnValue('hash-B');

    await rerender({ ...defaultParams, amountSats: 3000 });
    await flushEffects();
    await flushEffects();

    expect(result.current.errorMessage).toBe('');
    expect(result.current.paid).toBe(true);
  });

  it('stays paid=false with no error while the LN hash has not arrived yet (in-flight contract)', async () => {
    const invoice = { paymentRequest: 'lnbc-bolt11-string', paymentHash: 'hash-A' };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: [] } },
    });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'OK' }) });
    mockUseLnUpdateHashPaid.mockReturnValue('different-hash');

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();
    await flushEffects();

    expect(result.current.paid).toBe(false);
    expect(result.current.errorMessage).toBe('');
    expect(result.current.lnServiceErrorReason).toBe('');
  });

  it('reports the missing data when the mutation resolves without any', async () => {
    mockLnInvoiceCreate.mockResolvedValueOnce({ data: undefined });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.errorMessage).toBe('Error: No data returned from lnInvoiceCreate');
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.any(Error), 'error with AddInvoice');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('shows the stringified error when the mutation rejects', async () => {
    mockLnInvoiceCreate.mockRejectedValueOnce(new Error('network down'));

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();

    expect(result.current.errorMessage).toBe('Error: network down');
    expect(result.current.paid).toBe(false);
  });

  it('treats a null errors list as success and submits the invoice', async () => {
    const invoice = { paymentRequest: 'lnbc-bolt11-string', paymentHash: 'hash-A' };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: null } },
    });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'ok' }) });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();
    await flushEffects();

    expect(mockFetch).toHaveBeenCalledWith(
      'https://example.com/lnurl/withdraw?k1=random_k1_value&pr=lnbc-bolt11-string',
    );
    expect(result.current.errorMessage).toBe('');
  });

  it('does not submit anything when the mutation returns neither invoice nor errors', async () => {
    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();
    await flushEffects();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.current.errorMessage).toBe('');
  });

  it.each([
    ['an empty body', null],
    ['a body without status', {}],
    ['an error status without a reason', { status: 'ERROR' }],
  ])('sets the redeeming error without a reason when the callback answers %s', async (_, body) => {
    const invoice = { paymentRequest: 'lnbc-bolt11-string', paymentHash: 'hash-A' };
    mockLnInvoiceCreate.mockResolvedValueOnce({
      data: { lnInvoiceCreate: { invoice, errors: [] } },
    });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => body });

    const { result } = await renderHook(() => useLnurlWithdrawRedemption(defaultParams));

    await flushEffects();
    await flushEffects();

    expect(result.current.errorMessage).toBe('fallback-redeeming-error');
    expect(result.current.lnServiceErrorReason).toBe('');
  });
});
