/**
 * Names that existing installs already have on disk, from when the app was called
 * Galoy. Renaming one here would make every install lose what it holds under the old
 * name (the session token, the backend instance), so they stay as they are; the code
 * uses Blink names (blinkInstance, blinkAuthToken) and translates at the storage
 * boundary. Moving to new stored names means a schema migration plus a keychain move,
 * and this module is the one place to start from.
 */

/** The persisted app-state field holding the selected backend instance. */
export const STORED_INSTANCE_FIELD = 'galoyInstance';

/**
 * The persisted app-state field the session token used to live in. Blobs written before
 * the token moved to the keychain may still carry it, so the loader reads it once to
 * adopt the token, and quarantined copies redact it.
 */
export const STORED_AUTH_TOKEN_FIELD = 'galoyAuthToken';

/** The keychain slot holding the session token. */
export const AUTH_TOKEN_KEYCHAIN_SLOT = 'galoyAuthToken';
