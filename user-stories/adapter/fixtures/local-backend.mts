import { createPrivateKey, createSign, type JsonWebKeyInput, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { earnSections } from '../../../app/screens/earns-screen/sections.ts';
import type { Backend, Variables } from './internal/backend.mts';

const ALL_QUIZ_IDS = Object.values(earnSections).flatMap((section) => [...section.questions]);

/*
 * The local backend as Blink's fixtures use it. GraphQL goes to the gateway the app calls;
 * the admin API takes an OAuth2 client-credentials token from the stack's own Hydra, made
 * once per service with only the rights the fixtures use; the outside lightning node pays
 * invoices. Hydra and lnd are reached with `docker exec`, as core's quickstart helpers do,
 * since the stack publishes no port but the gateway's.
 */

/** Runs a program and answers its stdout; fails with its stderr. */
export type Exec = (file: string, args: readonly string[]) => Promise<string>;

export type LocalBackendOptions = {
  /** The gateway: `http://localhost:<MOCK_API_PORT>`. */
  readonly gateway: string;
  /** The compose project, which names the containers (`<project>-hydra-1`). */
  readonly project: string;
  readonly fetch: typeof globalThis.fetch;
  readonly exec: Exec;
};

/**
 * What the fixtures do through the admin API, and nothing more: find accounts, set their
 * level, and delete the earlier test account that holds a username a story needs (people.mts).
 */
const ADMIN_SCOPE = 'VIEW_ACCOUNTS CHANGELEVEL_ACCOUNT DELETE_ACCOUNTS';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const LNCLI_AUTH = [
  '--macaroonpath',
  '/root/.lnd/data/chain/bitcoin/regtest/admin.macaroon',
  '--tlscertpath',
  '/root/.lnd/tls.cert',
];

const FIREBASE_PROJECT_NUMBER = '72279297366';
const JWKS_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../dev/vendor/blink-quickstart/dev/config/ory/jwks.json',
);

const b64url = (input: Buffer | string): string => Buffer.from(input).toString('base64url');

/** Signs a fresh RS256 App Check debug JWT with the quickstart's dev key (same as app/utils/local-app-check.ts). */
const signDevAppCheckToken = (): string => {
  const { keys } = JSON.parse(readFileSync(JWKS_PATH, 'utf8')) as {
    keys: (JsonWebKeyInput['key'] & { kid: string })[];
  };
  const key = keys[0] as JsonWebKeyInput['key'] & { kid: string };
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', kid: key.kid, typ: 'JWT' };
  const body = {
    sub: `1:${FIREBASE_PROJECT_NUMBER}:android:local-backend`,
    aud: [`projects/${FIREBASE_PROJECT_NUMBER}`],
    provider: 'debug',
    iss: `https://firebaseappcheck.googleapis.com/${FIREBASE_PROJECT_NUMBER}`,
    // Issued a little ago: the backend refuses a token from the future, and its clock may be
    // a little behind this computer's.
    iat: now - 30,
    exp: now + 3600,
    jti: randomUUID(),
  };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(body))}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  return `${signingInput}.${signer.sign(createPrivateKey({ key, format: 'jwk' }), 'base64url')}`;
};

type GraphqlAnswer = { data?: unknown; errors?: readonly { message: string }[] };

const answerOf = async (response: Response, what: string): Promise<unknown> => {
  const body = (await response.json().catch(() => ({}))) as GraphqlAnswer;
  const errors = body.errors ?? [];
  if (!response.ok || errors.length > 0 || body.data === undefined) {
    const why = errors.map((error) => error.message).join('; ') || `HTTP ${response.status}`;
    throw new Error(`${what}: ${why}`);
  }
  return body.data;
};

const field = (json: string, key: string): string => {
  const value = (JSON.parse(json) as Record<string, unknown>)[key];
  if (typeof value !== 'string') throw new Error(`hydra answered no ${key}`);
  return value;
};

export const localBackend = ({ gateway, project, fetch, exec }: LocalBackendOptions): Backend => {
  const post = (path: string, headers: Record<string, string>, body: object) =>
    fetch(`${gateway}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const hydra = (args: readonly string[]) =>
    exec('docker', ['exec', `${project}-hydra-1`, 'hydra', ...args, '--format', 'json']);

  /** Forgets what the backend has counted per computer, under this name in its Redis. */
  const startCountOver = async (name: string): Promise<void> => {
    await exec('docker', [
      'exec',
      `${project}-redis-1`,
      'redis-cli',
      'EVAL',
      "for _, key in ipairs(redis.call('KEYS', ARGV[1])) do redis.call('DEL', key) end",
      '0',
      `${name}:*`,
    ]);
  };

  const adminToken = async (): Promise<string> => {
    const client = await hydra([
      'create',
      'client',
      '--endpoint',
      'http://localhost:4445',
      '--grant-type',
      'client_credentials',
      '--scope',
      ADMIN_SCOPE,
    ]);
    const token = await hydra([
      'perform',
      'client-credentials',
      '--endpoint',
      'http://localhost:4444',
      '--client-id',
      field(client, 'client_id'),
      '--client-secret',
      field(client, 'client_secret'),
      '--scope',
      ADMIN_SCOPE,
    ]);
    return field(token, 'access_token');
  };

  // One token for every admin call while it lasts: Hydra's expire (an hour, by default), and
  // a fixture service runs for as long as a person tests, so an expired one is taken again.
  let token: Promise<string> | null = null;
  const adminTokenOnce = (): Promise<string> => {
    token ??= adminToken().catch((error: unknown) => {
      token = null;
      throw error;
    });
    return token;
  };

  return {
    graphql: async (userToken, query, variables: Variables = {}) =>
      answerOf(
        await post('/graphql', userToken === null ? {} : { authorization: `Bearer ${userToken}` }, {
          query,
          variables,
        }),
        'GraphQL',
      ),
    admin: async (query, variables: Variables = {}) => {
      const send = async () =>
        post('/admin/graphql', { 'oauth2-token': await adminTokenOnce() }, { query, variables });
      let response = await send();
      if (response.status === 401) {
        token = null;
        response = await send();
      }
      return answerOf(response, 'admin GraphQL');
    },
    releaseUsername: async (accountId) => {
      if (!UUID.test(accountId))
        throw new Error(`releaseUsername: "${accountId}" is not an account id`);
      const filter = JSON.stringify({ id: accountId, username: { $exists: true } });
      const answer = await exec('docker', [
        'exec',
        `${project}-mongodb-1`,
        'mongosh',
        '--quiet',
        'galoy',
        '--eval',
        `JSON.stringify(db.accounts.updateOne(${filter}, { $unset: { username: '' } }))`,
      ]);
      const { modifiedCount } = JSON.parse(answer) as { modifiedCount: number };
      if (modifiedCount !== 1)
        throw new Error(`releaseUsername: account ${accountId} had no username to release`);
    },
    startLoginCountOver: async () => {
      await startCountOver('login_attempt_ip');
      // It also limits the codes asked for with one email address or phone number, for an hour,
      // and the stories that log in always give the same ones.
      await startCountOver('request_code_attempt_id');
    },
    createDeviceAccount: async () => {
      const credentials = Buffer.from(`${randomUUID()}:${randomUUID()}`).toString('base64');
      const response = await fetch(`${gateway}/auth/create/device-account`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${credentials}`,
          Appcheck: signDevAppCheckToken(),
        },
      });
      const body = (await response.json().catch(() => ({}))) as { result?: string };
      if (!response.ok || typeof body.result !== 'string' || body.result.length === 0)
        throw new Error(`createDeviceAccount: HTTP ${response.status}`);
      return body.result;
    },
    enableQuizRewards: async (phone) => {
      if (!/^\+[0-9]{8,15}$/.test(phone))
        throw new Error(`enableQuizRewards: "${phone}" is not an E.164 phone number`);
      const script = [
        `const u = db.users.findOne({ phone: ${JSON.stringify(phone)} });`,
        `if (!u) throw new Error('user not found');`,
        `db.users.updateOne({ _id: u._id }, { $set: { phoneMetadata: { carrier: { type: 'mobile', name: 'Tigo', mobile_country_code: '706', mobile_network_code: '03', error_code: null }, countryCode: 'SV' } } });`,
        `const a = db.accounts.findOne({ kratosUserId: u.userId });`,
        `if (a) db.accountips.updateOne({ accountId: a.id }, { $set: { accountId: a.id, metadata: { asn: 'AS27773', isoCode: 'SV', type: 'Residential', proxy: false, provider: 'Tigo' } } }, { upsert: true });`,
      ].join(' ');
      await exec('docker', [
        'exec',
        `${project}-mongodb-1`,
        'mongosh',
        '--quiet',
        'galoy',
        '--eval',
        script,
      ]);
      // The backend also limits the claims from one computer, for a week, and every account of
      // every story claims from this one.
      await startCountOver('add_quiz_attempt_ip');
    },
    completeQuizPayer: async () => {
      // The quickstart imports it from before accounts had a status, a level, a display currency
      // or a Dollar wallet, and the backend pays nothing out of an account that lacks one.
      const script = [
        `const a = db.accounts.findOne({ role: 'funder' });`,
        `if (!a) throw new Error('the backend has no account that pays quiz rewards');`,
        `if (a.statusHistory.at(-1)?.status !== 'active') db.accounts.updateOne({ _id: a._id }, { $push: { statusHistory: { status: 'active', comment: 'Completed for the user stories', updatedAt: new Date() } }, $set: { level: 1, displayCurrency: 'USD' } });`,
        `if (!db.wallets.findOne({ accountId: a.id, currency: 'USD' })) db.wallets.insertOne({ _accountId: a._id, accountId: a.id, id: '${randomUUID()}', currency: 'USD', type: 'checking', onchain: [], __v: 0 });`,
        `print(db.wallets.findOne({ accountId: a.id, currency: 'BTC' }).id);`,
      ].join(' ');
      const walletId = (
        await exec('docker', [
          'exec',
          `${project}-mongodb-1`,
          'mongosh',
          '--quiet',
          'galoy',
          '--eval',
          script,
        ])
      ).trim();
      if (!UUID.test(walletId))
        throw new Error(`completeQuizPayer: "${walletId}" is not a wallet id`);
      return walletId;
    },
    completeAllQuizzes: async (phone) => {
      if (!/^\+[0-9]{8,15}$/.test(phone))
        throw new Error(`completeAllQuizzes: "${phone}" is not an E.164 phone number`);
      const script = [
        `const u = db.users.findOne({ phone: ${JSON.stringify(phone)} });`,
        `if (!u) throw new Error('user not found');`,
        `const a = db.accounts.findOne({ kratosUserId: u.userId });`,
        `if (!a) throw new Error('account not found');`,
        `const now = new Date();`,
        `db.quizzes.insertMany(${JSON.stringify(ALL_QUIZ_IDS)}.map(quizId => ({ accountId: a.id, quizId, createdAt: now })));`,
      ].join(' ');
      await exec('docker', [
        'exec',
        `${project}-mongodb-1`,
        'mongosh',
        '--quiet',
        'galoy',
        '--eval',
        script,
      ]);
    },
    payInvoice: async (paymentRequest) => {
      await exec('docker', [
        'exec',
        `${project}-lnd-outside-1-1`,
        'lncli',
        ...LNCLI_AUTH,
        'payinvoice',
        '--force',
        '--pay_req',
        paymentRequest,
      ]);
    },
  };
};
