import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { StoryContractError } from '../domain/errors.mts';
import type { FixtureResult } from '../ports/fixture-handlers.mts';
import type { Logger } from '../ports/logger.mts';

/*
 * The fixture service flows call, one POST route per endpoint: `POST /fixture` with
 * `{ name, params }` answers the fixture's result as JSON (200), a request it refuses (400),
 * or a fixture that failed (500), each with `{ error }`; a coverage run adds the coverage
 * routes the same way. It listens on the loopback only: it seeds a local backend for tests.
 */

/** Answers a request body; a `fixture` error refuses the request. */
export type FixtureEndpoint = (body: unknown) => Promise<FixtureResult>;

/** The endpoints by route (`/fixture`). */
export type FixtureRoutes = Readonly<Record<string, FixtureEndpoint>>;

const HOST = '127.0.0.1';

const readBody = async (request: IncomingMessage): Promise<unknown> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
};

const send = (response: ServerResponse, status: number, body: unknown): void => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};

/** A refused request is the caller's mistake (400); anything else the fixture's (500). */
const statusOf = (error: unknown): number =>
  error instanceof StoryContractError && error.code === 'fixture' ? 400 : 500;

const endpointOf = (routes: FixtureRoutes, request: IncomingMessage) => {
  const route = String(request.url);
  return request.method === 'POST' && Object.hasOwn(routes, route)
    ? { route, endpoint: routes[route] as FixtureEndpoint }
    : null;
};

const handle =
  (routes: FixtureRoutes, logger: Logger) =>
  async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const found = endpointOf(routes, request);
    if (found === null) {
      send(response, 404, { error: `only POST ${Object.keys(routes).join(', ')}` });
      return;
    }
    try {
      send(response, 200, await found.endpoint(await readBody(request)));
    } catch (error) {
      const message = (error as Error).message;
      logger.error(`${found.route.slice(1)} failed: ${message}`);
      send(response, statusOf(error), { error: message });
    }
  };

export type FixtureServer = {
  /** Where flows reach it: `http://127.0.0.1:<port>`. */
  readonly url: string;
  close(): Promise<void>;
};

const closing = (server: Server) => (): Promise<void> =>
  new Promise((resolve) => {
    server.close(() => resolve());
  });

/** Starts the service on the port (0 picks a free one). */
export const startFixtureServer = (
  routes: FixtureRoutes,
  logger: Logger,
  port: number,
): Promise<FixtureServer> => {
  const server = createServer(handle(routes, logger));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      const { port: bound } = server.address() as AddressInfo;
      resolve({ url: `http://${HOST}:${bound}`, close: closing(server) });
    });
  });
};
