import { useOnChainAddress } from '@app/screens/receive-bitcoin-screen/hooks/use-onchain-address';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';

const mockMutationFn = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  useOnChainAddressCurrentMutation: () => [mockMutationFn],
}));

const mockLL = {};
jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: mockLL }),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly Record<string, unknown>[]) => mockToastShow(...args),
}));

describe('useOnChainAddress', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns loading true initially', async () => {
    // Held open: the async render would otherwise settle an already-resolved fetch first.
    let resolveFetch: (value: unknown) => void = () => {};
    mockMutationFn.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    expect(result.current.loading).toBe(true);
    expect(result.current.address).toBeNull();
    await act(async () => {
      resolveFetch({ data: { onChainAddressCurrent: { address: 'bc1qtest' } } });
    });
    await flushEffects();
  });

  it('fetches address when walletId is provided', async () => {
    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qtest123' } },
    });

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.address).toBe('bc1qtest123');
    });

    expect(mockMutationFn).toHaveBeenCalledWith({
      variables: { input: { walletId: 'wallet-123' } },
    });
    expect(result.current.loading).toBe(false);
  });

  it('does not fetch when walletId is undefined', async () => {
    const { result } = await renderHook(() => useOnChainAddress(undefined));

    expect(mockMutationFn).not.toHaveBeenCalled();
    expect(result.current.address).toBeNull();
  });

  it('sets loading to false after fetch completes', async () => {
    // Held open: the async render would otherwise settle an already-resolved fetch first.
    let resolveFetch: (value: unknown) => void = () => {};
    mockMutationFn.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    expect(result.current.loading).toBe(true);

    await act(async () => {
      resolveFetch({ data: { onChainAddressCurrent: { address: 'bc1qaddr' } } });
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
  });

  it('returns undefined getFullUriFn when no address', async () => {
    const { result } = await renderHook(() => useOnChainAddress(undefined));

    expect(result.current.getFullUriFn).toBeUndefined();
  });

  it('returns getFullUriFn when address is available', async () => {
    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qtest' } },
    });

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.getFullUriFn).toBeDefined();
    });
  });

  it('getFullUriFn generates correct bitcoin URI', async () => {
    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qtest' } },
    });

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.address).toBe('bc1qtest');
    });

    const uri = result.current.getFullUriFn?.({ uppercase: false, prefix: true });

    expect(uri).toBe('bitcoin:bc1qtest');
  });

  it('getFullUriFn includes amount when provided', async () => {
    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qtest' } },
    });

    const { result } = await renderHook(() => useOnChainAddress('wallet-123', { amount: 100000 }));

    await waitFor(() => {
      expect(result.current.address).toBe('bc1qtest');
    });

    const uri = result.current.getFullUriFn?.({ uppercase: false, prefix: true });

    expect(uri).toContain('amount=');
  });

  it('refetches when walletId changes', async () => {
    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qfirst' } },
    });

    const { result, rerender } = await renderHook(
      ({ walletId }: { walletId: string }) => useOnChainAddress(walletId),
      { initialProps: { walletId: 'wallet-1' } },
    );

    await waitFor(() => {
      expect(result.current.address).toBe('bc1qfirst');
    });

    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qsecond' } },
    });

    await rerender({ walletId: 'wallet-2' });

    await waitFor(() => {
      expect(result.current.address).toBe('bc1qsecond');
    });

    expect(mockMutationFn).toHaveBeenCalledTimes(2);
  });

  it('does not set address when response has no address', async () => {
    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: null } },
    });

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.address).toBeNull();
  });

  it('returns null error on success', async () => {
    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qtest' } },
    });

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.address).toBe('bc1qtest');
    });

    expect(result.current.error).toBeNull();
  });

  it('exposes error when mutation rejects', async () => {
    mockMutationFn.mockRejectedValue(new Error('Network failure'));

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.error).toBe('Network failure');
    });

    expect(result.current.loading).toBe(false);
    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Network failure', type: 'warning' }),
    );
  });

  it('resets error when walletId changes', async () => {
    mockMutationFn.mockRejectedValueOnce(new Error('First error'));

    const { result, rerender } = await renderHook(
      ({ walletId }: { walletId: string }) => useOnChainAddress(walletId),
      { initialProps: { walletId: 'wallet-1' } },
    );

    await waitFor(() => {
      expect(result.current.error).toBe('First error');
    });

    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qnew' } },
    });

    await rerender({ walletId: 'wallet-2' });

    await waitFor(() => {
      expect(result.current.address).toBe('bc1qnew');
    });

    expect(result.current.error).toBeNull();
  });

  it('leaves the address unset when the payload has no onchain field', async () => {
    mockMutationFn.mockResolvedValue({ data: {} });

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.address).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.getFullUriFn).toBeUndefined();
  });

  it('leaves the address unset when the result has no data', async () => {
    mockMutationFn.mockResolvedValue({});

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.address).toBeNull();
  });

  it('reports an unknown error when the rejection has no message', async () => {
    mockMutationFn.mockRejectedValue({});

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.error).toBe('Unknown error');
    });

    expect(mockToastShow).toHaveBeenCalledWith({
      message: 'Unknown error',
      LL: mockLL,
      type: 'warning',
    });
  });

  it('reports an unknown error when the mutation rejects with nothing', async () => {
    mockMutationFn.mockRejectedValue(undefined);

    const { result } = await renderHook(() => useOnChainAddress('wallet-123'));

    await waitFor(() => {
      expect(result.current.error).toBe('Unknown error');
    });
    expect(result.current.loading).toBe(false);
  });

  it('is not loading when there is no wallet', async () => {
    const { result } = await renderHook(() => useOnChainAddress(undefined));

    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('getFullUriFn includes the memo and honours uppercase and prefix', async () => {
    mockMutationFn.mockResolvedValue({
      data: { onChainAddressCurrent: { address: 'bc1qmemo' } },
    });

    const { result } = await renderHook(() =>
      useOnChainAddress('wallet-123', { amount: 1000, memo: 'hi there' }),
    );

    await waitFor(() => {
      expect(result.current.address).toBe('bc1qmemo');
    });

    expect(result.current.getFullUriFn?.({})).toBe(
      'bitcoin:bc1qmemo?amount=0.00001&message=hi%20there',
    );
    expect(result.current.getFullUriFn?.({ prefix: false })).toBe(
      'bc1qmemo?amount=0.00001&message=hi%20there',
    );
  });
});
