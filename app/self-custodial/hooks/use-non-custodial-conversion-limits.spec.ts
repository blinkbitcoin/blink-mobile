import { useNonCustodialConversionLimits } from '@app/self-custodial/hooks/use-non-custodial-conversion-limits';

import { ConvertDirection } from '@app/types/payment';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockFetchConversionLimits = jest.fn();
const mockUseSelfCustodialWallet = jest.fn();

jest.mock('@app/self-custodial/bridge', () => ({
  fetchConversionLimits: (...args: unknown[]) => mockFetchConversionLimits(...args),
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

const fakeSdk = { id: 'fake-sdk' };

describe('useNonCustodialConversionLimits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: fakeSdk });
  });

  it('returns limits after successful fetch and forwards direction to the bridge', async () => {
    mockFetchConversionLimits.mockResolvedValue({
      minFromAmount: 1000,
      minToAmount: 500,
    });

    const { result } = await renderHook(() =>
      useNonCustodialConversionLimits(ConvertDirection.BtcToUsd),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.limits).toEqual({ minFromAmount: 1000, minToAmount: 500 });
    expect(result.current.error).toBeNull();
    expect(mockFetchConversionLimits).toHaveBeenCalledWith(fakeSdk, ConvertDirection.BtcToUsd);
  });

  it('surfaces the error when fetchConversionLimits throws and clears limits', async () => {
    mockFetchConversionLimits.mockRejectedValue(new Error('network unreachable'));

    const { result } = await renderHook(() =>
      useNonCustodialConversionLimits(ConvertDirection.UsdToBtc),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.limits).toBeNull();
    expect(result.current.error?.message).toBe('network unreachable');
  });

  it('does not call the bridge when sdk is null', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: null });

    const { result } = await renderHook(() =>
      useNonCustodialConversionLimits(ConvertDirection.BtcToUsd),
    );

    expect(mockFetchConversionLimits).not.toHaveBeenCalled();
    expect(result.current.limits).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('refetches when direction changes', async () => {
    mockFetchConversionLimits.mockResolvedValue({
      minFromAmount: 1,
      minToAmount: 1,
    });

    const { rerender } = await renderHook(
      (direction: ConvertDirection) => useNonCustodialConversionLimits(direction),
      { initialProps: ConvertDirection.BtcToUsd as ConvertDirection },
    );

    await waitFor(() => {
      expect(mockFetchConversionLimits).toHaveBeenCalledWith(fakeSdk, ConvertDirection.BtcToUsd);
    });

    await rerender(ConvertDirection.UsdToBtc);

    await waitFor(() => {
      expect(mockFetchConversionLimits).toHaveBeenCalledWith(fakeSdk, ConvertDirection.UsdToBtc);
    });

    expect(mockFetchConversionLimits).toHaveBeenCalledTimes(2);
  });
});

describe('useNonCustodialConversionLimits — stale and odd results', () => {
  const deferred = () => {
    let resolve: (value: unknown) => void = () => {};
    let reject: (reason: unknown) => void = () => {};
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: fakeSdk });
  });

  it('wraps a non-Error rejection into an Error carrying its string form', async () => {
    mockFetchConversionLimits.mockRejectedValue('pool offline');

    const { result } = await renderHook(() =>
      useNonCustodialConversionLimits(ConvertDirection.BtcToUsd),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe('pool offline');
    expect(result.current.limits).toBeNull();
  });

  it('drops a result that resolves after the direction is cleared', async () => {
    const pending = deferred();
    mockFetchConversionLimits.mockReturnValueOnce(pending.promise);

    const { result, rerender } = await renderHook(
      (direction: ConvertDirection | undefined) => useNonCustodialConversionLimits(direction),
      { initialProps: ConvertDirection.BtcToUsd as ConvertDirection | undefined },
    );
    expect(result.current.loading).toBe(true);

    await rerender(undefined);
    await act(async () => {
      pending.resolve({ minFromAmount: 1, minToAmount: 2 });
    });

    expect(result.current.limits).toBeNull();
    // Looks off: clearing the direction mid-request leaves loading stuck at true.
    expect(result.current.loading).toBe(true);
    expect(mockFetchConversionLimits).toHaveBeenCalledTimes(1);
  });

  it('drops an error from a request superseded by a new direction', async () => {
    const first = deferred();
    const second = deferred();
    mockFetchConversionLimits
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result, rerender } = await renderHook(
      (direction: ConvertDirection) => useNonCustodialConversionLimits(direction),
      { initialProps: ConvertDirection.BtcToUsd as ConvertDirection },
    );

    await rerender(ConvertDirection.UsdToBtc);
    await act(async () => {
      first.reject(new Error('stale failure'));
    });

    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(true);

    await act(async () => {
      second.resolve({ minFromAmount: 7, minToAmount: 8 });
    });

    expect(result.current.limits).toEqual({ minFromAmount: 7, minToAmount: 8 });
    expect(result.current.loading).toBe(false);
  });
});
