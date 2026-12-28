// What the tests of the virtual phone share: a phone out of the box, the app starting on it,
// and a server on this computer for its network to reach.
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { Platform } from 'react-native';
import { factoryReset, phone } from './phone';
import { host } from './system';

/** A phone out of the box, of the kind this run is for. */
export const outOfTheBox = (): void => {
  factoryReset();
  phone().platform = Platform.OS as 'android' | 'ios';
};

/** What the app imports, loaded by a start of the app of its own. */
export const startWith = (library: string) => {
  jest.resetModules();
  return jest.requireMock(library);
};

export const moment = (ms = 20): Promise<void> =>
  new Promise((resolve) => host().setTimeout(resolve, ms));

/** What a call answers, or 'nothing' when it stays without an answer for as long as is waited. */
export const outcome = (call: Promise<unknown>): Promise<unknown> =>
  Promise.race([call.then((answer) => ({ answer })), moment(60).then(() => 'nothing')]);

const servers = new Set<Server>();
const connections = new Set<Socket>();
/** A server on this computer, at a port the system picks. Returns its port. */
export const serve = async (
  listener: RequestListener,
  prepare: (server: Server) => void = () => {},
): Promise<number> => {
  const server = createServer(listener);
  prepare(server);
  servers.add(server);
  server.on('connection', (socket) => connections.add(socket));
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
  return (server.address() as AddressInfo).port;
};

/** Every server and what is still connected to one, live updates included. */
export const closeServers = async (): Promise<void> => {
  for (const connection of connections) connection.destroy();
  for (const server of servers) await new Promise((resolve) => server.close(resolve));
  connections.clear();
  servers.clear();
};
