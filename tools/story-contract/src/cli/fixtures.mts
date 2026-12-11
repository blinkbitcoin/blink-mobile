import { startFixtureServer } from '../adapters/http-fixture-server.mts';
import { fixtureHandlersOf, parseFixtureRequest, runFixture } from '../app/run-fixture.mts';
import { fail } from '../domain/errors.mts';
import { configOf, loadDefault } from './config.mts';
import type { Command } from './run.mts';

/** Serves the consumer's fixtures until the process is asked to stop. */
export const fixturesCommand: Command = async (args, runtime) => {
  const { contract } = await configOf(args, runtime);
  const file =
    contract?.fixtures ??
    fail('config', 'fixtures needs contract.fixtures: the module that exports the fixtures');
  const handlers = fixtureHandlersOf(file, await loadDefault(runtime, file));
  const endpoint = (body: unknown) => {
    const request = parseFixtureRequest(body);
    runtime.logger.info(`fixture ${request.name} ${JSON.stringify(request.params)}`);
    return runFixture(handlers, request);
  };
  const server = await startFixtureServer(endpoint, runtime.logger, args.port);
  runtime.logger.info(`fixtures: ${Object.keys(handlers).join(', ')} on ${server.url}`);
  await runtime.untilStopped();
  await server.close();
  runtime.logger.info('fixtures: stopped');
};
