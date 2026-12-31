import { CACHE_OWNER_KEY, SCHEMA_VERSION_KEY } from '@app/config/storage-keys';

describe('storage keys', () => {
  // Changing this key orphans every persisted cache version already on devices.
  it('stores the persisted Apollo cache schema version under a fixed key', () => {
    expect(SCHEMA_VERSION_KEY).toBe('schema_version_key');
  });

  // Changing this key makes every persisted cache unowned, so the next build purges it.
  it('stores the persisted Apollo cache owner under a fixed key', () => {
    expect(CACHE_OWNER_KEY).toBe('apollo_cache_owner_key');
  });
});
