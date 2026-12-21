/* eslint-disable camelcase */
import {
  logSelfCustodialBackupCompleted,
  logSelfCustodialRestoreCompleted,
  logSelfCustodialRolloutExposed,
  logSelfCustodialStableBalanceActivated,
} from '@app/self-custodial/analytics';
import { resetMeasurementContext, setMeasurementContext } from '@app/self-custodial/measurement';
import { AccountMode } from '@app/types/account';

const mockLogEvent = jest.fn();

jest.mock('@app/self-custodial/analytics-identity', () => ({
  /** The identity owner's own spec covers when delivery is safe; here it is in place. */
  isEnhancedIdentityApplied: () => true,
  onEnhancedIdentityApplied: () => () => undefined,
}));

jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', () => ({
    logEvent: (...args: unknown[]) => mockLogEvent(...args),
  })),
);

describe('self-custodial analytics helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetMeasurementContext();
  });

  describe('gated events', () => {
    it('emit with the network attached when the active account is Enhanced', () => {
      setMeasurementContext({
        accountId: 'sc-1',
        mode: AccountMode.Enhanced,
        network: 'mainnet',
      });

      logSelfCustodialBackupCompleted({ backupMethod: 'manual' });

      expect(mockLogEvent).toHaveBeenCalledWith('self_custodial_backup_completed', {
        network: 'mainnet',
        backup_method: 'manual',
      });
    });

    it('emit nothing when the active account is Incognito or modeless', () => {
      setMeasurementContext({
        accountId: 'sc-1',
        mode: AccountMode.Anon,
        network: 'mainnet',
      });
      logSelfCustodialBackupCompleted({ backupMethod: 'manual' });
      logSelfCustodialStableBalanceActivated({ label: 'USD' });

      setMeasurementContext({ accountId: 'sc-1', mode: null, network: 'mainnet' });
      logSelfCustodialBackupCompleted({ backupMethod: 'manual' });

      expect(mockLogEvent).not.toHaveBeenCalled();
    });
  });

  describe('logSelfCustodialBackupCompleted', () => {
    beforeEach(() => {
      setMeasurementContext({
        accountId: 'sc-1',
        mode: AccountMode.Enhanced,
        network: 'mainnet',
      });
    });

    it("emits 'self_custodial_backup_completed' with snake_case backup_method", () => {
      logSelfCustodialBackupCompleted({ backupMethod: 'manual' });

      expect(mockLogEvent).toHaveBeenCalledTimes(1);
      expect(mockLogEvent).toHaveBeenCalledWith('self_custodial_backup_completed', {
        network: 'mainnet',
        backup_method: 'manual',
      });
    });

    it('propagates each backup method literal verbatim', () => {
      logSelfCustodialBackupCompleted({ backupMethod: 'google_drive' });
      logSelfCustodialBackupCompleted({ backupMethod: 'icloud' });

      expect(mockLogEvent).toHaveBeenNthCalledWith(1, 'self_custodial_backup_completed', {
        network: 'mainnet',
        backup_method: 'google_drive',
      });
      expect(mockLogEvent).toHaveBeenNthCalledWith(2, 'self_custodial_backup_completed', {
        network: 'mainnet',
        backup_method: 'icloud',
      });
    });
  });

  describe('logSelfCustodialRestoreCompleted', () => {
    it('waits for the restored account to be active under Enhanced, then emits', () => {
      resetMeasurementContext();
      logSelfCustodialRestoreCompleted({
        accountId: 'sc-new',
        mode: AccountMode.Enhanced,
      });
      expect(mockLogEvent).not.toHaveBeenCalled();

      setMeasurementContext({
        accountId: 'sc-new',
        mode: AccountMode.Enhanced,
        network: 'mainnet',
      });

      expect(mockLogEvent).toHaveBeenCalledWith('self_custodial_restore_completed', {
        network: 'mainnet',
      });
    });

    it('emits nothing for an Incognito or unknown-mode restore', () => {
      logSelfCustodialRestoreCompleted({ accountId: 'sc-new', mode: AccountMode.Anon });
      logSelfCustodialRestoreCompleted({ accountId: 'sc-new', mode: null });
      setMeasurementContext({
        accountId: 'sc-new',
        mode: AccountMode.Enhanced,
        network: 'mainnet',
      });

      expect(mockLogEvent).not.toHaveBeenCalled();
    });
  });

  describe('logSelfCustodialStableBalanceActivated', () => {
    it("emits 'self_custodial_stable_balance_activated' with the label", () => {
      setMeasurementContext({
        accountId: 'sc-1',
        mode: AccountMode.Enhanced,
        network: 'mainnet',
      });

      logSelfCustodialStableBalanceActivated({ label: 'USD' });

      expect(mockLogEvent).toHaveBeenCalledWith('self_custodial_stable_balance_activated', {
        network: 'mainnet',
        label: 'USD',
      });
    });
  });

  describe('logSelfCustodialRolloutExposed', () => {
    it('renames camelCase params to snake_case payload keys', () => {
      logSelfCustodialRolloutExposed({
        nonCustodialEnabled: true,
        stableBalanceEnabled: false,
        hasCustodialAccount: true,
      });

      expect(mockLogEvent).toHaveBeenCalledWith('self_custodial_rollout_exposed', {
        non_custodial_enabled: true,
        stable_balance_enabled: false,
        has_custodial_account: true,
      });
    });

    it('stays ungated: it measures custodial rollout exposure, not account activity', () => {
      setMeasurementContext({
        accountId: 'sc-1',
        mode: AccountMode.Anon,
        network: 'mainnet',
      });

      logSelfCustodialRolloutExposed({
        nonCustodialEnabled: false,
        stableBalanceEnabled: false,
        hasCustodialAccount: false,
      });

      expect(mockLogEvent).toHaveBeenCalledWith('self_custodial_rollout_exposed', {
        non_custodial_enabled: false,
        stable_balance_enabled: false,
        has_custodial_account: false,
      });
    });
  });
});
