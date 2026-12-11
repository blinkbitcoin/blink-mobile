import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifySource } from '../../src/adapters/github-markdown-source.mts';
import type { SourceFile, SourceSnapshot } from '../../src/domain/source.mts';
import { toBytes } from '../../src/domain/text.mts';
import type { FileSystem } from '../../src/ports/file-system.mts';
import type { Logger } from '../../src/ports/logger.mts';
import type { ProcessResult, ProcessRunner } from '../../src/ports/process-runner.mts';

export const FIXTURES = fileURLToPath(new URL('../fixtures/', import.meta.url));
export const FIXTURE_STORIES = path.join(FIXTURES, 'stories');
export const FIXTURE_SHA = 'a'.repeat(40);
export const FIXTURE_REPO = 'example/stories';
export const FIXTURE_PATH = 'docs/user_stories';

export type MemoryFileSystem = FileSystem & {
  readonly files: Map<string, Uint8Array>;
  readonly removedTempDirs: string[];
};

const bytesOf = (content: string | Uint8Array): Uint8Array =>
  typeof content === 'string' ? toBytes(content) : content;

/** An in-memory FileSystem; paths are plain strings, directories are their prefixes. */
export const memoryFileSystem = (
  initial: Record<string, string | Uint8Array> = {},
): MemoryFileSystem => {
  const files = new Map(Object.entries(initial).map(([file, content]) => [file, bytesOf(content)]));
  const removedTempDirs: string[] = [];
  let temps = 0;
  const under = (directory: string): string[] =>
    [...files.keys()].filter((file) => file.startsWith(`${directory}/`));
  return {
    files,
    removedTempDirs,
    read: async (file) => files.get(file) ?? null,
    write: async (file, bytes) => {
      files.set(file, bytes);
    },
    remove: async (file) => {
      files.delete(file);
    },
    list: async (directory) =>
      under(directory)
        .map((file) => file.slice(directory.length + 1))
        .toSorted(),
    makeTempDir: async (prefix) => `/tmp/${prefix}${++temps}`,
    removeTempDir: async (directory) => {
      for (const file of under(directory)) files.delete(file);
      removedTempDirs.push(directory);
    },
  };
};

export type Call = { readonly command: string; readonly args: readonly string[] };

export const ok = (stdout = ''): ProcessResult => ({ code: 0, stdout, stderr: '' });

export const failed = (stderr: string, code = 1): ProcessResult => ({ code, stdout: '', stderr });

/** A ProcessRunner answering from a handler, recording every call. */
export const scriptedRunner = (
  handler: (call: Call) => ProcessResult | Promise<ProcessResult>,
): ProcessRunner & { readonly calls: Call[] } => {
  const calls: Call[] = [];
  return {
    calls,
    run: async (command, args) => {
      const call = { command, args };
      calls.push(call);
      return handler(call);
    },
  };
};

export type RecordingLogger = Logger & { readonly lines: [string, string][] };

export const recordingLogger = (): RecordingLogger => {
  const lines: [string, string][] = [];
  return {
    lines,
    info: (message) => lines.push(['info', message]),
    warn: (message) => lines.push(['warn', message]),
    error: (message) => lines.push(['error', message]),
  };
};

/** The fixture source directory, as the source files a snapshot is made of. */
export const fixtureFiles = async (root = FIXTURE_STORIES): Promise<SourceFile[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
    )
    .toSorted();
  return Promise.all(
    names.map(async (name) => ({ name, bytes: await readFile(path.join(root, name)) })),
  );
};

export const fixtureSnapshot = async (): Promise<SourceSnapshot> => ({
  repo: FIXTURE_REPO,
  sha: FIXTURE_SHA,
  path: FIXTURE_PATH,
  browseUrl: `https://github.com/${FIXTURE_REPO}/blob/${FIXTURE_SHA}/${FIXTURE_PATH}`,
  ...classifySource(await fixtureFiles(), ['structure.md']),
});

/** A gh that serves the fixture stories: the repo exists, every ref is FIXTURE_SHA, clones copy them. */
export const fixtureGh = (fs: MemoryFileSystem, files: readonly SourceFile[]) =>
  scriptedRunner(({ args }) => {
    if (args[0] === 'repo') {
      for (const file of files) fs.files.set(`${args[3]}/${FIXTURE_PATH}/${file.name}`, file.bytes);
      return ok();
    }
    return ok(args[1]?.includes('/commits/') ? `${FIXTURE_SHA}\n` : `${FIXTURE_REPO}\n`);
  });
