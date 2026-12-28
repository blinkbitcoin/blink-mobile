// The Jest data adapter's generator: writes one Jest test per story plan (story-file.mts), the
// second output of the compilation the Maestro flows come from.
//
//   node user-stories/jest-data/compile/emit.mts            writes ../stories afresh
//   node user-stories/jest-data/compile/emit.mts --check    writes nothing, and fails when
//                                                           ../stories is not what it gives
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { type Plans, readPlans } from './plans.mts';
import { type AppLists, type StoryFile, storyFile } from './story-file.mts';

const FLOWS_FILE = 'fixture-flows.json';

export type Io = {
  /** The repository's root, which the paths of the fixture flows are written from. */
  readonly root: string;
  /** The folder of the app's lists (exclusive.json, builds.json, hardware.json, iphone.json). */
  readonly app: string;
  /** The folder the tests go in, all of it the generator's own. */
  readonly stories: string;
  readonly readPlans: (alsoHas: readonly string[]) => Promise<Plans>;
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
};

const readLists = (app: string): AppLists => {
  const read = (name: string) => JSON.parse(readFileSync(join(app, name), 'utf8'));
  return {
    claims: read('exclusive.json'),
    release: read('builds.json').release,
    hardware: read('hardware.json'),
    iphone: read('iphone.json'),
  };
};

/**
 * What the folder is to hold: each file's place in it, and its text. Two tests for one place
 * would leave one of them out unseen, so that fails.
 */
const filesOf = (
  made: readonly StoryFile[],
  fixtureFlows: Plans['fixtureFlows'],
  root: string,
): Map<string, string> => {
  const flows = Object.fromEntries(
    Object.entries(fixtureFlows).map(([name, flow]) => [name, relative(root, resolve(root, flow))]),
  );
  const files = new Map([[FLOWS_FILE, `${JSON.stringify(flows, null, 2)}\n`]]);
  for (const { path, text } of made) {
    if (files.has(path)) throw new Error(`two plans would be written to ${path}`);
    files.set(path, text);
  }
  return files;
};

/** What the folder holds now: each file's place in it, and its text. */
const heldIn = (folder: string): Map<string, string> =>
  new Map(
    (existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }) : [])
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file) => [relative(folder, file), readFileSync(file, 'utf8')]),
  );

/** How the folder differs from what it is to hold, a line for each file. */
const drift = (wanted: Map<string, string>, held: Map<string, string>): string[] => [
  ...[...wanted].flatMap(([path, text]) => {
    if (!held.has(path)) return [`  missing: ${path}`];
    return held.get(path) === text ? [] : [`  stale: ${path}`];
  }),
  ...[...held.keys()].filter((path) => !wanted.has(path)).map((path) => `  extra: ${path}`),
];

const summary = (made: readonly StoryFile[], where: string): string => {
  const count = (which: (file: StoryFile) => boolean) => made.filter(which).length;
  return `${made.length} story tests written under ${where}: ${count(({ kind }) => kind === 'needsPhone')} need a physical phone (skipped), ${count(({ kind }) => kind === 'blocked')} need what the setup lacks (skipped), ${count(({ serial }) => serial)} run one at a time (.serial), ${count(({ only }) => only === 'android')} run on Android only, ${count(({ only }) => only === 'iphone')} run on an iPhone only, ${count(({ release }) => release)} run on a release build`;
};

/** Writes the story tests, or under `--check` fails when they are not up to date; the exit code. */
export const main = async (args: readonly string[], io: Io): Promise<number> => {
  const unknown = args.find((arg) => arg !== '--check');
  if (unknown !== undefined) {
    io.err(`usage: emit.mts [--check] (not ${unknown})`);
    return 2;
  }
  const lists = readLists(io.app);
  const { plans, pending, fixtureFlows } = await io.readPlans(lists.release);
  const made = plans.map((plan) => storyFile(plan, lists));
  const files = filesOf(made, fixtureFlows, io.root);
  const where = relative(io.root, io.stories);
  if (pending.length > 0)
    io.err(`${pending.length} scenarios have no plan yet, and so no test: ${pending.join('; ')}`);
  if (args.includes('--check')) {
    const differences = drift(files, heldIn(io.stories));
    if (differences.length === 0) {
      io.out(`${where} is up to date (${made.length} story tests)`);
      return 0;
    }
    io.err(
      [
        `${where} is not what the generator gives: run node user-stories/jest-data/compile/emit.mts`,
        ...differences,
      ].join('\n'),
    );
    return 1;
  }
  rmSync(io.stories, { recursive: true, force: true });
  for (const [path, text] of files) {
    const file = join(io.stories, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  io.out(summary(made, where));
  return 0;
};

if (import.meta.main) {
  const root = resolve(import.meta.dirname, '../../..');
  process.exitCode = await main(process.argv.slice(2), {
    root,
    app: resolve(import.meta.dirname, '../app'),
    stories: resolve(import.meta.dirname, '../stories'),
    readPlans,
    out: (line) => void process.stdout.write(`${line}\n`),
    err: (line) => void process.stderr.write(`${line}\n`),
  });
}
