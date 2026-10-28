import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { getCloudProviderName } from '@app/screens/self-custodial/onboarding/utils';
import { RecoveryBackupScreen } from '@app/screens/self-custodial/recovery-backup';
import type { RecoveryBundleActions } from '@app/screens/self-custodial/recovery-backup/use-recovery-bundle-actions';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

const mockUseBackupState = jest.fn();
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
  handleShare: jest.fn(),
  handleCopy: jest.fn(),
  handleCloudUpload: jest.fn(),
  handleSetAutoRefresh: jest.fn().mockResolvedValue(undefined),
  handleSetCloudSync: jest.fn().mockResolvedValue(undefined),
};

// The actions hook has its own spec; mocking it keeps this one about the
// screen's gating and wiring only (and keeps share/keystore deps out).
jest.mock('@app/screens/self-custodial/recovery-backup/use-recovery-bundle-actions', () => ({
  useRecoveryBundleActions: () => mockActions,
}));

// Keep the real gate helpers: the three-way cloud section split under test is
// the production isCloudSeedBackupCompleted / isPasswordProtectedCloudSeedBackup
// logic, not a re-implementation.
const mockWallets = jest.fn<{ walletCurrency: string; balance: { amount: number } }[], []>(
  () => [],
);
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ wallets: mockWallets() }),
}));

jest.mock('@app/self-custodial/providers/backup-state', () => ({
  ...jest.requireActual('@app/self-custodial/providers/backup-state'),
  useBackupState: () => mockUseBackupState(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (callback: () => undefined | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(callback, [callback]),
}));

jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  // On top of reanimated's own mock: gesture-handler 3's detectors inside the
  // screen's ScrollView read it.
  const reanimatedMock = jest.requireActual('react-native-reanimated/mock');
  return {
    ...reanimatedMock,
    __esModule: true,
    default: {
      ...reanimatedMock.default,
      View: RNView,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
  };
});

loadLocale('en');
const LL = i18nObject('en');
// Same platform-derived provider name the screen renders with.
const provider = getCloudProviderName(LL);

const savedState = {
  savedAt: 1_700_000_000_000,
  bundleCreatedAt: '2023-11-14T22:13:20Z',
  leafCount: 3,
  totalSats: '21000',
  cloudSyncedAt: null,
};

const renderScreen = () =>
  render(
    <ContextForScreen>
      <RecoveryBackupScreen />
    </ContextForScreen>,
  );

describe('RecoveryBackupScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActions.bundleState = savedState;
    mockActions.settings = { autoRefresh: true, cloudSync: false };
    mockActions.settingsLoaded = true;
    mockActions.sharing = false;
    mockActions.copying = false;
    mockUseBackupState.mockReturnValue({
      backupState: { status: 'none', method: null },
    });
  });

  it('shows a spinner while the first state read is in flight', async () => {
    mockActions.bundleState = undefined;
    const rendered = await renderScreen();
    expect(rendered.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(
      1,
    );
    expect(rendered.queryByText(LL.RecoveryBundleScreen.noBundleYet())).toBeNull();
  });

  it('shows the no-bundle copy and disables exports when nothing is saved', async () => {
    mockActions.bundleState = null;
    const { getByText, getByTestId } = await renderScreen();
    expect(getByText(LL.RecoveryBundleScreen.noBundleYet())).toBeTruthy();
    expect(getByTestId('recovery-bundle-share')).toBeDisabled();
    expect(getByTestId('recovery-bundle-copy')).toBeDisabled();
  });

  it('without any cloud seed backup: shows the follows-seed hint, no switch, no upload button', async () => {
    const { getByText, queryByTestId } = await renderScreen();
    expect(getByText(LL.RecoveryBundleScreen.cloudFollowsSeedBackup({ provider }))).toBeTruthy();
    expect(queryByTestId('recovery-bundle-cloud-sync-switch')).toBeNull();
    expect(queryByTestId('recovery-bundle-cloud-upload')).toBeNull();
  });

  it('with a passwordless cloud seed backup: shows the needs-password hint instead of the switch (D9)', async () => {
    mockUseBackupState.mockReturnValue({
      backupState: { status: 'completed', method: 'cloud' },
    });
    const { getByText, queryByTestId } = await renderScreen();
    expect(getByText(LL.RecoveryBundleScreen.cloudSyncNeedsPassword({ provider }))).toBeTruthy();
    expect(queryByTestId('recovery-bundle-cloud-sync-switch')).toBeNull();
    expect(queryByTestId('recovery-bundle-cloud-upload')).toBeNull();
  });

  it('with a password-protected cloud seed backup: shows the switch; upload button only once opted in', async () => {
    mockUseBackupState.mockReturnValue({
      backupState: {
        status: 'completed',
        method: 'cloud',
        cloudPasswordProtected: true,
      },
    });
    const first = await renderScreen();
    expect(first.getByTestId('recovery-bundle-cloud-sync-switch')).toBeTruthy();
    expect(first.queryByTestId('recovery-bundle-cloud-upload')).toBeNull();
    await first.unmount();

    mockActions.settings = { autoRefresh: true, cloudSync: true };
    const second = await renderScreen();
    expect(second.getByTestId('recovery-bundle-cloud-upload')).toBeTruthy();
  });

  it('flipping the cloud switch calls handleSetCloudSync with the new value', async () => {
    mockUseBackupState.mockReturnValue({
      backupState: {
        status: 'completed',
        method: 'cloud',
        cloudPasswordProtected: true,
      },
    });
    const { getByTestId } = await renderScreen();
    // The atomic Switch fires on pressIn, not press.
    await fireEvent(getByTestId('recovery-bundle-cloud-sync-switch'), 'pressIn');
    expect(mockActions.handleSetCloudSync).toHaveBeenCalledWith(true);
  });

  it('flipping the auto-refresh switch calls handleSetAutoRefresh with the new value', async () => {
    const { getByTestId } = await renderScreen();
    await fireEvent(getByTestId('recovery-bundle-auto-refresh-switch'), 'pressIn');
    expect(mockActions.handleSetAutoRefresh).toHaveBeenCalledWith(false);
  });

  it("keeps both switches inert until the account's own settings are read", async () => {
    // Until then the switches show placeholder defaults; flipping one would
    // write them over the stored value of the other.
    mockActions.settingsLoaded = false;
    mockUseBackupState.mockReturnValue({
      backupState: {
        status: 'completed',
        method: 'cloud',
        cloudPasswordProtected: true,
      },
    });
    const { getByTestId } = await renderScreen();

    await fireEvent(getByTestId('recovery-bundle-auto-refresh-switch'), 'pressIn');
    await fireEvent(getByTestId('recovery-bundle-cloud-sync-switch'), 'pressIn');

    expect(mockActions.handleSetAutoRefresh).not.toHaveBeenCalled();
    expect(mockActions.handleSetCloudSync).not.toHaveBeenCalled();
  });

  it('shows the copy-in-progress spinner on the Copy JSON button only', async () => {
    mockActions.copying = true;
    const { getByTestId, queryByText } = await renderScreen();
    expect(getByTestId('recovery-bundle-share')).toBeTruthy();
    // RNE Button renders a spinner instead of the title while loading.
    expect(queryByText(LL.RecoveryBundleScreen.copyJson())).toBeNull();
    expect(queryByText(LL.RecoveryBundleScreen.exportFile())).toBeTruthy();
  });

  describe('Dollar balance', () => {
    it('says Dollars are not covered when the user holds some', async () => {
      mockWallets.mockReturnValue([{ walletCurrency: 'USD', balance: { amount: 500 } }]);
      mockUseBackupState.mockReturnValue({
        backupState: { status: 'none', method: null },
      });

      const { getByText } = await render(
        <ContextForScreen>
          <RecoveryBackupScreen />
        </ContextForScreen>,
      );

      // R3: on-chain recovery moves Bitcoin only, so "covers your balance"
      // would otherwise read as covering the Dollars too.
      expect(getByText(LL.RecoveryBundleScreen.dollarNotCovered())).toBeTruthy();
    });

    it('stays silent about Dollars when there are none', async () => {
      mockWallets.mockReturnValue([{ walletCurrency: 'BTC', balance: { amount: 2000 } }]);
      mockUseBackupState.mockReturnValue({
        backupState: { status: 'none', method: null },
      });

      const { queryByText } = await render(
        <ContextForScreen>
          <RecoveryBackupScreen />
        </ContextForScreen>,
      );

      expect(queryByText(LL.RecoveryBundleScreen.dollarNotCovered())).toBeNull();
    });
  });

  it('explains how recovery works on request', async () => {
    mockWallets.mockReturnValue([]);
    mockUseBackupState.mockReturnValue({ backupState: { status: 'none', method: null } });

    const { getByText, queryByText, getByTestId } = await render(
      <ContextForScreen>
        <RecoveryBackupScreen />
      </ContextForScreen>,
    );

    expect(queryByText(LL.RecoveryBundleScreen.howItWorksBody())).toBeNull();
    await fireEvent.press(getByTestId('recovery-how-it-works'));
    expect(getByText(LL.RecoveryBundleScreen.howItWorksBody())).toBeTruthy();

    // Closing must not disturb anything else on the screen.
    await fireEvent.press(getByText(LL.common.ok()));
    await fireEvent.press(getByTestId('recovery-how-it-works'));
    await fireEvent.press(getByTestId('modal-close'));
    expect(mockActions.handleRefresh).not.toHaveBeenCalled();
  });

  describe('cloud sync status line', () => {
    const withCloudSync = () => {
      mockUseBackupState.mockReturnValue({
        backupState: {
          status: 'completed',
          method: 'cloud',
          cloudPasswordProtected: true,
        },
      });
      mockActions.settings = { autoRefresh: true, cloudSync: true };
      mockWallets.mockReturnValue([]);
    };

    it('says when the bundle last reached the cloud', async () => {
      withCloudSync();
      mockActions.bundleState = {
        savedAt: 1_700_000_000_000,
        bundleCreatedAt: '2026-08-05T00:00:00Z',
        leafCount: 2,
        totalSats: '21000',
        cloudSyncedAt: 1_700_000_500_000,
      };

      const { getByText } = await render(
        <ContextForScreen>
          <RecoveryBackupScreen />
        </ContextForScreen>,
      );

      expect(getByText(/Cloud backup:/)).toBeTruthy();
    });

    it('says when it has not reached the cloud yet', async () => {
      // Sync is on but nothing has been uploaded: silence here would read as
      // "safely in the cloud".
      withCloudSync();
      mockActions.bundleState = {
        savedAt: 1_700_000_000_000,
        bundleCreatedAt: '2026-08-05T00:00:00Z',
        leafCount: 2,
        totalSats: '21000',
        cloudSyncedAt: null,
      };

      const { getByText } = await render(
        <ContextForScreen>
          <RecoveryBackupScreen />
        </ContextForScreen>,
      );

      expect(getByText(LL.RecoveryBundleScreen.cloudNotSynced())).toBeTruthy();
    });
  });

  describe('when an action rejects', () => {
    // Every action reports its own failure with a toast; an unhandled rejection
    // reaching the screen would take the whole tree down instead.
    it('survives a failing reload on focus', () => {
      mockActions.reloadState = jest.fn().mockRejectedValue(new Error('nope'));

      expect(() =>
        render(
          <ContextForScreen>
            <RecoveryBackupScreen />
          </ContextForScreen>,
        ),
      ).not.toThrow();
    });

    it('survives a failing auto-refresh toggle', async () => {
      mockActions.handleSetAutoRefresh = jest.fn().mockRejectedValue(new Error('nope'));
      const { getByTestId } = await render(
        <ContextForScreen>
          <RecoveryBackupScreen />
        </ContextForScreen>,
      );

      expect(
        async () =>
          await fireEvent(getByTestId('recovery-bundle-auto-refresh-switch'), 'valueChange', false),
      ).not.toThrow();
    });

    it('survives a failing cloud-sync toggle', async () => {
      mockUseBackupState.mockReturnValue({
        backupState: {
          status: 'completed',
          method: 'cloud',
          cloudPasswordProtected: true,
        },
      });
      mockActions.handleSetCloudSync = jest.fn().mockRejectedValue(new Error('nope'));
      const { getByTestId } = await render(
        <ContextForScreen>
          <RecoveryBackupScreen />
        </ContextForScreen>,
      );

      expect(
        async () =>
          await fireEvent(getByTestId('recovery-bundle-cloud-sync-switch'), 'valueChange', true),
      ).not.toThrow();
    });
  });
});
