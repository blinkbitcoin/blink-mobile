import { fail } from '../domain/errors.mts';
import type { SourceFile, SourceSnapshot } from '../domain/source.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { ProcessRunner } from '../ports/process-runner.mts';
import type { Availability, StorySource } from '../ports/story-source.mts';

/*
 * blink-stories on GitHub, read through the gh CLI so its sign-in is the only credential.
 * A shallow clone at the commit, rather than the contents API, because the screenshots are
 * Git LFS objects the API only returns as pointers. Needs git 2.49+ (clone --revision).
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

const gh = async (runner: ProcessRunner, args: readonly string[]): Promise<string> => {
  const result = await runner.run('gh', args);
  if (result.code !== 0) fail('source', `gh ${args.join(' ')} failed: ${firstLine(result.stderr)}`);
  return result.stdout;
};

const readAll = async (fs: FileSystem, root: string): Promise<SourceFile[]> => {
  const read = async (name: string): Promise<SourceFile> => ({
    name,
    bytes: (await fs.read(`${root}/${name}`)) ?? fail('source', `${name} vanished while reading`),
  });
  return Promise.all((await fs.list(root)).map(read));
};

/** Asks GraphQL, as `gh repo clone` does, so an outage there reads as unavailable too. */
const probeArgs = (repo: string): string[] => {
  const [owner, name] = repo.split('/');
  const query = `query=query{repository(owner:"${owner}",name:"${name}"){nameWithOwner}}`;
  return ['api', 'graphql', '-f', query, '--jq', '.data.repository.nameWithOwner'];
};

const availability = async ({ repo, runner }: GitHubSourceOptions): Promise<Availability> => {
  const result = await runner.run('gh', probeArgs(repo));
  if (result.code === 0) return { ok: true };
  const why = result.code === 127 ? 'the gh CLI is not installed' : firstLine(result.stderr);
  return { ok: false, reason: `cannot read ${repo} through gh: ${why}` };
};

const resolve = async ({ repo, runner }: GitHubSourceOptions, ref: string): Promise<string> => {
  const sha = (await gh(runner, ['api', `repos/${repo}/commits/${ref}`, '--jq', '.sha'])).trim();
  return SHA.test(sha)
    ? sha
    : fail('source', `${repo}@${ref} resolved to "${sha}", not a commit sha`);
};

const CLONE_FLAGS = ['--depth', '1', '--quiet', '--config', 'advice.detachedHead=false'];

const cloneArgs = (repo: string, checkout: string, sha: string): string[] =>
  ['repo', 'clone', repo, checkout, '--', '--revision', sha].concat(CLONE_FLAGS);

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

const fetchSnapshot = async (
  options: GitHubSourceOptions,
  sha: string,
): Promise<SourceSnapshot> => {
  const scratch = await options.fs.makeTempDir('story-contract-');
  const checkout = `${scratch}/checkout`;
  try {
    await gh(options.runner, cloneArgs(options.repo, checkout, sha));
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
