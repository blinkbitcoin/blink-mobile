import { Network } from '@app/graphql/generated';
import {
  DestinationDirection,
  InvalidDestinationReason,
  MerchantPaymentType,
  type ParseDestinationResult,
} from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import { resolveIntraledgerDestination } from '@app/screens/send-bitcoin-screen/payment-destination/intraledger';
import { resolveLightningDestination } from '@app/screens/send-bitcoin-screen/payment-destination/lightning';
import { resolveLnurlDestination } from '@app/screens/send-bitcoin-screen/payment-destination/lnurl';
import { resolveOnchainDestination } from '@app/screens/send-bitcoin-screen/payment-destination/onchain';
import { parseDestination } from '@app/screens/send-bitcoin-screen/payment-destination/parse-destination';
import { getLnurlFromUnifiedUri } from '@app/screens/send-bitcoin-screen/payment-destination/unified';
import {
  type ParsedPaymentDestination,
  PaymentType,
  parsePaymentDestination,
} from '@blinkbitcoin/blink-client';

jest.mock('@blinkbitcoin/blink-client', () => ({
  ...jest.requireActual('@blinkbitcoin/blink-client'),
  parsePaymentDestination: jest.fn(),
}));
jest.mock('@app/screens/send-bitcoin-screen/payment-destination/intraledger', () => ({
  resolveIntraledgerDestination: jest.fn(),
}));
jest.mock('@app/screens/send-bitcoin-screen/payment-destination/lightning', () => ({
  resolveLightningDestination: jest.fn(),
}));
jest.mock('@app/screens/send-bitcoin-screen/payment-destination/lnurl', () => ({
  resolveLnurlDestination: jest.fn(),
}));
jest.mock('@app/screens/send-bitcoin-screen/payment-destination/onchain', () => ({
  resolveOnchainDestination: jest.fn(),
}));
jest.mock('@app/screens/send-bitcoin-screen/payment-destination/unified', () => ({
  getLnurlFromUnifiedUri: jest.fn(),
}));
jest.mock('@app/self-custodial/payment-details/wrap-destination', () => ({
  wrapDestination: jest.fn(),
}));

const mockParse = parsePaymentDestination as jest.MockedFunction<typeof parsePaymentDestination>;
const mockIntraledger = resolveIntraledgerDestination as jest.MockedFunction<
  typeof resolveIntraledgerDestination
>;
const mockLightning = resolveLightningDestination as jest.MockedFunction<
  typeof resolveLightningDestination
>;
const mockLnurl = resolveLnurlDestination as jest.MockedFunction<typeof resolveLnurlDestination>;
const mockOnchain = resolveOnchainDestination as jest.MockedFunction<
  typeof resolveOnchainDestination
>;
const mockGetLnurl = getLnurlFromUnifiedUri as jest.MockedFunction<typeof getLnurlFromUnifiedUri>;

const accountDefaultWalletQuery = jest.fn();

const baseParams = {
  rawInput: '  some input  ',
  myWalletIds: ['my-wallet'],
  bitcoinNetwork: Network.Mainnet,
  lnurlDomains: ['blink.sv'],
  accountDefaultWalletQuery,
};

const resolved = (tag: string) => ({ valid: true, tag }) as unknown as ParseDestinationResult;

const merchant = (id: string) => ({
  id,
  lnurl: `${id}@codes.example`,
  category: 'merchant-payment' as const,
  title: id,
  description: id,
  companyName: 'Example',
  termsUrl: 'https://example.com/terms',
  displayCurrency: 'USD',
});

const onchainParsed = {
  paymentType: PaymentType.Onchain,
  valid: true,
  address: 'bc1qaddress',
} as const;

describe('parseDestination', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('trims the input and passes every parser option through', async () => {
    mockParse.mockReturnValue({ paymentType: PaymentType.Unknown, valid: false });

    await parseDestination({
      ...baseParams,
      inputSource: 'scan' as never,
      displayCurrency: 'EUR',
      preferLnurlForInternalHandles: true,
    });

    expect(mockParse).toHaveBeenCalledWith({
      destination: 'some input',
      network: Network.Mainnet,
      lnAddressDomains: ['blink.sv'],
      inputSource: 'scan',
      displayCurrency: 'EUR',
      preferLnurlForInternalHandles: true,
    });
  });

  it('reports an unknown destination as invalid', async () => {
    const parsed = { paymentType: PaymentType.Unknown, valid: false } as const;
    mockParse.mockReturnValue(parsed);

    expect(await parseDestination(baseParams)).toEqual({
      valid: false,
      invalidReason: InvalidDestinationReason.UnknownDestination,
      invalidPaymentDestination: parsed,
    });
  });

  it('reports a null input as an unknown destination', async () => {
    const parsed = { paymentType: PaymentType.NullInput } as const;
    mockParse.mockReturnValue(parsed);

    expect(await parseDestination(baseParams)).toEqual(
      expect.objectContaining({
        valid: false,
        invalidReason: InvalidDestinationReason.UnknownDestination,
      }),
    );
  });

  describe('merchant codes', () => {
    it('offers a choice when the code matches several merchants', async () => {
      const merchants = [merchant('a'), merchant('b')];
      mockParse.mockReturnValue({ paymentType: PaymentType.Merchant, merchants });

      expect(await parseDestination(baseParams)).toEqual({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: { paymentType: MerchantPaymentType, merchants },
      });
      expect(mockLnurl).not.toHaveBeenCalled();
    });

    it('resolves a single merchant as a merchant lnurl', async () => {
      const only = merchant('only');
      mockParse.mockReturnValue({ paymentType: PaymentType.Merchant, merchants: [only] });
      mockLnurl.mockResolvedValue(resolved('merchant'));

      expect(await parseDestination(baseParams)).toEqual(resolved('merchant'));
      expect(mockLnurl).toHaveBeenCalledWith({
        parsedLnurlDestination: {
          paymentType: PaymentType.Lnurl,
          valid: true,
          lnurl: only.lnurl,
          isMerchant: true,
          merchant: only,
        },
        lnurlDomains: ['blink.sv'],
        accountDefaultWalletQuery,
        myWalletIds: ['my-wallet'],
      });
    });

    it('resolves a single merchant without ledger domains when the sender cannot pay intraledger', async () => {
      mockParse.mockReturnValue({
        paymentType: PaymentType.Merchant,
        merchants: [merchant('only')],
      });
      mockLnurl.mockResolvedValue(resolved('merchant'));

      await parseDestination({ ...baseParams, canPayIntraledger: false });

      expect(mockLnurl).toHaveBeenCalledWith(expect.objectContaining({ lnurlDomains: [] }));
    });

    it('reports a merchant code with no merchants as unknown', async () => {
      const parsed = { paymentType: PaymentType.Merchant, merchants: [] };
      mockParse.mockReturnValue(parsed);

      expect(await parseDestination(baseParams)).toEqual({
        valid: false,
        invalidReason: InvalidDestinationReason.UnknownDestination,
        invalidPaymentDestination: parsed,
      });
    });
  });

  describe('intraledger handles', () => {
    it('resolves a plain handle without a flag', async () => {
      const parsed = {
        paymentType: PaymentType.Intraledger,
        valid: true,
        handle: 'alice',
      } as const;
      mockParse.mockReturnValue(parsed);
      mockIntraledger.mockResolvedValue(resolved('alice'));

      expect(await parseDestination(baseParams)).toEqual(resolved('alice'));
      expect(mockIntraledger).toHaveBeenCalledWith({
        parsedIntraledgerDestination: parsed,
        accountDefaultWalletQuery,
        myWalletIds: ['my-wallet'],
      });
    });

    it('resolves a flagged handle with its flag', async () => {
      const parsed = {
        paymentType: PaymentType.IntraledgerWithFlag,
        valid: true,
        handle: 'alice',
        flag: 'usd',
      } as const;
      mockParse.mockReturnValue(parsed);
      mockIntraledger.mockResolvedValue(resolved('alice-usd'));

      expect(await parseDestination(baseParams)).toEqual(resolved('alice-usd'));
      expect(mockIntraledger).toHaveBeenCalledWith({
        parsedIntraledgerDestination: parsed,
        accountDefaultWalletQuery,
        myWalletIds: ['my-wallet'],
        flag: 'usd',
      });
    });
  });

  describe('lnurl', () => {
    const parsed = {
      paymentType: PaymentType.Lnurl,
      valid: true,
      lnurl: 'bob@blink.sv',
      isMerchant: false,
    } as const;

    it('resolves with the ledger domains by default', async () => {
      mockParse.mockReturnValue(parsed);
      mockLnurl.mockResolvedValue(resolved('bob'));

      expect(await parseDestination(baseParams)).toEqual(resolved('bob'));
      expect(mockLnurl).toHaveBeenCalledWith({
        parsedLnurlDestination: parsed,
        lnurlDomains: ['blink.sv'],
        accountDefaultWalletQuery,
        myWalletIds: ['my-wallet'],
      });
    });

    it('resolves with no ledger domains when the sender cannot pay intraledger', async () => {
      mockParse.mockReturnValue(parsed);
      mockLnurl.mockResolvedValue(resolved('bob'));

      await parseDestination({ ...baseParams, canPayIntraledger: false });

      expect(mockParse).toHaveBeenCalledWith(
        expect.objectContaining({ lnAddressDomains: ['blink.sv'] }),
      );
      expect(mockLnurl).toHaveBeenCalledWith(expect.objectContaining({ lnurlDomains: [] }));
    });
  });

  it('resolves a lightning invoice', async () => {
    const parsed = {
      paymentType: PaymentType.Lightning,
      valid: true,
      paymentRequest: 'lnbc1',
    } as const;
    mockParse.mockReturnValue(parsed as ParsedPaymentDestination);
    mockLightning.mockReturnValue(resolved('invoice'));

    expect(await parseDestination(baseParams)).toEqual(resolved('invoice'));
    expect(mockLightning).toHaveBeenCalledWith(parsed);
  });

  describe('onchain', () => {
    beforeEach(() => {
      mockParse.mockReturnValue(onchainParsed);
      mockOnchain.mockReturnValue(resolved('onchain'));
    });

    it('resolves a plain address as onchain', async () => {
      mockGetLnurl.mockReturnValue(undefined);

      expect(await parseDestination(baseParams)).toEqual(resolved('onchain'));
      expect(mockGetLnurl).toHaveBeenCalledWith('some input');
      expect(mockLnurl).not.toHaveBeenCalled();
      expect(mockOnchain).toHaveBeenCalledWith(onchainParsed);
    });

    it('prefers the lnurl carried by a unified URI', async () => {
      mockGetLnurl.mockReturnValue('lnurl1abc');
      mockLnurl.mockResolvedValue(resolved('lnurl'));

      expect(await parseDestination(baseParams)).toEqual(resolved('lnurl'));
      expect(mockLnurl).toHaveBeenCalledWith({
        parsedLnurlDestination: {
          paymentType: PaymentType.Lnurl,
          valid: true,
          lnurl: 'lnurl1abc',
          isMerchant: false,
        },
        lnurlDomains: ['blink.sv'],
        accountDefaultWalletQuery,
        myWalletIds: ['my-wallet'],
      });
      expect(mockOnchain).not.toHaveBeenCalled();
    });

    it('falls back to the address when the unified lnurl is invalid', async () => {
      mockGetLnurl.mockReturnValue('lnurl1abc');
      mockLnurl.mockResolvedValue({
        valid: false,
        invalidReason: InvalidDestinationReason.LnurlUnsupported,
        invalidPaymentDestination: onchainParsed,
      });

      expect(await parseDestination(baseParams)).toEqual(resolved('onchain'));
      expect(mockOnchain).toHaveBeenCalledWith(onchainParsed);
    });

    it('falls back to the address when resolving the unified lnurl throws', async () => {
      mockGetLnurl.mockReturnValue('lnurl1abc');
      mockLnurl.mockRejectedValue(new Error('network'));

      expect(await parseDestination(baseParams)).toEqual(resolved('onchain'));
    });

    it('resolves the unified lnurl without ledger domains when the sender cannot pay intraledger', async () => {
      mockGetLnurl.mockReturnValue('lnurl1abc');
      mockLnurl.mockResolvedValue(resolved('lnurl'));

      await parseDestination({ ...baseParams, canPayIntraledger: false });

      expect(mockLnurl).toHaveBeenCalledWith(expect.objectContaining({ lnurlDomains: [] }));
    });
  });
});
