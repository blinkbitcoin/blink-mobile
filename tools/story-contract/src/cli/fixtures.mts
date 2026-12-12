import { type FixtureRoutes, startFixtureServer } from '../adapters/http-fixture-server.mts';
import { startCoverageCollector } from '../app/collect-coverage.mts';
import { coverageStore } from '../app/coverage-store.mts';
import { fixtureHandlersOf, parseFixtureRequest, runFixture } from '../app/run-fixture.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { fail } from '../domain/errors.mts';
import type { CliArgs } from './args.mts';
import { configOf, loadDefault } from './config.mts';
import type { Command } from './run.mts';
import type { Runtime } from './runtime.mts';

/** With --coverage, the routes the app and the story markers send to; none otherwise. */
const coverageRoutes = async (
  args: CliArgs,
  contract: ContractConfig,
  runtime: Runtime,
): Promise<FixtureRoutes> => {
  if (!args.coverage) return {};
  const coverage =
    contract.coverage ??
    fail('config', 'fixtures --coverage needs contract.coverage: what coverage counts');
  const store = coverageStore(runtime.fs, coverage.raw);
  const collector = await startCoverageCollector(store, runtime.logger, runtime.wait);
  runtime.logger.info(`fixtures: collecting coverage into ${coverage.raw}`);
  return { '/coverage': collector.coverage, '/story': collector.story };
};

/** Serves the consumer's fixtures until the process is asked to stop. */
export const fixturesCommand: Command = async (args, runtime) => {
  const { contract } = await configOf(args, runtime);
  const file = contract?.fixtures;
  if (contract === null || file === null || file === undefined)
    return fail('config', 'fixtures needs contract.fixtures: the module that exports the fixtures');
  const handlers = fixtureHandlersOf(file, await loadDefault(runtime, file));
  const fixture = (body: unknown) => {
    const request = parseFixtureRequest(body);
    runtime.logger.info(`fixture ${request.name} ${JSON.stringify(request.params)}`);
    return runFixture(handlers, request);
  };
  const routes = { '/fixture': fixture, ...(await coverageRoutes(args, contract, runtime)) };
  const server = await startFixtureServer(routes, runtime.logger, args.port);
  runtime.logger.info(`fixtures: ${Object.keys(handlers).join(', ')} on ${server.url}`);
  await runtime.untilStopped();
  await server.close();
  runtime.logger.info('fixtures: stopped');
};
