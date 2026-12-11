import type { FixtureParams } from '../../../tools/story-contract/src/dsl/index.mts';
import type { Backend } from './backend.mts';

/*
 * `account`: the account a flow starts in, made fresh on the local backend for every flow, so
 * no flow sees another's state. A custodial account is a phone login with a number nobody has
 * used (any number logs in on the local backend, with the code 000000), then the state the
 * scenario's Given steps ask for. The fixture answers what the flow's account flow
 * (account.yaml) needs to log the app in: the kind, the phone number and the session token.
 *
 * Parameters (all text, as the plan has them):
 *   kind         custodial | non-custodial | logged-out (the variant's namespace)
 *   level        1 | 2 (a phone login starts at 1). Not 0: a trial account is a device
 *                account the app makes itself, with no phone login, which this cannot be.
 *   username     a username to set, or `none` (the default: a new account has none)
 *   bitcoinSats  sats to pay into the Bitcoin wallet, over lightning
 * Anything else fails the flow, naming it: a step that asks for state the fixture cannot make
 * yet must not pass against the wrong state.
 */

export type AccountResult = {
  readonly kind: string;
  /** International format: `+50370001234`. */
  readonly phone?: string;
  /** The number without its country code, as the app's phone field takes it. */
  readonly nationalNumber?: string;
  /**
   * The account's session token on the local backend, which account.yaml gives the app on its
   * developer screen: logged in without the login screens. A local backend's token is
   * worthless anywhere else.
   */
  readonly token?: string;
};

export type AccountDeps = {
  readonly backend: Backend;
  /** A national El Salvador mobile number (8 digits, from 7): fresh for every call. */
  readonly newNationalNumber: () => string;
  /** Waits between balance checks while a payment settles. */
  readonly pause: () => Promise<void>;
};

const COUNTRY_CODE = '+503';
const SETTLE_CHECKS = 30;
const LEVELS: Readonly<Record<string, string>> = { '1': 'ONE', '2': 'TWO' };
const KNOWN = new Set(['kind', 'level', 'username', 'bitcoinSats']);

const LOGIN = `mutation login($input: UserLoginInput!) {
  userLogin(input: $input) { authToken errors { message } }
}`;
const WALLETS = '{ me { defaultAccount { wallets { id walletCurrency balance } } } }';
const SET_USERNAME = `mutation username($input: UserUpdateUsernameInput!) {
  userUpdateUsername(input: $input) { errors { message } }
}`;
const INVOICE = `mutation invoice($input: LnInvoiceCreateInput!) {
  lnInvoiceCreate(input: $input) { invoice { paymentRequest } errors { message } }
}`;
const ACCOUNT_ID = `query account($phone: Phone!) { accountDetailsByUserPhone(phone: $phone) { id } }`;
const SET_LEVEL = `mutation level($input: AccountUpdateLevelInput!) {
  accountUpdateLevel(input: $input) { errors { message } }
}`;

type Wallet = { readonly id: string; readonly walletCurrency: string; readonly balance: number };

/** The mutation's payload, failing on the errors it reports. */
const payload = <T,>(data: unknown, key: string): T => {
  const value = (data as Record<string, { errors?: { message: string }[] } & T>)[key];
  const errors = value?.errors ?? [];
  if (value === undefined || errors.length > 0)
    throw new Error(`${key}: ${errors.map((error) => error.message).join('; ') || 'no answer'}`);
  return value;
};

const unsupported = (params: FixtureParams): void => {
  const unknown = Object.keys(params).filter((key) => !KNOWN.has(key));
  if (unknown.length > 0)
    throw new Error(
      `account: no support yet for ${unknown.map((key) => `${key}=${params[key]}`).join(', ')}`,
    );
};

const login = async (backend: Backend, phone: string): Promise<string> =>
  payload<{ authToken: string }>(
    await backend.graphql(null, LOGIN, { input: { phone, code: '000000' } }),
    'userLogin',
  ).authToken;

const btcWallet = async (backend: Backend, token: string): Promise<Wallet> => {
  const data = (await backend.graphql(token, WALLETS)) as {
    me: { defaultAccount: { wallets: Wallet[] } };
  };
  const wallet = data.me.defaultAccount.wallets.find((item) => item.walletCurrency === 'BTC');
  if (wallet === undefined) throw new Error('account: the new account has no Bitcoin wallet');
  return wallet;
};

const setLevel = async (backend: Backend, phone: string, level: string): Promise<void> => {
  if (level === '0')
    throw new Error(
      'account: a trial (Level 0) account is a device account the app creates; a phone account cannot stand in for it',
    );
  const value = LEVELS[level];
  if (value === undefined) throw new Error(`account: no level ${level} (1 or 2)`);
  const data = (await backend.admin(ACCOUNT_ID, { phone })) as {
    accountDetailsByUserPhone: { id: string };
  };
  const accountId = data.accountDetailsByUserPhone.id;
  payload(
    await backend.admin(SET_LEVEL, { input: { accountId, level: value } }),
    'accountUpdateLevel',
  );
};

const setUsername = async (backend: Backend, token: string, username: string): Promise<void> => {
  payload(
    await backend.graphql(token, SET_USERNAME, { input: { username } }),
    'userUpdateUsername',
  );
};

const fund = async (deps: AccountDeps, token: string, sats: string): Promise<void> => {
  const amount = Number(sats);
  if (!Number.isInteger(amount) || amount <= 0)
    throw new Error(`account: bitcoinSats must be a whole number of sats, not "${sats}"`);
  const wallet = await btcWallet(deps.backend, token);
  const { invoice } = payload<{ invoice: { paymentRequest: string } }>(
    await deps.backend.graphql(token, INVOICE, { input: { walletId: wallet.id, amount } }),
    'lnInvoiceCreate',
  );
  await deps.backend.payInvoice(invoice.paymentRequest);
  for (let check = 0; check < SETTLE_CHECKS; check++) {
    if ((await btcWallet(deps.backend, token)).balance >= amount) return;
    await deps.pause();
  }
  throw new Error(`account: ${amount} sats did not arrive`);
};

const custodial = async (deps: AccountDeps, params: FixtureParams): Promise<AccountResult> => {
  const nationalNumber = deps.newNationalNumber();
  const phone = `${COUNTRY_CODE}${nationalNumber}`;
  const token = await login(deps.backend, phone);
  const { level, username = 'none', bitcoinSats } = params;
  if (level !== undefined) await setLevel(deps.backend, phone, level);
  if (username !== 'none') await setUsername(deps.backend, token, username);
  if (bitcoinSats !== undefined) await fund(deps, token, bitcoinSats);
  return { kind: 'custodial', phone, nationalNumber, token };
};

/** The account fixture over a backend. */
export const accountFixture =
  (deps: AccountDeps) =>
  async (params: FixtureParams): Promise<AccountResult> => {
    unsupported(params);
    const { kind } = params;
    if (kind === 'custodial') return custodial(deps, params);
    if (kind === 'logged-out') return { kind };
    if (kind === 'non-custodial')
      throw new Error(
        'account: a non-custodial wallet needs the Breez SDK credentials in the build',
      );
    throw new Error(`account: no kind "${String(kind)}" (custodial, non-custodial or logged-out)`);
  };
