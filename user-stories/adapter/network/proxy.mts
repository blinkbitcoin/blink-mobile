import { createServer, request } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import type { Duplex } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  cutsConnections,
  operationOf,
  QUIET_LIMIT_MS,
  QUIET_MS,
  type Rule,
  ruleOn,
} from './rules.mts';

/*
 * The story proxy: what an app on an emulator reaches in place of the backend under test.
 * It passes everything through as it is, except what the rules of the moment refuse or hold
 * (rules.mts), which is how a story breaks the network without code in the app. The Jest
 * adapter's virtual phone applies the same rules itself and does not come through here.
 */
export type StoryProxy = {
  /** The port it listens on, once it does; rejects when it cannot (the port is taken). */
  readonly ready: Promise<number>;
  /** The rules from now on. A request held by the old ones is let go, its connection closed. */
  rules(next: readonly Rule[]): void;
  /**
   * Resolves once no request is on its way to the backend and none has been for `forMs`
   * (rules.mts, QUIET_MS), or at the latest after `withinMs`.
   */
  quiet(forMs?: number, withinMs?: number): Promise<void>;
  close(): Promise<void>;
};

type Upstream = { readonly host: string; readonly port: number };

/**
 * An outside server the proxy plays itself under a path of its own (network/btcmap.mts): its
 * answer for a path, or null for a path that is the backend's. It is another service than
 * the backend, so the backend's faults do not reach it.
 */
export type Played = (path: string) => { status: number; body: unknown } | null;

export const startProxy = (
  port: number,
  upstream: Upstream,
  plays: Played = () => null,
): StoryProxy => {
  let rules: readonly Rule[] = [];
  const held = new Set<Duplex>();
  const live = new Set<Duplex>();
  // The requests passed on and not yet answered in full, and when that number last changed.
  let onTheirWay = 0;
  let changed = Date.now();
  const moved = (by: number) => {
    onTheirWay += by;
    changed = Date.now();
  };
  const drop = (sockets: Set<Duplex>) => {
    for (const socket of sockets) socket.destroy();
  };

  const server = createServer((asked, answer) => {
    const played = plays((asked.url as string).split('?')[0] as string);
    if (played) {
      answer.writeHead(played.status, { 'content-type': 'application/json' });
      answer.end(JSON.stringify(played.body));
      return;
    }
    const chunks: Buffer[] = [];
    asked.on('data', (chunk: Buffer) => chunks.push(chunk));
    asked.on('end', () => {
      const body = Buffer.concat(chunks);
      const rule = ruleOn(rules, operationOf(body.toString()));
      if (rule?.effect === 'refuse') return void asked.socket.destroy();
      if (rule?.effect === 'hold') {
        held.add(asked.socket);
        asked.socket.once('close', () => held.delete(asked.socket));
        return;
      }
      if (rule?.effect === 'answer') {
        answer.writeHead(200, { 'content-type': 'application/json' });
        answer.end(JSON.stringify(rule.answer));
        return;
      }
      const sent = request(
        { ...upstream, method: asked.method, path: asked.url, headers: asked.headers },
        (got) => {
          answer.writeHead(got.statusCode as number, got.headers);
          got.pipe(answer);
        },
      );
      // No backend there: the app gets what it would without the proxy, a dropped connection.
      sent.on('error', () => asked.socket.destroy());
      moved(1);
      sent.once('close', () => moved(-1));
      sent.end(body);
    });
  });

  // An upgraded connection (the live updates' WebSocket) is carried as bytes, both ways.
  server.on('upgrade', (asked, socket, head) => {
    if (cutsConnections(rules)) return void socket.destroy();
    const backend = connect(upstream.port, upstream.host, () => {
      const headers = asked.rawHeaders
        .map((value, index) => (index % 2 === 0 ? `${value}: ` : `${value}\r\n`))
        .join('');
      backend.write(`${asked.method} ${asked.url} HTTP/1.1\r\n${headers}\r\n`);
      backend.write(head);
      socket.pipe(backend);
      backend.pipe(socket);
    });
    live.add(socket);
    const end = () => {
      live.delete(socket);
      socket.destroy();
      backend.destroy();
    };
    for (const side of [socket, backend]) side.on('close', end).on('error', end);
  });

  const ready = new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });

  return {
    ready,
    rules: (next) => {
      rules = next;
      drop(held);
      if (cutsConnections(next)) drop(live);
    },
    quiet: async (forMs = QUIET_MS, withinMs = QUIET_LIMIT_MS) => {
      const until = Date.now() + withinMs;
      while ((onTheirWay > 0 || Date.now() - changed < forMs) && Date.now() < until)
        await sleep(20);
    },
    close: async () => {
      drop(held);
      drop(live);
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
};
