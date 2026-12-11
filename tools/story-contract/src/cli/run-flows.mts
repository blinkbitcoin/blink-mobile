import { adbDeviceProbe } from '../adapters/adb-device-probe.mts';
import { maestroCliRunner } from '../adapters/maestro-cli-runner.mts';
import { type RunResult, runFlows } from '../app/run-flows.mts';
import { runRuntime } from '../app/run-runtime.mts';
import type { ContractConfig } from '../domain/contract-config.mts';
import { fail } from '../domain/errors.mts';
import { flowStem } from '../domain/flows.mts';
import type { ExecutionPlan } from '../domain/ir.mts';
import { deviceWarning } from '../domain/run.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { Logger } from '../ports/logger.mts';
import type { CliArgs } from './args.mts';
import { flowEmitter } from './compose.mts';
import type { Prepared } from './contract-commands.mts';
import type { Runtime } from './runtime.mts';

/*
 * `run`: the variants that can run, on a device, through the Maestro CLI. Compile-time mode
 * runs the committed flows, refusing ones that are not what compile writes; runtime mode
 * emits them into a scratch directory first. Device-only variants skipped for want of a
 * physical device are warned about before and after. Any red fails the command.
 */

export const RUN_FILE = 'run.json';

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

/** The config's env, then each name it passes on from the environment, which must be set. */
const flowEnv = (contract: ContractConfig, runtime: Runtime): Record<string, string> => ({
  ...contract.run.env,
  ...Object.fromEntries(
    contract.run.passEnv.map((name) => [
      name,
      runtime.env[name] ||
        fail('config', `${name} must be set to run the flows (contract.run.passEnv)`),
    ]),
  ),
});

const report = (result: RunResult, logger: Logger): void => {
  const red = result.rows.filter((row) => row.status.kind === 'red');
  for (const row of red) logger.error(`red: ${row.variant.name}: ${row.status.reason}`);
  const held = Object.entries(result.pick.held).map(([status, total]) => `${total} ${status}`);
  logger.info(
    `${result.rows.length - red.length} green, ${red.length} red` +
      (held.length === 0 ? '' : `; not run: ${held.join(', ')}`),
  );
  const warning = deviceWarning(result.pick.deviceSkipped);
  if (warning !== null) logger.warn(warning);
};

const runJson = (result: RunResult): string =>
  `${JSON.stringify(
    {
      formatVersion: 1,
      variants: result.rows.map(({ variant, status }) => ({
        id: variant.name,
        status: status.kind,
        reason: status.reason,
      })),
      deviceSkipped: result.pick.deviceSkipped.map((outcome) => outcome.storyId),
      held: result.pick.held,
    },
    null,
    2,
  )}\n`;

/** Runs the prepared variants and fails when any is red. */
export const executeRun = async (args: CliArgs, runtime: Runtime, prepared: Prepared) => {
  const { contract } = prepared;
  const fileOf = args.runtime
    ? await scratchFlows(prepared, runtime)
    : await committedFlows(prepared, runtime);
  const runner = maestroCliRunner({
    runner: runtime.runner,
    fs: runtime.fs,
    command: contract.run.command,
    env: flowEnv(contract, runtime),
    device: args.device ?? runtime.env.ANDROID_SERIAL ?? null,
    cwd: runtime.cwd,
  });
  const probe = adbDeviceProbe(runtime.runner);
  const result = await runFlows(
    {
      runner,
      probe,
      announce: (pick) => {
        runtime.logger.info(`running ${pick.run.length} flows on the device`);
        const warning = deviceWarning(pick.deviceSkipped);
        if (warning !== null) runtime.logger.warn(warning);
      },
    },
    prepared.outcomes,
    fileOf,
  );
  report(result, runtime.logger);
  await runtime.fs.write(`${contract.reports}/${RUN_FILE}`, toBytes(runJson(result)));
  const red = result.rows.filter((row) => row.status.kind === 'red').length;
  if (red > 0) fail('red', `${red} flows red (${contract.reports}/${RUN_FILE})`);
};
