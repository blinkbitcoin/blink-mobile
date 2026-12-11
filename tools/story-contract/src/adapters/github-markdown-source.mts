import { fail } from '../domain/errors.mts';
import type { SourceFile, SourceSnapshot } from '../domain/source.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { ProcessResult, ProcessRunner } from '../ports/process-runner.mts';
import type { Availability, StorySource } from '../ports/story-source.mts';

/*
 * blink-stories on GitHub, read with plain git over HTTPS. The gh CLI is only git's
 * credential helper (`gh auth git-credential`), so its sign-in is the only credential and no
 * GitHub API is called: no REST or GraphQL rate limit applies. A shallow clone at the commit
 * with LFS smudging off, then `git lfs pull` for the screenshots, which are Git LFS objects.
 * Needs git 2.49+ (clone --revision) and git-lfs.
 */

export type GitHubSourceOptions = {
  readonly repo: string;
  readonly path: string;
  /** Top-level Markdown files that are pages rather than areas of stories. */
  readonly pages?: readonly string[];
  readonly runner: ProcessRunner;
  readonly fs: FileSystem;
};

type Role = 'area' | 'glossary' | 'noShots' | 'decisions' | 'shot' | 'ignored';

type Classified = Record<Role, SourceFile[]>;

export const DEFAULT_PAGES: readonly string[] = ['structure.md'];

const SINGLES = {
  glossary: 'glossary.md',
  noShots: 'no_shots.json',
  decisions: 'decisions.json',
} as const;
const SHOTS = 'shots/';
const SHA = /^[0-9a-f]{40}$/;

const ROLES: readonly [(name: string, pages: readonly string[]) => boolean, Role][] = [
  [(name) => name === SINGLES.glossary, 'glossary'],
  [(name) => name === SINGLES.noShots, 'noShots'],
  [(name) => name === SINGLES.decisions, 'decisions'],
  [(name) => name.startsWith(SHOTS) && !name.slice(SHOTS.length).startsWith('.'), 'shot'],
  [(name, pages) => /^[^/]+\.md$/.test(name) && !pages.includes(name), 'area'],
];

const roleOf = (name: string, pages: readonly string[]): Role =>
  ROLES.find(([matches]) => matches(name, pages))?.[1] ?? 'ignored';

const single = (classified: Classified, role: keyof typeof SINGLES): SourceFile =>
  classified[role][0] ?? fail('source', `${SINGLES[role]} is missing from the story source`);

/** Sorts the files of the source path into what an import does with each. */
export const classifySource = (
  files: readonly SourceFile[],
  pages: readonly string[],
): Omit<SourceSnapshot, 'repo' | 'sha' | 'path' | 'browseUrl'> => {
  const classified: Classified = {
    area: [],
    glossary: [],
    noShots: [],
    decisions: [],
    shot: [],
    ignored: [],
  };
  for (const file of files) classified[roleOf(file.name, pages)].push(file);
  return {
    areas: classified.area,
    glossary: single(classified, 'glossary'),
    noShots: single(classified, 'noShots'),
    decisions: single(classified, 'decisions'),
    shots: classified.shot.map((shot) => ({ ...shot, name: shot.name.slice(SHOTS.length) })),
  };
};

const firstLine = (text: string): string => text.trim().split('\n', 1).join('');

/** Only gh's credentials, whatever helpers the user's git config names. */
const AUTH = ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'];
/** Fail instead of prompting for a password on the terminal when gh has no credential. */
const RUN_OPTIONS = { env: { GIT_TERMINAL_PROMPT: '0' } };
/** Clone the LFS pointers as they are; `git lfs pull` fetches the objects after. */
const NO_SMUDGE = [
  '-c',
  'filter.lfs.smudge=',
  '-c',
  'filter.lfs.process=',
  '-c',
  'filter.lfs.required=false',
];
const CLONE_FLAGS = ['--depth', '1', '--quiet', '--config', 'advice.detachedHead=false'];

export const remoteUrl = (repo: string): string => `https://github.com/${repo}.git`;

const runGit = (runner: ProcessRunner, args: readonly string[]): Promise<ProcessResult> =>
  runner.run('git', [...AUTH, ...args], RUN_OPTIONS);

const git = async (runner: ProcessRunner, args: readonly string[]): Promise<string> => {
  const result = await runGit(runner, args);
  if (result.code !== 0)
    fail('source', `git ${args.join(' ')} failed: ${firstLine(result.stderr)}`);
  return result.stdout;
};

const readAll = async (fs: FileSystem, root: string): Promise<SourceFile[]> => {
  const read = async (name: string): Promise<SourceFile> => ({
    name,
    bytes: (await fs.read(`${root}/${name}`)) ?? fail('source', `${name} vanished while reading`),
  });
  return Promise.all((await fs.list(root)).map(read));
};

type Probe = {
  readonly args: (repo: string) => string[];
  readonly why: (result: ProcessResult) => string;
};

/** What availability checks, in order: the repository answers, and git-lfs is there. */
const PROBES: readonly Probe[] = [
  {
    args: (repo) => ['ls-remote', '--exit-code', remoteUrl(repo), 'HEAD'],
    why: (result) => (result.code === 127 ? 'git is not installed' : firstLine(result.stderr)),
  },
  {
    args: () => ['lfs', 'version'],
    why: () => 'git-lfs is not installed, and the screenshots are Git LFS objects',
  },
];

const availability = async ({ repo, runner }: GitHubSourceOptions): Promise<Availability> => {
  for (const probe of PROBES) {
    const result = await runGit(runner, probe.args(repo));
    if (result.code !== 0)
      return { ok: false, reason: `cannot read ${repo} with git: ${probe.why(result)}` };
  }
  return { ok: true };
};

/** The ref names a ref may stand for, in the order git itself prefers them. */
const REF_NAMES: readonly ((ref: string) => string)[] = [
  (ref) => `refs/tags/${ref}^{}`,
  (ref) => `refs/tags/${ref}`,
  (ref) => `refs/heads/${ref}`,
  (ref) => ref,
];

/** The commit `git ls-remote` lists for the ref, or undefined when it lists none. */
export const pickRef = (listing: string, ref: string): string | undefined => {
  const lines = listing.split('\n').filter((line) => line.includes('\t'));
  const shas = new Map(lines.map((line) => line.split('\t').toReversed() as [string, string]));
  return REF_NAMES.map((name) => shas.get(name(ref))).find((sha) => sha !== undefined);
};

const resolve = async ({ repo, runner }: GitHubSourceOptions, ref: string): Promise<string> => {
  if (SHA.test(ref)) return ref;
  const listing = await git(runner, ['ls-remote', remoteUrl(repo), ref, `${ref}^{}`]);
  return pickRef(listing, ref) ?? fail('source', `${repo} has no branch or tag "${ref}"`);
};

const snapshotAt = async (
  options: GitHubSourceOptions,
  checkout: string,
  sha: string,
): Promise<SourceSnapshot> => {
  const { repo, path, fs } = options;
  const files = await readAll(fs, `${checkout}/${path}`);
  return {
    repo,
    sha,
    path,
    browseUrl: `https://github.com/${repo}/blob/${sha}/${path}`,
    ...classifySource(files, options.pages ?? DEFAULT_PAGES),
  };
};

const cloneAt = async (options: GitHubSourceOptions, checkout: string, sha: string) => {
  const url = remoteUrl(options.repo);
  await git(options.runner, [
    ...NO_SMUDGE,
    'clone',
    ...CLONE_FLAGS,
    '--revision',
    sha,
    url,
    checkout,
  ]);
  await git(options.runner, ['-C', checkout, 'lfs', 'pull']);
};

const fetchSnapshot = async (
  options: GitHubSourceOptions,
  sha: string,
): Promise<SourceSnapshot> => {
  const scratch = await options.fs.makeTempDir('story-contract-');
  const checkout = `${scratch}/checkout`;
  try {
    await cloneAt(options, checkout, sha);
    return await snapshotAt(options, checkout, sha);
  } finally {
    await options.fs.removeTempDir(scratch);
  }
};

export const githubMarkdownSource = (options: GitHubSourceOptions): StorySource => ({
  name: options.repo,
  availability: () => availability(options),
  resolve: (ref) => resolve(options, ref),
  fetch: (sha) => fetchSnapshot(options, sha),
});
