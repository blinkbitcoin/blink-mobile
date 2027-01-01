import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type AccountDeps, accountFixture } from './account.mts';
import type { Backend, Variables } from './internal/backend.mts';

type Call = { readonly api: string; readonly query: string; readonly variables?: Variables };

/** A backend that answers by the operation's first word, and records every call. */
const fakeBackend = (answers: Record<string, unknown[]>) => {
  const calls: Call[] = [];
  const paid: string[] = [];
  /** How many calls came before each time the login count was started over. */
  const countedAfresh: number[] = [];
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
    releaseUsername: async (accountId) => {
      calls.push({ api: 'release', query: accountId });
    },
    startLoginCountOver: async () => {
      countedAfresh.push(calls.length);
    },
    createDeviceAccount: async () => {
      calls.push({ api: 'device', query: 'createDeviceAccount' });
      return 'device-token-1';
    },
    enableQuizRewards: async (phone) => {
      calls.push({ api: 'quizRewards', query: phone });
    },
    completeQuizPayer: async () => {
      calls.push({ api: 'quizPayer', query: 'completeQuizPayer' });
      return 'quiz-payer-btc';
    },
    completeAllQuizzes: async (phone) => {
      calls.push({ api: 'allQuizzes', query: phone });
    },
  };
  return { backend, calls, paid, countedAfresh };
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

const dollars = (balance: number) => ({
  me: {
    defaultAccount: {
      wallets: [
        { id: 'usd-1', walletCurrency: 'USD', balance },
        { id: 'btc-1', walletCurrency: 'BTC', balance: 0 },
      ],
    },
  },
});

const LOGGED_IN = { userLogin: { authToken: 'token-1', errors: [] } };

const depsWith = (backend: Backend): AccountDeps => ({
  backend,
  newNationalNumber: () => '70001234',
  pause: async () => {},
  now: () => 59_000,
});

// RFC 6238's own example key, whose code at 59 seconds is 287082 (internal/totp.test.mts).
const SETUP_KEY = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // gitleaks:allow (RFC 6238's published example)
const SETUP_STARTED = {
  userTotpRegistrationInitiate: {
    totpRegistrationId: 'registration-1',
    totpSecret: SETUP_KEY,
    errors: [],
  },
};
const twoFactor = (enabled: boolean) => ({
  userTotpRegistrationValidate: { me: { totpEnabled: enabled }, errors: [] },
});
/** What the backend answers while the account that pays the quiz rewards is given money. */
const quizPayerFilled = () => ({
  invoice: [{ lnInvoiceCreate: { invoice: { paymentRequest: 'lnbcrt9' }, errors: [] } }],
  wallets: [wallets(0), wallets(100_000)],
  pay: [{ intraLedgerPaymentSend: { status: 'SUCCESS', errors: [] } }],
});

const operations = (calls: readonly Call[]) =>
  calls.map((call) => /(?:mutation|query) (\w+)/.exec(call.query)?.[1]);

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
      available: [{ usernameAvailable: true }],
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

  it('fails when the sats or cents never arrive', async () => {
    const { backend } = fakeBackend({
      login: [LOGGED_IN],
      invoice: [{ lnInvoiceCreate: { invoice: { paymentRequest: 'lnbcrt1' }, errors: [] } }],
      usdInvoice: [{ lnUsdInvoiceCreate: { invoice: { paymentRequest: 'lnbcrt2' }, errors: [] } }],
      wallets: [wallets(0)],
    });
    await assert.rejects(
      accountFixture(depsWith(backend))({ kind: 'custodial', bitcoinSats: '5' }),
      /account: 5 sats did not arrive/,
    );
    await assert.rejects(
      accountFixture(depsWith(backend))({ kind: 'custodial', usdCents: '200' }),
      /account: 200 cents did not arrive/,
    );
  });

  it('pays cents into the Dollar wallet, and waits for them', async () => {
    const { backend, calls, paid } = fakeBackend({
      login: [LOGGED_IN],
      usdInvoice: [{ lnUsdInvoiceCreate: { invoice: { paymentRequest: 'lnbcrt2' }, errors: [] } }],
      wallets: [dollars(0), dollars(0), dollars(500)],
    });
    await accountFixture(depsWith(backend))({ kind: 'custodial', usdCents: '500' });
    assert.deepEqual(paid, ['lnbcrt2']);
    const invoice = calls.find((call) => call.query.includes('lnUsdInvoiceCreate'));
    assert.deepEqual(invoice?.variables, { input: { walletId: 'usd-1', amount: 500 } });
  });

  it('makes contacts by paying each a sat, the sats paid in first', async () => {
    const { backend, calls, paid } = fakeBackend({
      login: [LOGGED_IN],
      invoice: [{ lnInvoiceCreate: { invoice: { paymentRequest: 'lnbcrt3' }, errors: [] } }],
      wallets: [wallets(0), wallets(1002)],
      // maria is free and is made; jose exists from an earlier flow and is the same jose again.
      available: [{ usernameAvailable: true }, { usernameAvailable: false }],
      holder: [{ accountDetailsByUsername: { id: 'old-jose', status: 'ACTIVE' } }],
      username: [{ userUpdateUsername: { errors: [] } }],
      wallet: [
        { accountDefaultWallet: { id: 'maria-btc' } },
        { accountDefaultWallet: { id: 'jose-btc' } },
      ],
      pay: [{ intraLedgerPaymentSend: { status: 'SUCCESS', errors: [] } }],
    });
    await accountFixture(depsWith(backend))({
      kind: 'custodial',
      bitcoinSats: '1000',
      contacts: 'maria, jose',
    });
    assert.deepEqual(paid, ['lnbcrt3']);
    const invoice = calls.find((call) => call.query.includes('lnInvoiceCreate'));
    assert.deepEqual(invoice?.variables, { input: { walletId: 'btc-1', amount: 1002 } });
    const payments = calls.filter((call) => call.query.includes('intraLedgerPaymentSend'));
    assert.deepEqual(
      payments.map((call) => call.variables),
      [
        { input: { walletId: 'btc-1', recipientWalletId: 'maria-btc', amount: 1 } },
        { input: { walletId: 'btc-1', recipientWalletId: 'jose-btc', amount: 1 } },
      ],
    );
    const named = calls.filter((call) => call.query.includes('userUpdateUsername'));
    assert.deepEqual(
      named.map((call) => call.variables),
      [{ input: { username: 'maria' } }],
    );
    // Nobody is deleted for a contact: another flow may be using jose right now.
    assert.deepEqual(
      calls.filter((call) => call.query.includes('accountForceDelete')),
      [],
    );
    assert.deepEqual(
      calls.filter((call) => call.api === 'release'),
      [],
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
      /bitcoinSats must be a whole number above zero, not "1.5"/,
    );
    await assert.rejects(
      fixture({ kind: 'custodial', usdCents: '0' }),
      /usdCents must be a whole number above zero/,
    );
    await assert.rejects(fixture({ kind: 'custodial', bitcoinSats: '3' }), /has no BTC wallet/);
    await assert.rejects(fixture({ kind: 'custodial', level: '3' }), /no level 3 \(0, 1 or 2\)/);
    await assert.rejects(
      fixture({ kind: 'custodial', backup: 'done', phone: 'verified' }),
      /no support yet for backup=done, phone=verified/,
    );
  });

  it('creates a Level 0 trial (device) account via createDeviceAccount', async () => {
    const { backend, calls } = fakeBackend({
      available: [{ usernameAvailable: true }],
      username: [{ userUpdateUsername: { errors: [] } }],
    });
    assert.deepEqual(await accountFixture(depsWith(backend))({ kind: 'custodial', level: '0' }), {
      kind: 'custodial',
      token: 'device-token-1',
    });
    assert.deepEqual(
      await accountFixture(depsWith(backend))({ kind: 'custodial', level: '0', username: 'trial' }),
      { kind: 'custodial', token: 'device-token-1' },
    );
    assert.deepEqual(
      await accountFixture(depsWith(backend))({
        kind: 'custodial',
        level: '0',
        upgradeToLevel1: 'true',
      }),
      {
        kind: 'custodial',
        token: 'device-token-1',
        nationalNumber: '70001234',
        upgradeToLevel1: 'true',
      },
    );
    assert.deepEqual(
      await accountFixture(depsWith(backend))({
        kind: 'custodial',
        level: '0',
        upgradeToLevel1: 'true',
        devScenario: 'onboarding:email-verify-ok',
      }),
      {
        kind: 'custodial',
        token: 'device-token-1',
        nationalNumber: '70001234',
        upgradeToLevel1: 'true',
        devScenario: 'onboarding:email-verify-ok',
      },
    );
    const withUser = fakeBackend({
      available: [{ usernameAvailable: true }],
      username: [{ userUpdateUsername: { errors: [] } }],
    });
    assert.deepEqual(
      await accountFixture(depsWith(withUser.backend))({
        kind: 'custodial',
        level: '0',
        username: 'trialuser',
      }),
      { kind: 'custodial', token: 'device-token-1' },
    );
    assert.ok(calls.some((call) => call.api === 'device'));
  });

  it('frees a username and an email address for a trial account too, before it makes the account', async () => {
    const { backend, calls } = fakeBackend({
      available: [{ usernameAvailable: false }],
      holder: [{ accountDetailsByUsername: { id: 'old-satoshi', status: 'ACTIVE' } }],
      emailHolder: [{ accountDetailsByEmail: { id: 'old-hal' } }],
      remove: [{ accountForceDelete: { success: true, errors: [] } }],
    });
    await accountFixture(depsWith(backend))({
      kind: 'custodial',
      level: '0',
      upgradeToLevel1: 'true',
      freeUsername: 'satoshi',
      freeEmail: 'hal@finney.org',
    });
    assert.deepEqual(
      calls.map(
        (call) => `${call.api} ${/(?:mutation|query) (\w+)/.exec(call.query)?.[1] ?? call.query}`,
      ),
      [
        'graphql available',
        'admin holder',
        'admin remove',
        'release old-satoshi',
        'admin emailHolder',
        'admin remove',
        'device createDeviceAccount',
      ],
    );
    assert.deepEqual(calls[5]?.variables, {
      input: { accountId: 'old-hal', cancelIfPositiveBalance: false },
    });
  });

  it('frees an email address for a phone account before it logs the number in', async () => {
    const { backend, calls } = fakeBackend({
      login: [LOGGED_IN],
      emailHolder: [{ accountDetailsByEmail: { id: 'old-hal' } }],
      remove: [{ accountForceDelete: { success: true, errors: [] } }],
    });
    await accountFixture(depsWith(backend))({ kind: 'custodial', freeEmail: 'hal@finney.org' });
    assert.deepEqual(
      calls.map((call) => /(?:mutation|query) (\w+)/.exec(call.query)?.[1]),
      ['emailHolder', 'remove', 'login'],
    );
  });

  it('starts the login count over before a custodial account logs in, a trial account too', async () => {
    const made = fakeBackend({ login: [LOGGED_IN] });
    await accountFixture(depsWith(made.backend))({ kind: 'custodial' });
    assert.deepEqual(made.countedAfresh, [0]);
    const trial = fakeBackend({});
    await accountFixture(depsWith(trial.backend))({ kind: 'custodial', level: '0' });
    assert.deepEqual(trial.countedAfresh, [0]);
    const wallet = fakeBackend({});
    await accountFixture(depsWith(wallet.backend))({ kind: 'non-custodial' });
    assert.deepEqual(wallet.countedAfresh, []);
  });

  it('enables quiz rewards on a custodial phone account when requested', async () => {
    const { backend, calls } = fakeBackend({
      login: [LOGGED_IN, LOGGED_IN],
      available: [{ usernameAvailable: true }],
      username: [{ userUpdateUsername: { errors: [] } }],
      ...quizPayerFilled(),
    });
    await accountFixture(depsWith(backend))({
      kind: 'custodial',
      quizRewards: 'true',
      freeUsername: 'satoshi',
    });
    assert.ok(calls.some((call) => call.api === 'quizRewards' && call.query === '+50370001234'));
    await accountFixture(depsWith(backend))({ kind: 'custodial', allQuizzes: 'true' });
    assert.ok(calls.some((call) => call.api === 'allQuizzes' && call.query === '+50370001234'));
  });

  it('gives the account that pays the quiz rewards money first, once for all accounts', async () => {
    const { backend, calls, paid } = fakeBackend({ login: [LOGGED_IN], ...quizPayerFilled() });
    const account = accountFixture(depsWith(backend));
    await account({ kind: 'custodial' });
    assert.deepEqual(paid, []);
    const asked = { kind: 'custodial', quizRewards: 'true' };
    await Promise.all([account(asked), account(asked)]);
    await account(asked);
    assert.deepEqual(paid, ['lnbcrt9']);
    const sent = calls.filter((call) => call.query.includes('intraLedgerPaymentSend'));
    assert.deepEqual(
      sent.map((call) => call.variables),
      [{ input: { walletId: 'btc-1', recipientWalletId: 'quiz-payer-btc', amount: 100_000 } }],
    );
    const order = calls.map((call) => call.api);
    assert.ok(order.lastIndexOf('quizPayer') < order.indexOf('quizRewards'));
    assert.equal(order.filter((api) => api === 'quizRewards').length, 3);
  });

  it('tries again to give the quiz payer money after it failed', async () => {
    const { backend } = fakeBackend({ login: [LOGGED_IN], ...quizPayerFilled() });
    let failures = 1;
    const account = accountFixture(
      depsWith({
        ...backend,
        completeQuizPayer: async () => {
          if (failures-- > 0) throw new Error('no database');
          return 'quiz-payer-btc';
        },
      }),
    );
    await assert.rejects(account({ kind: 'custodial', quizRewards: 'true' }), /no database/);
    await account({ kind: 'custodial', quizRewards: 'true' });
  });

  it('turns two-factor on as a person would: the setup key, then the code an authenticator shows', async () => {
    const { backend, calls } = fakeBackend({
      login: [LOGGED_IN],
      level: [{ accountUpdateLevel: { errors: [] } }],
      account: [{ accountDetailsByUserPhone: { id: 'account-1' } }],
      totpStart: [SETUP_STARTED],
      totpConfirm: [twoFactor(true)],
    });
    const result = await accountFixture(depsWith(backend))({
      kind: 'custodial',
      level: '2',
      twoFactor: 'true',
    });
    // The login from before two-factor stays good, so the flow starts the app with it.
    assert.equal(result.token, 'token-1');
    assert.deepEqual(operations(calls), ['login', 'account', 'level', 'totpStart', 'totpConfirm']);
    assert.deepEqual(calls.at(-1)?.variables, {
      input: { totpCode: '287082', totpRegistrationId: 'registration-1', authToken: 'token-1' },
    });
  });

  it('fails when two-factor does not come on, and refuses it for a trial account', async () => {
    const refused = fakeBackend({
      login: [LOGGED_IN],
      totpStart: [{ userTotpRegistrationInitiate: { errors: [{ message: 'not now' }] } }],
    });
    await assert.rejects(
      accountFixture(depsWith(refused.backend))({ kind: 'custodial', twoFactor: 'true' }),
      /userTotpRegistrationInitiate: not now/,
    );
    const off = fakeBackend({
      login: [LOGGED_IN],
      totpStart: [SETUP_STARTED],
      totpConfirm: [twoFactor(false)],
    });
    await assert.rejects(
      accountFixture(depsWith(off.backend))({ kind: 'custodial', twoFactor: 'true' }),
      /account: two-factor did not come on/,
    );
    const noAccount = fakeBackend({
      login: [LOGGED_IN],
      totpStart: [SETUP_STARTED],
      totpConfirm: [{ userTotpRegistrationValidate: { me: null, errors: [] } }],
    });
    await assert.rejects(
      accountFixture(depsWith(noAccount.backend))({ kind: 'custodial', twoFactor: 'true' }),
      /account: two-factor did not come on/,
    );
    const trial = fakeBackend({});
    await assert.rejects(
      accountFixture(depsWith(trial.backend))({ kind: 'custodial', level: '0', twoFactor: 'true' }),
      /account: no two-factor for a Level 0 trial account yet: it has no phone login/,
    );
    assert.deepEqual(trial.calls, []);
    const wallet = fakeBackend({});
    await assert.rejects(
      accountFixture(depsWith(wallet.backend))({ kind: 'non-custodial', twoFactor: 'true' }),
      /a non-custodial wallet cannot be given twoFactor yet/,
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

  it('answers a non-custodial wallet’s mode, enhanced by default, for account.yaml to make', async () => {
    const fixture = accountFixture(depsWith(fakeBackend({}).backend));
    assert.deepEqual(await fixture({ kind: 'non-custodial' }), {
      kind: 'non-custodial',
      mode: 'enhanced',
    });
    assert.deepEqual(
      await fixture({ kind: 'non-custodial', mode: 'incognito', username: 'none' }),
      {
        kind: 'non-custodial',
        mode: 'incognito',
      },
    );
    assert.deepEqual(
      await fixture({ kind: 'non-custodial', username: 'alice', bitcoinSats: '50000' }),
      {
        kind: 'non-custodial',
        mode: 'enhanced',
        username: 'alice',
        devScenario: 'sc:fund:50000',
      },
    );
    assert.deepEqual(await fixture({ kind: 'non-custodial', sparkDollar: 'true' }), {
      kind: 'non-custodial',
      mode: 'enhanced',
      devScenario: 'sc:dollar:0',
    });
    assert.deepEqual(await fixture({ kind: 'non-custodial', usdCents: '500' }), {
      kind: 'non-custodial',
      mode: 'enhanced',
      devScenario: 'sc:dollar:500',
    });
    assert.deepEqual(
      await fixture({ kind: 'non-custodial', bitcoinSats: '10000', sparkDollar: 'true' }),
      {
        kind: 'non-custodial',
        mode: 'enhanced',
        devScenario: 'sc:both:10000:0',
      },
    );
    assert.deepEqual(
      await fixture({ kind: 'non-custodial', bitcoinSats: '10000', usdCents: '500' }),
      {
        kind: 'non-custodial',
        mode: 'enhanced',
        devScenario: 'sc:both:10000:500',
      },
    );
    assert.deepEqual(
      await fixture({ kind: 'non-custodial', restored: 'true', bitcoinSats: '10000' }),
      {
        kind: 'non-custodial',
        mode: 'enhanced',
        devScenario: 'sc:fund:10000',
        restored: 'true',
      },
    );
    assert.deepEqual(await fixture({ kind: 'non-custodial', restored: 'false' }), {
      kind: 'non-custodial',
      mode: 'enhanced',
    });
    const withContacts = accountFixture(
      depsWith(
        fakeBackend({
          login: [LOGGED_IN, LOGGED_IN],
          available: [{ usernameAvailable: true }, { usernameAvailable: true }],
          username: [
            { userUpdateUsername: { errors: [] } },
            { userUpdateUsername: { errors: [] } },
          ],
          wallet: [
            { accountDefaultWallet: { id: 'maria-btc' } },
            { accountDefaultWallet: { id: 'jose-btc' } },
          ],
        }).backend,
      ),
    );
    assert.deepEqual(await withContacts({ kind: 'non-custodial', contacts: 'maria,jose' }), {
      kind: 'non-custodial',
      mode: 'enhanced',
      contacts: 'maria,jose',
    });
    const withExtra = accountFixture(
      depsWith(
        fakeBackend({ login: [{ userLogin: { authToken: 'extra-tok', errors: [] } }] }).backend,
      ),
    );
    assert.deepEqual(await withExtra({ kind: 'non-custodial', extraCustodial: 'true' }), {
      kind: 'non-custodial',
      mode: 'enhanced',
      extraToken: 'extra-tok',
    });
  });

  it('starts the login counts over for a logged-out variant, whose flow logs in itself', async () => {
    const { backend, countedAfresh } = fakeBackend({});
    await accountFixture(depsWith(backend))({ kind: 'logged-out' });
    assert.deepEqual(countedAfresh, [0]);
  });

  it('starts a logged-out variant with no account, and refuses the rest', async () => {
    const fixture = accountFixture(depsWith(fakeBackend({}).backend));
    assert.deepEqual(await fixture({ kind: 'logged-out' }), { kind: 'logged-out' });
    assert.deepEqual(await fixture({ kind: 'logged-out', loggedOutTabs: 'true' }), {
      kind: 'logged-out',
      loggedOutTabs: 'true',
    });
    await assert.rejects(fixture({ kind: 'non-custodial', mode: 'loud' }), /no mode "loud"/);
    await assert.rejects(
      fixture({ kind: 'non-custodial', level: '1' }),
      /a non-custodial wallet cannot be given level yet/,
    );
    await assert.rejects(fixture({ kind: 'other' }), /no kind "other"/);
    await assert.rejects(fixture({}), /no kind "undefined"/);
  });
});
