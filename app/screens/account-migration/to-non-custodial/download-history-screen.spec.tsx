import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { MigrationDownloadHistoryScreen } from '@app/screens/account-migration/to-non-custodial/download-history-screen';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { walletOverviewQueryResult } from '../../../../__tests__/screens/account-migration/helpers';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

const mockNavigate = jest.fn();
const mockContinuePastHistory = jest.fn();
const mockExportCsv = jest.fn();
const mockUseWalletOverviewScreenQuery = jest.fn();
const mockUseMigrationNextStep = jest.fn();
const mockReportError = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useWalletOverviewScreenQuery: () => mockUseWalletOverviewScreenQuery(),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  ...jest.requireActual('@app/graphql/is-authed-context'),
  useIsAuthed: () => true,
}));

jest.mock('@app/screens/account-migration/hooks', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks'),
  useMigrationNextStep: () => mockUseMigrationNextStep(),
}));

jest.mock('@app/custodial/hooks/use-export-transactions-csv', () => ({
  useExportTransactionsCsv: () => ({ exportCsv: mockExportCsv, loading: false }),
}));

jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  ...jest.requireActual('@app/utils/toast'),
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

const renderScreen = async () =>
  render(
    <ContextForScreen>
      <MigrationDownloadHistoryScreen />
    </ContextForScreen>,
  );

const pressDownload = async () =>
  fireEvent.press(screen.getByText(LL.AccountMigration.downloadHistoryDownloadCta()));

const pressSecondary = async () =>
  fireEvent.press(screen.getByTestId('migration-download-history-continue'));

const isContinueDisabled = () =>
  screen.getByTestId('migration-download-history-continue').props.accessibilityState?.disabled;

describe('MigrationDownloadHistoryScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    mockUseWalletOverviewScreenQuery.mockReturnValue(
      walletOverviewQueryResult({ btcBalance: 1, usdBalance: 1 }),
    );
    mockUseMigrationNextStep.mockReturnValue({
      continuePastHistory: mockContinuePastHistory,
      loading: false,
    });
    mockExportCsv.mockResolvedValue(true);
  });

  it('renders the clock hero, title, body and both actions', async () => {
    await renderScreen();
    await flushEffects();

    expect(screen.getByTestId('icon-clock')).toBeTruthy();
    expect(screen.getByText(LL.AccountMigration.downloadHistoryTitle())).toBeTruthy();
    expect(screen.getByText(LL.AccountMigration.downloadHistoryBody())).toBeTruthy();
    expect(screen.getByText(LL.AccountMigration.downloadHistoryDownloadCta())).toBeTruthy();
    expect(screen.getByText(LL.common.skip())).toBeTruthy();
  });

  it('labels the secondary action Skip until the CSV is downloaded, then Continue', async () => {
    await renderScreen();
    await flushEffects();

    expect(screen.getByText(LL.common.skip())).toBeTruthy();
    expect(screen.queryByText(LL.common.continue())).toBeNull();

    await pressDownload();

    await waitFor(() => expect(screen.getByText(LL.common.continue())).toBeTruthy());
    expect(screen.queryByText(LL.common.skip())).toBeNull();
  });

  it('downloads the CSV without leaving the screen', async () => {
    await renderScreen();
    await flushEffects();

    await pressDownload();

    await waitFor(() => expect(mockExportCsv).toHaveBeenCalledWith(['btc-1', 'usd-1']));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('reports the error with a visible toast and stays on screen when the export fails', async () => {
    mockExportCsv.mockRejectedValue(new Error('export failed'));
    await renderScreen();
    await flushEffects();

    await pressDownload();

    await waitFor(() => expect(mockReportError).toHaveBeenCalled());
    expect(mockToastShow).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByText(LL.common.skip())).toBeTruthy();
  });

  it('keeps the secondary action on Skip when the user dismisses the share sheet', async () => {
    mockExportCsv.mockResolvedValue(false);
    await renderScreen();
    await flushEffects();

    await pressDownload();

    await waitFor(() => expect(mockExportCsv).toHaveBeenCalled());
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(screen.getByText(LL.common.skip())).toBeTruthy();
    expect(screen.queryByText(LL.common.continue())).toBeNull();
  });

  it('allows downloading multiple times before continuing', async () => {
    await renderScreen();
    await flushEffects();

    await pressDownload();
    await flushEffects();
    await pressDownload();
    await flushEffects();

    expect(mockExportCsv).toHaveBeenCalledTimes(2);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('disables Continue while a download is in progress', async () => {
    let resolveExport: () => void = () => {};
    mockExportCsv.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveExport = resolve;
      }),
    );
    await renderScreen();
    await flushEffects();

    await pressDownload();
    expect(isContinueDisabled()).toBe(true);

    await act(async () => {
      resolveExport();
    });

    expect(isContinueDisabled()).toBe(false);
  });

  it('disables Download but keeps Skip available while the wallet balances load', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
      refetch: jest.fn(),
    });
    await renderScreen();
    await flushEffects();

    expect(
      screen.getByTestId('migration-download-history-cta').props.accessibilityState?.disabled,
    ).toBe(true);
    expect(isContinueDisabled()).toBe(false);
  });

  it('keeps Download disabled but Skip available when the wallet query errors', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: new Error('wallets failed'),
      refetch: jest.fn(),
    });
    await renderScreen();
    await flushEffects();

    expect(
      screen.getByTestId('migration-download-history-cta').props.accessibilityState?.disabled,
    ).toBe(true);
    expect(isContinueDisabled()).toBe(false);
  });

  it('disables both actions while the next step is still being resolved', async () => {
    mockUseMigrationNextStep.mockReturnValue({
      continuePastHistory: mockContinuePastHistory,
      loading: true,
    });
    await renderScreen();
    await flushEffects();

    expect(
      screen.getByTestId('migration-download-history-cta').props.accessibilityState?.disabled,
    ).toBe(true);
    expect(isContinueDisabled()).toBe(true);
  });

  /** Through the same routing as every other step, not the stored checkpoint directly: a
   *  commit point the server has since closed must restart from here, not land back on
   *  the commit screen. Where that routing goes is pinned in the next-step hook's spec. */
  it("continues through the flow's routing when the secondary action is pressed", async () => {
    await renderScreen();
    await flushEffects();

    await pressSecondary();

    expect(mockContinuePastHistory).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
