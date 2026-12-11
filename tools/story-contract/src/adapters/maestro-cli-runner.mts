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

/**
 * A failure of the device or Maestro's driver on it, not of the flow: the device went offline,
 * was not found or was still authorizing, the driver died, its connection dropped.
 */
const INFRASTRUCTURE =
  /DeviceServerDied|device offline|device '[^']*' not found|device not found|device still authorizing|io\.grpc\.StatusRuntimeException|UNAVAILABLE/;

/** The command error a flow's maestro.log records, the last when there are several. */
const LOGGED_FAILURE = /CommandFailed: ([^\n]*)/g;

/**
 * Each flow's log, by the flow's name: the JUnit report often says only "Unknown error",
 * where the log says what failed (the device went offline, a fixture refused).
 */
export type FlowLogs = ReadonlyMap<string, string>;

const loggedFailure = (log: string | undefined): string =>
  [...(log ?? '').matchAll(LOGGED_FAILURE)].map((match) => String(match[1]).trim()).at(-1) ?? '';

/** The failure's text, decoded; empty when the testcase has none. */
const failureOf = (body: string | undefined): string => {
  const failure = FAILURE.exec(body ?? '')?.[1];
  return failure === undefined ? '' : decodeEntities(failure).trim();
};

/**
 * A failed flow's verdict: its message the log's command error when the log has one (sharper
 * than the report's), else the report's first line; infrastructure when either says so.
 */
const failedVerdict = (failure: string, logged: string): FlowVerdict => ({
  passed: false,
  message: logged || String(failure.split('\n')[0]),
  infrastructure: INFRASTRUCTURE.test(failure) || INFRASTRUCTURE.test(logged),
});

const PASSED: FlowVerdict = { passed: true, message: '', infrastructure: false };

/** Each testcase's verdict, by its flow file resolved against `cwd`; logs by flow name. */
export const parseJunit = (xml: string, cwd: string, logs: FlowLogs = new Map()) => {
  const verdicts = new Map<string, FlowVerdict>();
  for (const [, raw, body] of xml.matchAll(TESTCASE)) {
    const attributes = String(raw);
    const file = attribute(attributes, 'file');
    if (file === null) continue;
    const passed = attribute(attributes, 'status') === 'SUCCESS';
    const logged = loggedFailure(logs.get(String(attribute(attributes, 'name'))));
    verdicts.set(path.resolve(cwd, file), passed ? PASSED : failedVerdict(failureOf(body), logged));
  }
  return verdicts;
};

const LOG = /(?:^|\/)([^/]+)\/logs\/maestro\.log$/;

/** The flows' logs Maestro wrote under the debug directory (`<run>/<flow name>/logs/`). */
const readLogs = async (fs: FileSystem, directory: string): Promise<Map<string, string>> => {
  const files = (await fs.list(directory)).flatMap((file) => {
    const name = LOG.exec(file)?.[1];
    return name === undefined ? [] : [{ name, file }];
  });
  const texts = await Promise.all(files.map(({ file }) => fs.read(`${directory}/${file}`)));
  // Each was just listed, so each is there to read.
  return new Map(files.map(({ name }, index) => [name, toText(texts[index] as Uint8Array)]));
};

const argsOf = (options: MaestroCliOptions, scratch: string, flows: readonly FlowFile[]) => [
  ...(options.device === null ? [] : ['--device', options.device]),
  'test',
  ...Object.entries(options.env).flatMap(([name, value]) => ['-e', `${name}=${value}`]),
  '--format',
  'junit',
  '--output',
  `${scratch}/report.xml`,
  '--test-output-dir',
  `${scratch}/debug`,
  ...flows.map((flow) => flow.file),
];

export const maestroCliRunner = (options: MaestroCliOptions): FlowRunner => ({
  run: async (flows) => {
    const scratch = await options.fs.makeTempDir('story-contract-maestro-');
    const report = `${scratch}/report.xml`;
    try {
      const result = await options.runner.run(options.command, argsOf(options, scratch, flows), {
        cwd: options.cwd,
      });
      const bytes = await options.fs.read(report);
      if (bytes === null)
        throw new Error(
          `${options.command} wrote no report (exit ${result.code}): ${result.stderr.trim()}`,
        );
      const logs = await readLogs(options.fs, `${scratch}/debug`);
      const byFile = parseJunit(toText(bytes), options.cwd, logs);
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
