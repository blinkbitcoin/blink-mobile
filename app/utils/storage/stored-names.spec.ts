import {
  AUTH_TOKEN_KEYCHAIN_SLOT,
  STORED_AUTH_TOKEN_FIELD,
  STORED_INSTANCE_FIELD,
} from './stored-names';

/**
 * Existing installs hold their session token and backend instance under these names.
 * A change here, without a migration that moves the data, logs every user out or
 * resets their backend instance, so this spec pins them.
 */
describe('stored names', () => {
  it('keeps the persisted instance field', () => {
    expect(STORED_INSTANCE_FIELD).toBe('galoyInstance');
  });

  it('keeps the persisted legacy token field', () => {
    expect(STORED_AUTH_TOKEN_FIELD).toBe('galoyAuthToken');
  });

  it('keeps the keychain slot holding the session token', () => {
    expect(AUTH_TOKEN_KEYCHAIN_SLOT).toBe('galoyAuthToken');
  });
});
