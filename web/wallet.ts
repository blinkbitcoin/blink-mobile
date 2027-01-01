// The Breez wallet library, played: a new wallet with nothing in it, kept in this page and
// reaching no network. The kinds, errors and requests are the phone package's own, so the
// app's checks on them hold; what the app asks of a wallet is answered here, and a call nobody
// wrote an answer for fails by name.

import { files, store, strict } from '@blinkbitcoin/story-contract/web-app/phone';
import * as library from '@breeztech/breez-sdk-spark-react-native/lib/module/generated/breez_sdk_spark.js';
import { addressOf, depositAddress, madeFrom } from './address.ts';

export * from '@breeztech/breez-sdk-spark-react-native/lib/module/generated/breez_sdk_spark.js';

const wallets = store('wallet');
const identityOf = (mnemonic: string): string => `02${madeFrom(`identity ${mnemonic}`)}`;

type Method = { tag: string; inner?: { newAddress?: boolean } };
type Label = { tag: string; inner?: { label: string } };
type Seed = { inner?: { mnemonic?: string } };
type Payment = {
  readonly paymentRequest: { readonly inner: { readonly input: string } };
  readonly amount?: bigint;
};
const BITCOIN_ADDRESS = /^(?:bc1|tb1|bcrt1|[123mn])/;
/** The least a transaction carries to an address, in sats. */
const DUST = 294n;

type Contact = { id: string; name: string; paymentIdentifier: string };
type Kept = {
  addresses: number;
  label?: string;
  username?: string;
  contacts: Contact[];
};

const kept = (id: string) => ({
  read: (): Kept => JSON.parse(wallets.get(id) ?? '{"addresses":0,"contacts":[]}'),
  change: (change: Partial<Kept>) =>
    wallets.set(id, JSON.stringify({ ...kept(id).read(), ...change })),
});

const SECOND = 1000;
const now = () => BigInt(Math.floor(Date.now() / SECOND));

/** Currencies with their price for one bitcoin; no story reads the exact amounts. */
const RATES: Record<string, [name: string, value: number, symbol: string]> = {
  USD: ['US Dollar', 97_000, '$'],
  EUR: ['Euro', 89_000, '€'],
  GBP: ['British Pound', 76_000, '£'],
  CHF: ['Swiss Franc', 83_000, 'CHF'],
  SVC: ['Salvadoran Colón', 848_750, '₡'],
  CRC: ['Costa Rican Colón', 49_000_000, '₡'],
};

const invoice = (seed: string) => addressOf(seed, 'lnbcrt1p', 240);

const openWallet = (mnemonic: string, domain: string) => {
  const identity = identityOf(mnemonic);
  const state = kept(identity);
  const listeners = new Map<string, { onEvent: (event: unknown) => unknown }>();
  const refuse = (kind: string, text: string) => new library.SdkError[kind](text);
  const lightningAddress = (username: string) => ({
    username,
    description: `Pay to ${username}@${domain}`,
    lightningAddress: `${username}@${domain}`,
    lnurl: {
      url: `https://${domain}/lnurlp/${username}`,
      bech32: addressOf(username, 'lnurl1', 60),
    },
  });
  const contact = (found: Contact) => ({ ...found, createdAt: now(), updatedAt: now() });

  return strict('the played wallet', {
    addEventListener: async (listener: { onEvent: (event: unknown) => unknown }) => {
      const id = `listener-${listeners.size}-${Date.now()}`;
      listeners.set(id, listener);
      setTimeout(() => listener.onEvent(new library.SdkEvent.Synced()), 0);
      return id;
    },
    removeEventListener: async (id: string) => listeners.delete(id),
    disconnect: async () => listeners.clear(),
    uniffiDestroy: () => listeners.clear(),
    getInfo: async () => ({
      identityPubkey: identity,
      balanceSats: 0n,
      tokenBalances: new Map(),
      recoverableFundsSats: 0n,
      lastSyncError: undefined,
      lastSyncedAt: now(),
    }),
    syncWallet: async () => ({}),
    listPayments: async () => ({ payments: [] }),
    getPayment: async () => {
      throw refuse('InvalidInput', 'Not found');
    },
    listUnclaimedDeposits: async () => ({ deposits: [] }),
    recommendedFees: async () => ({
      fastestFee: 3n,
      halfHourFee: 2n,
      hourFee: 1n,
      economyFee: 1n,
      minimumFee: 1n,
    }),
    receivePayment: async ({ paymentMethod }: { paymentMethod: Method }) => {
      const { tag, inner = {} } = paymentMethod;
      const answer = (paymentRequest: string) => ({
        paymentRequest,
        fee: 0n,
        crossChainInfo: undefined,
      });
      if (tag === 'Bolt11Invoice') return answer(invoice(`${identity} ${Date.now()}`));
      if (tag === 'SparkAddress') return answer(addressOf(identity, 'sparkrt1', 58));
      if (tag !== 'BitcoinAddress') throw refuse('Generic', `the played wallet has no ${tag}`);
      if (inner.newAddress) state.change({ addresses: state.read().addresses + 1 });
      return answer(depositAddress(`${identity} ${state.read().addresses}`));
    },
    getUserSettings: async () => ({
      sparkPrivateModeEnabled: false,
      stableBalanceActiveLabel: state.read().label,
      sparkMasterIdentityPublicKey: undefined,
    }),
    updateUserSettings: async ({
      stableBalanceActiveLabel: label,
    }: {
      stableBalanceActiveLabel?: Label;
    }) => {
      if (label) state.change({ label: label.tag === 'Set' ? label.inner?.label : undefined });
    },
    getLightningAddress: async () => {
      const { username } = state.read();
      return username ? lightningAddress(username) : undefined;
    },
    checkLightningAddressAvailable: async ({ username }: { username: string }) =>
      !wallets.get(`taken:${username}`),
    registerLightningAddress: async ({ username }: { username: string }) => {
      wallets.set(`taken:${username}`, identity);
      state.change({ username });
      return lightningAddress(username);
    },
    signMessage: async ({ message }: { message: string }) => ({
      pubkey: identity,
      signature: madeFrom(`${identity} ${message}`),
    }),
    listContacts: async ({ offset = 0, limit = 100 }: { offset?: number; limit?: number }) =>
      state
        .read()
        .contacts.slice(offset, offset + limit)
        .map(contact),
    addContact: async ({ name, paymentIdentifier }: Contact) => {
      const { contacts } = state.read();
      const added = { id: `contact-${contacts.length + 1}`, name, paymentIdentifier };
      state.change({ contacts: [...contacts, added] });
      return contact(added);
    },
    updateContact: async ({ id, name, paymentIdentifier }: Contact) => {
      const changed = { id, name, paymentIdentifier };
      const contacts = state.read().contacts.map((one) => (one.id === id ? changed : one));
      state.change({ contacts });
      return contact(changed);
    },
    deleteContact: async (id: string) =>
      state.change({ contacts: state.read().contacts.filter((one) => one.id !== id) }),
    fetchConversionLimits: async () => ({ minFromAmount: 1000n, minToAmount: 1000n }),
    listFiatCurrencies: async () => ({
      currencies: Object.entries(RATES).map(([id, [name, , grapheme]]) => ({
        id,
        info: {
          name,
          fractionSize: 2,
          spacing: undefined,
          symbol: { grapheme, template: undefined, rtl: undefined, position: undefined },
          uniqSymbol: undefined,
          localizedName: [],
          localeOverrides: [],
        },
      })),
    }),
    listFiatRates: async () => ({
      rates: Object.entries(RATES).map(([coin, [, value]]) => ({ coin, value })),
    }),
    parse: async (input: string) => {
      throw refuse('InvalidInput', `Unrecognized input type: ${input}`);
    },
    // Nothing to pay with: what a real wallet says of any amount it could send.
    prepareSendPayment: async ({ paymentRequest, amount }: Payment) => {
      if (BITCOIN_ADDRESS.test(paymentRequest.inner.input) && (amount ?? DUST) < DUST)
        throw refuse('InvalidInput', `Amount is below the dust limit: ${amount}`);
      throw new library.SdkError.InsufficientFunds();
    },
    prepareLnurlPay: async () => {
      throw new library.SdkError.InsufficientFunds();
    },
  });
};

const wordsOf = (seed?: Seed): string => seed?.inner?.mnemonic ?? '';

export const connect = async ({
  config,
  seed,
}: {
  config: { lnurlDomain?: string };
  seed?: Seed;
}) => openWallet(wordsOf(seed), config.lnurlDomain ?? '');

/** The library's own defaults; the app sets what it cares about on top. */
export const defaultConfig = (network: number) => ({ network, syncIntervalSecs: 60 });

export const defaultExternalSigners = (mnemonic: string) => {
  const identity = identityOf(mnemonic);
  const bytes = Uint8Array.from({ length: identity.length / 2 }, (_, at) =>
    Number.parseInt(identity.slice(at * 2, at * 2 + 2), 16),
  );
  const signer = {
    getIdentityPublicKey: async () => ({ bytes: bytes.buffer }),
    uniffiDestroy: () => {},
  };
  return { breezSigner: signer, sparkSigner: signer };
};

/** The library's log file, which the app shares with support: opened at once, as the real one. */
export const initLogging = (folder?: string) => {
  if (folder !== undefined) void files.appendFile(`${folder}/sdk.log`, 'the played wallet\n');
};
export const getSparkStatus = async () => ({
  status: library.ServiceStatus.Operational,
  lastUpdated: now(),
});
