import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Loads a string from storage.
 *
 * Collapses an absent key and a failed read into null, which is safe only where
 * either one means do nothing. Use readString anywhere the answer decides
 * whether something gets destroyed.
 *
 * @param key The key to fetch.
 */
export const loadString = async (key: string): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    // not sure why this would fail... even reading the RN docs I'm unclear
    return null;
  }
};

/**
 * The outcome of a string read, with "the key is not there" kept apart from
 * "the read failed".
 */
export type StringRead =
  | { readonly status: 'found'; readonly value: string }
  | { readonly status: 'absent' }
  | { readonly status: 'failed'; readonly err: unknown };

/**
 * Loads a string without deciding that a store which could not answer is a
 * store with nothing in it.
 *
 * Added rather than changing loadString, whose null-for-both contract every
 * other caller reads as "skip this". The one caller that cannot live with it is
 * loadPersistentState: an absent blob is its fresh-install signal, and that
 * signal wipes the credentials which outlive an uninstall, mnemonics included.
 * A throwing getItem answered as absent would spend that wipe on a device that
 * was never reinstalled.
 *
 * An empty stored value is reported as found, not absent: a zero-length blob is
 * a write that went wrong, and its caller has a branch for damage that is not
 * the fresh-install one.
 */
export const readString = async (key: string): Promise<StringRead> => {
  try {
    const value = await AsyncStorage.getItem(key);
    if (value === null) return { status: 'absent' };
    return { status: 'found', value };
  } catch (err) {
    return { status: 'failed', err };
  }
};

/**
 * Saves a string to storage.
 *
 * @param key The key to fetch.
 * @param value The value to store.
 */
export const saveString = async (key: string, value: string): Promise<boolean> => {
  try {
    await AsyncStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

/**
 * Lists every key currently in storage, or null if the listing failed.
 *
 * Failure is NOT an empty list: a caller that treats "no keys" as "nothing left
 * to do" would otherwise mark a sweep complete that never ran.
 */
export const getAllKeys = async (): Promise<readonly string[] | null> => {
  try {
    return await AsyncStorage.getAllKeys();
  } catch {
    return null;
  }
};

/**
 * Saves an object to storage, propagating the underlying write error instead of
 * swallowing it, so a caller whose flow must stop on a failed write can catch it.
 * Best-effort callers should catch and ignore.
 */
export const saveJson = async (key: string, value: unknown): Promise<void> => {
  await AsyncStorage.setItem(key, JSON.stringify(value));
};

/**
 * Loads something from storage and runs it thru JSON.parse.
 *
 * @param key The key to fetch.
 */
export const loadJson = async (key: string) => {
  try {
    const data = await AsyncStorage.getItem(key);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
};

/**
 * Loads something from storage and runs it thru JSON.parse, propagating the read error
 * instead of swallowing it — the read counterpart of saveJson.
 *
 * Absent and unreadable are different answers: the first is null, the second throws. A
 * caller that acts on "nothing stored" must use this one whenever being wrong is
 * expensive, since loadJson reports both as null.
 *
 * @param key The key to fetch.
 */
export const loadJsonOrThrow = async (key: string) => {
  const data = await AsyncStorage.getItem(key);
  if (!data) return null;

  try {
    return JSON.parse(data);
  } catch {
    /** Only the read is propagated, never the parse: content the store handed over
     *  intact but that no longer parses is definitively unusable, so it reads as absent
     *  and the next save replaces it. Throwing here instead would strand the key —
     *  unreadable forever, and unwritable too for any caller that merges onto it. */
    return null;
  }
};

/**
 * Saves an object to storage.
 *
 * @param key The key to fetch.
 * @param value The value to store.
 */
export const save = async (key: string, value: unknown): Promise<boolean> => {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

/**
 * Removes something from storage.
 *
 * @param key The key to kill.
 */
export const remove = async (key: string): Promise<void> => {
  try {
    await AsyncStorage.removeItem(key);
  } catch (err) {
    // biome-ignore lint/suspicious/noConsole: intentional error report for a failed AsyncStorage remove/clear; storage.spec asserts it
    console.error(err);
  }
};

/**
 * Removes something from storage, propagating the error instead of logging it: the
 * removal counterpart of saveJson, for a caller that has to know a removal did not happen.
 *
 * @param key The key to kill.
 */
export const removeOrThrow = async (key: string): Promise<void> => {
  await AsyncStorage.removeItem(key);
};

/**
 * Burn it all to the ground.
 */
export const clear = async (): Promise<void> => {
  try {
    await AsyncStorage.clear();
  } catch (err) {
    // biome-ignore lint/suspicious/noConsole: intentional error report for a failed AsyncStorage remove/clear; storage.spec asserts it
    console.error(err);
  }
};
