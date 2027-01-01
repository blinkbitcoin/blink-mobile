import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Backend } from './internal/backend.mts';
import { claimEmail, claimUsername, payContacts, userFixture, usernamesOf } from './people.mts';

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
    startLoginCountOver: async () => {},
    createDeviceAccount: async () => '',
    enableQuizRewards: async () => {},
    completeQuizPayer: async () => '',
    completeAllQuizzes: async () => {},
  };
  return { backend, asked };
};

const deps = (backend: Backend) => ({ backend, newNationalNumber: () => '70009999' });

describe('user fixture', () => {
  it('makes the user when nobody holds the username', async () => {
    const fresh = fakeBackend(true);
    assert.deepEqual(await userFixture(deps(fresh.backend))({ username: 'maria' }), {
      username: 'maria',
    });
    assert.deepEqual(fresh.asked, ['available', 'login', 'username', 'wallet']);
  });

  it('hands back the user who holds the username already, and deletes nobody', async () => {
    const taken = fakeBackend(false);
    assert.deepEqual(await userFixture(deps(taken.backend))({ username: 'maria' }), {
      username: 'maria',
    });
    assert.deepEqual(taken.asked, ['available', 'admin holder {"username":"maria"}', 'wallet']);
  });

  it('makes the user once when two stories ask for the same one at the same time', async () => {
    const { backend, asked } = fakeBackend(true);
    const graphql = backend.graphql;
    // The username is taken from the moment the first story's user has it.
    backend.graphql = async (token, query, variables) => {
      const answer = await graphql(token, query, variables);
      if (query.includes('usernameAvailable'))
        return { usernameAvailable: !asked.includes('username') };
      return answer;
    };
    const fixture = userFixture(deps(backend));
    await Promise.all([fixture({ username: 'maria' }), fixture({ username: 'maria' })]);
    assert.equal(asked.filter((name) => name === 'login').length, 1);
    assert.deepEqual(asked, [
      'available',
      'login',
      'username',
      'wallet',
      'available',
      'admin holder {"username":"maria"}',
      'wallet',
    ]);
  });

  it('lets the next story in after one that failed', async () => {
    const { backend } = fakeBackend(false, false, 'LOCKED');
    const fixture = userFixture(deps(backend));
    await assert.rejects(fixture({ username: 'jose' }), /was not deleted/);
    await assert.rejects(fixture({ username: 'jose' }), /was not deleted/);
  });

  it('replaces a holder that cannot be paid: deleted first, then the username cleared', async () => {
    const locked = fakeBackend(false, true, 'LOCKED');
    await userFixture(deps(locked.backend))({ username: 'maria' });
    assert.deepEqual(locked.asked, [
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
    const { backend } = fakeBackend(false, false, 'LOCKED');
    await assert.rejects(
      userFixture(deps(backend))({ username: 'maria' }),
      /the account holding "maria" was not deleted/,
    );
  });

  it('frees a username for a story that takes it, whoever holds it', async () => {
    const taken = fakeBackend(false);
    await claimUsername(taken.backend, 'maria');
    assert.deepEqual(taken.asked, [
      'available',
      'admin holder {"username":"maria"}',
      'admin remove {"input":{"accountId":"old-maria","cancelIfPositiveBalance":false}}',
      'release old-maria',
    ]);
    const free = fakeBackend(true);
    await claimUsername(free.backend, 'maria');
    assert.deepEqual(free.asked, ['available']);
  });

  it('frees an email address by deleting the account that holds it', async () => {
    const taken = fakeBackend(false);
    const admin = taken.backend.admin;
    taken.backend.admin = async (query, variables) =>
      query.includes('accountDetailsByEmail')
        ? (taken.asked.push(`admin emailHolder ${JSON.stringify(variables)}`),
          { accountDetailsByEmail: { id: 'old-hal' } })
        : admin(query, variables);
    await claimEmail(taken.backend, 'hal@finney.org');
    assert.deepEqual(taken.asked, [
      'admin emailHolder {"email":"hal@finney.org"}',
      'admin remove {"input":{"accountId":"old-hal","cancelIfPositiveBalance":false}}',
    ]);
  });

  it('leaves an email address nobody holds alone, and fails on any other answer', async () => {
    const free = fakeBackend(false);
    free.backend.admin = async () => {
      throw new Error('admin GraphQL: Identifier does not exist Unknown error');
    };
    await claimEmail(free.backend, 'hal@finney.org');
    assert.deepEqual(free.asked, []);
    const down = fakeBackend(false);
    down.backend.admin = async () => {
      throw new Error('admin GraphQL: HTTP 502');
    };
    await assert.rejects(claimEmail(down.backend, 'hal@finney.org'), /HTTP 502/);
    down.backend.admin = async () => {
      throw 'not an error';
    };
    await assert.rejects(
      claimEmail(down.backend, 'hal@finney.org'),
      (thrown) => thrown === 'not an error',
    );
    const kept = fakeBackend(false, false);
    const admin = kept.backend.admin;
    kept.backend.admin = async (query, variables) =>
      query.includes('accountDetailsByEmail')
        ? { accountDetailsByEmail: { id: 'old-hal' } }
        : admin(query, variables);
    await assert.rejects(
      claimEmail(kept.backend, 'hal@finney.org'),
      /the account holding "hal@finney.org" was not deleted/,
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
