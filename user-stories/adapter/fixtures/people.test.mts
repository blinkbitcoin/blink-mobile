import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Backend } from './internal/backend.mts';
import { payContacts, userFixture, usernamesOf } from './people.mts';

/** A backend that answers by the operation's name, and records each operation it was asked. */
const fakeBackend = (available: boolean, deleted = true, status = 'ACTIVE') => {
  const asked: string[] = [];
  const answers: Record<string, unknown> = {
    available: { usernameAvailable: available },
    login: { userLogin: { authToken: 'token-2', errors: [] } },
    username: { userUpdateUsername: { errors: [] } },
    wallet: { accountDefaultWallet: { id: 'maria-btc' } },
    holder: { accountDetailsByUsername: { id: 'old-maria', status } },
    remove: { accountForceDelete: { success: deleted, errors: [] } },
    pay: { intraLedgerPaymentSend: { errors: [] } },
    setAlias: { userContactUpdateAlias: { errors: [] } },
  };
  const name = (query: string) => /(?:mutation|query) (\w+)/.exec(query)?.[1] ?? '';
  const backend: Backend = {
    graphql: async (_token, query) => {
      asked.push(name(query));
      return answers[name(query)];
    },
    admin: async (query, variables) => {
      asked.push(`admin ${name(query)} ${JSON.stringify(variables)}`);
      return answers[name(query)];
    },
    payInvoice: async () => {},
    releaseUsername: async (accountId) => {
      asked.push(`release ${accountId}`);
    },
    createDeviceAccount: async () => '',
    enableQuizRewards: async () => {},
    completeAllQuizzes: async () => {},
  };
  return { backend, asked };
};

const deps = (backend: Backend) => ({ backend, newNationalNumber: () => '70009999' });

describe('user fixture', () => {
  it('makes a fresh user, deleting first the earlier test account that held the username', async () => {
    const fresh = fakeBackend(true);
    assert.deepEqual(await userFixture(deps(fresh.backend))({ username: 'maria' }), {
      username: 'maria',
    });
    assert.deepEqual(fresh.asked, ['available', 'login', 'username', 'wallet']);
    const taken = fakeBackend(false);
    await userFixture(deps(taken.backend))({ username: 'maria' });
    assert.deepEqual(taken.asked, [
      'available',
      'admin holder {"username":"maria"}',
      'admin remove {"input":{"accountId":"old-maria","cancelIfPositiveBalance":false}}',
      'release old-maria',
      'login',
      'username',
      'wallet',
    ]);
  });

  it('only clears the username of an account closed already', async () => {
    const closed = fakeBackend(false, true, 'CLOSED');
    await userFixture(deps(closed.backend))({ username: 'maria' });
    assert.deepEqual(closed.asked, [
      'available',
      'admin holder {"username":"maria"}',
      'release old-maria',
      'login',
      'username',
      'wallet',
    ]);
  });

  it('fails when the account holding the username is not deleted', async () => {
    const { backend } = fakeBackend(false, false);
    await assert.rejects(
      userFixture(deps(backend))({ username: 'maria' }),
      /the account holding "maria" was not deleted/,
    );
  });

  it('needs a username, and nothing else', async () => {
    const { backend } = fakeBackend(false);
    await assert.rejects(userFixture(deps(backend))({}), /user: needs a username/);
    await assert.rejects(
      userFixture(deps(backend))({ username: 'maria', level: '2' }),
      /user: no support yet for level/,
    );
  });

  it('reads a comma-separated list of usernames', () => {
    assert.deepEqual(usernamesOf(' maria, jose ,,'), ['maria', 'jose']);
    assert.deepEqual(usernamesOf(''), []);
  });

  it('pays contacts and sets aliases when provided', async () => {
    const { backend, asked } = fakeBackend(true);
    await payContacts(deps(backend), { token: 't', walletId: 'w' }, ['maria:Maria']);
    assert.ok(asked.includes('pay'));
    assert.ok(asked.includes('setAlias'));
  });
});
