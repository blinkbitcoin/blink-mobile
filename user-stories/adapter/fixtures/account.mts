import type { FixtureParams } from '@blinkbitcoin/story-contract/dsl';
import catalog from './catalog.mts';
import type { Backend } from './internal/backend.mts';
import { COUNTRY_CODE, login, payload, setUsername } from './internal/blink-api.mts';
import { totpCode } from './internal/totp.mts';
import { claimEmail, claimUsername, PAY, payContacts, usernamesOf, userWallet } from './people.mts';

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
 *   username     a username to set, or `none` (the default: a new account has none); an
 *                earlier test account holding it is deleted first (people.mts)
 *   freeUsername a username the flow is to find free: the test account holding it is deleted
 *   freeEmail    an email address the flow is to find free, the same way (people.mts)
 *   bitcoinSats  sats to pay into the Bitcoin wallet, over lightning (a received transaction)
 *   usdCents     cents to pay into the Dollar wallet, over lightning
 *   contacts     usernames, comma-separated, the account has paid a sat each, so they are
 *                its contacts; each is the one user of that name (people.mts). The sats
 *                they take are paid in first, so the balance is still `bitcoinSats`.
 *   restored     true: a non-custodial wallet restored from a recovery phrase through the
 *                app's restore screens, where the default is a new one (account.yaml)
 *   twoFactor    true: two-factor authentication is on for the account, switched on as a
 *                person does it: the backend's setup key, then the code an authenticator
 *                shows for it. The login from before stays good, so the flow starts logged
 *                in; the key is thrown away, so no code the flow types is ever right.
 * Anything else fails the flow, naming it: a step that asks for state the fixture cannot make
 * yet must not pass against the wrong state.
 */

export type AccountResult = {
  readonly kind: string;
  /** A non-custodial wallet's mode, which account.yaml picks as it makes it. */
  readonly mode?: string;
  /** International format: `+50370001234`. */
  readonly phone?: string;
  /** The number without its country code, as the app's phone field takes it. */
  readonly nationalNumber?: string;
  /**
   * The account's session token on the local backend, which account.yaml starts the
   * app with: logged in without the login screens. A local backend's token is
   * worthless anywhere else.
   */
  readonly token?: string;
  /** Session token of a second custodial profile to save on the device before creating a non-custodial wallet. */
  readonly extraToken?: string;
  /** Comma-separated contacts for account.yaml to seed into a non-custodial wallet. */
  readonly contacts?: string;
  /** 'true' when account.yaml should upgrade the trial Level 0 account to Level 1 via local SMS. */
  readonly upgradeToLevel1?: string;
  /** Username override for account.yaml to set on a non-custodial wallet. */
  readonly username?: string;
  /** 'true' when account.yaml should open the Primary tab navigator while logged out. */
  readonly loggedOutTabs?: string;
  /** Dev scenario key to apply on DeveloperScreen for a non-custodial wallet (balances / Spark dollar). */
  readonly devScenario?: string;
  /** 'true' when account.yaml should restore the non-custodial wallet from a phrase instead of making a new one. */
  readonly restored?: string;
};

export type AccountDeps = {
  readonly backend: Backend;
  /** A national El Salvador mobile number (8 digits, from 7): fresh for every call. */
  readonly newNationalNumber: () => string;
  /** Waits between balance checks while a payment settles. */
  readonly pause: () => Promise<void>;
  /** The time, in milliseconds: an authenticator's code depends on it. */
  readonly now: () => number;
};

const SETTLE_CHECKS = 30;
/** What the quiz payer is given, once for each fixture service: a reward is a few sats. */
const QUIZ_PAYER_SATS = 100_000;
const LEVELS: Readonly<Record<string, string>> = { '1': 'ONE', '2': 'TWO' };
/** The parameters it takes: the catalog's, which propose holds steps to. */
const KNOWN: ReadonlySet<string> = new Set(Object.keys(catalog.account.params));
const WALLETS = '{ me { defaultAccount { wallets { id walletCurrency balance } } } }';
const INVOICES = {
  BTC: `mutation invoice($input: LnInvoiceCreateInput!) {
  lnInvoiceCreate(input: $input) { invoice { paymentRequest } errors { message } }
}`,
  USD: `mutation usdInvoice($input: LnUsdInvoiceCreateInput!) {
  lnUsdInvoiceCreate(input: $input) { invoice { paymentRequest } errors { message } }
}`,
} as const;

type Currency = keyof typeof INVOICES;
const ACCOUNT_ID = `query account($phone: Phone!) { accountDetailsByUserPhone(phone: $phone) { id } }`;
const SET_LEVEL = `mutation level($input: AccountUpdateLevelInput!) {
  accountUpdateLevel(input: $input) { errors { message } }
}`;

const TOTP_START = `mutation totpStart {
  userTotpRegistrationInitiate { totpRegistrationId totpSecret errors { message } }
}`;
const TOTP_CONFIRM = `mutation totpConfirm($input: UserTotpRegistrationValidateInput!) {
  userTotpRegistrationValidate(input: $input) { me { totpEnabled } errors { message } }
}`;

type Wallet = { readonly id: string; readonly walletCurrency: string; readonly balance: number };

const unsupported = (params: FixtureParams): void => {
  const unknown = Object.keys(params).filter((key) => !KNOWN.has(key));
  if (unknown.length > 0)
    throw new Error(
      `account: no support yet for ${unknown.map((key) => `${key}=${params[key]}`).join(', ')}`,
    );
};

const walletOf = async (backend: Backend, token: string, currency: Currency): Promise<Wallet> => {
  const data = (await backend.graphql(token, WALLETS)) as {
    me: { defaultAccount: { wallets: Wallet[] } };
  };
  const wallet = data.me.defaultAccount.wallets.find((item) => item.walletCurrency === currency);
  if (wallet === undefined) throw new Error(`account: the new account has no ${currency} wallet`);
  return wallet;
};

const setLevel = async (backend: Backend, phone: string, level: string): Promise<void> => {
  const value = LEVELS[level];
  if (value === undefined) throw new Error(`account: no level ${level} (0, 1 or 2)`);
  const data = (await backend.admin(ACCOUNT_ID, { phone })) as {
    accountDetailsByUserPhone: { id: string };
  };
  const accountId = data.accountDetailsByUserPhone.id;
  payload(
    await backend.admin(SET_LEVEL, { input: { accountId, level: value } }),
    'accountUpdateLevel',
  );
};

/** A whole, positive amount of the parameter, or none when it is absent. */
const amountOf = (params: FixtureParams, key: string): number => {
  const raw = params[key];
  if (raw === undefined) return 0;
  const amount = Number(raw);
  if (!Number.isInteger(amount) || amount <= 0)
    throw new Error(`account: ${key} must be a whole number above zero, not "${raw}"`);
  return amount;
};

const MUTATIONS: Readonly<Record<Currency, string>> = {
  BTC: 'lnInvoiceCreate',
  USD: 'lnUsdInvoiceCreate',
};

/** Pays the amount (sats, or cents) into the wallet over lightning, and waits for it. */
const fund = async (
  deps: AccountDeps,
  token: string,
  { currency, amount }: { readonly currency: Currency; readonly amount: number },
): Promise<void> => {
  const wallet = await walletOf(deps.backend, token, currency);
  const { invoice } = payload<{ invoice: { paymentRequest: string } }>(
    await deps.backend.graphql(token, INVOICES[currency], {
      input: { walletId: wallet.id, amount },
    }),
    MUTATIONS[currency],
  );
  await deps.backend.payInvoice(invoice.paymentRequest);
  for (let check = 0; check < SETTLE_CHECKS; check++) {
    if ((await walletOf(deps.backend, token, currency)).balance >= wallet.balance + amount) return;
    await deps.pause();
  }
  throw new Error(`account: ${amount} ${currency === 'BTC' ? 'sats' : 'cents'} did not arrive`);
};

/** The money and contacts the parameters ask for: the contacts' sats paid in with the rest. */
const fill = async (deps: AccountDeps, token: string, params: FixtureParams): Promise<void> => {
  const contacts = usernamesOf(params.contacts ?? '');
  const sats = amountOf(params, 'bitcoinSats') + contacts.length;
  const cents = amountOf(params, 'usdCents');
  if (sats > 0) await fund(deps, token, { currency: 'BTC', amount: sats });
  if (cents > 0) await fund(deps, token, { currency: 'USD', amount: cents });
  if (contacts.length > 0) {
    const walletId = (await walletOf(deps.backend, token, 'BTC')).id;
    await payContacts(deps, { token, walletId }, contacts);
  }
};

/** Two-factor authentication on, the way the app's own setup screens do it. */
const turnTwoFactorOn = async (deps: AccountDeps, token: string): Promise<void> => {
  const { totpRegistrationId, totpSecret } = payload<{
    totpRegistrationId: string;
    totpSecret: string;
  }>(await deps.backend.graphql(token, TOTP_START), 'userTotpRegistrationInitiate');
  const { me } = payload<{ me: { totpEnabled: boolean } | null }>(
    await deps.backend.graphql(token, TOTP_CONFIRM, {
      input: {
        totpCode: totpCode(totpSecret, deps.now()),
        totpRegistrationId,
        authToken: token,
      },
    }),
    'userTotpRegistrationValidate',
  );
  if (!me?.totpEnabled) throw new Error('account: two-factor did not come on');
};

/** Gives the account that pays the quiz rewards money, as another user sending it some. */
const fillQuizPayer = async (deps: AccountDeps): Promise<void> => {
  const recipientWalletId = await deps.backend.completeQuizPayer();
  const token = await login(deps.backend, `${COUNTRY_CODE}${deps.newNationalNumber()}`);
  await fund(deps, token, { currency: 'BTC', amount: QUIZ_PAYER_SATS });
  const { id: walletId } = await walletOf(deps.backend, token, 'BTC');
  payload(
    await deps.backend.graphql(token, PAY, {
      input: { walletId, recipientWalletId, amount: QUIZ_PAYER_SATS },
    }),
    'intraLedgerPaymentSend',
  );
};

/** Does the work on the first call and never again; a call that failed is made anew. */
const once = (work: () => Promise<void>): (() => Promise<void>) => {
  let done: Promise<void> | null = null;
  return () => {
    done ??= work().catch((error: unknown) => {
      done = null;
      throw error;
    });
    return done;
  };
};

const custodial = async (
  deps: AccountDeps,
  quizPayer: () => Promise<void>,
  params: FixtureParams,
): Promise<AccountResult> => {
  const { level, username = 'none' } = params;
  if (level === '0' && params.twoFactor === 'true')
    throw new Error(
      'account: no two-factor for a Level 0 trial account yet: it has no phone login',
    );
  await deps.backend.startLoginCountOver();
  // What the flow is to find free, whatever the account it starts in: a trial account too.
  if (params.freeUsername) await claimUsername(deps.backend, params.freeUsername);
  if (params.freeEmail) await claimEmail(deps.backend, params.freeEmail);
  if (level === '0') {
    const token = await deps.backend.createDeviceAccount();
    if (username !== 'none') {
      await claimUsername(deps.backend, username);
      await setUsername(deps.backend, token, username);
    }
    await fill(deps, token, params);
    if (params.upgradeToLevel1 === 'true') {
      const nationalNumber = deps.newNationalNumber();
      return {
        kind: 'custodial',
        token,
        nationalNumber,
        upgradeToLevel1: 'true',
        ...(params.devScenario ? { devScenario: params.devScenario } : {}),
      };
    }
    return { kind: 'custodial', token };
  }
  const nationalNumber = deps.newNationalNumber();
  const phone = `${COUNTRY_CODE}${nationalNumber}`;
  const token = await login(deps.backend, phone);
  if (level !== undefined) await setLevel(deps.backend, phone, level);
  if (params.quizRewards === 'true') {
    await quizPayer();
    await deps.backend.enableQuizRewards(phone);
  }
  if (params.allQuizzes === 'true') await deps.backend.completeAllQuizzes(phone);
  if (username !== 'none') {
    await claimUsername(deps.backend, username);
    await setUsername(deps.backend, token, username);
  }
  await fill(deps, token, params);
  if (params.twoFactor === 'true') await turnTwoFactorOn(deps, token);
  return { kind: 'custodial', phone, nationalNumber, token };
};

/** The modes a non-custodial wallet is made in, its first choice on the way. */
const MODES: ReadonlySet<string> = new Set(['enhanced', 'incognito']);

/** What a non-custodial wallet can be asked for: it is made on the device, not the backend. */
const NON_CUSTODIAL: ReadonlySet<string> = new Set([
  'kind',
  'mode',
  'extraCustodial',
  'contacts',
  'username',
  'bitcoinSats',
  'usdCents',
  'sparkDollar',
  'restored',
]);

const nonCustodialScenario = (params: FixtureParams): string | undefined => {
  const btc = params.bitcoinSats !== undefined ? amountOf(params, 'bitcoinSats') : undefined;
  const usd = params.usdCents !== undefined ? amountOf(params, 'usdCents') : undefined;
  const dollar = params.sparkDollar === 'true' || usd !== undefined;
  if (btc !== undefined && dollar) return `sc:both:${btc}:${usd ?? 0}`;
  if (btc !== undefined) return `sc:fund:${btc}`;
  if (dollar) return `sc:dollar:${usd ?? 0}`;
  return undefined;
};

/**
 * A non-custodial wallet: the app makes it on the device (its keys never leave it), so the
 * fixture only checks the request and answers the mode; account.yaml makes it through the
 * app's own screens.
 */
const nonCustodial = async (deps: AccountDeps, params: FixtureParams): Promise<AccountResult> => {
  const other = Object.keys(params).filter((key) => !NON_CUSTODIAL.has(key));
  if (other.length > 0)
    throw new Error(`account: a non-custodial wallet cannot be given ${other.join(', ')} yet`);
  const { mode = 'enhanced', extraCustodial, contacts, username, restored } = params;
  if (!MODES.has(mode)) throw new Error(`account: no mode "${mode}" (enhanced or incognito)`);
  if (contacts) {
    for (const entry of usernamesOf(contacts)) {
      const [name] = entry.split(':') as [string];
      await userWallet(deps, name);
    }
  }
  const devScenario = nonCustodialScenario(params);
  const base: AccountResult = {
    kind: 'non-custodial',
    mode,
    ...(contacts ? { contacts } : {}),
    ...(username && username !== 'none' ? { username } : {}),
    ...(devScenario ? { devScenario } : {}),
    ...(restored === 'true' ? { restored } : {}),
  };
  if (extraCustodial === 'true') {
    const phone = `${COUNTRY_CODE}${deps.newNationalNumber()}`;
    const extraToken = await login(deps.backend, phone);
    return { ...base, extraToken };
  }
  return base;
};

/** The account fixture over a backend. */
export const accountFixture = (deps: AccountDeps) => {
  const quizPayer = once(() => fillQuizPayer(deps));
  return async (params: FixtureParams): Promise<AccountResult> => {
    unsupported(params);
    const { kind } = params;
    if (kind === 'custodial') return custodial(deps, quizPayer, params);
    if (kind === 'logged-out') {
      await deps.backend.startLoginCountOver();
      return params.loggedOutTabs === 'true' ? { kind, loggedOutTabs: 'true' } : { kind };
    }
    if (kind === 'non-custodial') return nonCustodial(deps, params);
    throw new Error(`account: no kind "${String(kind)}" (custodial, non-custodial or logged-out)`);
  };
};
