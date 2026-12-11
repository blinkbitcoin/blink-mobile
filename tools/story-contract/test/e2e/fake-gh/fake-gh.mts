import { cp } from 'node:fs/promises';
import path from 'node:path';

/*
 * Serves the story source from a local directory, as gh would serve the repository:
 *   FAKE_GH_STORIES  the directory a clone puts at docs/user_stories
 *   FAKE_GH_SHA      the commit every ref resolves to
 *   FAKE_GH_OFFLINE  when set, gh cannot reach the repository
 */

const env = (name: string): string => process.env[name] ?? '';

type Answer = { readonly code: number; readonly stdout?: string; readonly stderr?: string };

const answer = ({ code, stdout = '', stderr = '' }: Answer): void => {
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
};

const api = (endpoint: string): Answer => {
  if (env('FAKE_GH_OFFLINE') !== '')
    return { code: 1, stderr: 'HTTP 401: Bad credentials (fake gh)\n' };
  if (endpoint.includes('/commits/')) return { code: 0, stdout: `${env('FAKE_GH_SHA')}\n` };
  return { code: 0, stdout: `${endpoint.replace(/^repos\//, '')}\n` };
};

const clone = async (directory: string): Promise<Answer> => {
  await cp(env('FAKE_GH_STORIES'), path.join(directory, 'docs/user_stories'), { recursive: true });
  return { code: 0 };
};

const unexpected = (): Answer => ({
  code: 2,
  stderr: `fake gh: unexpected ${process.argv.slice(2).join(' ')}\n`,
});

const [group, action, , directory] = process.argv.slice(2);
if (group === 'api' && action) answer(api(action));
else if (group === 'repo' && action === 'clone' && directory) answer(await clone(directory));
else answer(unexpected());
