import { importStories } from '../app/import-stories.mts';
import { verifyStories } from '../app/verify-stories.mts';
import { type ErrorCode, fail, StoryContractError } from '../domain/errors.mts';
import { type CliArgs, parseCliArgs, USAGE } from './args.mts';
import { backgroundsCommand } from './backgrounds.mts';
import { importDeps, verifyDeps } from './compose.mts';
import { configOf } from './config.mts';
import { CONTRACT_COMMANDS } from './contract-commands.mts';
import { coverageCommand } from './coverage.mts';
import { fixturesCommand } from './fixtures.mts';
import { LLM_COMMANDS } from './llm-commands.mts';
import { refreshCommand } from './refresh.mts';
import { reportImport, reportVerify } from './report.mts';
import type { Runtime } from './runtime.mts';

export type Command = (args: CliArgs, runtime: Runtime) => Promise<void>;

const importCommand: Command = async (args, runtime) => {
  const { config, outputDir } = await configOf(args, runtime);
  const result = await importStories(importDeps(config, runtime), {
    outputDir,
    ref: args.ref,
    defaultRef: config.source.ref,
    check: args.check,
    skipUnavailable: args.skipUnavailable,
    shotsLimitBytes: config.shotsLimitBytes,
  });
  reportImport(result, runtime.logger);
};

const verifyCommand: Command = async (args, runtime) => {
  const { outputDir } = await configOf(args, runtime);
  reportVerify(await verifyStories(verifyDeps(runtime), outputDir), outputDir, runtime.logger);
};

const COMMANDS: Readonly<Record<string, Command>> = {
  import: importCommand,
  verify: verifyCommand,
  ...CONTRACT_COMMANDS,
  ...LLM_COMMANDS,
  refresh: refreshCommand,
  fixtures: fixturesCommand,
  coverage: coverageCommand,
  backgrounds: backgroundsCommand,
};

const EXIT_CODES: Partial<Readonly<Record<ErrorCode, number>>> = { usage: 2 };

const exitCodeFor = (error: unknown, runtime: Runtime): number => {
  if (error instanceof StoryContractError) {
    runtime.logger.error(error.message);
    return EXIT_CODES[error.code] ?? 1;
  }
  runtime.logger.error(String(error instanceof Error ? error.stack : error));
  return 1;
};

const execute = async (args: CliArgs, runtime: Runtime): Promise<number> => {
  if (args.help) {
    runtime.logger.info(USAGE);
    return 0;
  }
  const name = args.command ?? fail('usage', USAGE);
  const command = COMMANDS[name] ?? fail('usage', `unknown command "${name}"\n\n${USAGE}`);
  await command(args, runtime);
  return 0;
};

/** Runs the CLI and answers its exit code: 0 done or skipped, 1 failed, 2 misused. */
export const runCli = async (argv: readonly string[], runtime: Runtime): Promise<number> => {
  try {
    return await execute(parseCliArgs(argv), runtime);
  } catch (error) {
    return exitCodeFor(error, runtime);
  }
};
