import { useMigrationBackupCheckpoint } from '@app/screens/account-migration/hooks/use-migration-backup-checkpoint';
import { MigrationCheckpoint } from '@app/screens/account-migration/utils/migration-checkpoint-storage';
import { renderHook } from '@testing-library/react-native';

import { flushEffects } from '../../../../__tests__/helpers/flush-effects';

const mockSaveCheckpoint = jest.fn();
let mockIsSelfCustodial = false;
let mockHasResumableCheckpoint = true;
let mockLoading = false;
let mockIsFocused = true;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockIsFocused,
}));

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => ({ isSelfCustodial: mockIsSelfCustodial }),
}));

jest.mock('@app/screens/account-migration/hooks/use-migration-checkpoint-state', () => ({
  useMigrationCheckpointState: () => ({
    hasResumableCheckpoint: mockHasResumableCheckpoint,
    loading: mockLoading,
    saveCheckpoint: mockSaveCheckpoint,
  }),
}));

const mockReportError = jest.fn();

jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (operation: string, err: unknown) => mockReportError(operation, err),
}));

describe('useMigrationBackupCheckpoint', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsSelfCustodial = false;
    mockHasResumableCheckpoint = true;
    mockLoading = false;
    mockIsFocused = true;
    mockSaveCheckpoint.mockResolvedValue({ isSaved: true, failure: null });
  });

  it('advances the checkpoint when the backup belongs to the migration', async () => {
    await renderHook(() => useMigrationBackupCheckpoint(MigrationCheckpoint.CloudBackup));

    expect(mockSaveCheckpoint).toHaveBeenCalledWith(MigrationCheckpoint.CloudBackup);
  });

  /** Nothing here can be held back — the phrase is already on screen — but a step lost in
   *  silence sends the user back through a backup they already did, so it is reported. */
  it('reports a step the store refused to take', async () => {
    mockSaveCheckpoint.mockResolvedValue({ isSaved: false, failure: null });

    await renderHook(() => useMigrationBackupCheckpoint(MigrationCheckpoint.CloudBackup));
    await flushEffects();

    expect(mockReportError).toHaveBeenCalledWith(
      'Migration backup checkpoint save',
      expect.any(Error),
    );
  });

  /** The save answers a failure today; one that ever throws is still reported rather than
   *  left as an unhandled rejection. */
  it('reports a save that throws', async () => {
    const thrown = new Error('keystore locked');
    mockSaveCheckpoint.mockRejectedValue(thrown);

    await renderHook(() => useMigrationBackupCheckpoint(MigrationCheckpoint.CloudBackup));
    await flushEffects();

    expect(mockReportError).toHaveBeenCalledWith('Migration backup checkpoint save', thrown);
  });

  it('says nothing when the step is persisted', async () => {
    await renderHook(() => useMigrationBackupCheckpoint(MigrationCheckpoint.CloudBackup));
    await flushEffects();

    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('waits for the checkpoint to load before saving', async () => {
    mockLoading = true;
    await renderHook(() => useMigrationBackupCheckpoint(MigrationCheckpoint.CloudBackup));

    expect(mockSaveCheckpoint).not.toHaveBeenCalled();
  });

  it('does not touch the checkpoint when a self-custodial account is being backed up', async () => {
    mockIsSelfCustodial = true;
    await renderHook(() => useMigrationBackupCheckpoint(MigrationCheckpoint.BackupMethod));

    expect(mockSaveCheckpoint).not.toHaveBeenCalled();
  });

  it('does not touch the checkpoint without a resumable migration', async () => {
    mockHasResumableCheckpoint = false;
    await renderHook(() => useMigrationBackupCheckpoint(MigrationCheckpoint.BackupAlerts));

    expect(mockSaveCheckpoint).not.toHaveBeenCalled();
  });

  /** The backup screens stay mounted beneath the commit screen. One that re-saved its
   *  earlier step from there would regress the record past the commit point, which reads
   *  as a restart and drops the expected receive the transfer still waits on. */
  it('does not save while the screen sits in the background', async () => {
    mockIsFocused = false;

    await renderHook(() => useMigrationBackupCheckpoint(MigrationCheckpoint.BackupMethod));

    expect(mockSaveCheckpoint).not.toHaveBeenCalled();
  });

  it('saves once the screen comes back into focus', async () => {
    mockIsFocused = false;
    const { rerender } = await renderHook(() =>
      useMigrationBackupCheckpoint(MigrationCheckpoint.BackupMethod),
    );

    mockIsFocused = true;
    await rerender({});

    expect(mockSaveCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockSaveCheckpoint).toHaveBeenCalledWith(MigrationCheckpoint.BackupMethod);
  });
});
