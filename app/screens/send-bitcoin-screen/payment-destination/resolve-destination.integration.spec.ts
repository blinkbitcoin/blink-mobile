import { ApolloClient, ApolloLink, type DefaultContext, InMemoryCache } from '@apollo/client';
import { RetryLink } from '@apollo/client/link/retry';
import {
  Network,
  UsernameAvailableDocument,
  type UsernameAvailableQueryVariables,
} from '@app/graphql/generated';
import { parseDestination } from '@app/screens/send-bitcoin-screen/payment-destination';
import { InvalidDestinationReason } from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import {
  resolveDestination,
  USERNAME_LOOKUP_TIMEOUT_MS,
} from '@app/screens/send-bitcoin-screen/payment-destination/resolve-destination';
import { saveIssuedOnchainAddress } from '@app/self-custodial/storage/onchain-address';
import { PaymentType } from '@blinkbitcoin/blink-client';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import { it } from '@jest/globals';
import { getParams } from 'js-lnurl';
import { requestPayServiceParams } from 'lnurl-pay';
import { Observable } from 'rxjs';

// Real parser + LNURL resolution; only the network boundaries are mocked.
jest.mock('js-lnurl', () => ({
  ...jest.requireActual('js-lnurl'),
  getParams: jest.fn(),
}));
jest.mock('lnurl-pay', () => ({
  ...jest.requireActual('lnurl-pay'),
  requestPayServiceParams: jest.fn(),
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockSparkNetwork.Regtest,
}));

const mockParseSparkAddress = jest.fn();
jest.mock('@app/self-custodial/bridge', () => ({
  parseSparkAddress: (...args: unknown[]) => mockParseSparkAddress(...args),
}));

const mockWrapDestination = jest.fn();
jest.mock('@app/self-custodial/payment-details/wrap-destination', () => ({
  wrapDestination: (...args: unknown[]) => mockWrapDestination(...args),
}));

// Payment-detail builders are lazy (createPaymentDetail closures); stub them so the
// real parser graph loads without pulling the heavy detail factories.
jest.mock('@app/screens/send-bitcoin-screen/payment-details', () => ({
  createIntraledgerPaymentDetails: jest.fn(),
  createLnurlPaymentDetails: jest.fn(),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      mockStore.set(key, value);
    },
  },
}));

const mockGetParams = getParams as jest.MockedFunction<typeof getParams>;
const mockRequestPayServiceParams = requestPayServiceParams as jest.MockedFunction<
  typeof requestPayServiceParams
>;

describe('resolveDestination (integration: real parser)', () => {
  const fakeSdk = { id: 'sdk' } as never;
  const lnAddressHostname = 'blink.sv';

  beforeEach(() => {
    jest.clearAllMocks();
    mockParseSparkAddress.mockResolvedValue(null);
    mockWrapDestination.mockImplementation((result) => result);
    mockGetParams.mockResolvedValue({} as never);
    mockRequestPayServiceParams.mockResolvedValue({
      callback: 'https://blink.sv/callback',
      fixed: false,
      min: 1,
      max: 1000000,
      domain: lnAddressHostname,
      metadata: [['text/plain', 'pay esaudeveloper']],
      metadataHash: 'hash',
      identifier: `esaudeveloper@${lnAddressHostname}`,
      description: '',
      image: '',
      commentAllowed: 0,
      rawData: {},
    } as never);
  });

  it('routes a self-custodial send to a bare username through LNURL, not the custodial intraledger path', async () => {
    const accountDefaultWalletQuery = jest.fn().mockResolvedValue({
      data: { accountDefaultWallet: { id: 'recipient-wallet-id' } },
    });

    const result = await resolveDestination(
      {
        rawInput: 'esaudeveloper',
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [],
        accountDefaultWalletQuery: accountDefaultWalletQuery as never,
      },
      { sdk: fakeSdk, network: mockSparkNetwork.Regtest, accountId: null },
      lnAddressHostname,
      jest.fn() as never,
    );

    expect(result.valid).toBe(true);
    expect(result.valid && result.validDestination.paymentType).toBe(PaymentType.Lnurl);
    expect(mockWrapDestination).toHaveBeenCalled();
  });

  /**
   * The domains a self-custodial sender declares are what let a Blink pay code be
   * recognised as naming an account. They must not also route it over the ledger: the
   * wallet has no token for that mutation, and the recipient's own address is the whole
   * point of recognising it.
   */
  it('keeps a self-custodial send on LNURL even when the recipient is on a declared domain', async () => {
    const accountDefaultWalletQuery = jest.fn().mockResolvedValue({
      data: { accountDefaultWallet: { id: 'recipient-wallet-id' } },
    });

    const result = await resolveDestination(
      {
        rawInput: 'esaudeveloper@blink.sv',
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [lnAddressHostname, 'pay.blink.sv'],
        accountDefaultWalletQuery: accountDefaultWalletQuery as never,
      },
      { sdk: fakeSdk, network: mockSparkNetwork.Regtest, accountId: null },
      lnAddressHostname,
      jest.fn() as never,
    );

    expect(result.valid && result.validDestination.paymentType).toBe(PaymentType.Lnurl);
    expect(accountDefaultWalletQuery).not.toHaveBeenCalled();
  });

  it('still pays a custodial send to a declared domain over the ledger', async () => {
    const accountDefaultWalletQuery = jest.fn().mockResolvedValue({
      data: { accountDefaultWallet: { id: 'recipient-wallet-id' } },
    });

    const result = await resolveDestination(
      {
        rawInput: 'esaudeveloper@blink.sv',
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [lnAddressHostname, 'pay.blink.sv'],
        accountDefaultWalletQuery: accountDefaultWalletQuery as never,
      },
      { sdk: null, network: mockSparkNetwork.Regtest, accountId: null },
      lnAddressHostname,
      jest.fn() as never,
    );

    expect(result.valid && result.validDestination.paymentType).toBe(PaymentType.Intraledger);
  });

  it('routes a custodial send to a non-custodial Blink username through LNURL via the flag fallback', async () => {
    // No custodial wallet for the handle: the recipient is self-custodial, not custodial.
    const accountDefaultWalletQuery = jest.fn().mockResolvedValue({
      data: { accountDefaultWallet: null },
    });

    const result = await resolveDestination(
      {
        rawInput: 'esaudeveloper@blink.sv',
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [lnAddressHostname],
        accountDefaultWalletQuery: accountDefaultWalletQuery as never,
      },
      { sdk: null, network: mockSparkNetwork.Regtest, accountId: null },
      lnAddressHostname,
      jest.fn() as never,
    );

    expect(result.valid).toBe(true);
    expect(result.valid && result.validDestination.paymentType).toBe(PaymentType.Lnurl);
  });

  it('resolves a lightning address with surrounding whitespace', async () => {
    const accountDefaultWalletQuery = jest.fn().mockResolvedValue({
      data: { accountDefaultWallet: null },
    });

    const result = await resolveDestination(
      {
        rawInput: '\t esaudeveloper@blink.sv \n',
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [lnAddressHostname],
        accountDefaultWalletQuery: accountDefaultWalletQuery as never,
      },
      { sdk: null, network: mockSparkNetwork.Regtest, accountId: null },
      lnAddressHostname,
      jest.fn() as never,
    );

    expect(result.valid).toBe(true);
    expect(result.valid && result.validDestination.paymentType).toBe(PaymentType.Lnurl);
    // no whitespace may leak into the resolved destination
    const identifier =
      result.valid && 'lnurlParams' in result.validDestination
        ? result.validDestination.lnurlParams.identifier
        : undefined;
    expect(identifier).toBe('esaudeveloper@blink.sv');
  });

  it('resolves a matching-network Spark address to a valid Spark destination', async () => {
    mockParseSparkAddress.mockResolvedValue({
      address: 'sparkrt1qabcdefghijklmn',
      identityPublicKey: 'pubkey123',
      networkMatch: true,
    });

    const result = await resolveDestination(
      {
        rawInput: 'sparkrt1qabcdefghijklmn',
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [],
        accountDefaultWalletQuery: jest.fn() as never,
      },
      { sdk: fakeSdk, network: mockSparkNetwork.Regtest, accountId: null },
      lnAddressHostname,
      jest.fn() as never,
    );

    expect(result.valid).toBe(true);
    expect(result.valid && result.validDestination.paymentType).toBe('spark');
  });

  it('marks a wrong-network Spark address invalid without falling through to the generic parser', async () => {
    mockParseSparkAddress.mockResolvedValue({
      address: 'spark1qabcdefghijklmn',
      identityPublicKey: 'pubkey123',
      networkMatch: false,
    });

    const result = await resolveDestination(
      {
        rawInput: 'spark1qabcdefghijklmn',
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [],
        accountDefaultWalletQuery: jest.fn() as never,
      },
      { sdk: fakeSdk, network: mockSparkNetwork.Regtest, accountId: null },
      lnAddressHostname,
      jest.fn() as never,
    );

    expect(result.valid).toBe(false);
    expect(!result.valid && result.invalidReason).toBe('WrongNetwork');
  });
});

describe('parseDestination (integration: real parser)', () => {
  // parseDestination is also called directly, bypassing resolveDestination
  // (e.g. modal-nfc.tsx), so its own trim is pinned here.
  it('trims surrounding whitespace before parsing', async () => {
    const accountDefaultWalletQuery = jest.fn().mockResolvedValue({
      data: { accountDefaultWallet: { id: 'recipient-wallet-id' } },
    });

    const result = await parseDestination({
      rawInput: '  esaudeveloper@blink.sv  ',
      myWalletIds: ['my-wallet-id'],
      bitcoinNetwork: Network.Mainnet,
      lnurlDomains: ['blink.sv'],
      accountDefaultWalletQuery: accountDefaultWalletQuery as never,
    });

    expect(result.valid).toBe(true);
    expect(
      result.valid &&
        result.validDestination.paymentType === PaymentType.Intraledger &&
        result.validDestination.handle,
    ).toBe('esaudeveloper');
  });
});

/**
 * The own-address check with the real parser and the addresses Receive recorded: a
 * payment URI, its upper case form, an earlier address and another account's address.
 */
describe("resolveDestination (integration: the wallet's own on-chain address)", () => {
  /** Synthetic taproot addresses (x-only keys G, 2G and 3G), not anyone's wallet. */
  const currentAddress = 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0';
  const previousAddress = 'bc1pccz8l9zpa47k6vz9gphftsrumpw80rjt3nhnefat4symjhrsnmjsj88cv0';
  const externalAddress = 'bc1plycg5qvjtrp3qjf5f7zl382j9x6nrjz9sdhenvyxq8c3808qxmusegupjc';

  const resolveAs = (accountId: string, rawInput: string) =>
    resolveDestination(
      {
        rawInput,
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [],
        accountDefaultWalletQuery: jest.fn() as never,
      },
      { sdk: { id: 'sdk' } as never, network: mockSparkNetwork.Mainnet, accountId },
      'blink.sv',
      jest.fn() as never,
    );

  beforeEach(async () => {
    jest.clearAllMocks();
    mockStore.clear();
    mockParseSparkAddress.mockResolvedValue(null);
    mockWrapDestination.mockImplementation((result) => result);
    await saveIssuedOnchainAddress('account-a', {
      address: previousAddress,
      depositMarker: null,
    });
    await saveIssuedOnchainAddress('account-a', {
      address: currentAddress,
      depositMarker: null,
    });
  });

  it.each([
    { name: 'the bare current address', rawInput: currentAddress },
    {
      name: 'a payment URI with an amount',
      rawInput: `bitcoin:${currentAddress}?amount=0.0001`,
    },
    {
      name: 'the payment URI in upper case',
      rawInput: `BITCOIN:${currentAddress.toUpperCase()}`,
    },
    { name: 'an address handed out before', rawInput: previousAddress },
  ])('rejects $name', async ({ rawInput }) => {
    const result = await resolveAs('account-a', rawInput);

    expect(result).toEqual(
      expect.objectContaining({
        valid: false,
        invalidReason: InvalidDestinationReason.OwnOnchainAddress,
      }),
    );
  });

  it("lets another account's address through", async () => {
    const result = await resolveAs('account-b', currentAddress);

    expect(result.valid).toBe(true);
  });

  it('lets an address the wallet never handed out through', async () => {
    const result = await resolveAs('account-a', externalAddress);

    expect(result.valid).toBe(true);
  });
});

/**
 * A name nobody holds and an address server that failed look the same from the LNURL
 * reply, so the backend is what tells them apart, for both kinds of sender.
 */
describe('resolveDestination (integration: a username that does not resolve)', () => {
  const lnAddressHostname = 'blink.sv';

  const custodial = { sdk: null, network: mockSparkNetwork.Regtest, accountId: null };
  const selfCustodial = {
    sdk: { id: 'sdk' } as never,
    network: mockSparkNetwork.Regtest,
    accountId: 'sc-account-1',
  };
  const senders = [
    { sender: 'custodial', session: custodial },
    { sender: 'self-custodial', session: selfCustodial },
  ];

  /** What the app's fetcher throws for an HTTP 200 `{ status: 'ERROR' }` reply, which is
   *  how the address server answers for a name it does not know. */
  const unknownUser = Object.assign(new Error("Couldn't find user 'nobody_here'."), {
    isLnurlServiceFailure: true,
  });
  const serverUnavailable = Object.assign(new Error('Request failed with status code 503'), {
    request: {},
    response: { status: 503 },
  });
  const timeout = Object.assign(new Error('timeout of 10000ms exceeded'), { request: {} });
  const notFound = Object.assign(new Error('Request failed with status code 404'), {
    request: {},
    response: { status: 404 },
  });

  const nameIsFree = async () => ({ data: { usernameAvailable: true } });
  const nameIsTaken = async () => ({ data: { usernameAvailable: false } });
  const backendError = async () => ({
    data: { usernameAvailable: null },
    error: new Error('Unexpected error'),
  });
  const backendDown = async () => {
    throw new Error('Network request failed');
  };

  type QueryOptions = {
    variables: UsernameAvailableQueryVariables;
    context?: DefaultContext;
  };

  const resolveAs = async (
    session: typeof custodial | typeof selfCustodial,
    rawInput: string,
    usernameAvailable: (options: QueryOptions) => Promise<unknown>,
  ) => {
    const usernameAvailableQuery = jest.fn(usernameAvailable);
    const result = await resolveDestination(
      {
        rawInput,
        myWalletIds: ['my-wallet-id'],
        bitcoinNetwork: Network.Mainnet,
        lnurlDomains: [lnAddressHostname, 'pay.blink.sv'],
        accountDefaultWalletQuery: jest.fn().mockResolvedValue({ data: undefined }) as never,
      },
      session,
      lnAddressHostname,
      usernameAvailableQuery as never,
    );
    return { result, usernameAvailableQuery };
  };

  const invalid = (invalidReason: string, handle: string) =>
    expect.objectContaining({
      valid: false,
      invalidReason,
      invalidPaymentDestination: expect.objectContaining({
        paymentType: PaymentType.Intraledger,
        handle,
      }),
    });

  beforeEach(() => {
    jest.clearAllMocks();
    mockParseSparkAddress.mockResolvedValue(null);
    mockWrapDestination.mockImplementation((result) => result);
    mockGetParams.mockResolvedValue({} as never);
  });

  it.each(['+50370000000', '50370000000', '0050370000000'])(
    'asks the backend about the phone number %s for a self-custodial sender',
    async (phone) => {
      mockRequestPayServiceParams.mockRejectedValue(serverUnavailable);

      const { result, usernameAvailableQuery } = await resolveAs(selfCustodial, phone, nameIsTaken);

      expect(usernameAvailableQuery).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({
        valid: false,
        invalidReason: InvalidDestinationReason.DestinationUnverifiable,
      });
    },
  );

  describe.each(senders)('$sender sender', ({ session }) => {
    it.each([
      { name: 'the address server says so', failure: unknownUser },
      { name: 'the address server is unavailable', failure: serverUnavailable },
      { name: 'the address server times out', failure: timeout },
    ])('says a free name does not exist when $name', async ({ failure }) => {
      mockRequestPayServiceParams.mockRejectedValue(failure);

      const { result, usernameAvailableQuery } = await resolveAs(
        session,
        'nobody_here@blink.sv',
        nameIsFree,
      );

      expect(result).toEqual(invalid(InvalidDestinationReason.UsernameDoesNotExist, 'nobody_here'));
      expect(usernameAvailableQuery).toHaveBeenCalledWith({
        variables: { username: 'nobody_here' },
        context: { queryDeduplication: false },
      });
    });

    it.each([
      { name: 'the name is taken', usernameAvailable: nameIsTaken },
      { name: 'the backend answers with an error', usernameAvailable: backendError },
      { name: 'the backend is down', usernameAvailable: backendDown },
    ])('says it could not check the name when $name', async ({ usernameAvailable }) => {
      mockRequestPayServiceParams.mockRejectedValue(serverUnavailable);

      const { result } = await resolveAs(session, 'alice@blink.sv', usernameAvailable);

      expect(result).toEqual(invalid(InvalidDestinationReason.DestinationUnverifiable, 'alice'));
    });

    it('stops waiting for a backend that never answers', async () => {
      mockRequestPayServiceParams.mockRejectedValue(serverUnavailable);
      jest.useFakeTimers();
      try {
        const pending = resolveAs(session, 'alice@blink.sv', () => new Promise(() => {}));
        await jest.advanceTimersByTimeAsync(USERNAME_LOOKUP_TIMEOUT_MS);

        const { result } = await pending;
        expect(result).toEqual(invalid(InvalidDestinationReason.DestinationUnverifiable, 'alice'));
        expect(mockReportError).toHaveBeenCalledWith(
          'Username lookup',
          new Error(`Username lookup timed out after ${USERNAME_LOOKUP_TIMEOUT_MS}ms`),
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('says a name no account can have does not exist, without asking the backend', async () => {
      mockRequestPayServiceParams.mockRejectedValue(unknownUser);

      const { result, usernameAvailableQuery } = await resolveAs(
        session,
        '_nobody@blink.sv',
        backendError,
      );

      expect(result).toEqual(invalid(InvalidDestinationReason.UsernameDoesNotExist, '_nobody'));
      expect(usernameAvailableQuery).not.toHaveBeenCalled();
    });

    it('takes a 404 from the address server as an answer', async () => {
      mockRequestPayServiceParams.mockRejectedValue(notFound);

      const { result, usernameAvailableQuery } = await resolveAs(
        session,
        'nobody_here@blink.sv',
        nameIsTaken,
      );

      expect(result).toEqual(invalid(InvalidDestinationReason.UsernameDoesNotExist, 'nobody_here'));
      expect(usernameAvailableQuery).not.toHaveBeenCalled();
    });

    it('does not ask about an address on another domain', async () => {
      mockRequestPayServiceParams.mockRejectedValue(serverUnavailable);

      const { result, usernameAvailableQuery } = await resolveAs(
        session,
        'alice@example.com',
        nameIsFree,
      );

      expect(result).toEqual(
        expect.objectContaining({ invalidReason: InvalidDestinationReason.LnurlServiceError }),
      );
      expect(usernameAvailableQuery).not.toHaveBeenCalled();
    });
  });

  it('sends a new request when the name is tried again while the first one hangs', async () => {
    mockRequestPayServiceParams.mockRejectedValue(serverUnavailable);
    let requests = 0;
    const firstHangs = new ApolloLink(() => {
      requests += 1;
      return requests === 1
        ? new Observable(() => {})
        : new Observable((observer) => {
            observer.next({ data: { usernameAvailable: true } });
            observer.complete();
          });
    });
    const client = new ApolloClient({ cache: new InMemoryCache(), link: firstHangs });
    const askBackend = (options: QueryOptions) =>
      client.query({ query: UsernameAvailableDocument, fetchPolicy: 'no-cache', ...options });
    jest.useFakeTimers();
    try {
      const first = resolveAs(selfCustodial, 'alice@blink.sv', askBackend);
      await jest.advanceTimersByTimeAsync(USERNAME_LOOKUP_TIMEOUT_MS);
      await first;

      const { result } = await resolveAs(selfCustodial, 'alice@blink.sv', askBackend);

      expect(requests).toBe(2);
      expect(result).toEqual(invalid(InvalidDestinationReason.UsernameDoesNotExist, 'alice'));
    } finally {
      jest.useRealTimers();
    }
  });

  it('counts every retry of the backend request within one time limit', async () => {
    const attemptMs = 4000;
    mockRequestPayServiceParams.mockRejectedValue(serverUnavailable);
    let attempts = 0;
    const slowFailingServer = new ApolloLink(
      () =>
        new Observable((observer) => {
          attempts += 1;
          const timer = setTimeout(
            () => observer.error(new Error('Network request failed')),
            attemptMs,
          );
          return () => clearTimeout(timer);
        }),
    );
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: ApolloLink.from([new RetryLink({ attempts: { max: 5 } }), slowFailingServer]),
    });
    jest.useFakeTimers();
    try {
      const pending = resolveAs(selfCustodial, 'alice@blink.sv', () =>
        client.query({ query: UsernameAvailableDocument, variables: { username: 'alice' } }),
      );
      await jest.advanceTimersByTimeAsync(USERNAME_LOOKUP_TIMEOUT_MS);

      const { result } = await pending;
      expect(result).toEqual(invalid(InvalidDestinationReason.DestinationUnverifiable, 'alice'));
      expect(attempts).toBeGreaterThan(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
