import type { Backend, Variables } from './backend.mts';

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

/** What the fixtures do through the admin API, and nothing more. */
const ADMIN_SCOPE = 'VIEW_ACCOUNTS CHANGELEVEL_ACCOUNT';

const LNCLI_AUTH = [
  '--macaroonpath',
  '/root/.lnd/data/chain/bitcoin/regtest/admin.macaroon',
  '--tlscertpath',
  '/root/.lnd/tls.cert',
];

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
