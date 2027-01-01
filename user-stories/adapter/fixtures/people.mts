import type { FixtureParams } from '@blinkbitcoin/story-contract/dsl';
import catalog from './catalog.mts';
import type { Backend } from './internal/backend.mts';
import { COUNTRY_CODE, login, payload, setUsername } from './internal/blink-api.mts';

/*
 * Other Blink users a story names. `user { username }` is one with the username; the account
 * fixture's `contacts` makes them the user's contacts, which in Blink are the accounts the
 * user has paid. Usernames are unique and the local backend keeps its accounts between runs,
 * so a named user is made once and handed back afterwards: a story only pays or looks up the
 * user it names, and stories that run side by side share the one. (Deleting and making the
 * user again for every story, as this did before, took the user away from under any story
 * that was using it.) A holder that is closed or locked is no use to pay, so that one is
 * replaced. A story that takes a username for its own account still claims it from whoever
 * holds it (`claimUsername`), so such stories run one at a time, apart from the rest. The
 * fixtures only ever talk to the local backend.
 */

export type PeopleDeps = {
  readonly backend: Backend;
  /** A national El Salvador mobile number (8 digits, from 7): fresh for every call. */
  readonly newNationalNumber: () => string;
};

const AVAILABLE =
  'query available($username: Username!) { usernameAvailable(username: $username) }';
const DEFAULT_WALLET = `query wallet($username: Username!) {
  accountDefaultWallet(username: $username, walletCurrency: BTC) { id }
}`;
const HOLDER =
  'query holder($username: Username!) { accountDetailsByUsername(username: $username) { id status } }';
const DELETE = `mutation remove($input: AccountForceDeleteInput!) {
  accountForceDelete(input: $input) { success errors { message } }
}`;
export const PAY = `mutation pay($input: IntraLedgerPaymentSendInput!) {
  intraLedgerPaymentSend(input: $input) { status errors { message } }
}`;
const SET_ALIAS = `mutation setAlias($input: UserContactUpdateAliasInput!) {
  userContactUpdateAlias(input: $input) { errors { message } }
}`;

type Holder = { readonly id: string; readonly status: string };

/** The account that holds the username, if any does. */
const holderOf = async (backend: Backend, username: string): Promise<Holder | null> => {
  const free = (await backend.graphql(null, AVAILABLE, { username })) as {
    usernameAvailable: boolean;
  };
  if (free.usernameAvailable) return null;
  const holder = (await backend.admin(HOLDER, { username })) as {
    accountDetailsByUsername: Holder;
  };
  return holder.accountDetailsByUsername;
};

/** Takes the username from the test account that holds it: the account is closed, then its name cleared. */
const release = async (
  backend: Backend,
  username: string,
  { id, status }: Holder,
): Promise<void> => {
  // An account closed already (one an interrupted claim left) keeps its name all the same.
  if (status !== 'CLOSED') {
    const removed = payload<{ success: boolean }>(
      await backend.admin(DELETE, { input: { accountId: id, cancelIfPositiveBalance: false } }),
      'accountForceDelete',
    );
    if (!removed.success)
      throw new Error(`user: the account holding "${username}" was not deleted`);
  }
  await backend.releaseUsername(id);
};

/** Frees the username for an account that is to take it: deletes the test account holding it, if any. */
export const claimUsername = async (backend: Backend, username: string): Promise<void> => {
  const holder = await holderOf(backend, username);
  if (holder) await release(backend, username, holder);
};

const EMAIL_HOLDER =
  'query emailHolder($email: EmailAddress!) { accountDetailsByEmail(email: $email) { id } }';
/** What the admin API answers, as an error, for an address no account holds. */
const NO_HOLDER = /Identifier does not exist/;

/**
 * Frees the email address for an account that is to add it: deletes the test account holding
 * it, if any. Blink lets one account hold an address, confirmed or not, and the local backend
 * keeps its accounts between runs, so the account an earlier run added the address to still
 * holds it. Deleting that account deletes its login with it, and the address is free again.
 */
export const claimEmail = async (backend: Backend, email: string): Promise<void> => {
  let holder: { accountDetailsByEmail: { id: string } };
  try {
    holder = (await backend.admin(EMAIL_HOLDER, { email })) as typeof holder;
  } catch (error) {
    if (error instanceof Error && NO_HOLDER.test(error.message)) return;
    throw error;
  }
  const { id } = holder.accountDetailsByEmail;
  const removed = payload<{ success: boolean }>(
    await backend.admin(DELETE, { input: { accountId: id, cancelIfPositiveBalance: false } }),
    'accountForceDelete',
  );
  if (!removed.success) throw new Error(`account: the account holding "${email}" was not deleted`);
};

/** One story at a time for each username, so two that ask at once do not both make the user. */
const turns = new Map<string, Promise<unknown>>();
const inTurn = <Result,>(username: string, work: () => Promise<Result>): Promise<Result> => {
  const mine = (turns.get(username) ?? Promise.resolve()).then(work, work);
  turns.set(username, mine);
  return mine;
};

/** The user with the username, made if nobody usable holds it, and its Bitcoin wallet. */
export const userWallet = (deps: PeopleDeps, username: string): Promise<string> =>
  inTurn(username, async () => {
    const holder = await holderOf(deps.backend, username);
    if (holder?.status !== 'ACTIVE') {
      if (holder) await release(deps.backend, username, holder);
      const token = await login(deps.backend, `${COUNTRY_CODE}${deps.newNationalNumber()}`);
      await setUsername(deps.backend, token, username);
    }
    const wallet = (await deps.backend.graphql(null, DEFAULT_WALLET, { username })) as {
      accountDefaultWallet: { id: string };
    };
    return wallet.accountDefaultWallet.id;
  });

/** The usernames of a comma-separated list (`maria,jose`), none empty. */
export const usernamesOf = (list: string): string[] =>
  list
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');

/** Pays each named user one sat from the wallet, so each is the user's contact. */
export const payContacts = async (
  deps: PeopleDeps,
  { token, walletId }: { readonly token: string; readonly walletId: string },
  usernames: readonly string[],
): Promise<void> => {
  for (const entry of usernames) {
    const [username, alias] = entry.split(':') as [string, string | undefined];
    const recipientWalletId = await userWallet(deps, username);
    payload(
      await deps.backend.graphql(token, PAY, {
        input: { walletId, recipientWalletId, amount: 1 },
      }),
      'intraLedgerPaymentSend',
    );
    if (alias) {
      payload(
        await deps.backend.graphql(token, SET_ALIAS, {
          input: { username, alias },
        }),
        'userContactUpdateAlias',
      );
    }
  }
};

/** `user { username }`: a Blink user with the username. */
export const userFixture =
  (deps: PeopleDeps) =>
  async (params: FixtureParams): Promise<{ readonly username: string }> => {
    const { username } = params;
    const unknown = Object.keys(params).filter((key) => !(key in catalog.user.params));
    if (unknown.length > 0) throw new Error(`user: no support yet for ${unknown.join(', ')}`);
    if (username === undefined || username === '') throw new Error('user: needs a username');
    await userWallet(deps, username);
    return { username };
  };
