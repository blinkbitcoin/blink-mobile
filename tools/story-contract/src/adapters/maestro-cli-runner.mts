import path from 'node:path';
import type { FlowVerdict } from '../domain/run.mts';
import { toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { FlowFile, FlowRunner } from '../ports/flow-runner.mts';
import type { ProcessRunner } from '../ports/process-runner.mts';

/*
 * Flows run by the Maestro CLI, all in one `maestro test`, and read back from its JUnit report:
 * each testcase names the flow file it ran, its status, and a failure's message. A flow the
 * report does not name is left out of the verdicts (the run counts it red).
 */

export type MaestroCliOptions = {
  readonly runner: ProcessRunner;
  readonly fs: FileSystem;
  /** The program, `maestro` unless the consumer names another. */
  readonly command: string;
  /** Passed to every flow as `-e NAME=value` (the app id, the fixture service's URL). */
  readonly env: Readonly<Record<string, string>>;
  /** The device to run on (`--device`), or null for the one Maestro picks. */
  readonly device: string | null;
  /** Where the flows' paths are relative to, and Maestro runs. */
  readonly cwd: string;
};

const TESTCASE = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
const FAILURE = /<failure\b[^>]*>([\s\S]*?)<\/failure>/;
const ENTITIES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&amp;': '&',
};

const decodeEntities = (text: string): string =>
  text.replace(/&(?:lt|gt|quot|apos|#39|amp);/g, (entity) => String(ENTITIES[entity]));

const attribute = (attributes: string, name: string): string | null => {
  const value = new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];
  return value === undefined ? null : decodeEntities(value);
};

/** The first line of a failure: Maestro's message, without the stack under it. */
const messageOf = (body: string | undefined): string => {
  const failure = FAILURE.exec(body ?? '')?.[1];
  return failure === undefined ? '' : String(decodeEntities(failure).trim().split('\n')[0]);
};

/** Each testcase's verdict, by its flow file resolved against `cwd`. */
export const parseJunit = (xml: string, cwd: string): Map<string, FlowVerdict> => {
  const verdicts = new Map<string, FlowVerdict>();
  for (const [, attributes, body] of xml.matchAll(TESTCASE)) {
    const file = attribute(String(attributes), 'file');
    if (file === null) continue;
    const passed = attribute(String(attributes), 'status') === 'SUCCESS';
    verdicts.set(path.resolve(cwd, file), { passed, message: passed ? '' : messageOf(body) });
  }
  return verdicts;
};

const argsOf = (options: MaestroCliOptions, report: string, flows: readonly FlowFile[]) => [
  ...(options.device === null ? [] : ['--device', options.device]),
  'test',
  ...Object.entries(options.env).flatMap(([name, value]) => ['-e', `${name}=${value}`]),
  '--format',
  'junit',
  '--output',
  report,
  ...flows.map((flow) => flow.file),
];

export const maestroCliRunner = (options: MaestroCliOptions): FlowRunner => ({
  run: async (flows) => {
    const scratch = await options.fs.makeTempDir('story-contract-maestro-');
    const report = `${scratch}/report.xml`;
    try {
      const result = await options.runner.run(options.command, argsOf(options, report, flows), {
        cwd: options.cwd,
      });
      const bytes = await options.fs.read(report);
      if (bytes === null)
        throw new Error(
          `${options.command} wrote no report (exit ${result.code}): ${result.stderr.trim()}`,
        );
      const byFile = parseJunit(toText(bytes), options.cwd);
      return new Map(
        flows.flatMap((flow) => {
          const verdict = byFile.get(path.resolve(options.cwd, flow.file));
          return verdict === undefined ? [] : [[flow.name, verdict] as const];
        }),
      );
    } finally {
      await options.fs.removeTempDir(scratch);
    }
  },
});
