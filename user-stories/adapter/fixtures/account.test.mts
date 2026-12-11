import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type AccountDeps, accountFixture } from './account.mts';
import type { Backend, Variables } from './backend.mts';

type Call = { readonly api: string; readonly query: string; readonly variables?: Variables };

/** A backend that answers by the operation's first word, and records every call. */
const fakeBackend = (answers: Record<string, unknown[]>) => {
  const calls: Call[] = [];
  const paid: string[] = [];
  const answer = (api: string, query: string, variables?: Variables) => {
    calls.push({ api, query, ...(variables === undefined ? {} : { variables }) });
    const key = /(?:mutation|query) (\w+)/.exec(query)?.[1] ?? 'wallets';
    const queue = answers[key] ?? [];
    return Promise.resolve(queue.length > 1 ? queue.shift() : queue[0]);
  };
  const backend: Backend = {
    graphql: (_token, query, variables) => answer('graphql', query, variables),
    admin: (query, variables) => answer('admin', query, variables),
    payInvoice: async (request) => {
      paid.push(request);
    },
  };
  return { backend, calls, paid };
};

const wallets = (balance: number) => ({
  me: {
    defaultAccount: {
      wallets: [
        { id: 'usd-1', walletCurrency: 'USD', balance: 0 },
        { id: 'btc-1', walletCurrency: 'BTC', balance },
      ],
    },
  },
});

const LOGGED_IN = { userLogin: { authToken: 'token-1', errors: [] } };

const depsWith = (backend: Backend): AccountDeps => ({
  backend,
  newNationalNumber: () => '70001234',
  pause: async () => {},
});

describe('account fixture', () => {
  it('logs a fresh number in for a custodial account, and answers it', async () => {
    const { backend, calls } = fakeBackend({ login: [LOGGED_IN] });
    assert.deepEqual(await accountFixture(depsWith(backend))({ kind: 'custodial' }), {
      kind: 'custodial',
      phone: '+50370001234',
      nationalNumber: '70001234',
      token: 'token-1',
    });
    assert.deepEqual(calls[0]?.variables, { input: { phone: '+50370001234', code: '000000' } });
    assert.equal(calls.length, 1);
  });

  it('sets the level through the admin API, the username, and pays in the sats', async () => {
    const { backend, calls, paid } = fakeBackend({
      login: [LOGGED_IN],
      account: [{ accountDetailsByUserPhone: { id: 'account-1' } }],
      level: [{ accountUpdateLevel: { errors: [] } }],
      username: [{ userUpdateUsername: { errors: [] } }],
      invoice: [{ lnInvoiceCreate: { invoice: { paymentRequest: 'lnbcrt1' }, errors: [] } }],
      wallets: [wallets(0), wallets(0), wallets(10_000)],
    });
    await accountFixture(depsWith(backend))({
      kind: 'custodial',
      level: '2',
      username: 'alice',
      bitcoinSats: '10000',
    });
    const admin = calls.filter((call) => call.api === 'admin');
    assert.deepEqual(admin[0]?.variables, { phone: '+50370001234' });
    assert.deepEqual(admin[1]?.variables, { input: { accountId: 'account-1', level: 'TWO' } });
    assert.ok(
      calls.some(
        (call) =>
          call.variables?.input !== undefined && 'username' in (call.variables.input as object),
      ),
    );
    const invoice = calls.find((call) => call.query.includes('lnInvoiceCreate'));
    assert.deepEqual(invoice?.variables, { input: { walletId: 'btc-1', amount: 10_000 } });
    assert.deepEqual(paid, ['lnbcrt1']);
  });

  it('leaves a new account without a username unless one is asked for', async () => {
    const { backend, calls } = fakeBackend({ login: [LOGGED_IN] });
    await accountFixture(depsWith(backend))({ kind: 'custodial', username: 'none' });
    assert.equal(calls.length, 1);
  });

  it('fails when the sats never arrive', async () => {
    const { backend } = fakeBackend({
      login: [LOGGED_IN],
      invoice: [{ lnInvoiceCreate: { invoice: { paymentRequest: 'lnbcrt1' }, errors: [] } }],
      wallets: [wallets(0)],
    });
    await assert.rejects(
      accountFixture(depsWith(backend))({ kind: 'custodial', bitcoinSats: '5' }),
      /account: 5 sats did not arrive/,
    );
  });

  it('refuses amounts, levels and parameters it cannot make', async () => {
    const { backend } = fakeBackend({
      login: [LOGGED_IN],
      account: [{ accountDetailsByUserPhone: { id: 'account-1' } }],
      wallets: [{ me: { defaultAccount: { wallets: [] } } }],
    });
    const fixture = accountFixture(depsWith(backend));
    await assert.rejects(
      fixture({ kind: 'custodial', bitcoinSats: '1.5' }),
      /whole number of sats/,
    );
    await assert.rejects(fixture({ kind: 'custodial', bitcoinSats: '0' }), /whole number of sats/);
    await assert.rejects(fixture({ kind: 'custodial', bitcoinSats: '3' }), /has no Bitcoin wallet/);
    await assert.rejects(fixture({ kind: 'custodial', level: '3' }), /no level 3 \(1 or 2\)/);
    await assert.rejects(
      fixture({ kind: 'custodial', level: '0' }),
      /trial \(Level 0\) account is a device account/,
    );
    await assert.rejects(
      fixture({ kind: 'custodial', backup: 'done', phone: 'verified' }),
      /no support yet for backup=done, phone=verified/,
    );
  });

  it('fails on the errors a mutation reports, or no answer', async () => {
    const refused = fakeBackend({ login: [{ userLogin: { errors: [{ message: 'bad code' }] } }] });
    await assert.rejects(
      accountFixture(depsWith(refused.backend))({ kind: 'custodial' }),
      /userLogin: bad code/,
    );
    const silent = fakeBackend({ login: [{}] });
    await assert.rejects(
      accountFixture(depsWith(silent.backend))({ kind: 'custodial' }),
      /userLogin: no answer/,
    );
  });

  it('starts a logged-out variant with no account, and refuses the rest', async () => {
    const fixture = accountFixture(depsWith(fakeBackend({}).backend));
    assert.deepEqual(await fixture({ kind: 'logged-out' }), { kind: 'logged-out' });
    await assert.rejects(fixture({ kind: 'non-custodial' }), /needs the Breez SDK credentials/);
    await assert.rejects(fixture({ kind: 'other' }), /no kind "other"/);
    await assert.rejects(fixture({}), /no kind "undefined"/);
  });
});
