import theme from '@app/rne-theme/theme';
import { DefaultWalletScreen } from '@app/screens/settings-screen/default-wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import type React from 'react';

const mockGuard = jest.fn();

jest.mock('@app/hooks/use-dollar-balance-restriction-guard', () => ({
  useDollarBalanceRestrictionGuard: () => mockGuard(),
}));

let mockActiveAccount: { type: string } | undefined;
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

let mockIsAuthed = true;
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

const mockQuery = jest.fn();
const mockMutate = jest.fn();
let mockMutationLoading = false;
jest.mock('@app/graphql/generated', () => ({
  WalletCurrency: { Btc: 'BTC', Usd: 'USD' },
  useSetDefaultWalletScreenQuery: (options: unknown) => mockQuery(options),
  useAccountUpdateDefaultWalletIdMutation: () => [mockMutate, { loading: mockMutationLoading }],
}));

let mockPersistentState: Record<string, unknown> = {};
const mockUpdateState = jest.fn();
jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState,
    updateState: mockUpdateState,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        bitcoin: () => 'Bitcoin',
        dollarStablesats: () => 'Dollar Stablesats',
        dollarStablecoin: () => 'Dollar Stablecoin',
      },
      DefaultWalletScreen: {
        infoBtc: () => 'info btc',
        infoUsd: () => 'info usd custodial',
        infoUsdSelfCustodial: () => 'info usd self-custodial',
      },
    },
  }),
}));

jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    Screen: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(View, { testID: 'screen' }, children),
  };
});

const PENDING_TEST_ID = 'default-wallet-region-pending';

const WALLETS = [
  { id: 'btc-wallet', balance: 1000, walletCurrency: 'BTC' },
  { id: 'usd-wallet', balance: 500, walletCurrency: 'USD' },
];

const accountData = (defaultWalletId: string | undefined, wallets = WALLETS) => ({
  me: { id: 'me', defaultAccount: { id: 'acc', defaultWalletId, wallets } },
});

const renderScreen = () =>
  render(
    <ThemeProvider theme={theme}>
      <DefaultWalletScreen />
    </ThemeProvider>,
  );

const isSelected = (screen: ReturnType<typeof renderScreen>, name: string) =>
  within(screen.getByTestId(name)).UNSAFE_queryAllByProps({ name: 'checkmark-circle' }).length > 0;

beforeEach(() => {
  jest.clearAllMocks();
  mockGuard.mockReturnValue({ isGated: false, isRegionPending: false });
  mockActiveAccount = { type: 'custodial' };
  mockIsAuthed = true;
  mockMutationLoading = false;
  mockQuery.mockReturnValue({ data: undefined, loading: false });
  mockMutate.mockResolvedValue({});
  mockPersistentState = {};
});

describe('DefaultWalletScreen region gate', () => {
  /**
   * A wait is not a refusal. Reading the two as one boolean returned null here, which is a
   * blank screen under the header for as long as the region takes to resolve.
   */
  it('renders a loader while the region is still resolving', () => {
    mockGuard.mockReturnValue({ isGated: false, isRegionPending: true });

    const { getByTestId, queryByTestId } = renderScreen();

    expect(getByTestId(PENDING_TEST_ID)).toBeTruthy();
    expect(queryByTestId('Bitcoin')).toBeNull();
  });

  /** A resolved restriction is already resetting to Primary, so a loader would promise a
   *  screen the user is being taken off. */
  it('renders nothing once the region resolves to a restriction', () => {
    mockGuard.mockReturnValue({ isGated: true, isRegionPending: false });

    const { queryByTestId } = renderScreen();

    expect(queryByTestId(PENDING_TEST_ID)).toBeNull();
    expect(queryByTestId('screen')).toBeNull();
  });

  it('renders the picker once the region resolves to allowed', () => {
    const { getByTestId, queryByTestId } = renderScreen();

    expect(getByTestId('screen')).toBeTruthy();
    expect(queryByTestId(PENDING_TEST_ID)).toBeNull();
  });
});

describe('DefaultWalletScreen custodial picker', () => {
  it('queries the account from the cache and skips the query when signed out', () => {
    mockIsAuthed = false;

    renderScreen();

    expect(mockQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-first', skip: true });
  });

  it('runs the query when signed in', () => {
    renderScreen();

    expect(mockQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-first', skip: false });
  });

  it('uses the custodial picker when no account is active', () => {
    mockActiveAccount = undefined;

    const { getByText } = renderScreen();

    expect(getByText('missing walletIds')).toBeTruthy();
  });

  it.each([
    ['there is no data', undefined],
    ['there is no user', { me: null }],
    ['there is no default account', { me: { id: 'me', defaultAccount: null } }],
    ['the account has no wallets', accountData('btc-wallet', [])],
    ['the dollar wallet is missing', accountData('btc-wallet', [WALLETS[0]])],
    ['the bitcoin wallet is missing', accountData('usd-wallet', [WALLETS[1]])],
  ])('reports missing wallet ids when %s', (_label, data) => {
    mockQuery.mockReturnValue({ data, loading: false });

    const { getByText, queryByTestId } = renderScreen();

    expect(getByText('missing walletIds')).toBeTruthy();
    expect(queryByTestId('Bitcoin')).toBeNull();
  });

  it('marks the bitcoin wallet and shows its description when it is the default', () => {
    mockQuery.mockReturnValue({ data: accountData('btc-wallet'), loading: false });

    const screen = renderScreen();

    expect(screen.getByText('Bitcoin')).toBeTruthy();
    expect(screen.getByText('Dollar Stablesats')).toBeTruthy();
    expect(isSelected(screen, 'Bitcoin')).toBe(true);
    expect(isSelected(screen, 'Dollar Stablesats')).toBe(false);
    expect(screen.getByText('info btc')).toBeTruthy();
  });

  it('marks the dollar wallet and shows its description when it is the default', () => {
    mockQuery.mockReturnValue({ data: accountData('usd-wallet'), loading: false });

    const screen = renderScreen();

    expect(isSelected(screen, 'Bitcoin')).toBe(false);
    expect(isSelected(screen, 'Dollar Stablesats')).toBe(true);
    expect(screen.getByText('info usd custodial')).toBeTruthy();
  });

  it('marks neither wallet and falls back to the bitcoin description without a default', () => {
    mockQuery.mockReturnValue({ data: accountData(undefined), loading: false });

    const screen = renderScreen();

    expect(isSelected(screen, 'Bitcoin')).toBe(false);
    expect(isSelected(screen, 'Dollar Stablesats')).toBe(false);
    expect(screen.getByText('info btc')).toBeTruthy();
  });

  it('updates the default wallet and selects it once the mutation resolves', async () => {
    mockQuery.mockReturnValue({ data: accountData('btc-wallet'), loading: false });

    const screen = renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('Dollar Stablesats'));
    });

    expect(mockMutate).toHaveBeenCalledTimes(1);
    expect(mockMutate).toHaveBeenCalledWith({
      variables: { input: { walletId: 'usd-wallet' } },
    });
    expect(isSelected(screen, 'Dollar Stablesats')).toBe(true);
    expect(isSelected(screen, 'Bitcoin')).toBe(false);
    expect(screen.getByText('info usd custodial')).toBeTruthy();
  });

  it('sets bitcoin as the default when tapped', async () => {
    mockQuery.mockReturnValue({ data: accountData('usd-wallet'), loading: false });

    const screen = renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('Bitcoin'));
    });

    expect(mockMutate).toHaveBeenCalledWith({
      variables: { input: { walletId: 'btc-wallet' } },
    });
    expect(isSelected(screen, 'Bitcoin')).toBe(true);
    expect(screen.getByText('info btc')).toBeTruthy();
  });

  it('does nothing when the tapped wallet is already the default', async () => {
    mockQuery.mockReturnValue({ data: accountData('btc-wallet'), loading: false });

    const screen = renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('Bitcoin'));
    });

    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('ignores taps while an update is in flight', async () => {
    mockQuery.mockReturnValue({ data: accountData('btc-wallet'), loading: false });
    mockMutationLoading = true;

    const screen = renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('Dollar Stablesats'));
    });

    expect(mockMutate).not.toHaveBeenCalled();
    expect(isSelected(screen, 'Bitcoin')).toBe(true);
  });
});

describe('DefaultWalletScreen self-custodial picker', () => {
  const SELF_CUSTODIAL_ID = 'self-custodial-1';

  beforeEach(() => {
    mockActiveAccount = { type: 'self-custodial' };
    mockPersistentState = { activeAccountId: SELF_CUSTODIAL_ID };
  });

  it('offers bitcoin and a dollar stablecoin, with bitcoin as the default', () => {
    const screen = renderScreen();

    expect(screen.getByText('Bitcoin')).toBeTruthy();
    expect(screen.getByText('Dollar Stablecoin')).toBeTruthy();
    expect(isSelected(screen, 'Bitcoin')).toBe(true);
    expect(isSelected(screen, 'Dollar Stablecoin')).toBe(false);
    expect(screen.getByText('info btc')).toBeTruthy();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('shows the dollar option as selected when the stored default is USD', () => {
    mockPersistentState = {
      activeAccountId: SELF_CUSTODIAL_ID,
      selfCustodialDefaultWalletCurrencyByAccountId: { [SELF_CUSTODIAL_ID]: 'USD' },
    };

    const screen = renderScreen();

    expect(isSelected(screen, 'Dollar Stablecoin')).toBe(true);
    expect(isSelected(screen, 'Bitcoin')).toBe(false);
    expect(screen.getByText('info usd self-custodial')).toBeTruthy();
  });

  it('only swaps the description when the dollar option is tapped', () => {
    const screen = renderScreen();

    fireEvent.press(screen.getByTestId('Dollar Stablecoin'));

    expect(screen.getByText('info usd self-custodial')).toBeTruthy();
    expect(mockUpdateState).not.toHaveBeenCalled();
    expect(isSelected(screen, 'Bitcoin')).toBe(true);
  });

  it("stores bitcoin as the account's default and restores its description when tapped", () => {
    const screen = renderScreen();

    fireEvent.press(screen.getByTestId('Dollar Stablecoin'));
    fireEvent.press(screen.getByTestId('Bitcoin'));

    expect(screen.getByText('info btc')).toBeTruthy();
    expect(mockUpdateState).toHaveBeenCalledTimes(1);

    const updater = mockUpdateState.mock.calls[0][0];
    expect(updater({ activeAccountId: SELF_CUSTODIAL_ID, other: 1 })).toEqual({
      activeAccountId: SELF_CUSTODIAL_ID,
      other: 1,
      selfCustodialDefaultWalletCurrencyByAccountId: { [SELF_CUSTODIAL_ID]: 'BTC' },
    });
    expect(updater(undefined)).toBeUndefined();
  });
});
