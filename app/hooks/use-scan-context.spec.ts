import { Network } from '@app/graphql/generated';
import { useScanContext } from '@app/hooks/use-scan-context';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import { renderHook } from '@testing-library/react-native';

jest.mock('@breeztech/breez-sdk-spark-react-native', () => ({
  Network: { Mainnet: 0, Regtest: 1 },
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockSparkNetwork.Regtest,
}));

const mockUseIsAuthed = jest.fn();
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

const mockActiveWallet = jest.fn();
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockActiveWallet(),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { lnAddressHostname: 'blink.sv' } },
  }),
}));

const mockScanningQuery = jest.fn();
const mockHomeUnauthedQuery = jest.fn();
jest.mock('@app/graphql/generated', () => {
  const actual = jest.requireActual('@app/graphql/generated');
  return {
    ...actual,
    useScanningQrCodeScreenQuery: (opts: unknown) => mockScanningQuery(opts),
    useHomeUnauthedQuery: (opts: unknown) => mockHomeUnauthedQuery(opts),
  };
});

jest.mock('@app/self-custodial/config', () => ({
  ...jest.requireActual('@app/self-custodial/config'),
  networkLabelFor: (network: number) =>
    network === mockSparkNetwork.Mainnet ? 'mainnet' : 'regtest',
}));

describe('useScanContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsAuthed.mockReturnValue(true);
    mockScanningQuery.mockReturnValue({ data: undefined });
    mockHomeUnauthedQuery.mockReturnValue({ data: undefined });
    mockActiveWallet.mockReturnValue({ isSelfCustodial: false, wallets: [] });
  });

  describe('custodial', () => {
    it('maps wallet ids and network from the authed query', async () => {
      mockActiveWallet.mockReturnValue({ isSelfCustodial: false, wallets: [] });
      mockScanningQuery.mockReturnValue({
        data: {
          __typename: 'Query',
          globals: { __typename: 'Globals', network: Network.Mainnet },
          me: {
            __typename: 'User',
            id: 'me',
            defaultAccount: {
              __typename: 'ConsumerAccount',
              id: 'acc',
              wallets: [
                { __typename: 'BTCWallet', id: 'btc-1' },
                { __typename: 'UsdWallet', id: 'usd-1' },
              ],
            },
            contacts: [],
          },
        },
      });

      const { result } = await renderHook(() => useScanContext());

      expect(result.current.myWalletIds).toEqual(['btc-1', 'usd-1']);
      expect(result.current.bitcoinNetwork).toBe(Network.Mainnet);
    });

    it('falls back to the unauthed query network when the authed query is unavailable', async () => {
      mockUseIsAuthed.mockReturnValue(false);
      mockHomeUnauthedQuery.mockReturnValue({
        data: { globals: { network: Network.Regtest } },
      });

      const { result } = await renderHook(() => useScanContext());

      expect(result.current.myWalletIds).toEqual([]);
      expect(result.current.bitcoinNetwork).toBe(Network.Regtest);
    });

    it('skips the authed query when the user is not authed', async () => {
      mockUseIsAuthed.mockReturnValue(false);
      await renderHook(() => useScanContext());

      expect(mockScanningQuery).toHaveBeenCalledWith({ skip: true });
    });

    it('exposes lnurlDomains with [lnAddressHostname, ...LNURL_DOMAINS]', async () => {
      const { result } = await renderHook(() => useScanContext());

      expect(result.current.lnurlDomains).toEqual([
        'blink.sv',
        'blink.sv',
        'pay.blink.sv',
        'pay.bbw.sv',
      ]);
    });
  });

  describe('self-custodial', () => {
    it('maps wallet ids from useActiveWallet and uses the spark network label', async () => {
      mockActiveWallet.mockReturnValue({
        isSelfCustodial: true,
        wallets: [
          {
            id: 'self-custodial-btc',
            walletCurrency: 'BTC',
            balance: {},
            transactions: [],
          },
          {
            id: 'self-custodial-usd',
            walletCurrency: 'USD',
            balance: {},
            transactions: [],
          },
        ],
      });

      const { result } = await renderHook(() => useScanContext());

      expect(result.current.myWalletIds).toEqual(['self-custodial-btc', 'self-custodial-usd']);
      expect(result.current.bitcoinNetwork).toBe('regtest');
    });

    it("exposes the network's own domains, address domain first", async () => {
      mockActiveWallet.mockReturnValue({
        isSelfCustodial: true,
        wallets: [{ id: 'self-custodial', walletCurrency: 'BTC', balance: {}, transactions: [] }],
      });

      const { result } = await renderHook(() => useScanContext());

      expect(result.current.lnurlDomains).toEqual(['staging.blink.sv', 'pay.staging.blink.sv']);
    });

    it('ignores the custodial GraphQL query when self-custodial is active', async () => {
      mockActiveWallet.mockReturnValue({
        isSelfCustodial: true,
        wallets: [
          {
            id: 'self-custodial-only',
            walletCurrency: 'BTC',
            balance: {},
            transactions: [],
          },
        ],
      });
      mockScanningQuery.mockReturnValue({
        data: {
          me: {
            defaultAccount: {
              wallets: [{ id: 'custodial-leaked', __typename: 'BTCWallet' }],
            },
          },
        },
      });

      const { result } = await renderHook(() => useScanContext());

      expect(result.current.myWalletIds).toEqual(['self-custodial-only']);
    });
  });
});
