import type { TranslationFunctions } from '@app/i18n/i18n-types';
import { i18nObject } from '@app/i18n/i18n-util';

import { loadLocale } from '@app/i18n/i18n-util.sync';
import { RecoveryBackupNudgeBanner } from '@app/self-custodial/components/recovery-backup-nudge-banner';
import { RecoveryBackupNudgeVariant } from '@app/self-custodial/hooks/use-recovery-backup-nudge';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ContextForScreen } from '../../../../__tests__/screens/helper';

let LL: TranslationFunctions;

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const mockDismiss = jest.fn();

const renderBanner = (variant: RecoveryBackupNudgeVariant) =>
  render(
    <ContextForScreen>
      <RecoveryBackupNudgeBanner variant={variant} onDismiss={mockDismiss} />
    </ContextForScreen>,
  );

describe('RecoveryBackupNudgeBanner', () => {
  beforeAll(() => {
    loadLocale('en');
    LL = i18nObject('en');
  });

  beforeEach(() => jest.clearAllMocks());

  const t = () => LL.RecoveryBundleScreen;

  it('names the problem when there is no backup at all', async () => {
    await renderBanner(RecoveryBackupNudgeVariant.Missing);

    expect(screen.getByText(t().nudgeMissingTitle())).toBeTruthy();
    expect(screen.getByText(t().nudgeMissingBody())).toBeTruthy();
  });

  it('names the problem when the backup is out of date', async () => {
    await renderBanner(RecoveryBackupNudgeVariant.Stale);

    expect(screen.getByText(t().nudgeStaleTitle())).toBeTruthy();
    expect(screen.getByText(t().nudgeStaleBody())).toBeTruthy();
  });

  it('names the problem when the backup never left the device', async () => {
    await renderBanner(RecoveryBackupNudgeVariant.OnlyOnThisDevice);

    expect(screen.getByText(t().nudgeOnlyOnThisDeviceTitle())).toBeTruthy();
    expect(screen.getByText(t().nudgeOnlyOnThisDeviceBody())).toBeTruthy();
  });

  it('never offers cloud as the way out', async () => {
    // Manual and cloud are one-or-the-other. A cloud offer here would rebuild
    // that hybrid in the surface most likely to be seen.
    await renderBanner(RecoveryBackupNudgeVariant.OnlyOnThisDevice);

    expect(screen.queryByText(/cloud/i)).toBeNull();
    expect(screen.queryByText(/drive/i)).toBeNull();
    expect(screen.queryByText(/icloud/i)).toBeNull();
  });

  it('opens the recovery backup screen', async () => {
    await renderBanner(RecoveryBackupNudgeVariant.Stale);

    await fireEvent.press(screen.getByText(t().nudgeCta()));
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialRecoveryBackup');
  });

  it('can be dismissed when it is a reminder', async () => {
    await renderBanner(RecoveryBackupNudgeVariant.Stale);

    // NotificationCardUI renders dismissal as a BlinkIconButton; BlinkIcon
    // tags itself `icon-<name>`.
    await fireEvent.press(screen.getByTestId('icon-close'));
    expect(mockDismiss).toHaveBeenCalled();
  });

  it('cannot be dismissed when funds have no backup at all', async () => {
    // Funds with no recovery path is a condition, not a reminder.
    await renderBanner(RecoveryBackupNudgeVariant.Missing);

    expect(screen.queryByTestId('icon-close')).toBeNull();
  });
});
