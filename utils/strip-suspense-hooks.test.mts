import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { run, strip } from './strip-suspense-hooks.mts';

const SCRIPT = fileURLToPath(new URL('./strip-suspense-hooks.mts', import.meta.url));

// Text around the hooks that must come out byte for byte unchanged.
const KEEP_HEAD = `export function useMobileUpdateLazyQuery(baseOptions?: ApolloReactHooks.LazyQueryHookOptions<MobileUpdateQuery, MobileUpdateQueryVariables>) {
          const options = {...defaultOptions, ...baseOptions}
          return ApolloReactHooks.useLazyQuery<MobileUpdateQuery, MobileUpdateQueryVariables>(MobileUpdateDocument, options);
        }
`;
const KEEP_TAIL = `export type MobileUpdateQueryHookResult = ReturnType<typeof useMobileUpdateQuery>;
export type MobileUpdateLazyQueryHookResult = ReturnType<typeof useMobileUpdateLazyQuery>;
export type MobileUpdateQueryResult = ApolloReactCommon.QueryResult<MobileUpdateQuery, MobileUpdateQueryVariables>;
`;

// 4.3: the implementation alone.
const OLD_HOOK = `export function useMobileUpdateSuspenseQuery(baseOptions?: ApolloReactHooks.SuspenseQueryHookOptions<MobileUpdateQuery, MobileUpdateQueryVariables>) {
          const options = {...defaultOptions, ...baseOptions}
          return ApolloReactHooks.useSuspenseQuery<MobileUpdateQuery, MobileUpdateQueryVariables>(MobileUpdateDocument, options);
        }
`;
const OLD_RESULT = `export type MobileUpdateSuspenseQueryHookResult = ReturnType<typeof useMobileUpdateSuspenseQuery>;
`;

// 4.4: a `// @ts-ignore` line and two overloads before the implementation.
const NEW_HOOK = `// @ts-ignore
export function useInviteSuspenseQuery(baseOptions?: ApolloReactHooks.SuspenseQueryHookOptions<InviteQuery, InviteQueryVariables>): ApolloReactHooks.UseSuspenseQueryResult<InviteQuery, InviteQueryVariables>;
export function useInviteSuspenseQuery(baseOptions?: ApolloReactHooks.SkipToken | ApolloReactHooks.SuspenseQueryHookOptions<InviteQuery, InviteQueryVariables>): ApolloReactHooks.UseSuspenseQueryResult<InviteQuery | undefined, InviteQueryVariables>;
export function useInviteSuspenseQuery(baseOptions?: ApolloReactHooks.SkipToken | ApolloReactHooks.SuspenseQueryHookOptions<InviteQuery, InviteQueryVariables>) {
          const options = baseOptions === ApolloReactHooks.skipToken ? baseOptions : {...defaultOptions, ...baseOptions}
          return ApolloReactHooks.useSuspenseQuery<InviteQuery, InviteQueryVariables>(InviteDocument, options);
        }
`;
const NEW_RESULT = `export type InviteSuspenseQueryHookResult = ReturnType<typeof useInviteSuspenseQuery>;
`;

const WITH_HOOKS = `${KEEP_HEAD}${OLD_HOOK}${KEEP_TAIL}${OLD_RESULT}${KEEP_HEAD}${NEW_HOOK}${KEEP_TAIL}${NEW_RESULT}`;
const STRIPPED = `${KEEP_HEAD}${KEEP_TAIL}${KEEP_HEAD}${KEEP_TAIL}`;

let dir: string;
let generated: string;

beforeEach(() => {
  // Real path: the child's working directory resolves symlinks (macOS /var -> /private/var).
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'strip-suspense-hooks-')));
  generated = path.join(dir, 'app', 'graphql', 'generated.ts');
  fs.mkdirSync(path.dirname(generated), { recursive: true });
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('strip', () => {
  it('removes both the 4.3 and the 4.4 hook shapes and their result types', (t) => {
    const log = t.mock.method(console, 'log', () => {});
    fs.writeFileSync(generated, WITH_HOOKS);

    strip(generated);

    assert.equal(fs.readFileSync(generated, 'utf8'), STRIPPED);
    assert.deepEqual(log.mock.calls[0]?.arguments, [
      `strip-suspense-hooks: removed 2 Suspense hooks from ${generated}`,
    ]);
  });

  it('leaves a file without hooks unchanged and reports zero', (t) => {
    const log = t.mock.method(console, 'log', () => {});
    fs.writeFileSync(generated, STRIPPED);

    strip(generated);

    assert.equal(fs.readFileSync(generated, 'utf8'), STRIPPED);
    assert.deepEqual(log.mock.calls[0]?.arguments, [
      `strip-suspense-hooks: removed 0 Suspense hooks from ${generated}`,
    ]);
  });

  it('throws and writes nothing when a hook has no result type', () => {
    const source = `${KEEP_HEAD}${NEW_HOOK}${KEEP_TAIL}`;
    fs.writeFileSync(generated, source);

    assert.throws(() => strip(generated), {
      message: `${generated}: 1 Suspense hooks but 0 result types`,
    });
    assert.equal(fs.readFileSync(generated, 'utf8'), source);
  });

  it('throws and writes nothing when a result type has no hook', () => {
    const source = `${KEEP_TAIL}${OLD_RESULT}`;
    fs.writeFileSync(generated, source);

    assert.throws(() => strip(generated), {
      message: `${generated}: 0 Suspense hooks but 1 result types`,
    });
    assert.equal(fs.readFileSync(generated, 'utf8'), source);
  });

  it('throws and writes nothing when a hook in an unknown form survives', () => {
    const unknown = OLD_HOOK.replace('          const options', '    const options');
    // One known hook and one result type, so the counts agree; the unknown hook is left over.
    const source = `${unknown}${NEW_HOOK}${NEW_RESULT}`;
    fs.writeFileSync(generated, source);

    assert.throws(() => strip(generated), {
      message: `${generated}: a Suspense hook in a form this script does not know survived`,
    });
    assert.equal(fs.readFileSync(generated, 'utf8'), source);
  });
});

describe('run', () => {
  it('strips only the generated file and ignores every other path', (t) => {
    t.mock.method(console, 'log', () => {});
    const other = path.join(dir, 'other.ts');
    fs.writeFileSync(generated, WITH_HOOKS);
    fs.writeFileSync(other, WITH_HOOKS);

    run([other, generated], generated);

    assert.equal(fs.readFileSync(generated, 'utf8'), STRIPPED);
    assert.equal(fs.readFileSync(other, 'utf8'), WITH_HOOKS);
  });

  it('defaults to app/graphql/generated.ts under the working directory', () => {
    // A path that is not the default target: nothing is read or written.
    assert.doesNotThrow(() => run([path.join(dir, 'missing.ts')]));
  });
});

describe('command line', () => {
  it('strips app/graphql/generated.ts relative to the working directory', () => {
    const other = path.join(dir, 'other.ts');
    fs.writeFileSync(generated, WITH_HOOKS);
    fs.writeFileSync(other, WITH_HOOKS);

    const stdout = execFileSync(
      process.execPath,
      [SCRIPT, 'other.ts', 'app/graphql/generated.ts'],
      { cwd: dir, encoding: 'utf8' },
    );

    assert.equal(fs.readFileSync(generated, 'utf8'), STRIPPED);
    assert.equal(fs.readFileSync(other, 'utf8'), WITH_HOOKS);
    assert.equal(stdout, `strip-suspense-hooks: removed 2 Suspense hooks from ${generated}\n`);
  });

  it('exits non-zero and leaves the file alone when the counts disagree', () => {
    const source = NEW_HOOK;
    fs.writeFileSync(generated, source);

    const result = spawnSync(process.execPath, [SCRIPT, 'app/graphql/generated.ts'], {
      cwd: dir,
      encoding: 'utf8',
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /1 Suspense hooks but 0 result types/);
    assert.equal(fs.readFileSync(generated, 'utf8'), source);
  });
});
