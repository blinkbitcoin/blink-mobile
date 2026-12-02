import { WalletCurrency } from '@app/graphql/generated';
import { SettingsRow } from '@app/screens/settings-screen/row';
import { DefaultWallet } from '@app/screens/settings-screen/settings/account-default-wallet';
import { AccountType } from '@app/types/wallet';
import { render } from '@testing-library/react-native';

const mockIsRestricted = jest.fn();
const mockIsRegionPending = jest.fn();
const mockSettingsQuery = jest.fn();
const mockActiveAccount = jest.fn();
const mockNavigate = jest.fn();
let mockIsAuthed = true;
let mockPersistentState: Record<string, unknown> = {};

jest.mock('@app/screens/settings-screen/row', () => ({
  SettingsRow: jest.fn(() => null),
}));

jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceGate: () => ({
    isGated: mockIsRestricted(),
    isRegionPending: mockIsRegionPending(),
  }),
}));

jest.mock('@app/graphql/generated', () => ({
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
  useSettingsScreenQuery: (options: unknown) => mockSettingsQuery(options),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount() }),
}));

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({ persistentState: mockPersistentState }),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { bitcoin: () => 'Bitcoin', dollar: () => 'Dollar' },
      DefaultWalletScreen: {
        title: () => 'Default wallet',
        titleSelfCustodial: () => 'Default asset',
      },
    },
  }),
}));

const rowMock = SettingsRow as unknown as jest.Mock;

const readRowLoading = (): boolean => rowMock.mock.calls[0][0].loading;
const readRowProps = () => rowMock.mock.calls[0][0];

describe('DefaultWallet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthed = true;
    mockPersistentState = {};
    mockIsRestricted.mockReturnValue(false);
    mockIsRegionPending.mockReturnValue(false);
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });
    mockSettingsQuery.mockReturnValue({
      data: {
        me: {
          defaultAccount: {
            defaultWalletId: 'btc-id',
            wallets: [{ id: 'btc-id', walletCurrency: WalletCurrency.Btc }],
          },
        },
      },
      loading: false,
    });
  });

  it('holds the row on its loader while the region is pending', async () => {
    mockIsRegionPending.mockReturnValue(true);

    await render(<DefaultWallet />);

    expect(readRowLoading()).toBe(true);
  });

  it('renders the settled row once the region resolves unrestricted', async () => {
    await render(<DefaultWallet />);

    expect(readRowLoading()).toBe(false);
  });

  it('renders nothing once the region resolves restricted', async () => {
    mockIsRestricted.mockReturnValue(true);

    await render(<DefaultWallet />);

    expect(rowMock).not.toHaveBeenCalled();
  });

  it('holds a self-custodial row on the pending region too', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.SelfCustodial });
    mockIsRegionPending.mockReturnValue(true);

    await render(<DefaultWallet />);

    expect(readRowLoading()).toBe(true);
  });

  it('titles the custodial row with Bitcoin when the default wallet is the BTC wallet', async () => {
    await render(<DefaultWallet />);

    expect(readRowProps()).toEqual(
      expect.objectContaining({
        title: 'Default wallet: Bitcoin',
        leftBlinkIcon: 'wallet',
        loading: false,
      }),
    );
    expect(mockSettingsQuery).toHaveBeenCalledWith({ skip: false });
  });

  it('titles the custodial row with Dollar when the default wallet is not the BTC wallet', async () => {
    mockSettingsQuery.mockReturnValue({
      data: {
        me: {
          defaultAccount: {
            defaultWalletId: 'usd-id',
            wallets: [
              { id: 'btc-id', walletCurrency: WalletCurrency.Btc },
              { id: 'usd-id', walletCurrency: WalletCurrency.Usd },
            ],
          },
        },
      },
      loading: false,
    });

    await render(<DefaultWallet />);

    expect(readRowProps().title).toBe('Default wallet: Dollar');
  });

  it('titles the custodial row with Bitcoin while the query has no data yet', async () => {
    // Both ids are undefined, so they compare equal and the label reads Bitcoin.
    mockSettingsQuery.mockReturnValue({ data: undefined, loading: true });

    await render(<DefaultWallet />);

    expect(readRowProps().title).toBe('Default wallet: Bitcoin');
    expect(readRowLoading()).toBe(true);
  });

  it('skips the settings query when the user is not authed', async () => {
    mockIsAuthed = false;

    await render(<DefaultWallet />);

    expect(mockSettingsQuery).toHaveBeenCalledWith({ skip: true });
  });

  it('skips the settings query and ignores its loading for a self-custodial account', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.SelfCustodial });
    mockSettingsQuery.mockReturnValue({ data: undefined, loading: true });

    await render(<DefaultWallet />);

    expect(mockSettingsQuery).toHaveBeenCalledWith({ skip: true });
    expect(readRowLoading()).toBe(false);
    expect(readRowProps().title).toBe('Default asset: Bitcoin');
  });

  it('titles a self-custodial row with the currency stored for the active account', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.SelfCustodial });
    mockPersistentState = {
      activeAccountId: 'sc-1',
      selfCustodialDefaultWalletCurrencyByAccountId: { 'sc-1': 'USD' },
    };

    await render(<DefaultWallet />);

    expect(readRowProps().title).toBe('Default asset: Dollar');
  });

  it('navigates to the default wallet screen when the row is pressed', async () => {
    await render(<DefaultWallet />);

    readRowProps().action();

    expect(mockNavigate).toHaveBeenCalledWith('defaultWallet');
  });
});
