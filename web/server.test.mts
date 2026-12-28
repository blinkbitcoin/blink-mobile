import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { type AddressInfo, connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { webServer } from './server.mts';

const bundle = path.join(mkdtempSync(path.join(tmpdir(), 'web-server-')), 'app.js');
const portOf = (server: Server) => (server.address() as AddressInfo).port;
const listening = (server: Server) =>
  new Promise<Server>((done) => server.listen(0, '127.0.0.1', () => done(server)));

type Asked = { method?: string; url?: string; host?: string; body: string };
const asked: Asked[] = [];
const bodyOf = async (request: IncomingMessage) => {
  let body = '';
  for await (const part of request) body += part;
  return body;
};

let backend: Server;
let page: Server;
let origin: string;

before(async () => {
  writeFileSync(bundle, 'start();');
  backend = await listening(
    createServer(async (request, response) => {
      const { method, url, headers } = request;
      asked.push({ method, url, host: headers.host, body: await bodyOf(request) });
      response.writeHead(201, { 'x-from': 'backend' }).end('{"data":1}');
    }),
  );
  backend.on('upgrade', (request: IncomingMessage, socket: Socket) => {
    asked.push({ url: request.url, host: request.headers.host, body: '' });
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
    );
    socket.end();
  });
  page = await listening(webServer({ backend: portOf(backend), bundle }));
  origin = `http://127.0.0.1:${portOf(page)}`;
});
after(() => {
  for (const server of [page, backend]) {
    server.closeAllConnections();
    server.close();
  }
});
beforeEach(() => {
  asked.length = 0;
});

const typeOf = async (url: string) => {
  const response = await fetch(origin + url);
  await response.arrayBuffer();
  return response.status === 200 ? response.headers.get('content-type') : response.status;
};

describe('the page and its files', () => {
  it('are the page, and the bundle it was given', async () => {
    assert.match(await (await fetch(origin)).text(), /<div id="root">/);
    assert.equal(await (await fetch(`${origin}/app.js`)).text(), 'start();');
  });

  it('are the app’s own files, by the names the bundle gives them', async () => {
    assert.equal(await typeOf('/skia/canvaskit.wasm'), 'application/wasm');
    assert.equal(await typeOf('/fonts/DMSans-Bold.ttf'), 'font/ttf');
    assert.equal(await typeOf('/assets/app-tooling.json'), 'application/octet-stream');
    assert.equal(
      await typeOf(`/assets/?unstable_path=${encodeURIComponent('package.json')}`),
      'application/octet-stream',
    );
    assert.equal(await typeOf('/fonts/none.ttf'), 404);
    assert.equal(await typeOf('/assets/app/none.png'), 404);
  });

  it('are not there when the name is a folder, and the server stays up', async () => {
    assert.equal(await typeOf('/assets/app/assets'), 404);
    assert.equal(await typeOf('/app.js'), 'text/javascript');
  });

  it('stay inside the checkout', async () => {
    assert.equal(
      await typeOf(
        `/assets/?unstable_path=${encodeURIComponent('../../../../../../../etc/hosts')}`,
      ),
      404,
    );
  });
});

describe('what the app asks its backend', () => {
  it('goes on to the backend as it is, and its answer comes back', async () => {
    const body = JSON.stringify({ query: '{ me { id } }' });
    const response = await fetch(`${origin}/graphql?a=1`, { method: 'POST', body });
    assert.deepEqual([response.status, response.headers.get('x-from')], [201, 'backend']);
    assert.equal(await response.text(), '{"data":1}');
    const host = `localhost:${portOf(backend)}`;
    assert.deepEqual(asked, [{ method: 'POST', url: '/graphql?a=1', host, body }]);
  });

  it('goes on to the backend outside GraphQL too, such as a login', async () => {
    await (await fetch(`${origin}/auth/login`, { method: 'POST', body: 'welcomeProfile' })).text();
    assert.deepEqual([asked[0]?.url, asked[0]?.body], ['/auth/login', 'welcomeProfile']);
  });

  it('is answered here when the backend under test cannot', async () => {
    const ask = async (body: object) =>
      (await fetch(`${origin}/graphql`, { method: 'POST', body: JSON.stringify(body) })).json();
    const absent = (await ask({ query: '{ me { welcomeProfile { id } } }' })) as { data: null };
    assert.equal(absent.data, null);
    const prices = (await ask({ operationName: 'btcPriceList' })) as {
      data: { btcPriceList: object[] };
    };
    assert.ok(prices.data.btcPriceList.length > 0);
    assert.equal(asked.length, 2);
  });

  it('is not answered here either while the story proxy drops it', async () => {
    const down = await listening(createServer((request) => void request.socket.destroy()));
    const cutOff = await listening(webServer({ backend: portOf(down), bundle }));
    const body = JSON.stringify({ query: '{ me { welcomeProfile { id } } }' });
    await assert.rejects(
      fetch(`http://127.0.0.1:${portOf(cutOff)}/graphql`, { method: 'POST', body }),
    );
    for (const server of [cutOff, down]) server.close();
  });

  it('goes on to the backend when it is no JSON, for the backend to refuse', async () => {
    const response = await fetch(`${origin}/graphql`, { method: 'POST', body: 'no json' });
    assert.equal(response.status, 201);
    assert.equal(asked[0]?.body, 'no json');
  });

  it('opens its web sockets there too', async () => {
    const socket = new WebSocket(`${origin.replace('http', 'ws')}/graphqlws`);
    await new Promise((done) => socket.addEventListener('close', done));
    assert.equal(asked[0]?.url, '/graphqlws');
    assert.equal(asked[0]?.host, `localhost:${portOf(backend)}`);
  });

  it('hangs up on the backend when the page goes away in the middle', async () => {
    const quiet = createServer();
    const left = new Promise((done) => {
      quiet.on('upgrade', (_request, socket: Socket) => {
        socket.on('end', () => done(socket.destroy())).resume();
        leave();
      });
    });
    const between = await listening(webServer({ backend: portOf(await listening(quiet)), bundle }));
    const client = connect(portOf(between), '127.0.0.1');
    const leave = () => client.resetAndDestroy();
    client.write(
      'GET /graphqlws HTTP/1.1\r\nHost: a\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
    );
    await left;
    quiet.close();
    between.close();
  });

  it('lets go of a request the story proxy holds when the page goes away', async () => {
    const holding = createServer();
    const letGo = new Promise((done) => {
      holding.on('request', (request) => {
        request.socket.on('close', done);
        page.abort();
      });
    });
    const page = new AbortController();
    const between = await listening(
      webServer({ backend: portOf(await listening(holding)), bundle }),
    );
    const asking = fetch(`http://127.0.0.1:${portOf(between)}/graphql`, {
      method: 'POST',
      body: '{}',
      signal: page.signal,
    });
    await assert.rejects(asking, /aborted/);
    await letGo;
    holding.close();
    between.close();
  });

  it('loses its connection when the story proxy drops it, as a phone does', async () => {
    const gone = await listening(createServer());
    const port = portOf(gone);
    await new Promise((done) => gone.close(done));
    const alone = await listening(webServer({ backend: port, bundle }));
    const at = `127.0.0.1:${portOf(alone)}`;
    await assert.rejects(fetch(`http://${at}/graphql`, { method: 'POST', body: '{}' }));
    const socket = new WebSocket(`ws://${at}/graphqlws`);
    await new Promise((done) => socket.addEventListener('close', done));
    alone.closeAllConnections();
    alone.close();
  });
});
