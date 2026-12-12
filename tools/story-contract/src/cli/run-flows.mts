import { adbDevicePreparer } from '../adapters/adb-device-preparer.mts';
import { adbDeviceProbe } from '../adapters/adb-device-probe.mts';
import { maestroCliRunner } from '../adapters/maestro-cli-runner.mts';
import { type RunResult, runFlows } from '../app/run-flows.mts';
import { runRuntime } from '../app/run-runtime.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { fail } from '../domain/errors.mts';
import { flowStem } from '../domain/flows.mts';
import type { ExecutionPlan } from '../domain/ir.mts';
import { deviceWarning, type RunPick } from '../domain/run.mts';
import type { Flaky } from '../domain/run-history.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { Logger } from '../ports/logger.mts';
import type { CliArgs } from './args.mts';
import { flowEmitter } from './compose.mts';
import type { Prepared } from './contract-commands.mts';
import { recordHistory } from './run-history-file.mts';
import type { Runtime } from './runtime.mts';

/*
 * `run`: the variants that can run, on a device, through the Maestro CLI. Compile-time mode
 * runs the committed flows, refusing ones that are not what compile writes; runtime mode
 * emits them into a scratch directory first. Device-only variants skipped for want of a
 * physical device are warned about before and after. Any red fails the command.
 */

export const RUN_FILE = 'run.json';

/** Where the last run kept what its red flows left, one folder per variant. */
export const ARTIFACTS_DIR = 'run-artifacts';

/** Empties the artifacts folder, so it holds the last run's alone. */
const clearArtifacts = async (runtime: Runtime, directory: string): Promise<void> => {
  for (const file of await runtime.fs.list(directory))
    await runtime.fs.remove(`${directory}/${file}`);
};

const flowPath = (directory: string, plan: ExecutionPlan): string =>
  `${directory}/${flowStem(plan)}.yaml`;

/** The committed flows, each checked against what compile writes for its plan. */
const committedFlows = async (prepared: Prepared, runtime: Runtime) => {
  const { contract, outcomes } = prepared;
  const plans = outcomes.flatMap((outcome) => (outcome.plan === null ? [] : [outcome.plan]));
  const emitted = new Map(
    flowEmitter(contract)
      .emit(plans)
      .map((file) => [`${contract.flows}/${file.path}`, toText(file.bytes)]),
  );
  for (const plan of plans) {
    const file = flowPath(contract.flows, plan);
    const bytes = await runtime.fs.read(file);
    if (bytes === null || toText(bytes) !== emitted.get(file))
      fail('drift', `${file} is not what compile writes: run compile first`);
  }
  return (plan: ExecutionPlan) => flowPath(contract.flows, plan);
};

const scratchFlows = async (prepared: Prepared, runtime: Runtime) => {
  const { directory } = await runRuntime(
    { fs: runtime.fs, emitter: flowEmitter(prepared.contract) },
    prepared.outcomes,
  );
  return (plan: ExecutionPlan) => flowPath(directory, plan);
};

/**
 * The config's env, then each name it passes on from the environment, which must be set;
 * with --coverage, STORY_COVERAGE=1, which the story marker each flow runs waits for.
 */
const flowEnv = (args: CliArgs, contract: ContractConfig, runtime: Runtime) => ({
  ...contract.run.env,
  ...(args.coverage ? { STORY_COVERAGE: '1' } : {}),
  ...Object.fromEntries(
    contract.run.passEnv.map((name) => [
      name,
      runtime.env[name] ||
        fail('config', `${name} must be set to run the flows (contract.run.passEnv)`),
    ]),
  ),
});

/** Each red flow, with where its screenshots and log were kept; each flow's warnings. */
const reportRows = (rows: RunResult['rows'], logger: Logger): void => {
  for (const row of rows.filter((item) => item.status.kind === 'red'))
    logger.error(
      `red: ${row.variant.name}: ${row.status.reason}` +
        (row.artifacts === null ? '' : ` (screenshots and log: ${row.artifacts})`),
    );
  for (const row of rows)
    for (const warning of row.warnings) logger.warn(`${row.variant.name}: ${warning}`);
};

const report = (result: RunResult, flaky: readonly Flaky[], logger: Logger): void => {
  const red = result.rows.filter((row) => row.status.kind === 'red');
  reportRows(result.rows, logger);
  const retried = result.rows.filter((row) => row.retried).map((row) => row.variant.name);
  if (retried.length > 0)
    logger.warn(`ran again after the device or runner failed: ${retried.join(', ')}`);
  for (const item of flaky)
    logger.warn(
      `flaky: ${item.id} passed ${item.green} and failed ${item.red} times at ${item.commit.slice(0, 9)}; last: ${item.lastReason}`,
    );
  const held = Object.entries(result.pick.held).map(([status, total]) => `${total} ${status}`);
  logger.info(
    `${result.rows.length - red.length} green, ${red.length} red` +
      (held.length === 0 ? '' : `; not run: ${held.join(', ')}`),
  );
  const warning = deviceWarning(result.pick.deviceSkipped);
  if (warning !== null) logger.warn(warning);
};

const runJson = (result: RunResult, flaky: readonly Flaky[]): string =>
  `${JSON.stringify(
    {
      formatVersion: 1,
      variants: result.rows.map(({ variant, status, retried, artifacts, warnings }) => ({
        id: variant.name,
        status: status.kind,
        reason: status.reason,
        retried,
        artifacts,
        warnings,
      })),
      flaky,
      deviceSkipped: result.pick.deviceSkipped.map((outcome) => outcome.storyId),
      held: result.pick.held,
    },
    null,
    2,
  )}\n`;

const announce = (runtime: Runtime) => (pick: RunPick) => {
  runtime.logger.info(`running ${pick.run.length} flows on the device`);
  const warning = deviceWarning(pick.deviceSkipped);
  if (warning !== null) runtime.logger.warn(warning);
};

/** Runs the prepared variants and fails when any is red. */
export const executeRun = async (args: CliArgs, runtime: Runtime, prepared: Prepared) => {
  const { contract } = prepared;
  const fileOf = args.runtime
    ? await scratchFlows(prepared, runtime)
    : await committedFlows(prepared, runtime);
  const device = args.device ?? runtime.env.ANDROID_SERIAL ?? null;
  const artifacts = `${contract.reports}/${ARTIFACTS_DIR}`;
  await clearArtifacts(runtime, artifacts);
  const runner = maestroCliRunner({
    runner: runtime.runner,
    fs: runtime.fs,
    command: contract.run.command,
    env: flowEnv(args, contract, runtime),
    device,
    cwd: runtime.cwd,
    artifacts,
  });
  const result = await runFlows(
    {
      runner,
      probe: adbDeviceProbe(runtime.runner),
      preparer: adbDevicePreparer(runtime.runner, device),
      announce: announce(runtime),
    },
    prepared.outcomes,
    fileOf,
  );
  const flaky = await recordHistory(runtime, {
    reports: contract.reports,
    rows: result.rows,
    fileOf: (row) => fileOf(row.variant.plan),
  });
  report(result, flaky, runtime.logger);
  await runtime.fs.write(`${contract.reports}/${RUN_FILE}`, toBytes(runJson(result, flaky)));
  const red = result.rows.filter((row) => row.status.kind === 'red').length;
  if (red > 0) fail('red', `${red} flows red (${contract.reports}/${RUN_FILE})`);
};
