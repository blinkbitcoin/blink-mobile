import type { AccountMode } from '@app/types/account';
import { reportError } from '@app/utils/error-logging';
import { normalizeMnemonic } from '@app/utils/mnemonic';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import {
  type BreezSdkInterface,
  connect,
  defaultConfig,
  MaxFee,
  MaxOnchainFee,
  type Network,
  type Payment,
  type SdkEvent,
  Seed,
} from '@breeztech/breez-sdk-spark-react-native';
import { generateMnemonic, validateMnemonic } from 'bip39';
import Crypto from 'react-native-quick-crypto';

import {
  type LnurlServer,
  MAX_SLIPPAGE_BPS,
  networkLabelFor,
  requireBreezApiKey,
  SparkToken,
  setSparkTokenNetwork,
  sparkTokenIdentifierFor,
  storageDirFor,
} from '../config';
import { startSdkLogger } from '../diagnostics/sdk-log-files';
import { recoverLnurlServerMode } from '../lnurl-server-mode';
import { isCompletedOwnConversionDelivery } from '../mappers/transaction';
import { addSelfCustodialAccountId } from '../storage/account-index';
import { finishPendingStorageRemovals, markStorageForRemoval } from '../storage/storage-removal';

const createSdkConfig = (network: Network, leewaySatPerVbyte: number, lnurlDomain: string) => {
  const config = defaultConfig(network);
  config.apiKey = requireBreezApiKey();
  config.lnurlDomain = lnurlDomain;

  /**
   * The SDK default cap is a fixed 1 sat/vByte (plus 0.1% of the deposit), which
   * blocks claims as soon as on-chain fees rise above it. Track the
   * network-recommended rate plus a small remote-config leeway so automatic claims
   * succeed at normal fees. Coerce to a non-negative integer: BigInt() throws on
   * the fractional values an operator could set remotely.
   *
   * From 0.26 the same cap also admits early claims: the sync loop claims an
   * unconfirmed deposit ahead of maturity whenever the provider's spread fits under
   * this cap, priced as the rate times the SDK's 99 vB claim size. That replaced 0.23's
   * separate `maxInstantDepositClaimFeeBps`, so there is no longer a switch that keeps
   * early claims off while this cap stays usable for the claim at maturity.
   *
   * No proportional part (`proportionalPpm`, 0.27), so the ceiling stays what it was
   * before the SDK could express one. Adding one raises it for every claim, early
   * ones included.
   */
  const safeLeewaySatPerVbyte = Math.max(0, Math.trunc(leewaySatPerVbyte));
  config.maxDepositClaimFee = MaxFee.create({
    onchain: new MaxOnchainFee.NetworkRecommended({
      leewaySatPerVbyte: BigInt(safeLeewaySatPerVbyte),
    }),
  });

  /** No SOCKS5 proxy. `getSparkStatus` runs without the SDK and passes its own, so
   *  bridge/status.ts must change with this. */
  config.proxy = undefined;

  /** Left out where the network has no token: 0.27 refuses to connect with a token
   *  minted on another network, and the dollar-balance gate keeps its surfaces closed. */
  setSparkTokenNetwork(network);
  const tokenIdentifier = sparkTokenIdentifierFor(network);
  if (tokenIdentifier !== null) {
    config.stableBalanceConfig = {
      tokens: [{ label: SparkToken.Label, tokenIdentifier }],
      defaultActiveLabel: undefined,
      thresholdSats: undefined,
      maxSlippageBps: MAX_SLIPPAGE_BPS,
    };
  }

  /**
   * Collect what is needed to exit a payment without the Spark operators as funds arrive,
   * which is the SDK's own default and what the recovery backup exports: a leaf whose chain
   * was never collected cannot be exited until the operators are reachable again, which is
   * the moment the backup exists for. Pinned rather than inherited so a future SDK default
   * cannot switch it off for us. From 0.26 it governs only this background collection: an
   * explicit sync collects and waits for the pass whatever the flag says, so every wallet
   * sync is as slow as the slowest pass either way, and the lost-send lookup syncs before
   * each of its looks before it will read local history.
   */
  config.exitChainAutoFetchEnabled = true;

  return config;
};

type InitSdkParams = {
  mnemonic: string;
  storageDir: string;
  network: Network;
  /** Leeway (sat/vByte) over the network-recommended fee for auto-claiming deposits. */
  leewaySatPerVbyte: number;
  /** The host the SDK registers and resolves Lightning Addresses against. Passed in
   *  rather than derived, so the developer outage switch is visible at the call site
   *  (`useLnurlServer`) instead of reaching into a global from down here. */
  lnurlDomain: string;
};

/**
 * SDK instances per wallet storage directory, still connecting or live. Every one of them
 * writes to the shared log, so a wallet being deleted keeps adding its lines until all of
 * its instances are gone, including a connect that was in flight when the deletion began.
 * Deletion waits for that before cutting the log (`waitForSdkIdle`).
 */
type SdkPresence = {
  connecting: number;
  live: Set<BreezSdkInterface>;
  idleWaiters: (() => void)[];
};
const presenceByStorageDir = new Map<string, SdkPresence>();
const storageDirBySdk = new WeakMap<BreezSdkInterface, string>();

/**
 * Storage directories of wallets being deleted. Waiting for a wallet's SDK to go idle is
 * only a snapshot: a lifecycle that read the mnemonic before the deletion began can still
 * call `initSdk` after it, write the deleted wallet's lines past the log cut and recreate
 * its storage. Retiring the directory first makes `initSdk` refuse it from then on.
 * Account ids are fresh UUIDs on create and restore, so a retired directory is never
 * wanted again in this process; only a deletion that keeps the wallet readmits it.
 */
const retiredStorageDirs = new Set<string>();

export class SdkStorageRetiredError extends Error {
  constructor(storageDir: string) {
    super(`SDK storage ${storageDir} belongs to a wallet being deleted`);
    this.name = 'SdkStorageRetiredError';
  }
}

export const retireSdkStorage = (storageDir: string): void => {
  retiredStorageDirs.add(storageDir);
};

/** For a deletion that stopped before removing the wallet: it is usable again. */
export const readmitSdkStorage = (storageDir: string): void => {
  retiredStorageDirs.delete(storageDir);
};

const refuseIfRetired = (storageDir: string): void => {
  if (retiredStorageDirs.has(storageDir)) throw new SdkStorageRetiredError(storageDir);
};

const presenceFor = (storageDir: string): SdkPresence => {
  let presence = presenceByStorageDir.get(storageDir);
  if (!presence) {
    presence = { connecting: 0, live: new Set(), idleWaiters: [] };
    presenceByStorageDir.set(storageDir, presence);
  }
  return presence;
};

const isIdle = ({ connecting, live }: SdkPresence): boolean => connecting === 0 && live.size === 0;

const notifyIfIdle = (presence: SdkPresence): void => {
  if (!isIdle(presence)) return;
  const waiters = presence.idleWaiters.splice(0);
  for (const resolve of waiters) resolve();
};

/**
 * Resolves true once no SDK instance for `storageDir` is connecting or connected, or false
 * after `timeoutMs`, if one is given: a connect can hang on the network, and a deletion
 * must not hang with it. An instance whose disconnect failed never counts as gone.
 */
export const waitForSdkIdle = (storageDir: string, timeoutMs?: number): Promise<boolean> => {
  const presence = presenceFor(storageDir);
  if (isIdle(presence)) return Promise.resolve(true);
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onIdle = () => {
      if (timer !== undefined) clearTimeout(timer);
      resolve(true);
    };
    if (timeoutMs !== undefined) {
      timer = setTimeout(() => {
        presence.idleWaiters = presence.idleWaiters.filter((waiter) => waiter !== onIdle);
        resolve(false);
      }, timeoutMs);
    }
    presence.idleWaiters.push(onIdle);
  });
};

export const initSdk = async ({
  mnemonic,
  storageDir,
  network,
  leewaySatPerVbyte,
  lnurlDomain,
}: InitSdkParams): Promise<BreezSdkInterface> => {
  const presence = presenceFor(storageDir);
  presence.connecting += 1;
  try {
    // a deleted wallet's leftover storage goes before any SDK connects; never rejects
    await finishPendingStorageRemovals().catch(() => undefined);
    await startSdkLogger();
    const seed = new Seed.Mnemonic({ mnemonic, passphrase: undefined });
    const config = createSdkConfig(network, leewaySatPerVbyte, lnurlDomain);
    // checked at the point of no return: everything above can wait (the sweep, the log lock)
    refuseIfRetired(storageDir);
    const sdk = await connect({ config, seed, storageDir });
    presence.live.add(sdk);
    storageDirBySdk.set(sdk, storageDir);
    return sdk;
  } finally {
    presence.connecting -= 1;
    notifyIfIdle(presence);
  }
};

export const disconnectSdk = async (sdk: BreezSdkInterface): Promise<void> => {
  await sdk.disconnect();
  const storageDir = storageDirBySdk.get(sdk);
  if (storageDir === undefined) return;
  const presence = presenceFor(storageDir);
  presence.live.delete(sdk);
  notifyIfIdle(presence);
};

/** The payment an event carries, when it carries one. */
const paymentOfEvent = (event: SdkEvent): Payment | undefined => {
  const inner: unknown = 'inner' in event ? event.inner : undefined;
  if (!inner || typeof inner !== 'object' || !('payment' in inner)) return undefined;
  return (inner as { payment: Payment }).payment;
};

/**
 * Up to 0.31 the SDK kept every event about a conversion's legs from the app. From 0.32 it
 * lets through those of a completed transfer's delivery, which the app would take for a
 * payment received: kept from it as before.
 */
const isOwnConversionDeliveryEvent = (event: SdkEvent): boolean => {
  const payment = paymentOfEvent(event);
  return payment !== undefined && isCompletedOwnConversionDelivery(payment);
};

export const addSdkEventListener = (
  sdk: BreezSdkInterface,
  onEvent: (event: SdkEvent) => Promise<void>,
) =>
  sdk.addEventListener({
    onEvent: async (event) => {
      if (isOwnConversionDeliveryEvent(event)) return;
      await onEvent(event);
    },
  });

export const removeSdkEventListener = (sdk: BreezSdkInterface, listenerId: string) =>
  sdk.removeEventListener(listenerId);

/**
 * Undoes the mnemonic write when the rest of create or restore fails.
 *
 * A rollback that could not finish leaves key material under an account id that
 * never entered the app's index, so nothing in the UI can reach it to try again.
 * Reported rather than thrown: the caller is already failing for its own reason
 * and that is the error the user should see.
 */
const rollbackStoredMnemonic = async (accountId: string): Promise<void> => {
  const removed = await KeyStoreWrapper.deleteMnemonicForAccount(accountId);
  if (removed) return;

  reportError(
    'Wallet rollback',
    new Error('Failed to remove the mnemonic of an account that never registered'),
  );
};

export const selfCustodialCreateWallet = async (
  accountId: string,
  network: Network,
): Promise<void> => {
  const mnemonic = generateMnemonic(128, (size: number) => Buffer.from(Crypto.randomBytes(size)));
  if (!mnemonic) throw new Error('Failed to generate mnemonic');

  const stored = await KeyStoreWrapper.setMnemonicForAccount(accountId, mnemonic);
  if (!stored) throw new Error('Failed to store mnemonic');

  /** Mirror the restore path: a failure after the phrase is written would otherwise leave
   *  orphaned key material in the keychain for an account that never finished registering. */
  try {
    const labelled = await KeyStoreWrapper.setMnemonicNetworkForAccount(
      accountId,
      networkLabelFor(network),
    );
    if (!labelled) throw new Error('Failed to store mnemonic network');
    await addSelfCustodialAccountId(accountId);
  } catch (err) {
    await rollbackStoredMnemonic(accountId);
    throw err;
  }
};

type RestoreWalletParams = {
  accountId: string;
  mnemonic: string;
  network: Network;
  /** Leeway (sat/vByte) over the network-recommended fee for auto-claiming deposits. */
  leewaySatPerVbyte: number;
  /** Both halves are needed here: the domain to connect with, and the base URL to ask
   *  for the mode this wallet already holds. */
  lnurlServer: LnurlServer;
};

type RestoredWallet = {
  /** The mode the LNURL server holds for this wallet, or null when it holds none. Read
   *  here because this is the one moment the wallet is connected and able to sign. */
  serverMode: AccountMode | null;
  /** False when the server could not be asked at all, which is not the same as it
   *  answering "none": a stored Anon may be sitting behind an unanswered request, and
   *  assuming Enhanced would push it away. */
  isServerModeKnown: boolean;
};

/** How long a restore waits for its SDK to connect. The restore holds the app-wide
 *  restore lock, so a connect that hangs on the network must not hold it for good. */
export const RESTORE_CONNECT_TIMEOUT_MS = 60_000;

export class RestoreConnectTimeoutError extends Error {
  constructor() {
    super(`SDK connect did not answer within ${RESTORE_CONNECT_TIMEOUT_MS}ms`);
    this.name = 'RestoreConnectTimeoutError';
  }
}

/**
 * The restore's connect, given up after `RESTORE_CONNECT_TIMEOUT_MS`. The native connect
 * cannot be cancelled, so a given-up one is retired instead: a connect that has not yet
 * reached its point of no return is refused, one that answers late is disconnected, and
 * the storage it may have written is marked for removal at the next launch. Its account
 * id is never registered, and the next attempt gets a fresh one, so letting the restore
 * lock go while the native connect may still finish cannot provision a second account.
 */
const initRestoreSdk = async (params: InitSdkParams): Promise<BreezSdkInterface> => {
  const connecting = initSdk(params);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RestoreConnectTimeoutError()), RESTORE_CONNECT_TIMEOUT_MS);
  });
  try {
    return await Promise.race([connecting, timedOut]);
  } catch (err) {
    if (err instanceof RestoreConnectTimeoutError) {
      retireSdkStorage(params.storageDir);
      connecting.then(disconnectSdk).catch(() => undefined);
      await markStorageForRemoval(params.storageDir).catch((markErr) =>
        reportError('Wallet restore storage removal', markErr),
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

export const selfCustodialRestoreWallet = async ({
  accountId,
  mnemonic,
  network,
  leewaySatPerVbyte,
  lnurlServer,
}: RestoreWalletParams): Promise<RestoredWallet> => {
  const normalized = normalizeMnemonic(mnemonic);
  if (!validateMnemonic(normalized)) {
    throw new Error('Invalid BIP39 mnemonic');
  }

  const stored = await KeyStoreWrapper.setMnemonicForAccount(accountId, normalized);
  if (!stored) throw new Error('Failed to store mnemonic');

  try {
    const labelled = await KeyStoreWrapper.setMnemonicNetworkForAccount(
      accountId,
      networkLabelFor(network),
    );
    if (!labelled) throw new Error('Failed to store mnemonic network');
    const sdk = await initRestoreSdk({
      mnemonic: normalized,
      storageDir: storageDirFor(accountId, network),
      network,
      leewaySatPerVbyte,
      lnurlDomain: lnurlServer.domain,
    });
    /** An unreachable server must not fail the restore: the wallet itself is whole. */
    const recovered = await recoverLnurlServerMode({
      sdk,
      serverUrl: lnurlServer.serverUrl,
    })
      .then((serverMode) => ({ serverMode, isServerModeKnown: true }))
      .catch((err) => {
        reportError('Wallet restore mode recovery', err);
        return { serverMode: null, isServerModeKnown: false };
      });
    await disconnectSdk(sdk);
    await addSelfCustodialAccountId(accountId);
    return recovered;
  } catch (err) {
    await rollbackStoredMnemonic(accountId);
    reportError('Wallet restore', err);
    throw err;
  }
};
