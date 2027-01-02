import { getDevScenario } from '@app/config/dev-scenario';
import { getSimulatedOutage, OutageMode } from '@app/config/simulated-outage';
import axios from 'axios';
import type { FetcGetArgs } from 'lnurl-pay';

/** Same budget as the app's other external HTTP (BTCMAP_REQUEST_TIMEOUT_MS). */
export const LNURL_REQUEST_TIMEOUT_MS = 15_000;

const LNURL_ERROR_STATUS = 'ERROR';

type LnurlServiceFailure = Error & { readonly isLnurlServiceFailure: true };

const lnurlServiceFailure = (reason: string): LnurlServiceFailure =>
  Object.assign(new Error(reason), { isLnurlServiceFailure: true as const });

/**
 * The fetcher for every LNURL request made through lnurl-pay. Its default fetch has no
 * timeout, so a callback that never answers would leave the screen waiting forever.
 *
 * LUD-06 lets a service report its own failure with HTTP 200 and a body of
 * {status: "ERROR"}, which is how blink's own swap provider announces an outage.
 * lnurl-pay turns that into a plain Error carrying the service's reason text,
 * indistinguishable from its own input validation by the time it reaches a caller,
 * so the distinction is drawn here while the response is still whole. The URL
 * arrives already vetted: lnurl-pay checks it is a URL and refuses onion hosts
 * before calling a fetcher, and the app vets the lnurl this was derived from.
 */
const LOCAL_LNURLP_RE =
  /^https?:\/\/(?:(?:10\.0\.2\.2|localhost):3000|(?:(?:pay\.)?staging\.)?blink\.sv)\/\.well-known\/lnurlp\/([^/?#]+)$/i;
const LOCAL_LNURLP_CB_RE =
  /^https?:\/\/(?:10\.0\.2\.2|localhost):3000\/lnurlp\/callback\/([^/?#]+)$/i;
const LOCAL_GRAPHQL_URL = 'http://10.0.2.2:8082/graphql';

/** The developer outage switch only covers Blink's own address server, not other services. */
const isSimulatedAddressServerOutage = (url: string): boolean =>
  LOCAL_LNURLP_RE.test(url) && getSimulatedOutage().lnurlServer !== OutageMode.Off;

const resolveLocalLnurlp = async (
  url: string,
  params?: Record<string, unknown>,
): Promise<Record<string, unknown> | null> => {
  const userMatch = url.match(LOCAL_LNURLP_RE);
  if (userMatch) {
    const username = decodeURIComponent(userMatch[1]);
    const { data } = await axios.post(
      LOCAL_GRAPHQL_URL,
      {
        query: 'query ($username: Username!) { accountDefaultWallet(username: $username) { id } }',
        variables: { username },
      },
      { timeout: LNURL_REQUEST_TIMEOUT_MS },
    );
    const walletId = data?.data?.accountDefaultWallet?.id;
    if (!walletId) {
      throw Object.assign(new Error('Not found'), {
        isAxiosError: true,
        response: { status: 404 },
      });
    }
    return {
      tag: 'payRequest',
      callback: `https://10.0.2.2:3000/lnurlp/callback/${encodeURIComponent(walletId)}`,
      minSendable: 1_000,
      maxSendable: 100_000_000_000,
      metadata: JSON.stringify([
        ['text/plain', `Payment to ${username}`],
        ['text/identifier', `${username}@10.0.2.2:3000`],
      ]),
      commentAllowed: 255,
    };
  }
  const cbMatch = url.match(LOCAL_LNURLP_CB_RE);
  if (cbMatch) {
    const recipientWalletId = decodeURIComponent(cbMatch[1]);
    const msats = Number(params?.amount ?? 1_000);
    const amount = Math.max(1, Math.round(msats / 1_000));
    const memo = typeof params?.comment === 'string' ? params.comment : undefined;
    const { data } = await axios.post(
      LOCAL_GRAPHQL_URL,
      {
        query:
          'mutation ($input: LnInvoiceCreateOnBehalfOfRecipientInput!) { lnInvoiceCreateOnBehalfOfRecipient(input: $input) { invoice { paymentRequest } errors { message } } }',
        variables: { input: { recipientWalletId, amount, ...(memo ? { memo } : {}) } },
      },
      { timeout: LNURL_REQUEST_TIMEOUT_MS },
    );
    const pr = data?.data?.lnInvoiceCreateOnBehalfOfRecipient?.invoice?.paymentRequest;
    if (!pr) throw lnurlServiceFailure('Failed to create local recipient invoice');
    return { pr, routes: [] };
  }
  return null;
};

export const fetchLnurlPayJson = async ({
  url,
  params,
}: FetcGetArgs): Promise<Record<string, unknown>> => {
  if (__DEV__) {
    const scenario = getDevScenario();
    if (scenario?.startsWith('send:lnurl:')) {
      if (url.includes('/dev-callback')) {
        if (scenario === 'send:lnurl:fetch-fail') {
          throw lnurlServiceFailure('Failed to fetch lnurl invoice');
        }
        if (scenario === 'send:lnurl:wrong-amount') {
          return {
            pr: 'lnbcrt5m1p4j9n9jpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpqfamx2u3qvfskcctwvdjjqenf0p682un9xqxfvcqcqcqpf8djlfmlxd5dmqsr25ph6hlygjtjf05jqeapjnfslq0r95zdhkl0kzjr4haaf48dd9vxcuf367ekwss6eepzs75sxy9dujp7jzersqyqpjzgtck',
            routes: [],
          };
        }
        return {
          pr: 'lnbcrt10n1p4j96pspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqhp562gxtw9zjapczwx2kq0aykj7qdgqn3zwrpvkytv7y4ma9uughh7sxqxfvcqcqcqpfr0cwuvd6ga9rd2lhrv8gpqdklltpy6pv6u67lcjtg3hzn295w8ez3yntr2ea6qcmc0u86a25lu9x6fcdnr4wj04nr3yu7082xj4v05qqd9wzt9',
          routes: [],
        };
      }
      return {
        tag: 'payRequest',
        callback: 'https://example.com/dev-callback',
        minSendable: scenario === 'send:lnurl:bounds' ? 1_000_000 : 1_000,
        maxSendable: 100_000_000,
        metadata: JSON.stringify([['text/plain', 'Pay alice']]),
        commentAllowed: scenario === 'send:lnurl:no-comment' ? 0 : 255,
      };
    }
    const isUnreachable =
      scenario === 'send:username-outage' ||
      url.includes('unreachable.invalid') ||
      isSimulatedAddressServerOutage(url);
    if (isUnreachable) {
      throw Object.assign(new Error('Network Error'), { isAxiosError: true, request: {} });
    }
    const localResult = await resolveLocalLnurlp(
      url,
      params as Record<string, unknown> | undefined,
    );
    if (localResult) return localResult;
  }
  const { data } = await axios.get(url, { params, timeout: LNURL_REQUEST_TIMEOUT_MS });
  if (data?.status === LNURL_ERROR_STATUS) {
    throw lnurlServiceFailure(String(data.reason ?? ''));
  }
  return data;
};
