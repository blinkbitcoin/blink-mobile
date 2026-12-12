import path from 'node:path';
import { caseWarnings } from '../domain/casing.mts';
import { fail } from '../domain/errors.mts';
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
  /**
   * Where a failed flow's debug output (screenshots, its log, its commands) is kept, under
   * the flow's name; null keeps nothing. Everything else Maestro writes is scratch.
   */
  readonly artifacts: string | null;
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

type Testcase = { readonly name: string; readonly verdict: FlowVerdict };

/** Each testcase's name (the folder Maestro writes its output in) and verdict, by flow file. */
const testcasesOf = (xml: string, cwd: string, logs: FlowLogs): Map<string, Testcase> => {
  const testcases = new Map<string, Testcase>();
  for (const [, raw, body] of xml.matchAll(TESTCASE)) {
    const attributes = String(raw);
    const file = attribute(attributes, 'file');
    if (file === null) continue;
    const name = String(attribute(attributes, 'name'));
    const passed = attribute(attributes, 'status') === 'SUCCESS';
    const log = logs.get(name);
    const verdict = passed ? PASSED : failedVerdict(failureOf(body), loggedFailure(log));
    const warnings = caseWarnings(log ?? '');
    testcases.set(path.resolve(cwd, file), {
      name,
      verdict: warnings.length === 0 ? verdict : { ...verdict, warnings },
    });
  }
  return testcases;
};

/** Each testcase's verdict, by its flow file resolved against `cwd`; logs by flow name. */
export const parseJunit = (xml: string, cwd: string, logs: FlowLogs = new Map()) =>
  new Map([...testcasesOf(xml, cwd, logs)].map(([file, { verdict }]) => [file, verdict]));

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

type Kept = {
  /** Maestro's debug directory for the run. */
  readonly debug: string;
  /** The testcase's name: the folder Maestro wrote the flow's output in. */
  readonly testcase: string;
  /** Where to keep it. */
  readonly to: string;
};

/** Copies a failed flow's debug output to `to`; answers where, or null when it left none. */
const keepArtifacts = async (fs: FileSystem, { debug, testcase, to }: Kept) => {
  const files = (await fs.list(debug)).filter((file) => file.split('/').includes(testcase));
  for (const file of files) {
    const parts = file.split('/');
    const inside = parts.slice(parts.indexOf(testcase) + 1).join('/');
    await fs.write(`${to}/${inside}`, (await fs.read(`${debug}/${file}`)) as Uint8Array);
  }
  return files.length === 0 ? null : to;
};

type Reported = { readonly flow: FlowFile; readonly testcase: Testcase };

/** The verdict, with where its artifacts were kept when the flow failed and some are kept. */
const withArtifacts = async (
  options: MaestroCliOptions,
  debug: string,
  { flow, testcase }: Reported,
): Promise<FlowVerdict> => {
  const { name, verdict } = testcase;
  if (verdict.passed || options.artifacts === null) return verdict;
  const to = `${options.artifacts}/${flow.name}`;
  const kept = await keepArtifacts(options.fs, { debug, testcase: name, to });
  return kept === null ? verdict : { ...verdict, artifacts: kept };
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
        fail(
          'runner',
          `${options.command} wrote no report (exit ${result.code}): ${result.stderr.trim()}`,
        );
      const debug = `${scratch}/debug`;
      const byFile = testcasesOf(toText(bytes), options.cwd, await readLogs(options.fs, debug));
      const reported = flows.flatMap((flow) => {
        const testcase = byFile.get(path.resolve(options.cwd, flow.file));
        return testcase === undefined ? [] : [{ flow, testcase }];
      });
      const verdicts = await Promise.all(
        reported.map((item) => withArtifacts(options, debug, item)),
      );
      return new Map(
        reported.map(({ flow }, index) => [flow.name, verdicts[index] as FlowVerdict]),
      );
    } finally {
      await options.fs.removeTempDir(scratch);
    }
  },
});
