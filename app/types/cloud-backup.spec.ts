import {
  type CloudBackupDownloadResult,
  CloudBackupErrorReason,
  type CloudBackupListResult,
} from '@app/types/cloud-backup';

describe('CloudBackupErrorReason', () => {
  it('holds every failure reason a cloud backup call can report', () => {
    expect(CloudBackupErrorReason).toEqual({
      NotFound: 'not-found',
      Auth: 'auth',
      PermissionDenied: 'permission-denied',
      Cancelled: 'cancelled',
      Transient: 'transient',
      Unknown: 'unknown',
    });
  });

  it('has distinct values', () => {
    const values = Object.values(CloudBackupErrorReason);

    expect(new Set(values).size).toBe(values.length);
  });
});

describe('cloud backup result shapes', () => {
  // The results are discriminated on `success`, so a failure narrows to its reason.
  const reasonOf = (result: CloudBackupDownloadResult | CloudBackupListResult) =>
    result.success ? undefined : result.reason;

  it('narrows a failed result to its reason', () => {
    expect(reasonOf({ success: false, reason: CloudBackupErrorReason.Auth })).toBe('auth');
  });

  it('carries no reason on success', () => {
    expect(
      reasonOf({ success: true, entries: [{ id: '1', name: 'a' }], accessToken: 't' }),
    ).toBeUndefined();
    expect(reasonOf({ success: true, content: 'backup' })).toBeUndefined();
  });
});
