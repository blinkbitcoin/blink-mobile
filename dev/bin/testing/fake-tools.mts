/*
 * What the shell script tests run a script in: a copy of the few files it needs, in a folder of
 * its own, and a PATH that holds nothing but the plain tools named here and the fakes the test
 * made. A script under test therefore cannot reach the real docker, adb, xcrun, maestro or the
 * local backend, and writes nothing into this checkout.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { after } from 'node:test';

const repository = resolve(import.meta.dirname, '../../..');

/** The real tools a script may use: each only reads and writes files, or prints. */
const PLAIN =
  'awk basename cat cp cut date dirname env grep jq mkdir mktemp mv rm sed seq sh tail tr'.split(
    ' ',
  );

const found = (tool: string): string[] =>
  [...new Set(['/bin', '/usr/bin', ...(process.env.PATH ?? '').split(delimiter)])]
    .map((folder) => join(folder, tool))
    .filter((path) => existsSync(path));

const versionOf = (bash: string): string =>
  execFileSync(bash, ['-c', 'echo "$BASH_VERSION"'], { encoding: 'utf8' }).trim();

/**
 * Every bash of this computer, one path for each version: a Mac has its own 3.2 and, from
 * Homebrew, the current one, and a script has to work on both.
 */
export const BASHES: readonly { path: string; version: string }[] = [
  ...new Map(found('bash').map((path) => [versionOf(path), path])),
].map(([version, path]) => ({ version, path }));

type Run = { status: number | null; stdout: string; stderr: string };

export type Sandbox = {
  /** The copy of the checkout the script runs in. */
  root: string;
  /** Says what a tool does when the script calls it: shell, with `record` and `turn`. */
  tool: (name: string, does?: string) => void;
  /** Writes a file of the copy. */
  file: (path: string, text: string) => void;
  read: (path: string) => string;
  exists: (path: string) => boolean;
  /** Runs a script of the copy with this bash, on the fakes and with this environment alone. */
  run: (script: string, args?: readonly string[], env?: Record<string, string>) => Run;
  /** What the fakes were called with, in order: `docker compose ps`. */
  calls: () => string[];
};

export const sandbox = (bash: string, copied: readonly string[]): Sandbox => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'fake-tools-')));
  after(() => rmSync(top, { recursive: true, force: true }));
  const [root, bin, fakes] = ['checkout', 'bin', 'fakes'].map((name) => join(top, name)) as [
    string,
    string,
    string,
  ];
  for (const folder of [root, bin, fakes]) mkdirSync(folder);
  for (const path of copied) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    cpSync(join(repository, path), join(root, path), { recursive: true });
  }
  // The ports program every script asks for this checkout's ports.
  mkdirSync(join(root, 'node_modules/@blinkbitcoin'), { recursive: true });
  symlinkSync(
    realpathSync(join(repository, 'node_modules/@blinkbitcoin/app-tooling')),
    join(root, 'node_modules/@blinkbitcoin/app-tooling'),
  );
  mkdirSync(join(root, 'node_modules/.bin'));
  symlinkSync(join(repository, 'node_modules/.bin/ports'), join(root, 'node_modules/.bin/ports'));
  for (const tool of PLAIN) {
    const [path] = found(tool);
    if (path === undefined) throw new Error(`these tests need ${tool} on the PATH`);
    symlinkSync(path, join(bin, tool));
  }
  symlinkSync(bash, join(bin, 'bash'));
  symlinkSync(process.execPath, join(bin, 'node'));
  // Not a link: Ubuntu's sleep refuses to run by another name.
  writeFileSync(join(bin, 'real-sleep'), '#!/bin/sh\nexec /bin/sleep "$@"\n', { mode: 0o755 });

  const file = (path: string, text: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  return {
    root,
    tool: (name, does = '') => {
      writeFileSync(join(fakes, `${name}.sh`), `${does}\n`);
      if (!existsSync(join(bin, name)))
        symlinkSync(join(import.meta.dirname, 'fake-tool.sh'), join(bin, name));
    },
    file,
    read: (path) => readFileSync(join(root, path), 'utf8'),
    exists: (path) => existsSync(join(root, path)),
    run: (script, args = [], env = {}) => {
      const { status, stdout, stderr } = spawnSync(bash, [join(root, script), ...args], {
        cwd: root,
        encoding: 'utf8',
        timeout: 60_000,
        env: { PATH: bin, HOME: top, TMPDIR: fakes, FAKES: fakes, APP_PORT_BASE: '9000', ...env },
      });
      return { status, stdout, stderr };
    },
    calls: () =>
      existsSync(join(fakes, 'calls'))
        ? readFileSync(join(fakes, 'calls'), 'utf8').trimEnd().split('\n')
        : [],
  };
};
