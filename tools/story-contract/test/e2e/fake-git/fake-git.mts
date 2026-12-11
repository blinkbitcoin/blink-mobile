import { cp } from 'node:fs/promises';
import path from 'node:path';

/*
 * Serves the story source from a local directory, as git would serve the repository:
 *   FAKE_GIT_STORIES  the directory a clone puts at docs/user_stories
 *   FAKE_GIT_SHA      the commit every ref resolves to
 *   FAKE_GIT_OFFLINE  when set, git cannot reach the repository
 * The `-c` and `-C` options before the command are skipped.
 */

const env = (name: string): string => process.env[name] ?? '';

type Answer = { readonly code: number; readonly stdout?: string; readonly stderr?: string };

const answer = ({ code, stdout = '', stderr = '' }: Answer): void => {
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
};

const OFFLINE: Answer = {
  code: 128,
  stderr: "fatal: could not read Username for 'https://github.com' (fake git)\n",
};

const online = (reply: () => Answer | Promise<Answer>): Answer | Promise<Answer> =>
  env('FAKE_GIT_OFFLINE') === '' ? reply() : OFFLINE;

const lsRemote = (args: readonly string[]): Answer => {
  const ref = args.at(-1) === 'HEAD' ? 'HEAD' : `refs/heads/${args.at(-2)}`;
  return { code: 0, stdout: `${env('FAKE_GIT_SHA')}\t${ref}\n` };
};

const clone = async (args: readonly string[]): Promise<Answer> => {
  const directory = args.at(-1) ?? '';
  await cp(env('FAKE_GIT_STORIES'), path.join(directory, 'docs/user_stories'), {
    recursive: true,
  });
  return { code: 0 };
};

const COMMANDS: Readonly<Record<string, (args: readonly string[]) => Answer | Promise<Answer>>> = {
  'ls-remote': (args) => online(() => lsRemote(args)),
  clone: (args) => online(() => clone(args)),
  lfs: () => ({ code: 0, stdout: 'git-lfs/3.7.1 (fake git)\n' }),
};

/** The arguments from the command on, past the global `-c <config>` and `-C <dir>` pairs. */
const commandArgs = (argv: readonly string[]): readonly string[] => {
  const at = argv.findIndex(
    (arg, index) => !arg.startsWith('-') && !argv[index - 1]?.match(/^-[cC]$/),
  );
  return argv.slice(at);
};

const args = commandArgs(process.argv.slice(2));
const command = COMMANDS[args[0] ?? ''];
answer(
  command
    ? await command(args)
    : { code: 2, stderr: `fake git: unexpected ${process.argv.slice(2).join(' ')}\n` },
);
