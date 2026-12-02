import { MigrationGate } from '@app/screens/account-migration/to-non-custodial/migration-gate';
import { type WindDown, WindDownStatus } from '@app/types/wind-down';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type React from 'react';

import { walletOverviewQueryResult } from '../../../../__tests__/screens/account-migration/helpers';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockIsFocused = true;
const mockUseActiveApiKeys = jest.fn();
let mockWindDown: WindDown | null = null;
let mockIsMigrationLocked = false;
let mockLockLoading = false;
let mockLockError = false;
const mockRefetchLock = jest.fn();
let mockCheckpointLoading = false;
let mockCheckpointError = false;
const mockRefetchCheckpoint = jest.fn();
let mockHasResumableCheckpoint = true;
const mockNavigateToCheckpoint = jest.fn();
let mockReusablePendingAccountId: string | null = null;
let mockPendingWalletLoading = false;
let mockPendingWalletError = false;
const mockRefetchPendingWallet = jest.fn();
const mockUseTransferBlocked = jest.fn();
const mockUseDollarBalanceRestricted = jest.fn();
const mockUseWalletOverviewScreenQuery = jest.fn();
const mockReportError = jest.fn();
/** The child mocks render a Pressable per action instead of returning null, so tests drive
 *  them with real fireEvent (which honours `disabled`) rather than calling captured props;
 *  the children stay mocked, so no real screen or its dependency tree is pulled in. */
const mockApiServiceScreen = jest.fn((props: { onContinue: () => void; onClose?: () => void }) => {
  const { Pressable } = jest.requireActual('react-native');
  return (
    <>
      <Pressable testID="gate-api-continue" onPress={props.onContinue} />
      {props.onClose ? <Pressable testID="gate-api-close" onPress={props.onClose} /> : null}
    </>
  );
});
const mockRequiredScreen = jest.fn(
  (_props: { mode: string; onClose?: () => void; isExitBlocked?: boolean }) => null,
);
const mockDollarBalanceModal = jest.fn(
  (props: {
    isVisible: boolean;
    toggleModal: () => void;
    onTransfer?: () => void;
    showCloseIconButton?: boolean;
  }) => {
    const { Pressable } = jest.requireActual('react-native');
    return (
      <>
        <Pressable testID="gate-modal-dismiss" onPress={props.toggleModal} />
        {props.onTransfer ? (
          <Pressable testID="gate-modal-transfer" onPress={props.onTransfer} />
        ) : null}
      </>
    );
  },
);
const mockUnavailableScreen = jest.fn(() => null);
const mockPrimaryButton = jest.fn(
  (props: { title: string; onPress: () => void; disabled?: boolean }) => {
    const { Pressable, Text } = jest.requireActual('react-native');
    return (
      <Pressable
        testID="gate-retry-button"
        onPress={props.onPress}
        disabled={props.disabled}
        accessibilityState={{ disabled: Boolean(props.disabled) }}
      >
        <Text>{props.title}</Text>
      </Pressable>
    );
  },
);
let mockSelfCustodialDisabled = false;

/** The api-keys hook now reports readiness and errors, not just loading; tests override
 *  only the fields they care about on top of a settled, no-keys default. */
const apiKeysState = (overrides: Record<string, unknown> = {}) => ({
  hasActiveApiKeys: false,
  loading: false,
  isReady: true,
  hasError: false,
  refetch: jest.fn(),
  ...overrides,
});

/** Only the status drives the intro mode, so the display fields stay fixed across cases. */
const windDownWith = (status: WindDownStatus): WindDown => ({
  status,
  receiveDisabledAt: 0,
  finalDeadline: 0,
  gateArmsAt: 0,
  timezone: 'Europe/Paris',
});

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useIsFocused: () => mockIsFocused,
}));

jest.mock('@rn-vui/themed', () => ({
  ...jest.requireActual('@rn-vui/themed'),
  useTheme: () => ({ theme: { colors: { primary: '#fb5607', warning: '#f0a202' } } }),
}));

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@app/screens/account-migration/hooks', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks'),
  useActiveApiKeys: () => mockUseActiveApiKeys(),
  useMigrationCheckpoint: () => ({
    navigateToCheckpoint: mockNavigateToCheckpoint,
    loading: mockCheckpointLoading,
    hasError: mockCheckpointError,
    refetch: mockRefetchCheckpoint,
    hasResumableCheckpoint: mockHasResumableCheckpoint,
  }),
}));

jest.mock('@app/screens/account-migration/hooks/use-reusable-pending-wallet', () => ({
  useReusablePendingWallet: () => ({
    reusablePendingAccountId: mockReusablePendingAccountId,
    loading: mockPendingWalletLoading,
    hasError: mockPendingWalletError,
    refetch: mockRefetchPendingWallet,
  }),
}));

jest.mock('@app/screens/account-migration/hooks/use-custodial-wind-down', () => ({
  useCustodialWindDown: () => mockWindDown,
}));

jest.mock('@app/screens/account-migration/hooks/use-migration-lock', () => ({
  useMigrationLock: () => ({
    isLocked: mockIsMigrationLocked,
    loading: mockLockLoading,
    hasError: mockLockError,
    refetch: mockRefetchLock,
  }),
}));

jest.mock('@app/hooks/use-transfer-blocked', () => ({
  useTransferBlocked: () => mockUseTransferBlocked(),
  useTransferGated: () => mockUseTransferBlocked(),
}));

jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceRestricted: () => mockUseDollarBalanceRestricted(),
  useDollarBalanceGated: () => mockUseDollarBalanceRestricted(),
  useDollarBalanceGate: () => ({
    isGated: mockUseDollarBalanceRestricted(),
    isRegionPending: false,
  }),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useWalletOverviewScreenQuery: () => mockUseWalletOverviewScreenQuery(),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  ...jest.requireActual('@app/graphql/is-authed-context'),
  useIsAuthed: () => true,
}));

jest.mock('@app/components/dollar-balance-migration-modal', () => ({
  DollarBalanceMigrationModal: (props: {
    isVisible: boolean;
    toggleModal: () => void;
    onTransfer?: () => void;
  }) => mockDollarBalanceModal(props),
}));

const mockArmMigrationConversion = jest.fn();
jest.mock('@app/screens/conversion-flow/drain-conversion', () => ({
  armMigrationConversion: () => mockArmMigrationConversion(),
}));

jest.mock('@app/screens/account-migration/to-non-custodial/api-service-screen', () => ({
  MigrationApiServiceScreen: (props: { onContinue: () => void; onClose?: () => void }) =>
    mockApiServiceScreen(props),
}));

jest.mock('@app/screens/account-migration/to-non-custodial/migration-required-screen', () => ({
  MigrationRequiredScreen: (props: {
    mode: string;
    onClose?: () => void;
    isExitBlocked?: boolean;
  }) => mockRequiredScreen(props),
}));

jest.mock('@app/screens/account-migration/hooks/use-self-custodial-disabled', () => ({
  useSelfCustodialDisabled: () => mockSelfCustodialDisabled,
}));

jest.mock('@app/screens/feature-unavailable/temporarily-unavailable-screen', () => ({
  TemporarilyUnavailableScreen: () => mockUnavailableScreen(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      errors: { generic: () => 'generic error' },
      common: { tryAgain: () => 'Try Again' },
    },
  }),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: (props: { title: string; onPress: () => void }) => mockPrimaryButton(props),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: () => null,
}));

jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (operation: string, err: unknown, options?: unknown) =>
    options === undefined
      ? mockReportError(operation, err)
      : mockReportError(operation, err, options),
}));

describe('MigrationGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsFocused = true;
    mockWindDown = null;
    mockSelfCustodialDisabled = false;
    mockIsMigrationLocked = false;
    mockLockLoading = false;
    mockLockError = false;
    mockCheckpointLoading = false;
    mockCheckpointError = false;
    mockHasResumableCheckpoint = true;
    mockReusablePendingAccountId = null;
    mockPendingWalletLoading = false;
    mockPendingWalletError = false;
    mockUseActiveApiKeys.mockReturnValue(apiKeysState());
    mockUseTransferBlocked.mockReturnValue(false);
    mockUseDollarBalanceRestricted.mockReturnValue(false);
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 0 }));
  });

  it('shows the temporarily-unavailable screen while the kill-switch is on, whatever the entry', async () => {
    mockSelfCustodialDisabled = true;
    mockWindDown = windDownWith(WindDownStatus.GatedClosed);
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ hasActiveApiKeys: true }));
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));

    await render(<MigrationGate />);

    expect(mockUnavailableScreen).toHaveBeenCalled();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
    expect(mockApiServiceScreen).not.toHaveBeenCalled();
    expect(mockDollarBalanceModal).not.toHaveBeenCalled();
  });

  it('holds a loading screen while the API-key check loads', async () => {
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ loading: true, isReady: false }));

    const { getByTestId } = await render(<MigrationGate />);

    expect(getByTestId('migration-gate-loading')).toBeTruthy();
    expect(mockDollarBalanceModal).not.toHaveBeenCalled();
    expect(mockApiServiceScreen).not.toHaveBeenCalled();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
  });

  it('holds a loading screen while the wallet balances load', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue({ loading: true, data: undefined });

    const { getByTestId } = await render(<MigrationGate />);

    expect(getByTestId('migration-gate-loading')).toBeTruthy();
    expect(mockDollarBalanceModal).not.toHaveBeenCalled();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
  });

  it('waits instead of assuming zero when the wallet balance is not yet available', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue({ loading: false, data: undefined });

    const { getByTestId } = await render(<MigrationGate />);

    expect(getByTestId('migration-gate-loading')).toBeTruthy();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
    expect(mockDollarBalanceModal).not.toHaveBeenCalled();
  });

  it('shows a retry instead of waving the user in when the API-keys query fails', async () => {
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ hasError: true, isReady: false }));

    await render(<MigrationGate />);

    expect(mockPrimaryButton).toHaveBeenCalled();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
    expect(mockApiServiceScreen).not.toHaveBeenCalled();
  });

  it('shows a retry instead of assuming zero when the balance query fails', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      loading: false,
      error: new Error('network'),
      data: undefined,
      refetch: jest.fn(),
    });

    await render(<MigrationGate />);

    expect(mockPrimaryButton).toHaveBeenCalled();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
    expect(mockDollarBalanceModal).not.toHaveBeenCalled();
  });

  it('refetches both queries when the retry button is pressed', async () => {
    const refetchApiKeys = jest.fn().mockResolvedValue(undefined);
    const refetchBalances = jest.fn().mockResolvedValue(undefined);
    mockUseActiveApiKeys.mockReturnValue(
      apiKeysState({ hasError: true, isReady: false, refetch: refetchApiKeys }),
    );
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      loading: false,
      error: new Error('network'),
      data: undefined,
      refetch: refetchBalances,
    });

    const { getByTestId } = await render(<MigrationGate />);
    await fireEvent.press(getByTestId('gate-retry-button'));
    await act(async () => {});

    expect(refetchApiKeys).toHaveBeenCalledTimes(1);
    expect(refetchBalances).toHaveBeenCalledTimes(1);
  });

  it('disables the retry button while a retry is in flight, re-enabling it after', async () => {
    let resolveRetry: () => void = () => {};
    const refetchApiKeys = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRetry = resolve;
        }),
    );
    mockUseActiveApiKeys.mockReturnValue(
      apiKeysState({ hasError: true, isReady: false, refetch: refetchApiKeys }),
    );
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      loading: false,
      error: new Error('network'),
      data: undefined,
      refetch: jest.fn().mockResolvedValue(undefined),
    });

    const { getByTestId } = await render(<MigrationGate />);
    expect(mockPrimaryButton).toHaveBeenLastCalledWith(
      expect.objectContaining({ disabled: false }),
    );

    // The press's act only settles once the retry does, so it is started, not awaited,
    // and the in-flight state is asserted while the retry is still unresolved.
    const pressing = fireEvent.press(getByTestId('gate-retry-button'));
    await waitFor(() =>
      expect(mockPrimaryButton).toHaveBeenLastCalledWith(
        expect.objectContaining({ disabled: true }),
      ),
    );

    await act(async () => {
      resolveRetry();
      await pressing;
    });
    expect(mockPrimaryButton).toHaveBeenLastCalledWith(
      expect.objectContaining({ disabled: false }),
    );
  });

  /** A retry whose own refetch rejects must not fail silently: the rejection is reported
   *  and the button re-enables so the user can try again rather than being stuck on a
   *  spinner. */
  it('reports a retry whose refetch rejects and re-enables the button', async () => {
    const refetchApiKeys = jest.fn().mockRejectedValue(new Error('still offline'));
    mockUseActiveApiKeys.mockReturnValue(
      apiKeysState({ hasError: true, isReady: false, refetch: refetchApiKeys }),
    );
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      loading: false,
      error: new Error('network'),
      data: undefined,
      refetch: jest.fn().mockResolvedValue(undefined),
    });

    const { getByTestId } = await render(<MigrationGate />);
    await fireEvent.press(getByTestId('gate-retry-button'));
    await act(async () => {});

    expect(mockReportError).toHaveBeenCalledWith(
      'Migration gate retry',
      expect.objectContaining({ message: 'still offline' }),
    );
    expect(mockPrimaryButton).toHaveBeenLastCalledWith(
      expect.objectContaining({ disabled: false }),
    );
  });

  it('refetches balances when the gate regains focus after the dollar transfer', async () => {
    const refetchBalances = jest.fn().mockResolvedValue(undefined);
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      ...walletOverviewQueryResult({ usdBalance: 20 }),
      refetch: refetchBalances,
    });

    const { rerender } = await render(<MigrationGate />);
    expect(refetchBalances).not.toHaveBeenCalled();

    mockIsFocused = false;
    await rerender(<MigrationGate />);
    mockIsFocused = true;
    await rerender(<MigrationGate />);

    expect(refetchBalances).toHaveBeenCalledTimes(1);
  });

  it('blocks entry with the dollar-balance modal when the custodial Dollar Balance is above zero', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal).toHaveBeenCalled();
    expect(mockApiServiceScreen).not.toHaveBeenCalled();
  });

  it('keeps the required screen behind the dollar-balance modal instead of a blank background', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal).toHaveBeenCalled();
    expect(mockRequiredScreen).toHaveBeenCalled();
  });

  it('shows the dollar-balance modal only while the gate has focus', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal.mock.calls[0][0].isVisible).toBe(true);
  });

  it('hides the dollar-balance modal while a pushed screen has focus', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));
    mockIsFocused = false;

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal.mock.calls[0][0].isVisible).toBe(false);
  });

  it('arms the migration flag and opens the convert flow from the transfer action', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));

    const { getByTestId } = await render(<MigrationGate />);

    await fireEvent.press(getByTestId('gate-modal-transfer'));

    expect(mockArmMigrationConversion).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('conversionDetails');
  });

  /** Restricted regions used to get a dead-end Close; now every affected user converts from
   *  here, since the convert screen waives its region bounce for a migration step. */
  it('still offers the conversion in a region that blocks or restricts the transfer', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));
    mockUseTransferBlocked.mockReturnValue(true);
    mockUseDollarBalanceRestricted.mockReturnValue(true);

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal.mock.calls[0][0].onTransfer).toBeDefined();
  });

  it('exits the flow when the dollar-balance modal is dismissed', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));

    const { getByTestId } = await render(<MigrationGate />);

    await fireEvent.press(getByTestId('gate-modal-dismiss'));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  /** The backend rejects a migration whose USD wallet holds anything and never converts
   *  it, so letting the armed gate through would only move the refusal to a screen the
   *  user cannot leave. Every phase blocks on the same precondition. */
  it('blocks on the dollar balance after the gate arms too', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));
    mockWindDown = windDownWith(WindDownStatus.GatedClosed);

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal).toHaveBeenCalled();
  });

  /** The armed gate has no way back, so the modal drops its close: Transfer is the only
   *  action, matching the non-dismissible gate behind it. */
  it('hides the modal close icon once the gate is armed', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));
    mockWindDown = windDownWith(WindDownStatus.GatedClosed);

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal.mock.calls[0][0].showCloseIconButton).toBe(false);
  });

  /** A locked migration is as final as the armed gate, so its modal drops the close too. */
  it('hides the modal close icon while the migration is locked', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));
    mockIsMigrationLocked = true;

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal.mock.calls[0][0].showCloseIconButton).toBe(false);
  });

  /** The voluntary flow, reached from Settings, can still be left, so the close stays. */
  it('keeps the modal close icon in the voluntary flow', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));

    await render(<MigrationGate />);

    expect(mockDollarBalanceModal.mock.calls[0][0].showCloseIconButton).toBe(true);
  });

  /** The intro exists to convince someone who has not started. The server already
   *  recorded this account as migrating, so it resumes instead of re-pitching. */
  it('resumes a locked migration at its checkpoint instead of showing the intro', async () => {
    mockIsMigrationLocked = true;

    await render(<MigrationGate />);

    expect(mockNavigateToCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockRequiredScreen).not.toHaveBeenCalled();
  });

  /** The gate must not decide before it knows: rendering the intro while the lock is
   *  still in flight is what flashed the pitch at a user about to be resumed. */
  it('holds a loading screen while the lock is still in flight', async () => {
    mockLockLoading = true;

    const { getByTestId } = await render(<MigrationGate />);

    expect(getByTestId('migration-gate-loading')).toBeTruthy();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
  });

  /** A failed lock read must block with a retry, not read as unlocked and re-pitch the intro
   *  to a user the server has already locked into the migration. */
  it('shows a retry instead of the intro when the lock read fails', async () => {
    mockLockError = true;

    await render(<MigrationGate />);

    expect(mockPrimaryButton).toHaveBeenCalled();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
  });

  it('refetches the lock too when the retry button is pressed', async () => {
    const refetchApiKeys = jest.fn().mockResolvedValue(undefined);
    const refetchBalances = jest.fn().mockResolvedValue(undefined);
    mockLockError = true;
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ refetch: refetchApiKeys }));
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      ...walletOverviewQueryResult({ usdBalance: 0 }),
      refetch: refetchBalances,
    });

    const { getByTestId } = await render(<MigrationGate />);
    await fireEvent.press(getByTestId('gate-retry-button'));
    await act(async () => {});

    expect(mockRefetchLock).toHaveBeenCalledTimes(1);
  });

  it('waits for the checkpoint to load before resuming a locked migration', async () => {
    mockIsMigrationLocked = true;
    mockCheckpointLoading = true;

    await render(<MigrationGate />);

    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
  });

  /**
   * The preconditions still outrank the resume: a Dollar Balance that arrived mid-flow
   * has to be emptied whatever the phase, or the commit is refused. The intro shows
   * behind the modal, in the wind-down's own mode, with no way out.
   */
  it('empties the dollars before resuming, even for a locked migration', async () => {
    mockIsMigrationLocked = true;
    mockWindDown = windDownWith(WindDownStatus.PreCutoff);
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));

    await render(<MigrationGate />);

    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
    expect(mockDollarBalanceModal).toHaveBeenCalled();
    expect(mockRequiredScreen).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'forcedPreDeadline', isExitBlocked: true }),
    );
  });

  /** A locked account with nothing to resume and no wallet to reuse would restart at the
   *  explainer and provision a fresh orphan every crash-reinstall cycle (#4070); only
   *  support can release the server-side lock, so the gate hands over instead. */
  it('hands a locked migration with nothing to resume over to support', async () => {
    mockIsMigrationLocked = true;
    mockHasResumableCheckpoint = false;

    await render(<MigrationGate />);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationContactSupport', {
      reason: 'locked-without-checkpoint',
      origin: 'gate',
    });
    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
  });

  it('records the lockout once when handing over to support', async () => {
    mockIsMigrationLocked = true;
    mockHasResumableCheckpoint = false;

    await render(<MigrationGate />);

    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Error),
      expect.objectContaining({
        dedupKey: 'migration-locked-without-checkpoint',
        alwaysRecord: true,
      }),
    );
  });

  /** A crash or 48h checkpoint expiry without a reinstall keeps the pending record and its
   *  wallet: the restart at the explainer reuses that wallet, so no handover is needed. */
  it('restarts a locked migration normally when a provisioned wallet is still reusable', async () => {
    mockIsMigrationLocked = true;
    mockHasResumableCheckpoint = false;
    mockReusablePendingAccountId = 'sc-account-1';

    await render(<MigrationGate />);

    expect(mockNavigateToCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('waits for the pending-wallet read before deciding between resume and handover', async () => {
    mockIsMigrationLocked = true;
    mockHasResumableCheckpoint = false;
    mockPendingWalletLoading = true;

    await render(<MigrationGate />);

    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('hands over to support only once per mount', async () => {
    mockIsMigrationLocked = true;
    mockHasResumableCheckpoint = false;

    const { rerender } = await render(<MigrationGate />);
    await rerender(<MigrationGate />);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** A failed checkpoint read is indistinguishable from a wiped device by its data alone,
   *  and reading it as one would hand a resumable user to terminal support; the gate
   *  blocks with a retry instead, the same treatment its network reads get. */
  it('shows a retry instead of handing over when the checkpoint read fails while locked', async () => {
    mockIsMigrationLocked = true;
    mockHasResumableCheckpoint = false;
    mockCheckpointError = true;

    const { getByTestId } = await render(<MigrationGate />);

    expect(getByTestId('gate-retry-button')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('shows a retry instead of handing over when the pending-wallet read fails while locked', async () => {
    mockIsMigrationLocked = true;
    mockHasResumableCheckpoint = false;
    mockPendingWalletError = true;

    const { getByTestId } = await render(<MigrationGate />);

    expect(getByTestId('gate-retry-button')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
  });

  /** The once-per-mount claim must not be spent while the reads are in error: a retry that
   *  then succeeds still owes the user its resume-or-handover decision. */
  it('still decides after a retry recovers from a failed checkpoint read', async () => {
    mockIsMigrationLocked = true;
    mockHasResumableCheckpoint = false;
    mockCheckpointError = true;

    const { rerender } = await render(<MigrationGate />);
    expect(mockNavigate).not.toHaveBeenCalled();

    mockCheckpointError = false;
    await rerender(<MigrationGate />);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationContactSupport', {
      reason: 'locked-without-checkpoint',
      origin: 'gate',
    });
  });

  it('refetches the local reads too when the retry button is pressed', async () => {
    mockIsMigrationLocked = true;
    mockCheckpointError = true;
    mockUseActiveApiKeys.mockReturnValue(
      apiKeysState({ refetch: jest.fn().mockResolvedValue(undefined) }),
    );
    mockUseWalletOverviewScreenQuery.mockReturnValue({
      ...walletOverviewQueryResult({ usdBalance: 0 }),
      refetch: jest.fn().mockResolvedValue(undefined),
    });

    const { getByTestId } = await render(<MigrationGate />);
    await fireEvent.press(getByTestId('gate-retry-button'));
    await act(async () => {});

    expect(mockRefetchCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockRefetchPendingWallet).toHaveBeenCalledTimes(1);
  });

  /** The local reads only feed the locked resume-or-handover decision, so their failure
   *  must not block an unlocked entry the way a failed lock or balance read does. */
  it('ignores a failed checkpoint read when nothing is locked', async () => {
    mockCheckpointError = true;
    mockPendingWalletError = true;

    await render(<MigrationGate />);

    expect(mockRequiredScreen).toHaveBeenCalled();
    expect(mockPrimaryButton).not.toHaveBeenCalled();
  });

  it('does not resume an account the server has not locked', async () => {
    await render(<MigrationGate />);

    expect(mockNavigateToCheckpoint).not.toHaveBeenCalled();
    expect(mockRequiredScreen).toHaveBeenCalled();
  });

  it('leaves the way out open when nothing is locked or gated', async () => {
    await render(<MigrationGate />);

    expect(mockRequiredScreen).toHaveBeenCalledWith(
      expect.objectContaining({ isExitBlocked: false }),
    );
  });

  it('keeps the API-service warning unclosable for a locked migration', async () => {
    mockIsMigrationLocked = true;
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ hasActiveApiKeys: true }));

    await render(<MigrationGate />);

    expect(mockApiServiceScreen).toHaveBeenCalledWith(
      expect.objectContaining({ onClose: undefined }),
    );
  });

  it('shows the API-service warning when there are active API keys', async () => {
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ hasActiveApiKeys: true }));

    await render(<MigrationGate />);

    expect(mockApiServiceScreen).toHaveBeenCalled();
    expect(mockRequiredScreen).not.toHaveBeenCalled();
  });

  it('warns about the API keys before the dollar-balance check', async () => {
    mockUseWalletOverviewScreenQuery.mockReturnValue(walletOverviewQueryResult({ usdBalance: 20 }));
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ hasActiveApiKeys: true }));

    await render(<MigrationGate />);

    expect(mockApiServiceScreen).toHaveBeenCalled();
    expect(mockDollarBalanceModal).not.toHaveBeenCalled();
  });

  it('shows the required screen directly when there are no active API keys', async () => {
    await render(<MigrationGate />);

    expect(mockRequiredScreen).toHaveBeenCalled();
    expect(mockApiServiceScreen).not.toHaveBeenCalled();
  });

  it('closes the API-service warning through goBack on the voluntary route', async () => {
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ hasActiveApiKeys: true }));

    const { getByTestId } = await render(<MigrationGate />);

    await fireEvent.press(getByTestId('gate-api-close'));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('keeps the API-service warning unclosable after the gate arms', async () => {
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ hasActiveApiKeys: true }));
    mockWindDown = windDownWith(WindDownStatus.GatedClosed);

    await render(<MigrationGate />);

    expect(mockApiServiceScreen.mock.calls[0][0].onClose).toBeUndefined();
  });

  it('moves on to the required screen once the API warning is acknowledged', async () => {
    mockUseActiveApiKeys.mockReturnValue(apiKeysState({ hasActiveApiKeys: true }));

    const { getByTestId } = await render(<MigrationGate />);

    await fireEvent.press(getByTestId('gate-api-continue'));

    expect(mockRequiredScreen).toHaveBeenCalled();
  });

  it('uses the voluntary mode for an unaffected account with no wind-down', async () => {
    mockWindDown = null;

    await render(<MigrationGate />);

    expect(mockRequiredScreen.mock.calls[0][0].mode).toBe('voluntary');
  });

  it('uses the gate mode once the account is closed', async () => {
    mockWindDown = windDownWith(WindDownStatus.GatedClosed);

    await render(<MigrationGate />);

    expect(mockRequiredScreen.mock.calls[0][0].mode).toBe('gate');
  });

  it('uses the forced pre-deadline mode while the account is still before the cutoff', async () => {
    mockWindDown = windDownWith(WindDownStatus.PreCutoff);

    await render(<MigrationGate />);

    expect(mockRequiredScreen.mock.calls[0][0].mode).toBe('forcedPreDeadline');
  });

  it('keeps the forced pre-deadline mode once receiving is disabled but before closure', async () => {
    mockWindDown = windDownWith(WindDownStatus.ReceiveDisabled);

    await render(<MigrationGate />);

    expect(mockRequiredScreen.mock.calls[0][0].mode).toBe('forcedPreDeadline');
  });
});
