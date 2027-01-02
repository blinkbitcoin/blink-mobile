import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { useMigrationBalancesPreview } from '@app/screens/account-migration/hooks/use-migration-balances-preview';
import type { AccountMigrationPreview } from '@app/types/migration';
import { renderHook } from '@testing-library/react-native';

loadLocale('en');
const mockLL = i18nObject('en');

const mockUseMigrationPreview = jest.fn();
const mockUseCustodialWalletBalances = jest.fn();

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: mockLL }),
}));

jest.mock('@app/screens/account-migration/hooks/use-migration-preview', () => ({
  useMigrationPreview: () => mockUseMigrationPreview(),
}));

jest.mock('@app/screens/account-migration/hooks/use-custodial-wallet-balances', () => ({
  useCustodialWalletBalances: (options: unknown) => mockUseCustodialWalletBalances(options),
}));

jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({
    accountMode: null,
    isAnonMode: false,
    getModeFor: () => null,
    setAccountMode: jest.fn(),
    setActiveAccountMode: jest.fn(),
  }),
}));

jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceRestriction: () => ({ isRestricted: false, isRegionPending: false }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
      `${moneyAmount.amount} sats`,
    moneyAmountToDisplayCurrencyString: () => '$1.00',
  }),
}));

const previewOf = (receiveSats: number): AccountMigrationPreview => ({
  balanceSats: receiveSats + 10,
  feeSats: 10,
  feeCoveredByBlink: false,
  receiveSats,
});

const previewSource = (preview: AccountMigrationPreview | null) => ({
  preview,
  loading: false,
  isSkipped: false,
  hasConnectionIssue: false,
  refetch: jest.fn(),
});

const balancesSource = (isReady: boolean) => ({
  usdBalanceCents: 0,
  isReady,
  loading: !isReady,
  isSkipped: false,
  hasConnectionIssue: false,
  refetch: jest.fn(),
});

describe('useMigrationBalancesPreview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMigrationPreview.mockReturnValue(previewSource(previewOf(990)));
    mockUseCustodialWalletBalances.mockReturnValue(balancesSource(true));
  });

  it("reports the server's raw receive figure once both sources are ready", async () => {
    const { result } = await renderHook(() =>
      useMigrationBalancesPreview({
        provisionedAccountId: 'sc-account-1',
        isProvisionedAccountLoading: false,
      }),
    );

    expect(result.current.isReady).toBe(true);
    expect(result.current.expectedReceiveSats).toBe(990);
  });

  /** The receive gate reads a zero as "nothing will ever arrive" and opens without waiting,
   *  so the placeholder preview's own zero must never reach a caller as a figure. */
  it('reports no expectation while the server has not answered with a preview', async () => {
    mockUseMigrationPreview.mockReturnValue(previewSource(null));

    const { result } = await renderHook(() =>
      useMigrationBalancesPreview({
        provisionedAccountId: 'sc-account-1',
        isProvisionedAccountLoading: false,
      }),
    );

    expect(result.current.isReady).toBe(false);
    expect(result.current.expectedReceiveSats).toBeNull();
  });

  it('reports no expectation while the custodial balances are still loading', async () => {
    mockUseCustodialWalletBalances.mockReturnValue(balancesSource(false));

    const { result } = await renderHook(() =>
      useMigrationBalancesPreview({
        provisionedAccountId: 'sc-account-1',
        isProvisionedAccountLoading: false,
      }),
    );

    expect(result.current.isReady).toBe(false);
    expect(result.current.expectedReceiveSats).toBeNull();
  });

  /** A zero the server actually answered is a real zero-receive migration, not the unknown
   *  the placeholder stands for, and the two must stay distinguishable. */
  it('reports a server-answered zero as a figure, not as unknown', async () => {
    mockUseMigrationPreview.mockReturnValue(previewSource(previewOf(0)));

    const { result } = await renderHook(() =>
      useMigrationBalancesPreview({
        provisionedAccountId: 'sc-account-1',
        isProvisionedAccountLoading: false,
      }),
    );

    expect(result.current.isReady).toBe(true);
    expect(result.current.expectedReceiveSats).toBe(0);
  });

  describe('refreshing the figures', () => {
    const renderWithRefetches = (refetchPreview: jest.Mock, refetchBalances: jest.Mock) => {
      mockUseMigrationPreview.mockReturnValue({
        ...previewSource(previewOf(990)),
        refetch: refetchPreview,
      });
      mockUseCustodialWalletBalances.mockReturnValue({
        ...balancesSource(true),
        refetch: refetchBalances,
      });
      return renderHook(() =>
        useMigrationBalancesPreview({
          provisionedAccountId: 'sc-account-1',
          isProvisionedAccountLoading: false,
        }),
      );
    };

    it('answers true once both sources have answered', async () => {
      const refetchPreview = jest.fn().mockResolvedValue(undefined);
      const refetchBalances = jest.fn().mockResolvedValue(undefined);
      const { result } = await renderWithRefetches(refetchPreview, refetchBalances);

      await expect(result.current.refresh()).resolves.toBe(true);
      expect(refetchPreview).toHaveBeenCalledTimes(1);
      expect(refetchBalances).toHaveBeenCalledTimes(1);
    });

    it('answers false when either source fails', async () => {
      const { result } = await renderWithRefetches(
        jest.fn().mockRejectedValue(new Error('network')),
        jest.fn().mockResolvedValue(undefined),
      );

      await expect(result.current.refresh()).resolves.toBe(false);
    });

    it('refreshes both sources on a retry and swallows a failure', async () => {
      const refetchPreview = jest.fn().mockRejectedValue(new Error('network'));
      const refetchBalances = jest.fn().mockResolvedValue(undefined);
      const { result } = await renderWithRefetches(refetchPreview, refetchBalances);

      result.current.retry();
      await Promise.resolve();

      expect(refetchPreview).toHaveBeenCalledTimes(1);
      expect(refetchBalances).toHaveBeenCalledTimes(1);
    });
  });
});
