import type { TranslationFunctions } from '@app/i18n/i18n-types';
import { i18nObject } from '@app/i18n/i18n-util';

import { loadLocale } from '@app/i18n/i18n-util.sync';
// Direct import: the onboarding barrel pulls in the biometrics screen, whose
// native fingerprint dep is not transformed for jest.
import { BundleExportScreen } from '@app/screens/self-custodial/onboarding/manual-backup/bundle-export-screen';
import type { RecoveryBundleActions } from '@app/screens/self-custodial/recovery-backup/use-recovery-bundle-actions';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import { ContextForScreen } from '../../../../../__tests__/screens/helper';

let LL: TranslationFunctions;

const mockActions: RecoveryBundleActions = {
  bundleState: undefined,
  settings: { autoRefresh: true, cloudSync: false },
  settingsLoaded: true,
  refreshing: false,
  uploading: false,
  sharing: false,
  copying: false,
  reloadState: jest.fn().mockResolvedValue(undefined),
  handleRefresh: jest.fn(),
  handleShare: jest.fn().mockResolvedValue(undefined),
  handleCopy: jest.fn().mockResolvedValue(undefined),
  handleCloudUpload: jest.fn(),
  handleSetAutoRefresh: jest.fn().mockResolvedValue(undefined),
  handleSetCloudSync: jest.fn().mockResolvedValue(undefined),
};

// The actions hook has its own spec; mocking it keeps this one about the
// screen's two states and the export gate, without pulling in the keystore.
jest.mock('@app/screens/self-custodial/recovery-backup/use-recovery-bundle-actions', () => ({
  useRecoveryBundleActions: () => mockActions,
}));

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockNavigation = { navigate: mockNavigate, replace: mockReplace };
const mockParams = jest.fn<{ successMessage?: string; reBackup?: boolean } | undefined, []>();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: mockParams() }),
  useNavigation: () => mockNavigation,
}));

const renderScreen = () =>
  render(
    <ContextForScreen>
      <BundleExportScreen />
    </ContextForScreen>,
  );

/** The warning's confirm for a copy carries the same "Copy" label as the
 *  screen's own button, so it is told apart by not being that button. */
const pressCopyConfirm = async () => {
  const copyLabel = LL.BackupScreen.BundleExport.copy();
  const screenButtonLabel = within(screen.getByTestId('bundle-copy-button')).getByText(copyLabel);
  const confirm = screen.getAllByText(copyLabel).find((el) => el !== screenButtonLabel);
  if (!confirm) throw new Error('copy confirmation not rendered');
  await fireEvent.press(confirm);
};

const successRoute = { reBackup: false, message: 'done' };

describe('BundleExportScreen', () => {
  beforeAll(() => {
    loadLocale('en');
    LL = i18nObject('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.mockReturnValue({ successMessage: 'done', reBackup: false });
    mockActions.bundleState = undefined;
    mockActions.sharing = false;
    mockActions.copying = false;
    // Restored per test: jest.clearAllMocks() clears calls, not implementations,
    // and cases below replace these members outright - without this the
    // replacement leaks into every test that runs after them.
    mockActions.reloadState = jest.fn().mockResolvedValue(undefined);
    // true = the share sheet completed; cases below override it to cover a
    // dismissal, which must not advance the flow.
    mockActions.handleShare = jest.fn().mockResolvedValue(true);
    mockActions.handleCopy = jest.fn().mockResolvedValue(undefined);
  });

  describe('when a recovery backup exists', () => {
    beforeEach(() => {
      mockActions.bundleState = { updatedAt: 1, outputCount: 3 } as never;
    });

    it('offers exactly two export actions and no cloud shortcut', async () => {
      await renderScreen();

      expect(screen.getByTestId('bundle-download-button')).toBeTruthy();
      expect(screen.getByTestId('bundle-copy-button')).toBeTruthy();
      // R7: one cloud button inside the manual flow is what produces
      // "I did the backup, it's in Google Drive" with only the bundle saved.
      expect(screen.queryByText(/google drive/i)).toBeNull();
      expect(screen.queryByText(/icloud/i)).toBeNull();
      expect(screen.queryByText(/cloud/i)).toBeNull();
    });

    it('lets the user skip the export', async () => {
      await renderScreen();

      // Skipping does not leave them unprotected: the encrypted on-device copy
      // is written automatically, and the home nudge brings them back.
      await fireEvent.press(screen.getByTestId('bundle-skip-button'));
      // The backup was recorded before this screen, so skipping only moves on.
      expect(mockReplace).toHaveBeenCalledWith('selfCustodialBackupSuccess', successRoute);
    });

    it('warns before the first download and exports only on confirmation', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-download-button'));

      expect(screen.getByText(LL.BackupScreen.BundleExport.sensitiveTitle())).toBeTruthy();
      // Assert the body too: React Native drops a bare string inside a View,
      // so passing one to CustomModal renders a warning with no warning in it.
      expect(screen.getByText(LL.BackupScreen.BundleExport.sensitiveBody())).toBeTruthy();
      expect(mockActions.handleShare).not.toHaveBeenCalled();

      // The modal's confirm is labelled differently from the screen's button,
      // so it can be targeted directly.
      await fireEvent.press(screen.getByText(LL.BackupScreen.BundleExport.sensitiveConfirm()));
      await waitFor(() => expect(mockActions.handleShare).toHaveBeenCalledTimes(1));
    });

    it('does not re-warn on a second download', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-download-button'));
      await fireEvent.press(screen.getByText(LL.BackupScreen.BundleExport.sensitiveConfirm()));
      await waitFor(() => expect(mockActions.handleShare).toHaveBeenCalledTimes(1));

      // The warning has been read; a second press exports directly, with no
      // modal confirmation in between.
      await fireEvent.press(screen.getByTestId('bundle-download-button'));
      await waitFor(() => expect(mockActions.handleShare).toHaveBeenCalledTimes(2));
    });

    it('confirms the download on its own screen rather than finishing here', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-download-button'));
      await fireEvent.press(screen.getByText(LL.BackupScreen.BundleExport.sensitiveConfirm()));
      await waitFor(() => expect(mockActions.handleShare).toHaveBeenCalled());

      expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBundleSaved', {
        successMessage: 'done',
        reBackup: false,
      });
      expect(mockReplace).not.toHaveBeenCalled();
    });

    /** Dismissing the OS share sheet is one tap. Advancing anyway would tell the
     *  user their emergency bundle is saved when no file ever left the device -
     *  and the bundle is the artifact a unilateral exit depends on. */
    it('stays put when the share sheet is dismissed', async () => {
      mockActions.handleShare = jest.fn().mockResolvedValue(false);
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-download-button'));
      await fireEvent.press(screen.getByText(LL.BackupScreen.BundleExport.sensitiveConfirm()));
      await waitFor(() => expect(mockActions.handleShare).toHaveBeenCalled());

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    /** The repeat-download path skips the warning modal, so it needs the same
     *  gate: it is the easier of the two to leave unguarded. */
    it('stays put when a repeat share is dismissed', async () => {
      // One mock across both presses: the screen captures the reference it was
      // rendered with, so swapping the member mid-test would leave it calling
      // the original.
      mockActions.handleShare = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-download-button'));
      await fireEvent.press(screen.getByText(LL.BackupScreen.BundleExport.sensitiveConfirm()));
      await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
      mockNavigate.mockClear();

      // Second press skips the warning modal and shares straight away.
      await fireEvent.press(screen.getByTestId('bundle-download-button'));
      await waitFor(() => expect(mockActions.handleShare).toHaveBeenCalledTimes(2));

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('warns before a copy and copies only on confirmation', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-copy-button'));

      // The clipboard can sync off the device, so a copy is as sensitive as a
      // download and sits behind the same warning.
      expect(screen.getByText(LL.BackupScreen.BundleExport.sensitiveTitle())).toBeTruthy();
      expect(mockActions.handleCopy).not.toHaveBeenCalled();

      await pressCopyConfirm();
      await waitFor(() => expect(mockActions.handleCopy).toHaveBeenCalledTimes(1));
      // Copy is a one-shot export (R10), not a step in the flow.
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(mockActions.handleShare).not.toHaveBeenCalled();
    });

    it('can back out of the copy warning without touching the clipboard', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-copy-button'));
      await fireEvent.press(screen.getByTestId('modal-close'));

      expect(mockActions.handleCopy).not.toHaveBeenCalled();
    });

    it('does not re-warn for a copy once the warning was read for a download', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-download-button'));
      await fireEvent.press(screen.getByText(LL.BackupScreen.BundleExport.sensitiveConfirm()));
      await waitFor(() => expect(mockActions.handleShare).toHaveBeenCalledTimes(1));

      await fireEvent.press(screen.getByTestId('bundle-copy-button'));
      await waitFor(() => expect(mockActions.handleCopy).toHaveBeenCalledTimes(1));
    });

    it('explains unilateral exit on request', async () => {
      await renderScreen();

      expect(screen.queryByText(LL.BackupScreen.BundleExport.learnMoreBody())).toBeNull();
      await fireEvent.press(screen.getByTestId('bundle-learn-more'));
      expect(screen.getByText(LL.BackupScreen.BundleExport.learnMoreBody())).toBeTruthy();
    });

    it('closes the explainer again without exporting or advancing', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-learn-more'));
      await fireEvent.press(screen.getByText(LL.common.ok()));
      expect(mockActions.handleShare).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByTestId('bundle-learn-more'));
      await fireEvent.press(screen.getByTestId('modal-close'));
      expect(mockActions.handleShare).not.toHaveBeenCalled();
    });

    it('can back out of the download warning without exporting', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-download-button'));
      expect(screen.getByText(LL.BackupScreen.BundleExport.sensitiveTitle())).toBeTruthy();

      // Closing the warning must neither download nor advance the flow.
      await fireEvent.press(screen.getByTestId('modal-close'));
      expect(mockActions.handleShare).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('when the wallet has no recovery backup yet', () => {
    beforeEach(() => {
      // A new wallet has no outputs, so the exporter cannot build a bundle;
      // there is nothing to hand over and the screen must say so.
      mockActions.bundleState = null;
    });

    it('explains that the backup is created later instead of offering a file', async () => {
      await renderScreen();

      expect(screen.getByText(LL.BackupScreen.BundleExport.subtitlePending())).toBeTruthy();
      expect(screen.queryByTestId('bundle-download-button')).toBeNull();
      expect(screen.queryByTestId('bundle-copy-button')).toBeNull();
    });

    it('lets the user finish, since there is nothing to export', async () => {
      await renderScreen();

      await fireEvent.press(screen.getByTestId('bundle-continue-button'));
      expect(mockReplace).toHaveBeenCalledWith('selfCustodialBackupSuccess', successRoute);
    });
  });

  it('does not offer a learn-more link with no bundle to explain', async () => {
    mockActions.bundleState = null;
    await renderScreen();
    expect(screen.queryByTestId('bundle-learn-more')).toBeNull();
  });

  it('does not let the user past the loading state', async () => {
    mockActions.bundleState = undefined;
    await renderScreen();

    await fireEvent.press(screen.getByTestId('bundle-continue-button'));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('finishes without a message when the route carries no params', async () => {
    mockParams.mockReturnValue(undefined);
    mockActions.bundleState = null;
    await renderScreen();

    await fireEvent.press(screen.getByTestId('bundle-continue-button'));
    expect(mockReplace).toHaveBeenCalledWith('selfCustodialBackupSuccess', {
      reBackup: undefined,
      message: undefined,
    });
  });

  it('survives a failing initial read', () => {
    // The screen has its own empty state; an unhandled rejection here would
    // take the whole onboarding stack down instead of showing it.
    mockActions.reloadState = jest.fn().mockRejectedValue(new Error('nope'));

    expect(() => renderScreen()).not.toThrow();
  });

  /** Skip navigates away. Left live during an export it
   *  would tear the flow down while the share sheet or the clipboard write is
   *  still resolving into a screen the user has left. */
  describe('skip during an in-flight export', () => {
    beforeEach(() => {
      mockActions.bundleState = { updatedAt: 1, outputCount: 3 } as never;
    });

    it('refuses the press while a share is in flight', async () => {
      mockActions.sharing = true;
      const { getByTestId } = await renderScreen();

      await fireEvent.press(getByTestId('bundle-skip-button'));

      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('refuses the press while a copy is in flight', async () => {
      mockActions.copying = true;
      const { getByTestId } = await renderScreen();

      await fireEvent.press(getByTestId('bundle-skip-button'));

      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('allows the press once nothing is in flight', async () => {
      const { getByTestId } = await renderScreen();

      await fireEvent.press(getByTestId('bundle-skip-button'));

      expect(mockReplace).toHaveBeenCalled();
    });
  });
});
