// Serves the app's web build and passes its requests to the story proxy, which has the local
// backend behind it (user-stories/adapter/network/proxy.mts), all on one address, so the page
// needs no other host. serve.mts starts it.
//
// The app looks for its backend one port above Metro's. The page tells it Metro is one port
// below its own (page/react-native.extra.tsx), so what it asks comes here.
import { createReadStream, existsSync, statSync } from 'node:fs';
import {
  request as ask,
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { connect } from 'node:net';
import path from 'node:path';
import { answerForAbsent } from './absent-fields.mts';
import { pageHtml } from './page/html.mts';
import { priceHistory } from './price-history.mts';

const HOST = '127.0.0.1';
const here = import.meta.dirname;
const root = path.dirname(here);

/** What the local backend's schema lacks of what the app asks for. */
const ABSENT = ['welcomeProfile', 'cardHolder'];

const TYPES: Readonly<Record<string, string>> = {
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

const send = (response: ServerResponse, file: string): void => {
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
    response.writeHead(404).end(`no ${file}`);
    return;
  }
  const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
  response.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=600' });
  createReadStream(file).pipe(response);
};

const FONT_FOLDERS = [
  'app/assets/fonts',
  'node_modules/react-native-vector-icons/Fonts',
  'web/fonts',
];

/** The asset the bundle names, the sharpest of its sizes: `/assets/app/x/logo.png`. */
const assetFile = (url: URL): string => {
  const named = url.searchParams.get('unstable_path') ?? url.pathname.slice('/assets/'.length);
  const file = path.join(root, path.normalize(`/${decodeURIComponent(named)}`));
  const { dir, name, ext } = path.parse(file);
  return (
    ['@3x', '@2x', ''].map((size) => path.join(dir, `${name}${size}${ext}`)).find(existsSync) ??
    file
  );
};

const staticFile = (url: URL, bundle: string): string | null => {
  const { pathname } = url;
  if (pathname === '/app.js') return bundle;
  if (pathname === '/skia/canvaskit.wasm')
    return path.join(root, 'node_modules/canvaskit-wasm/bin/full/canvaskit.wasm');
  if (pathname.startsWith('/assets/')) return assetFile(url);
  if (!pathname.startsWith('/fonts/')) return null;
  const name = path.basename(decodeURIComponent(pathname));
  return FONT_FOLDERS.map((folder) => path.join(root, folder, name)).find(existsSync) ?? name;
};

const bodyOf = async (request: IncomingMessage): Promise<Buffer> => {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts);
};

type Passed = {
  request: IncomingMessage;
  response: ServerResponse;
  body: Buffer;
  /** What the page gets in place of the backend's answer, once there is one; null for none. */
  instead: unknown;
};

const toBackend = (backend: number, { request, response, body, instead }: Passed): void => {
  const { 'transfer-encoding': _chunked, ...headers } = request.headers;
  const onward = ask(
    {
      host: HOST,
      port: backend,
      method: request.method,
      path: request.url,
      headers: { ...headers, host: `localhost:${backend}`, 'content-length': body.length },
    },
    (answer) => {
      if (instead !== null) {
        answer.resume();
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify(instead));
        return;
      }
      response.writeHead(answer.statusCode as number, answer.headers);
      answer.pipe(response);
    },
  );
  // What a story breaks, the proxy drops or never answers, and the app is to see just that.
  onward.on('error', () => request.socket.destroy());
  response.on('close', () => onward.destroy());
  onward.end(body);
};

/**
 * What the backend under test cannot answer, answered here; null for the rest. It is asked all
 * the same, so a story that breaks the network breaks these requests with the others.
 */
const answered = (text: string): unknown =>
  answerForAbsent(text, ABSENT) ?? priceHistory(text, Date.now());

type Options = { backend: number; bundle: string };

/** The server of a web build: the bundle it hands out, and the port its requests go on to. */
export const webServer = ({ backend, bundle }: Options): Server => {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url as string, 'http://page');
    if (url.pathname === '/') {
      response.writeHead(200, { 'content-type': 'text/html' }).end(pageHtml());
      return;
    }
    const file = staticFile(url, bundle);
    if (file !== null) {
      send(response, file);
      return;
    }
    const body = await bodyOf(request);
    const instead = url.pathname === '/graphql' ? answered(body.toString()) : null;
    toBackend(backend, { request, response, body, instead });
  });

  // The app's subscriptions: a web socket, passed on as it is.
  server.on('upgrade', (request, socket, head) => {
    const onward = connect(backend, HOST, () => {
      const headers = Object.entries({ ...request.headers, host: `localhost:${backend}` });
      const lines = headers.map(([name, value]) => `${name}: ${value}`);
      onward.write(`${request.method} ${request.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
      onward.write(head);
      onward.pipe(socket).pipe(onward);
    });
    onward.on('error', () => socket.destroy());
    socket.on('error', () => onward.destroy());
  });
  return server;
};
