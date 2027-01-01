import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

/*
 * `backend.sh up`, run for real in a throwaway checkout: docker, sleep and core's vendored
 * quickstart are fakes that record their calls in one log, and the API is a local server
 * that answers as each test says.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

type Answer = { readonly status?: number; readonly body: unknown };
type Api = { login: () => Answer; wallets: () => Answer; address: () => Answer };

const ok = (data: unknown): Answer => ({ body: { data } });
const LOGGED_IN = ok({ userLogin: { authToken: 'token-1', errors: [] } });
const WALLETS = ok({
  me: {
    defaultAccount: {
      wallets: [
        { id: 'usd-1', walletCurrency: 'USD' },
        { id: 'btc-1', walletCurrency: 'BTC' },
      ],
    },
  },
});
const ADDRESS = ok({ onChainAddressCreate: { address: 'bcrt1q', errors: [] } });
const NO_ADDRESS = ok({
  onChainAddressCreate: { address: null, errors: [{ message: 'bria is not ready' }] },
});

/** The answers in order, the last one repeated. */
const inTurn = (...answers: Answer[]) => {
  const queue = [...answers];
  return () => (queue.length > 1 ? queue.shift() : queue[0]) as Answer;
};

let root: string;
let log: string;
let server: Server;
let port: number;
let api: Api;
let phones: string[];

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text, { mode: 0o755 });
};
const calls = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'backend-'));
  log = path.join(root, 'calls.log');
  fs.writeFileSync(log, '');
  phones = [];
  api = { login: () => LOGGED_IN, wallets: () => WALLETS, address: () => ADDRESS };
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      const { query, variables } = JSON.parse(body) as {
        query: string;
        variables: { input?: { phone?: string } };
      };
      if (variables.input?.phone) phones.push(variables.input.phone);
      const operation = query.includes('userLogin')
        ? 'login'
        : query.includes('onChainAddressCreate')
          ? 'address'
          : 'wallets';
      const isAuthorized = request.headers.authorization === 'Bearer token-1';
      fs.appendFileSync(log, `api ${operation}${isAuthorized ? ' as the user' : ''}\n`);
      const { status = 200, body: answer } = api[operation]();
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(typeof answer === 'string' ? answer : JSON.stringify(answer));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;

  write('dev/bin/backend.sh', fs.readFileSync(path.join(HERE, 'backend.sh'), 'utf8'));
  fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(root, 'node_modules'));
  // Core's helpers, as far as backend.sh uses them. A file holds each piece of state.
  write(
    'dev/vendor/blink-quickstart/bin/helpers.sh',
    `count() { cat "$STATE/channels" 2>/dev/null || echo 0; }
bitcoin_cli() { echo "bitcoin $*" >>"$CALLS"; }
lnd_cli() {
  case "$1" in
    listchannels) jq -n --argjson n "$(count)" '{channels: [range($n)]}' ;;
    addinvoice) echo '{"payment_request":"lnbcrt1"}' ;;
    payinvoice) [ ! -e "$STATE/no-payments" ] ;;
  esac
}
lnd_outside_cli() { lnd_cli "$@"; }
`,
  );
  write(
    'dev/vendor/blink-quickstart/bin/quickstart.sh',
    `echo quickstart >>"$CALLS"
[ ! -e "$STATE/quickstart-fails" ] || exit 1
echo 1 >"$STATE/channels"
`,
  );
  write(
    'bin/docker',
    `#!/bin/sh
case " $* " in
  *" config "*) echo '{"services":{"api":{"image":"api@sha256:1"}}}' ;;
  *" pull "*) echo pull >>"$CALLS" ;;
  *" up "*) echo up >>"$CALLS" ;;
esac
`,
  );
  write('bin/sleep', '#!/bin/sh\necho sleep >>"$CALLS"\n');
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(root, { recursive: true, force: true });
});

const state = (file: string, text = '') => fs.writeFileSync(path.join(root, file), text);

const up = () =>
  new Promise<{ code: number | null; stderr: string }>((resolve) => {
    const child = spawn('bash', [path.join(root, 'dev/bin/backend.sh'), 'up'], {
      env: {
        ...process.env,
        PATH: `${path.join(root, 'bin')}:${process.env.PATH}`,
        CALLS: log,
        STATE: root,
        // The API's port is the base plus two (dev/bin/backend.sh).
        APP_PORT_BASE: String(port - 2),
        COMPOSE_PROJECT_NAME: 'backend-test',
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (code) => resolve({ code, stderr }));
  });

const READY = ['api login', 'api wallets as the user', 'api address as the user'];

describe('backend.sh up', () => {
  it('seeds a fresh stack once a user can log in and get an address', async () => {
    const { code, stderr } = await up();

    assert.equal(code, 0, stderr);
    assert.deepEqual(calls(), ['pull', 'up', ...READY, 'quickstart']);
    assert.match(stderr, /up: GraphQL on/);
  });

  it('waits while the login is refused, garbled or without wallets', async () => {
    api.login = inTurn(
      { status: 502, body: '<html>bad gateway</html>' },
      ok({ userLogin: { authToken: null, errors: [{ message: 'kratos' }] } }),
      LOGGED_IN,
    );
    api.wallets = inTurn(ok({ me: null }), WALLETS);

    const { code, stderr } = await up();

    assert.equal(code, 0, stderr);
    assert.deepEqual(calls().slice(2), [
      'api login',
      'sleep',
      'api login',
      'sleep',
      'api login',
      'api wallets as the user',
      'sleep',
      ...READY,
      'quickstart',
    ]);
  });

  it('waits while the API gives no address', async () => {
    api.address = inTurn(NO_ADDRESS, ADDRESS);

    const { code, stderr } = await up();

    assert.equal(code, 0, stderr);
    assert.deepEqual(calls().slice(2), [...READY, 'sleep', ...READY, 'quickstart']);
  });

  it('stops with the API’s last answer when it never gets ready', async () => {
    api.address = () => NO_ADDRESS;

    const { code, stderr } = await up();

    assert.equal(code, 1);
    assert.match(stderr, /the API is not ready after 60 tries.*bria is not ready/);
    // The API allows 8 logins an hour for a number and 20 addresses for an account: a number
    // tried twice, or the quickstart's own user, would use them up.
    assert.equal(phones.length, 60);
    assert.equal(new Set(phones).size, 60);
    assert.ok(!phones.includes('+16505554328'));
    assert.ok(!calls().includes('quickstart'));
  });

  it('says so when nothing listens on the port', async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));

    const { code, stderr } = await up();
    server.listen(0);

    assert.equal(code, 1);
    assert.match(stderr, /the API is not ready after 60 tries.*no answer/);
  });

  it('says what the API answers when the quickstart fails', async () => {
    state('quickstart-fails');
    api.address = inTurn(ADDRESS, NO_ADDRESS);

    const { code, stderr } = await up();

    assert.equal(code, 1);
    assert.match(stderr, /quickstart failed.*bria is not ready/);
  });

  it('says the API works when the quickstart failed for another reason', async () => {
    state('quickstart-fails');

    const { code, stderr } = await up();

    assert.equal(code, 1);
    assert.match(stderr, /quickstart failed.*logs a user in and gives an address/);
  });

  it('leaves a stack that is already set up alone', async () => {
    state('channels', '1');

    const { code, stderr } = await up();

    assert.equal(code, 0, stderr);
    assert.deepEqual(calls(), ['pull', 'up']);
    assert.match(stderr, /already set up/);
  });

  it('stops when the channel cannot be balanced', async () => {
    state('no-payments');

    const { code, stderr } = await up();

    assert.equal(code, 1);
    assert.match(stderr, /could not balance/);
  });
});
