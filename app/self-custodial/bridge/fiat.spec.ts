import { listFiatCurrencies, listFiatRates } from '@app/self-custodial/bridge/fiat';
import type { BreezSdkInterface } from '@breeztech/breez-sdk-spark-react-native';

const sdkWith = (overrides: Partial<Record<'listFiatRates' | 'listFiatCurrencies', jest.Mock>>) =>
  overrides as unknown as BreezSdkInterface;

describe('the SDK fiat feed', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads the rates out of the SDK answer, with a cancellation signal', async () => {
    const rates = [{ coin: 'USD', value: 100_000 }];
    const sdkListFiatRates = jest.fn().mockResolvedValue({ rates });

    await expect(listFiatRates(sdkWith({ listFiatRates: sdkListFiatRates }))).resolves.toBe(rates);
    expect(sdkListFiatRates).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) });
  });

  it('reads the currencies out of the SDK answer', async () => {
    const currencies = [{ id: 'USD' }];
    const sdkListFiatCurrencies = jest.fn().mockResolvedValue({ currencies });

    await expect(
      listFiatCurrencies(sdkWith({ listFiatCurrencies: sdkListFiatCurrencies })),
    ).resolves.toBe(currencies);
  });

  it('aborts a call that has not answered after ten seconds', async () => {
    jest.useFakeTimers();
    let signal: AbortSignal | undefined;
    const sdkListFiatRates = jest.fn((opts: { signal: AbortSignal }) => {
      signal = opts.signal;
      return new Promise(() => {});
    });

    listFiatRates(sdkWith({ listFiatRates: sdkListFiatRates }));
    jest.advanceTimersByTime(9_999);
    expect(signal?.aborted).toBe(false);

    jest.advanceTimersByTime(1);
    expect(signal?.aborted).toBe(true);
  });

  it('does not abort a call that answered in time', async () => {
    jest.useFakeTimers();
    let signal: AbortSignal | undefined;
    const sdkListFiatCurrencies = jest.fn(async (opts: { signal: AbortSignal }) => {
      signal = opts.signal;
      return { currencies: [] };
    });

    await listFiatCurrencies(sdkWith({ listFiatCurrencies: sdkListFiatCurrencies }));
    jest.advanceTimersByTime(20_000);

    expect(signal?.aborted).toBe(false);
  });

  it('passes an SDK failure on to the caller', async () => {
    const sdkListFiatRates = jest.fn().mockRejectedValue(new Error('offline'));

    await expect(listFiatRates(sdkWith({ listFiatRates: sdkListFiatRates }))).rejects.toThrow(
      'offline',
    );
  });
});
