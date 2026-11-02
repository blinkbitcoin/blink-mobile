import type { AccountMode } from '@app/types/account';
import { reportError } from '@app/utils/error-logging';
import { normalizeMnemonic } from '@app/utils/mnemonic';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import {
  type BreezSdkInterface,
  connect,
  defaultConfig,
  initLogging,
  MaxFee,
  MaxOnchainFee,
  type Network,
  type SdkEvent,
  Seed,
} from '@breeztech/breez-sdk-spark-react-native';
import { generateMnemonic, validateMnemonic } from 'bip39';
import Crypto from 'react-native-quick-crypto';

import {
  lnurlDomainFor,
  lnurlServerUrlFor,
  MAX_SLIPPAGE_BPS,
  networkLabelFor,
  requireBreezApiKey,
  SparkToken,
  setSparkTokenNetwork,
  sparkTokenIdentifierFor,
  storageDirFor,
} from '../config';
import { recoverLnurlServerMode } from '../lnurl-server-mode';
import { createSdkLogListener } from '../logging';
import { addSelfCustodialAccountId } from '../storage/account-index';

const initializeLogging = (() => {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    try {
      initLogging(undefined, createSdkLogListener(), undefined);
    } catch {
      // initLogging can fail if called after SDK state changes; non-fatal
    }
  };
})();

const createSdkConfig = (network: Network, leewaySatPerVbyte: number) => {
  const config = defaultConfig(network);
  config.apiKey = requireBreezApiKey();
  config.lnurlDomain = lnurlDomainFor(network);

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
};

export const initSdk = async ({
  mnemonic,
  storageDir,
  network,
  leewaySatPerVbyte,
}: InitSdkParams): Promise<BreezSdkInterface> => {
  initializeLogging();
  const seed = new Seed.Mnemonic({ mnemonic, passphrase: undefined });
  const config = createSdkConfig(network, leewaySatPerVbyte);
  return connect({ config, seed, storageDir });
};

export const disconnectSdk = async (sdk: BreezSdkInterface): Promise<void> => {
  await sdk.disconnect();
};

export const addSdkEventListener = (
  sdk: BreezSdkInterface,
  onEvent: (event: SdkEvent) => Promise<void>,
) => sdk.addEventListener({ onEvent });

export const removeSdkEventListener = (sdk: BreezSdkInterface, listenerId: string) =>
  sdk.removeEventListener(listenerId);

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
    await KeyStoreWrapper.deleteMnemonicForAccount(accountId);
    throw err;
  }
};

type RestoreWalletParams = {
  accountId: string;
  mnemonic: string;
  network: Network;
  /** Leeway (sat/vByte) over the network-recommended fee for auto-claiming deposits. */
  leewaySatPerVbyte: number;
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

export const selfCustodialRestoreWallet = async ({
  accountId,
  mnemonic,
  network,
  leewaySatPerVbyte,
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
    const sdk = await initSdk({
      mnemonic: normalized,
      storageDir: storageDirFor(accountId, network),
      network,
      leewaySatPerVbyte,
    });
    /** An unreachable server must not fail the restore: the wallet itself is whole. */
    const recovered = await recoverLnurlServerMode({
      sdk,
      serverUrl: lnurlServerUrlFor(network),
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
    await KeyStoreWrapper.deleteMnemonicForAccount(accountId);
    reportError('Wallet restore', err);
    throw err;
  }
};
