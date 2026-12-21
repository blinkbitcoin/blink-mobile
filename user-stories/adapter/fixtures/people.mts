import type { FixtureParams } from '@blinkbitcoin/story-contract/dsl';
import catalog from './catalog.mts';
import type { Backend } from './internal/backend.mts';
import { COUNTRY_CODE, login, payload, setUsername } from './internal/blink-api.mts';

/*
 * Other Blink users a story names. `user { username }` makes one with the username; the
 * account fixture's `contacts` makes them the user's contacts, which in Blink are the
 * accounts the user has paid. Usernames are unique and the local backend keeps its accounts
 * between runs, so a username an earlier test took is claimed back first: the test account
 * that holds it is closed, then its username cleared (the API keeps a closed account's for
 * good), and every flow gets a fresh account under the story's name, with nothing an earlier
 * run left on it. The fixtures only ever talk to the local backend.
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
const PAY = `mutation pay($input: IntraLedgerPaymentSendInput!) {
  intraLedgerPaymentSend(input: $input) { status errors { message } }
}`;
const SET_ALIAS = `mutation setAlias($input: UserContactUpdateAliasInput!) {
  userContactUpdateAlias(input: $input) { errors { message } }
}`;

/** Frees the username for a fresh account: deletes the earlier test account holding it, if any. */
export const claimUsername = async (backend: Backend, username: string): Promise<void> => {
  const free = (await backend.graphql(null, AVAILABLE, { username })) as {
    usernameAvailable: boolean;
  };
  if (free.usernameAvailable) return;
  const holder = (await backend.admin(HOLDER, { username })) as {
    accountDetailsByUsername: { id: string; status: string };
  };
  const { id, status } = holder.accountDetailsByUsername;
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

/** A fresh user with the username, and its Bitcoin wallet. */
export const userWallet = async (deps: PeopleDeps, username: string): Promise<string> => {
  await claimUsername(deps.backend, username);
  const token = await login(deps.backend, `${COUNTRY_CODE}${deps.newNationalNumber()}`);
  await setUsername(deps.backend, token, username);
  const wallet = (await deps.backend.graphql(null, DEFAULT_WALLET, { username })) as {
    accountDefaultWallet: { id: string };
  };
  return wallet.accountDefaultWallet.id;
};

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

/** `user { username }`: a fresh Blink user with the username. */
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
