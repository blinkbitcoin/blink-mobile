import { WalletCurrency } from '@app/graphql/generated';
import { useSelfCustodialConversion } from '@app/screens/conversion-flow/hooks/self-custodial/use-conversion';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { ConvertDirection, ConvertErrorCode, PaymentResultStatus } from '@app/types/payment';
import { it } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockGetQuote = jest.fn();
const mockConvertMoneyAmount = jest.fn();
const mockOnSuccess = jest.fn();
const mockRecordError = jest.fn();
const mockHapticTrigger = jest.fn();

let mockConvertReady = true;

/** Both the default and the named export route to one spy, so the assertions hold whichever
 *  form the app code calls. */
jest.mock('react-native-haptic-feedback', () => ({
  __esModule: true,
  default: { trigger: (...args: unknown[]) => mockHapticTrigger(...args) },
  trigger: (...args: unknown[]) => mockHapticTrigger(...args),
}));

jest.mock('@app/hooks/use-payments', () => ({
  usePayments: () => ({ getConversionQuote: mockGetQuote }),
}));

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({
    convertMoneyAmount: mockConvertReady ? mockConvertMoneyAmount : undefined,
  }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
      `$${(moneyAmount.amount / 100).toFixed(2)}`,
  }),
}));

const mockMeasure = jest.fn();
jest.mock('@app/self-custodial/measurement', () => ({
  ...jest.requireActual('@app/self-custodial/measurement'),
  measure: (...args: unknown[]) => mockMeasure(...args),
}));

/** Spied on rather than run: these helpers are gated on the custodial domain too, and the
 *  hook must not call them at all. */
const mockLogConversionAttempt = jest.fn();
const mockLogConversionResult = jest.fn();
jest.mock('@app/utils/analytics', () => ({
  logConversionAttempt: (...args: unknown[]) => mockLogConversionAttempt(...args),
  logConversionResult: (...args: unknown[]) => mockLogConversionResult(...args),
}));

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    __esModule: true,
    default: () => ({ recordError: mockRecordError, log: jest.fn() }),
  }),
);

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      errors: {
        generic: () => 'Generic error',
      },
      SelfCustodialError: {
        outcomeUnknown: () => 'Check your history',
        earlierConversionPending: () => 'Still being confirmed',
        earlierConversionFound: () => 'Your earlier transfer went through',
        convertedMeanwhile: () => 'A transfer of about this amount went through',
      },
      SendBitcoinConfirmationScreen: {
        priceMovedBody: () => 'The price moved, so nothing was sent',
      },
    },
  }),
}));

const defaultParams = {
  fromCurrency: WalletCurrency.Btc,
  moneyAmount: toUsdMoneyAmount(500),
  enabled: true,
  onSuccess: mockOnSuccess,
};

const makeQuote = (
  overrides: Partial<{
    feeAmount: ReturnType<typeof toUsdMoneyAmount>;
    execute: jest.Mock;
  }> = {},
) => ({
  feeAmount: overrides.feeAmount ?? toUsdMoneyAmount(5),
  execute:
    overrides.execute ?? jest.fn().mockResolvedValue({ status: PaymentResultStatus.Success }),
});

describe('useSelfCustodialConversion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConvertReady = true;
    mockConvertMoneyAmount.mockImplementation(
      (amount: { amount: number }, currency: WalletCurrency) =>
        currency === WalletCurrency.Btc
          ? toBtcMoneyAmount(amount.amount * 100)
          : toUsdMoneyAmount(amount.amount),
    );
  });

  it('stays idle without error while enabled but the price feed is unavailable', async () => {
    mockConvertReady = false;

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));

    await waitFor(() => expect(result.current.isQuoting).toBe(false));
    expect(result.current.hasQuoteError).toBe(false);
    expect(result.current.canExecute).toBe(false);
    expect(mockGetQuote).not.toHaveBeenCalled();
  });

  it('stays idle when enabled is false and does not call getQuote', async () => {
    const { result } = await renderHook(() =>
      useSelfCustodialConversion({ ...defaultParams, enabled: false }),
    );

    await waitFor(() => {
      expect(result.current.isQuoting).toBe(false);
    });
    expect(result.current.canExecute).toBe(false);
    expect(mockGetQuote).not.toHaveBeenCalled();
  });

  it('transitions Loading to Ready and exposes the formatted fee', async () => {
    const quote = makeQuote();
    mockGetQuote.mockResolvedValue(quote);

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));

    await waitFor(() => expect(result.current.canExecute).toBe(true));
    expect(result.current.isQuoting).toBe(false);
    expect(result.current.feeText).toBe('$0.05');
    expect(result.current.hasQuoteError).toBe(false);
    expect(mockGetQuote).toHaveBeenCalledWith({
      fromAmount: expect.objectContaining({ currency: WalletCurrency.Btc }),
      toAmount: expect.objectContaining({ currency: WalletCurrency.Usd }),
      direction: ConvertDirection.BtcToUsd,
    });
  });

  it('exposes what the quote delivers, and nothing before there is one', async () => {
    let resolveQuote!: (
      quote: ReturnType<typeof makeQuote> & { toAmount: ReturnType<typeof toUsdMoneyAmount> },
    ) => void;
    mockGetQuote.mockReturnValue(
      new Promise((resolve) => {
        resolveQuote = resolve;
      }),
    );

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));

    expect(result.current.toAmount).toBeUndefined();
    resolveQuote({ ...makeQuote(), toAmount: toUsdMoneyAmount(484) });
    await waitFor(() => expect(result.current.canExecute).toBe(true));
    expect(result.current.toAmount).toEqual(toUsdMoneyAmount(484));
  });

  it('falls into Error when getQuote resolves to null', async () => {
    mockGetQuote.mockResolvedValue(null);

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));

    await waitFor(() => expect(result.current.hasQuoteError).toBe(true));
    expect(result.current.canExecute).toBe(false);
    expect(result.current.feeText).toBe('');
  });

  it('falls into Error when getQuote rejects', async () => {
    mockGetQuote.mockRejectedValue(new Error('boom'));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));

    await waitFor(() => expect(result.current.hasQuoteError).toBe(true));
    expect(result.current.canExecute).toBe(false);
  });

  it('execute() runs the quote and calls onSuccess on success', async () => {
    const execute = jest.fn().mockResolvedValue({ status: PaymentResultStatus.Success });
    mockGetQuote.mockResolvedValue(makeQuote({ execute }));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(mockOnSuccess).toHaveBeenCalledTimes(1);
    expect(result.current.errorMessage).toBeUndefined();
    /** The custodial account's swap events; this one reports through sc_swap_*. */
    expect(mockLogConversionAttempt).not.toHaveBeenCalled();
    expect(mockLogConversionResult).not.toHaveBeenCalled();
    expect(mockHapticTrigger).toHaveBeenCalledWith('notificationSuccess', {
      ignoreAndroidSystemSettings: true,
    });
  });

  it('execute() surfaces the SDK error message and does not call onSuccess on failure', async () => {
    const execute = jest.fn().mockResolvedValue({
      status: PaymentResultStatus.Failed,
      errors: [{ message: 'SDK boom' }],
    });
    mockGetQuote.mockResolvedValue(makeQuote({ execute }));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.errorMessage).toBe('SDK boom');
    expect(mockOnSuccess).not.toHaveBeenCalled();
    expect(mockLogConversionAttempt).not.toHaveBeenCalled();
    expect(mockLogConversionResult).not.toHaveBeenCalled();
    expect(mockHapticTrigger).toHaveBeenCalledWith('notificationError', {
      ignoreAndroidSystemSettings: true,
    });
  });

  it('execute() sets a generic error when no quote is ready', async () => {
    mockGetQuote.mockResolvedValue(null);

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.hasQuoteError).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.errorMessage).toBe('Generic error');
    expect(mockOnSuccess).not.toHaveBeenCalled();
  });

  it('execute() falls back to a generic error when the SDK fails without a message', async () => {
    const execute = jest.fn().mockResolvedValue({ status: PaymentResultStatus.Failed });
    mockGetQuote.mockResolvedValue(makeQuote({ execute }));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.errorMessage).toBe('Generic error');
    expect(mockOnSuccess).not.toHaveBeenCalled();
  });

  it('execute() records a thrown error to crashlytics and surfaces its message', async () => {
    const execute = jest.fn().mockRejectedValue(new Error('SDK exploded'));
    mockGetQuote.mockResolvedValue(makeQuote({ execute }));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(mockRecordError).toHaveBeenCalledWith(expect.any(Error));
    expect(result.current.errorMessage).toBe('SDK exploded');
    expect(mockOnSuccess).not.toHaveBeenCalled();
  });

  it('snapshots the first Ready quote and stops re-quoting on price ticks', async () => {
    const quote = makeQuote();
    mockGetQuote.mockResolvedValue(quote);

    const { result, rerender } = await renderHook(() => useSelfCustodialConversion(defaultParams));

    await waitFor(() => expect(result.current.canExecute).toBe(true));
    expect(mockGetQuote).toHaveBeenCalledTimes(1);

    // Simulate a realtime-price tick: the price-conversion hook returns a new
    // identity for convertMoneyAmount, so liveQuoteParams would change.
    mockConvertMoneyAmount.mockImplementation(
      (amount: { amount: number }, currency: WalletCurrency) =>
        currency === WalletCurrency.Btc
          ? toBtcMoneyAmount(amount.amount * 101)
          : toUsdMoneyAmount(amount.amount),
    );
    rerender({});

    await new Promise<void>((resolve) => {
      setTimeout(resolve, 600);
    });
    expect(mockGetQuote).toHaveBeenCalledTimes(1);
  });

  it('re-quotes after a failed execute so the retry never replays a stale quote', async () => {
    const failingExecute = jest.fn().mockResolvedValue({
      status: PaymentResultStatus.Failed,
      errors: [{ message: 'SDK boom' }],
    });
    const succeedingExecute = jest.fn().mockResolvedValue({ status: PaymentResultStatus.Success });
    mockGetQuote
      .mockResolvedValueOnce(makeQuote({ execute: failingExecute }))
      .mockResolvedValueOnce(makeQuote({ execute: succeedingExecute }));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.errorMessage).toBe('SDK boom');
    await waitFor(() => expect(mockGetQuote).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(failingExecute).toHaveBeenCalledTimes(1);
    expect(succeedingExecute).toHaveBeenCalledTimes(1);
  });

  it('re-quotes the live amount when the balance changed while the conversion was in flight', async () => {
    let rejectExecute: (err: Error) => void = () => {
      throw new Error('execute was never called');
    };
    const hangingExecute = jest.fn().mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectExecute = reject;
        }),
    );
    mockGetQuote.mockResolvedValue(makeQuote({ execute: hangingExecute }));

    const { result, rerender } = await renderHook(
      (params: typeof defaultParams) => useSelfCustodialConversion(params),
      { initialProps: defaultParams },
    );
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    let executePromise: Promise<unknown> = Promise.resolve();
    await act(() => {
      executePromise = result.current.execute();
    });

    rerender({ ...defaultParams, moneyAmount: toUsdMoneyAmount(700) });
    await waitFor(() => expect(mockGetQuote).toHaveBeenCalledTimes(2));

    await act(async () => {
      rejectExecute(new Error('conversion failed'));
      await executePromise;
    });

    /** The failure re-quote must pin the live 700-cent amount, not the
     *  press-time 500-cent one. */
    await waitFor(() => expect(mockGetQuote).toHaveBeenCalledTimes(3));
    expect(mockGetQuote).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fromAmount: expect.objectContaining({ amount: 70000 }),
      }),
    );
  });

  it('execute() surfaces a generic error and re-quotes when the SDK throws a non-Error', async () => {
    const execute = jest.fn().mockRejectedValue('string failure');
    mockGetQuote.mockResolvedValue(makeQuote({ execute }));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.errorMessage).toBe('Generic error');
    expect(mockRecordError).toHaveBeenCalledWith(expect.any(Error));
    expect(mockHapticTrigger).toHaveBeenCalledWith('notificationError', {
      ignoreAndroidSystemSettings: true,
    });
    expect(mockOnSuccess).not.toHaveBeenCalled();
  });

  it('ignores a second execute() while the first is still in flight', async () => {
    const execute = jest.fn().mockResolvedValue({ status: PaymentResultStatus.Success });
    mockGetQuote.mockResolvedValue(makeQuote({ execute }));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await Promise.all([result.current.execute(), result.current.execute()]);
    });

    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('keeps loading until the awaited onSuccess settles', async () => {
    let resolveSuccess: () => void = () => {
      throw new Error('onSuccess was never called');
    };
    mockOnSuccess.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveSuccess = resolve;
      }),
    );
    mockGetQuote.mockResolvedValue(makeQuote());

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    let executePromise: Promise<unknown> = Promise.resolve();
    await act(() => {
      executePromise = result.current.execute();
    });

    await waitFor(() => expect(mockOnSuccess).toHaveBeenCalledTimes(1));
    expect(result.current.loading).toBe(true);

    await act(async () => {
      resolveSuccess();
      await executePromise;
    });

    expect(result.current.loading).toBe(false);
  });

  it('requote() stays put while the price feed is unavailable', async () => {
    mockConvertReady = false;

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.isQuoting).toBe(false));

    await act(() => {
      result.current.requote();
    });

    expect(mockGetQuote).not.toHaveBeenCalled();
  });

  it('requote() fetches a fresh quote after a quote error', async () => {
    mockGetQuote.mockRejectedValueOnce(new Error('quote down'));

    const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
    await waitFor(() => expect(result.current.hasQuoteError).toBe(true));

    mockGetQuote.mockResolvedValue(makeQuote());
    await act(() => {
      result.current.requote();
    });

    await waitFor(() => expect(result.current.canExecute).toBe(true));
    expect(mockGetQuote).toHaveBeenCalledTimes(2);
  });

  it('re-quotes when moneyAmount changes and execute() runs the latest quote', async () => {
    const firstQuote = makeQuote({ execute: jest.fn() });
    const secondQuote = makeQuote({
      execute: jest.fn().mockResolvedValue({ status: PaymentResultStatus.Success }),
    });
    mockGetQuote.mockResolvedValueOnce(firstQuote).mockResolvedValueOnce(secondQuote);

    const { result, rerender } = await renderHook(
      (params: typeof defaultParams) => useSelfCustodialConversion(params),
      { initialProps: defaultParams },
    );

    await waitFor(() => expect(result.current.canExecute).toBe(true));

    rerender({ ...defaultParams, moneyAmount: toUsdMoneyAmount(700) });

    await waitFor(() => expect(mockGetQuote).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.canExecute).toBe(true));

    await act(async () => {
      await result.current.execute();
    });

    expect(secondQuote.execute).toHaveBeenCalledTimes(1);
    expect(firstQuote.execute).not.toHaveBeenCalled();
  });

  describe('quote shown telemetry', () => {
    const quotesShown = () =>
      mockMeasure.mock.calls.filter(([event]) => event === 'sc_swap_quote_shown');

    it('counts the quote the user confirms against once, not each price tick', async () => {
      mockGetQuote.mockResolvedValue(makeQuote());

      const { result, rerender } = await renderHook(() =>
        useSelfCustodialConversion(defaultParams),
      );
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      mockConvertMoneyAmount.mockImplementation(
        (amount: { amount: number }, currency: WalletCurrency) =>
          currency === WalletCurrency.Btc
            ? toBtcMoneyAmount(amount.amount * 101)
            : toUsdMoneyAmount(amount.amount),
      );
      await rerender({});

      expect(quotesShown()).toEqual([
        ['sc_swap_quote_shown', { direction: ConvertDirection.BtcToUsd, source: 'manual' }],
      ]);
    });

    it('counts a new amount as a new quote shown', async () => {
      mockGetQuote.mockResolvedValue(makeQuote());

      const { result, rerender } = await renderHook(
        (params: typeof defaultParams) => useSelfCustodialConversion(params),
        { initialProps: defaultParams },
      );
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      await rerender({ ...defaultParams, moneyAmount: toUsdMoneyAmount(700) });
      await waitFor(() => expect(mockGetQuote).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(quotesShown()).toHaveLength(2));
    });

    it('does not count a re-quote of the same amount after a failed execute', async () => {
      mockGetQuote
        .mockResolvedValueOnce(
          makeQuote({
            execute: jest.fn().mockResolvedValue({
              status: PaymentResultStatus.Failed,
              errors: [{ message: 'SDK boom' }],
            }),
          }),
        )
        .mockResolvedValueOnce(makeQuote());

      const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      await act(async () => {
        await result.current.execute();
      });
      await waitFor(() => expect(mockGetQuote).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(result.current.canExecute).toBe(true));

      expect(quotesShown()).toHaveLength(1);
    });

    it('counts nothing when no quote could be fetched', async () => {
      mockGetQuote.mockResolvedValue(null);

      const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
      await waitFor(() => expect(result.current.hasQuoteError).toBe(true));

      expect(quotesShown()).toHaveLength(0);
    });
  });

  describe('a conversion whose outcome is unknown', () => {
    const unknownOutcome = () =>
      jest.fn().mockResolvedValue({
        status: PaymentResultStatus.Failed,
        errors: [{ message: 'raw', code: ConvertErrorCode.OutcomeUnknown }],
      });

    it('tells the user to check their history', async () => {
      mockGetQuote.mockResolvedValue(makeQuote({ execute: unknownOutcome() }));

      const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.errorMessage).toBe('Check your history');
    });

    /** Nothing went out, and the earlier transfer may still go through: nothing in the
     *  history unblocks it, only time does, so the user is told to wait. */
    it('tells the user to try again in a few minutes while an earlier transfer may still go through', async () => {
      mockGetQuote.mockResolvedValue(
        makeQuote({
          execute: jest.fn().mockResolvedValue({
            status: PaymentResultStatus.Failed,
            errors: [{ message: 'raw', code: ConvertErrorCode.EarlierConversionPending }],
          }),
        }),
      );

      const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.errorMessage).toBe('Still being confirmed');
    });

    it('points the user at an earlier transfer that turned out to have gone through', async () => {
      mockGetQuote.mockResolvedValue(
        makeQuote({
          execute: jest.fn().mockResolvedValue({
            status: PaymentResultStatus.Failed,
            errors: [{ message: 'raw', code: ConvertErrorCode.EarlierConversionFound }],
          }),
        }),
      );

      const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.errorMessage).toBe('Your earlier transfer went through');
    });

    it('asks the user to confirm again, on a new quote, a transfer of about an amount that went through while it waited', async () => {
      const convertedMeanwhile = jest.fn().mockResolvedValue({
        status: PaymentResultStatus.Failed,
        errors: [{ message: 'raw', code: ConvertErrorCode.AlreadyConverted }],
      });
      mockGetQuote
        .mockResolvedValueOnce(makeQuote({ execute: convertedMeanwhile }))
        .mockResolvedValueOnce(makeQuote());

      const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.errorMessage).toBe('A transfer of about this amount went through');
      expect(mockOnSuccess).not.toHaveBeenCalled();
      await waitFor(() => expect(mockGetQuote).toHaveBeenCalledTimes(2));
    });

    /** Nothing went out (0.32): the user slides again, on the new quote fetched for it. */
    it('tells the user the price moved, and quotes again', async () => {
      mockGetQuote
        .mockResolvedValueOnce(
          makeQuote({
            execute: jest.fn().mockResolvedValue({
              status: PaymentResultStatus.Failed,
              errors: [{ message: 'raw', code: ConvertErrorCode.PriceMoved }],
            }),
          }),
        )
        .mockResolvedValueOnce(makeQuote());

      const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.errorMessage).toBe('The price moved, so nothing was sent');
      await waitFor(() => expect(mockGetQuote).toHaveBeenCalledTimes(2));
    });

    it.each([
      ["the wallet's history was unreadable", ConvertErrorCode.HistoryUnavailable],
      ['the SDK answered that the conversion failed', ConvertErrorCode.ConversionFailed],
    ])("asks to try again, not the SDK's words, when %s", async (_, code) => {
      mockGetQuote.mockResolvedValue(
        makeQuote({
          execute: jest.fn().mockResolvedValue({
            status: PaymentResultStatus.Failed,
            errors: [{ message: 'raw', code }],
          }),
        }),
      );

      const { result } = await renderHook(() => useSelfCustodialConversion(defaultParams));
      await waitFor(() => expect(result.current.canExecute).toBe(true));
      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.errorMessage).toBe('Generic error');
    });
  });
});
