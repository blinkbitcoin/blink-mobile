import type { TranslationFunctions } from '@app/i18n/i18n-types';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';

import theme from '@app/rne-theme/theme';
import { RecoveryBackupSetting } from '@app/screens/settings-screen/settings/recovery-backup';
import { RecoveryBundleStatus } from '@app/self-custodial/hooks/use-recovery-bundle-status';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';

let LL: TranslationFunctions;

const mockNavigate = jest.fn();
const mockAccount = jest.fn();
const mockStatus = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

// Real strings rather than stubs, so the assertions below check the copy the
// user actually sees.
jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: jest
      .requireActual<typeof import('@app/i18n/i18n-util')>('@app/i18n/i18n-util')
      .i18nObject('en'),
  }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockAccount() }),
}));

jest.mock('@app/self-custodial/hooks/use-recovery-bundle-status', () => ({
  ...jest.requireActual('@app/self-custodial/hooks/use-recovery-bundle-status'),
  useRecoveryBundleStatus: () => mockStatus(),
}));

const renderRow = () =>
  render(
    <ThemeProvider theme={theme}>
      <RecoveryBackupSetting />
    </ThemeProvider>,
  );

const withStatus = (status: RecoveryBundleStatus, hasNothingToRecover = false) =>
  mockStatus.mockReturnValue({
    status,
    savedAt: null,
    leafCount: null,
    isOnlyOnThisDevice: false,
    hasNothingToRecover,
    reload: jest.fn(),
  });

describe('RecoveryBackupSetting', () => {
  beforeAll(() => {
    loadLocale('en');
    LL = i18nObject('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockAccount.mockReturnValue({ id: 'a1', type: AccountType.SelfCustodial });
    withStatus(RecoveryBundleStatus.Fresh);
  });

  it('is hidden on a custodial account', async () => {
    // Custodial accounts have no bundle at all; the row would be meaningless.
    mockAccount.mockReturnValue({ id: 'c1', type: AccountType.Custodial });
    const { queryByText } = await renderRow();

    expect(queryByText(LL.RecoveryBundleScreen.settingsTitle())).toBeNull();
  });

  it('opens the recovery backup screen', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText(LL.RecoveryBundleScreen.settingsTitle()));
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialRecoveryBackup');
  });

  describe('status chip', () => {
    it('reads Backed up when the bundle matches the wallet', async () => {
      withStatus(RecoveryBundleStatus.Fresh);
      const { getByText } = await renderRow();

      expect(getByText(LL.RecoveryBundleScreen.chipFresh())).toBeTruthy();
    });

    /** A wallet with nothing to recover reports Stale forever: the exporter
     *  refuses to rebuild with no leaves, so the recorded balance never catches
     *  up with the zero. Warning about a backup of nothing is a false alarm. */
    it('hides the out-of-date warning when there is nothing to recover', async () => {
      withStatus(RecoveryBundleStatus.Stale, true);
      const { queryByText, queryByTestId } = await renderRow();

      expect(queryByTestId('recovery-backup-chip')).toBeNull();
      expect(queryByText(LL.RecoveryBundleScreen.chipStale())).toBeNull();
    });

    /** Only the warning is suppressed. "Not set up" is the honest state of a
     *  wallet that has no bundle yet, whether or not it holds funds, so it is
     *  not a false alarm and must keep showing. */
    it('still reads Not set up on a wallet with nothing to recover', async () => {
      withStatus(RecoveryBundleStatus.Missing, true);
      const { getByText } = await renderRow();

      expect(getByText(LL.RecoveryBundleScreen.chipMissing())).toBeTruthy();
    });

    it('reads Out of date once the wallet has moved on', async () => {
      withStatus(RecoveryBundleStatus.Stale);
      const { getByText } = await renderRow();

      expect(getByText(LL.RecoveryBundleScreen.chipStale())).toBeTruthy();
    });

    it('reads Not set up when no bundle exists', async () => {
      withStatus(RecoveryBundleStatus.Missing);
      const { getByText } = await renderRow();

      expect(getByText(LL.RecoveryBundleScreen.chipMissing())).toBeTruthy();
    });

    it('shows no chip until the first read lands', async () => {
      // Guessing here would flash the wrong state on every visit to Settings.
      withStatus(RecoveryBundleStatus.Unknown);
      const { queryByTestId, getByText } = await renderRow();

      expect(queryByTestId('recovery-backup-chip')).toBeNull();
      expect(getByText(LL.RecoveryBundleScreen.settingsTitle())).toBeTruthy();
    });
  });
});
