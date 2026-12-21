import { fetchLnurlPayJson, LNURL_REQUEST_TIMEOUT_MS } from '@app/utils/lnurl-fetch';
import axios from 'axios';

jest.mock('axios', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const mockAxiosGet = axios.get as jest.MockedFunction<typeof axios.get>;

/**
 * The one fetcher every custodial LNURL request goes through. lnurl-pay's own fetch is a
 * bare axios.get with no timeout, and the app sets none globally.
 */
describe('shared lnurl fetcher', () => {
  beforeEach(() => {
    mockAxiosGet.mockReset();
  });

  it('bounds the request and passes the query params', async () => {
    mockAxiosGet.mockResolvedValue({ data: { pr: 'lnbc1' } });

    const data = await fetchLnurlPayJson({
      url: 'https://example.com/callback',
      params: { amount: 1000 },
    });

    expect(LNURL_REQUEST_TIMEOUT_MS).toBe(15_000);
    expect(mockAxiosGet).toHaveBeenCalledWith('https://example.com/callback', {
      params: { amount: 1000 },
      timeout: 15_000,
    });
    expect(data).toEqual({ pr: 'lnbc1' });
  });

  it('throws a service failure on a LUD-06 ERROR body', async () => {
    mockAxiosGet.mockResolvedValue({
      data: { status: 'ERROR', reason: 'swap provider unavailable' },
    });

    await expect(fetchLnurlPayJson({ url: 'https://example.com/callback' })).rejects.toMatchObject({
      message: 'swap provider unavailable',
      isLnurlServiceFailure: true,
    });
  });
});
