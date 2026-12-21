import {
  MigrationCompletion,
  MigrationRejectionCode,
  MigrationSupportOrigin,
  MigrationSupportReason,
  RESTART_RESOLVABLE_REASONS,
} from '@app/types/migration';

describe('MigrationRejectionCode', () => {
  it('matches the backend rejection codes', () => {
    expect(MigrationRejectionCode).toEqual({
      StateConflict: 'MIGRATION_STATE_CONFLICT',
      OperationRestricted: 'OPERATION_RESTRICTED',
      InvalidDestination: 'MIGRATION_INVALID_DESTINATION',
      PendingDeposit: 'MIGRATION_PENDING_DEPOSIT',
    });
  });
});

describe('MigrationSupportReason', () => {
  it('keeps the untranslated, greppable reason values', () => {
    expect(MigrationSupportReason).toEqual({
      PreviewUnavailable: 'preview-unavailable',
      BalancesUnavailable: 'balances-unavailable',
      StartRefused: 'start-refused',
      StatusUnrecognised: 'status-unrecognised',
      StorageOutOfSpace: 'storage-out-of-space',
      StorageUnreadable: 'storage-unreadable',
      SelfCustodialAccountMissing: 'self-custodial-account-missing',
      CustodialOwnerMissing: 'custodial-owner-missing',
      SelfCustodialAccountNotOnDevice: 'self-custodial-account-not-on-device',
      LockedWithoutCheckpoint: 'locked-without-checkpoint',
      TransferFailed: 'transfer-failed',
      ReceiveDelayed: 'receive-delayed',
      LnAddressTransferFailed: 'ln-address-transfer-failed',
      CustodialAccountCloseRefused: 'custodial-account-close-refused',
      CompletionFailed: 'completion-failed',
      DepositPending: 'deposit-pending',
      Unknown: 'unknown',
    });
  });

  it('has distinct values', () => {
    const values = Object.values(MigrationSupportReason);

    expect(new Set(values).size).toBe(values.length);
  });
});

describe('RESTART_RESOLVABLE_REASONS', () => {
  it('holds only the refused start', () => {
    expect([...RESTART_RESOLVABLE_REASONS]).toEqual([MigrationSupportReason.StartRefused]);
  });

  it('does not offer a restart for a failed transfer', () => {
    expect(RESTART_RESOLVABLE_REASONS.has(MigrationSupportReason.TransferFailed)).toBe(false);
  });
});

describe('MigrationSupportOrigin', () => {
  it('holds every place the support screen opens from', () => {
    expect(MigrationSupportOrigin).toEqual({
      Commit: 'commit',
      Resume: 'resume',
      Gate: 'gate',
      GateStorage: 'gate-storage',
      ReceiveDelayed: 'receive-delayed',
      CloseRefused: 'close-refused',
    });
  });
});

describe('MigrationCompletion', () => {
  it('holds every way finishing a migration can end', () => {
    expect(MigrationCompletion).toEqual({
      Completed: 'completed',
      AccountMissing: 'account-missing',
      CloseUnavailable: 'close-unavailable',
      CloseRefused: 'close-refused',
    });
  });
});
