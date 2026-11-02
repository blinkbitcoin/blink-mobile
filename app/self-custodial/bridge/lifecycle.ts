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
  requireSparkTokenIdentifier,
  SparkToken,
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
   * The SDK default cap is 1 sat/vByte, which blocks almost every deposit claim.
   * Track the network-recommended rate plus a small remote-config leeway so
   * automatic claims succeed at normal fees. Coerce to a non-negative integer:
   * BigInt() throws on the fractional values an operator could set remotely.
   */
  const safeLeewaySatPerVbyte = Math.max(0, Math.trunc(leewaySatPerVbyte));
  config.maxDepositClaimFee = MaxFee.create({
    onchain: new MaxOnchainFee.NetworkRecommended({
      leewaySatPerVbyte: BigInt(safeLeewaySatPerVbyte),
    }),
  });

  config.stableBalanceConfig = {
    tokens: [{ label: SparkToken.Label, tokenIdentifier: requireSparkTokenIdentifier() }],
    defaultActiveLabel: undefined,
    thresholdSats: undefined,
    maxSlippageBps: MAX_SLIPPAGE_BPS,
  };

  /**
   * Collect what is needed to exit a payment without the Spark operators as funds arrive,
   * which is the SDK's own default and what the recovery backup exports: a leaf whose chain
   * was never collected cannot be exited until the operators are reachable again, which is
   * the moment the backup exists for. Set here rather than inherited because the cost is
   * real and belongs on the record: a sync waits for a collection pass, so every wallet
   * sync is as slow as the slowest pass, and the lost-send lookup syncs before each of its
   * looks before it will read local history.
   */
  config.exitChainAutoFetchEnabled = true;

  /**
   * No pin on instant (0-conf) deposit claims, which main sets off here for 0.23
   * (`maxInstantDepositClaimFeeBps`). 0.29 has no such field: the `maxDepositClaimFee`
   * cap above also admits an early claim whenever the provider's spread fits under it, so
   * there is no switch that keeps early claims off while that cap stays usable for the
   * claim at maturity. Main's 0.27.1 bump drops the pin for the same reason.
   */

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
