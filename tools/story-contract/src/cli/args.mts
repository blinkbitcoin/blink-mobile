import { parseArgs } from 'node:util';
import { fail } from '../domain/errors.mts';

export type CliArgs = {
  readonly command: string | null;
  readonly config: string | null;
  readonly ref: string | null;
  readonly check: boolean;
  readonly skipUnavailable: boolean;
  readonly strict: boolean;
  readonly area: string | null;
  readonly id: string | null;
  readonly runtime: boolean;
  readonly dryRun: boolean;
  readonly help: boolean;
};

export const USAGE = `Usage: story-contract import --config <path> [--ref <ref>] [--check] [--skip-unavailable]
       story-contract verify --config <path>
       story-contract compile --config <path> [--check] [--strict] [--area <area>] [--id <id>]
       story-contract report --config <path> [--check]
       story-contract run --config <path> --runtime --dry-run [--area <area>] [--id <id>]

  import              Import the stories from their source into the config's output directory.
  verify              Check the imported stories against their own index.json, offline.
  compile             Resolve every scenario and write its flow; delete flows no longer compiled.
  report              Write the status and pending-step reports.
  run                 Resolve and emit into a scratch directory (runtime mode); --dry-run stops
                      there, as executing comes with the runner.
  --config <path>     The consumer's config module (story-contract.config.mts).
  --ref <ref>         A branch, tag or sha to import instead of the config's ref.
  --check             Re-derive everything and fail on any difference; writes nothing.
                      For import without --ref, against the commit source.json pins.
  --skip-unavailable  Skip with a warning, instead of failing, when the source cannot be reached.
  --strict            Fail when any scenario is pending.
  --area <area>       Only the stories of one area.
  --id <id>           Only one story.
  --runtime           Runtime mode: nothing is written to the repository.
  --dry-run           Resolve and emit, but do not execute.
  -h, --help          Show this help.`;

const OPTIONS = {
  config: { type: 'string' },
  ref: { type: 'string' },
  check: { type: 'boolean', default: false },
  'skip-unavailable': { type: 'boolean', default: false },
  strict: { type: 'boolean', default: false },
  area: { type: 'string' },
  id: { type: 'string' },
  runtime: { type: 'boolean', default: false },
  'dry-run': { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const;

const parse = (argv: readonly string[]) => {
  try {
    return parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    return fail('usage', `${(error as Error).message}\n\n${USAGE}`);
  }
};

export const parseCliArgs = (argv: readonly string[]): CliArgs => {
  const { values, positionals } = parse(argv);
  if (positionals.length > 1)
    fail('usage', `one command at a time, not "${positionals.join(' ')}"\n\n${USAGE}`);
  return {
    command: positionals[0] ?? null,
    config: values.config ?? null,
    ref: values.ref ?? null,
    check: values.check,
    skipUnavailable: values['skip-unavailable'],
    strict: values.strict,
    area: values.area ?? null,
    id: values.id ?? null,
    runtime: values.runtime,
    dryRun: values['dry-run'],
    help: values.help,
  };
};
