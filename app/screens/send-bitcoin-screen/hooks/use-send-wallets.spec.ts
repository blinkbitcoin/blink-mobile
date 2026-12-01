import { WalletCurrency } from '@app/graphql/generated';
import {
  useSendBalances,
  useSendWallets,
} from '@app/screens/send-bitcoin-screen/hooks/use-send-wallets';
import { renderHook } from '@testing-library/react-native';

const mockActiveWallet = jest.fn();
const mockIsAuthed = jest.fn();
const mockDetailsQuery = jest.fn();
const mockConfirmationQuery = jest.fn();
const mockUnauthedQuery = jest.fn();
const mockPersistentState = jest.fn();
const mockUseDollarBalanceRestricted = jest.fn();
const mockIsRegionPending = jest.fn();

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockActiveWallet(),
}));

jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceRestricted: () => mockUseDollarBalanceRestricted(),
  useDollarBalanceGate: () => ({
    isGated: mockUseDollarBalanceRestricted(),
    isRegionPending: mockIsRegionPending(),
  }),
  useDollarBalanceGated: () => mockUseDollarBalanceRestricted(),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed(),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSendBitcoinDetailsScreenQuery: () => mockDetailsQuery(),
  useSendBitcoinConfirmationScreenQuery: () => mockConfirmationQuery(),
  useHomeUnauthedQuery: () => mockUnauthedQuery(),
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState(),
    updateState: jest.fn(),
  }),
}));

const btcWallet = {
  id: 'btc-w1',
  walletCurrency: WalletCurrency.Btc,
  balance: { amount: 5000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
  transactions: [],
};

const usdWallet = {
  id: 'usd-w1',
  walletCurrency: WalletCurrency.Usd,
  balance: { amount: 100, currency: WalletCurrency.Usd, currencyCode: 'USD' },
  transactions: [],
};

describe('useSendWallets', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUnauthedQuery.mockReturnValue({
      data: { globals: { network: 'mainnet' } },
    });
    mockPersistentState.mockReturnValue({});
    mockUseDollarBalanceRestricted.mockReturnValue(false);
    mockIsRegionPending.mockReturnValue(false);
  });

  it('returns wallets when self-custodial', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      wallets: [btcWallet, usdWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.wallets).toHaveLength(2);
    expect(result.current.defaultWallet?.id).toBe('btc-w1');
    expect(result.current.btcWallet?.id).toBe('btc-w1');
    expect(result.current.network).toBe('mainnet');
    expect(result.current.loading).toBe(false);
  });

  it('returns custodial wallets when authenticated', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      isReady: false,
      wallets: [],
    });
    mockIsAuthed.mockReturnValue(true);
    mockDetailsQuery.mockReturnValue({
      data: {
        me: {
          defaultAccount: {
            defaultWalletId: 'cust-btc',
            wallets: [
              { id: 'cust-btc', walletCurrency: WalletCurrency.Btc, balance: 10000 },
              { id: 'cust-usd', walletCurrency: WalletCurrency.Usd, balance: 500 },
            ],
          },
        },
        globals: { network: 'mainnet' },
      },
      loading: false,
    });

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.defaultWallet?.id).toBe('cust-btc');
    expect(result.current.btcWallet?.id).toBe('cust-btc');
    expect(result.current.usdWallet?.id).toBe('cust-usd');
    expect(result.current.network).toBe('mainnet');
  });

  it('returns loading true when self-custodial wallet not ready', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: false,
      wallets: [],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.loading).toBe(true);
  });

  it('defaults self-custodial wallet to BTC', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      wallets: [btcWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.defaultWallet?.walletCurrency).toBe(WalletCurrency.Btc);
  });

  it('honors the per-account self-custodial default currency from persistent state', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      wallets: [btcWallet, usdWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });
    mockPersistentState.mockReturnValue({
      activeAccountId: 'self-custodial-id',
      selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'USD' },
    });

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.defaultWallet?.id).toBe('usd-w1');
  });

  it('falls back to BTC when preferred USD wallet is missing', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      wallets: [btcWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });
    mockPersistentState.mockReturnValue({
      activeAccountId: 'self-custodial-id',
      selfCustodialDefaultWalletCurrencyByAccountId: { 'self-custodial-id': 'USD' },
    });

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.defaultWallet?.id).toBe('btc-w1');
  });

  it('restricts a self-custodial send to Bitcoin only when the dollar balance is restricted', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      wallets: [btcWallet, usdWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });
    mockUseDollarBalanceRestricted.mockReturnValue(true);

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.wallets).toHaveLength(1);
    expect(result.current.wallets?.[0]?.walletCurrency).toBe(WalletCurrency.Btc);
    expect(result.current.defaultWallet?.id).toBe('btc-w1');
    expect(result.current.usdWallet).toBeUndefined();
  });

  it('restricts a custodial send to Bitcoin only when the dollar balance is restricted', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      isReady: false,
      wallets: [],
    });
    mockIsAuthed.mockReturnValue(true);
    // No globals here so the network resolves via the unauthed fallback.
    mockDetailsQuery.mockReturnValue({
      data: {
        me: {
          defaultAccount: {
            defaultWalletId: 'cust-btc',
            wallets: [
              { id: 'cust-btc', walletCurrency: WalletCurrency.Btc, balance: 10000 },
              { id: 'cust-usd', walletCurrency: WalletCurrency.Usd, balance: 500 },
            ],
          },
        },
      },
      loading: false,
    });
    mockUseDollarBalanceRestricted.mockReturnValue(true);

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.wallets).toHaveLength(1);
    expect(result.current.defaultWallet?.id).toBe('cust-btc');
    expect(result.current.usdWallet).toBeUndefined();
    expect(result.current.network).toBe('mainnet');
  });

  it('holds the self-custodial send list while the region is pending', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      wallets: [btcWallet, usdWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });
    mockUseDollarBalanceRestricted.mockReturnValue(false);
    mockIsRegionPending.mockReturnValue(true);

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.loading).toBe(true);
  });

  it('holds the custodial send list while the region is pending', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      isReady: false,
      wallets: [],
    });
    mockIsAuthed.mockReturnValue(true);
    mockDetailsQuery.mockReturnValue({
      data: {
        me: {
          defaultAccount: {
            defaultWalletId: 'cust-btc',
            wallets: [
              { id: 'cust-btc', walletCurrency: WalletCurrency.Btc, balance: 10000 },
              { id: 'cust-usd', walletCurrency: WalletCurrency.Usd, balance: 500 },
            ],
          },
        },
      },
      loading: false,
    });
    mockUseDollarBalanceRestricted.mockReturnValue(false);
    mockIsRegionPending.mockReturnValue(true);

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.loading).toBe(true);
  });

  it('releases the send list once the region settles unrestricted', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      wallets: [btcWallet, usdWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });
    mockUseDollarBalanceRestricted.mockReturnValue(false);
    mockIsRegionPending.mockReturnValue(false);

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.loading).toBe(false);
    expect(result.current.usdWallet?.id).toBe('usd-w1');
  });

  it('leaves wallets untouched when restricted but no Bitcoin wallet exists', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      isReady: true,
      wallets: [usdWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockDetailsQuery.mockReturnValue({ data: undefined, loading: false });
    mockUseDollarBalanceRestricted.mockReturnValue(true);

    const { result } = await renderHook(() => useSendWallets());

    expect(result.current.wallets).toHaveLength(1);
    expect(result.current.usdWallet?.id).toBe('usd-w1');
  });
});

describe('useSendBalances', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns wallet balances when self-custodial', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: true,
      wallets: [btcWallet, usdWallet],
    });
    mockIsAuthed.mockReturnValue(false);
    mockConfirmationQuery.mockReturnValue({ data: undefined });

    const { result } = await renderHook(() => useSendBalances());

    expect(result.current.btcWallet?.balance).toBe(5000);
    expect(result.current.usdWallet?.balance).toBe(100);
  });

  it('returns custodial balances when authenticated', async () => {
    mockActiveWallet.mockReturnValue({
      isSelfCustodial: false,
      wallets: [],
    });
    mockIsAuthed.mockReturnValue(true);
    mockConfirmationQuery.mockReturnValue({
      data: {
        me: {
          defaultAccount: {
            wallets: [
              { id: 'cust-btc', walletCurrency: WalletCurrency.Btc, balance: 10000 },
              { id: 'cust-usd', walletCurrency: WalletCurrency.Usd, balance: 500 },
            ],
          },
        },
      },
    });

    const { result } = await renderHook(() => useSendBalances());

    expect(result.current.btcWallet?.balance).toBe(10000);
    expect(result.current.usdWallet?.balance).toBe(500);
  });
});
