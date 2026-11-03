import { recordAppError } from '@app/utils/error-reporting';
import { normalizeMnemonic } from '@app/utils/mnemonic';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import AsyncStorage from '@react-native-async-storage/async-storage';

const ACCOUNT_INDEX_KEY = 'selfCustodialAccountIndex';
const LEGACY_ID_LIST_KEY = 'selfCustodialAccountIds';

export type SelfCustodialAccountEntry = {
  id: string;
  lightningAddress: string | null;
};

export const StorageReadStatus = {
  Ok: 'ok',
  ReadFailed: 'read-failed',
} as const;

export type StorageReadStatus = (typeof StorageReadStatus)[keyof typeof StorageReadStatus];

type StorageReadFailed = {
  status: typeof StorageReadStatus.ReadFailed;
  error: Error;
};

export type ReadIndexResult =
  | { status: typeof StorageReadStatus.Ok; entries: SelfCustodialAccountEntry[] }
  | StorageReadFailed;

export type FindMnemonicResult =
  | { status: typeof StorageReadStatus.Ok; id: string | null }
  | StorageReadFailed;

const isEntry = (value: unknown): value is SelfCustodialAccountEntry => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string') return false;
  if (candidate.lightningAddress !== null && typeof candidate.lightningAddress !== 'string') {
    return false;
  }
  return true;
};

const toReadFailed = (err: unknown): ReadIndexResult => {
  const error = err instanceof Error ? err : new Error(`Account index read failed: ${err}`);
  // Registry read failures can wipe account bookkeeping; never downgrade them
  // even when the message looks connectivity-shaped ("AsyncStorage unavailable").
  recordAppError(error, { alwaysRecord: true });
  return { status: StorageReadStatus.ReadFailed, error };
};

const readIndex = async (): Promise<ReadIndexResult> => {
  try {
    const raw = await AsyncStorage.getItem(ACCOUNT_INDEX_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      const entries = Array.isArray(parsed) ? parsed.filter(isEntry) : [];
      return { status: StorageReadStatus.Ok, entries };
    }

    // One-shot migration from the legacy id-only list.
    const legacyRaw = await AsyncStorage.getItem(LEGACY_ID_LIST_KEY);
    if (!legacyRaw) return { status: StorageReadStatus.Ok, entries: [] };

    const legacyParsed: unknown = JSON.parse(legacyRaw);
    if (!Array.isArray(legacyParsed)) {
      return { status: StorageReadStatus.Ok, entries: [] };
    }

    const migrated: SelfCustodialAccountEntry[] = legacyParsed
      .filter((id): id is string => typeof id === 'string')
      .map((id) => ({ id, lightningAddress: null }));
    await AsyncStorage.setItem(ACCOUNT_INDEX_KEY, JSON.stringify(migrated));

    return { status: StorageReadStatus.Ok, entries: migrated };
  } catch (err) {
    return toReadFailed(err);
  }
};

const writeIndex = async (entries: SelfCustodialAccountEntry[]): Promise<void> => {
  await AsyncStorage.setItem(ACCOUNT_INDEX_KEY, JSON.stringify(entries));
};

export const listSelfCustodialAccounts = async (): Promise<ReadIndexResult> => readIndex();

export const StoredWalletPresence = {
  Present: 'present',
  Absent: 'absent',
  /** The index could not be read, so this device may or may not hold a wallet. */
  Unknown: 'unknown',
} as const;

export type StoredWalletPresence = (typeof StoredWalletPresence)[keyof typeof StoredWalletPresence];

/**
 * Whether this device still holds a self-custodial wallet, with "could not tell" kept as
 * its own answer rather than folded into either of the other two.
 *
 * Two callers ask this and lean opposite ways on an unreadable index, both deliberately: a
 * logout keeps the app lock on an answer it could not get, and a sessionless cold start
 * lands on the landing screen. Sharing a boolean would force one of those biases on the
 * other, so what is shared is the reading, and each caller names its own bias at the point
 * it applies it. That is also what keeps the two from drifting apart as this read changes.
 */
export const readStoredWalletPresence = async (): Promise<StoredWalletPresence> => {
  const wallets = await listSelfCustodialAccounts();
  if (wallets.status === StorageReadStatus.ReadFailed) return StoredWalletPresence.Unknown;

  return wallets.entries.length > 0 ? StoredWalletPresence.Present : StoredWalletPresence.Absent;
};

/**
 * The Lightning Address last known for an account, or null when none is recorded or the
 * index cannot be read.
 *
 * An address is a name a server answers for, not device state: it keeps working for
 * payers whether or not this device can currently ask about it. Reading the recorded one
 * is therefore what lets the wallet go on offering an address while the LNURL server is
 * unreachable, instead of hiding it as though it had been given up.
 */
export const getSelfCustodialLightningAddress = async (id: string): Promise<string | null> => {
  const result = await readIndex();
  if (result.status === StorageReadStatus.ReadFailed) return null;
  return result.entries.find((entry) => entry.id === id)?.lightningAddress ?? null;
};

export const addSelfCustodialAccountId = async (id: string): Promise<void> => {
  const result = await readIndex();
  if (result.status === StorageReadStatus.ReadFailed) return;
  if (result.entries.some((e) => e.id === id)) return;

  await writeIndex([...result.entries, { id, lightningAddress: null }]);
};

export const removeSelfCustodialAccountId = async (id: string): Promise<void> => {
  const result = await readIndex();
  if (result.status === StorageReadStatus.ReadFailed) return;

  const next = result.entries.filter((e) => e.id !== id);
  if (next.length === result.entries.length) return;

  await writeIndex(next);
};

export const setSelfCustodialLightningAddress = async (
  id: string,
  lightningAddress: string | null,
): Promise<void> => {
  const result = await readIndex();
  if (result.status === StorageReadStatus.ReadFailed) return;

  const idx = result.entries.findIndex((e) => e.id === id);
  if (idx === -1) return;
  if (result.entries[idx].lightningAddress === lightningAddress) return;

  const next = [...result.entries];
  next[idx] = { ...next[idx], lightningAddress };
  await writeIndex(next);
};

export const findSelfCustodialAccountByMnemonic = async (
  mnemonic: string,
): Promise<FindMnemonicResult> => {
  const result = await readIndex();
  if (result.status === StorageReadStatus.ReadFailed) {
    return { status: StorageReadStatus.ReadFailed, error: result.error };
  }

  const normalized = normalizeMnemonic(mnemonic);
  for (const entry of result.entries) {
    const stored = await KeyStoreWrapper.getMnemonicForAccount(entry.id);
    if (stored && normalizeMnemonic(stored) === normalized) {
      return { status: StorageReadStatus.Ok, id: entry.id };
    }
  }

  return { status: StorageReadStatus.Ok, id: null };
};
