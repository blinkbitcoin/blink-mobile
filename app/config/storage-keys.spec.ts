import { SCHEMA_VERSION_KEY } from '@app/config/storage-keys';

describe('storage keys', () => {
  // Changing this key orphans every persisted cache version already on devices.
  it('stores the persisted Apollo cache schema version under a fixed key', () => {
    expect(SCHEMA_VERSION_KEY).toBe('schema_version_key');
  });
});
