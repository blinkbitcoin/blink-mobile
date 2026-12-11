import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCli } from '../../../src/cli/run.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';
import appMap from '../../fixtures/contract/app-map.mts';
import assertions from '../../fixtures/contract/steps/assertions.mts';
import navigation from '../../fixtures/contract/steps/navigation.mts';
import strings from '../../fixtures/contract/strings.mts';
import { writeImportedStories } from '../../support/contract.mts';
import { memoryFileSystem } from '../../support/fakes.mts';
import { type FakeRuntime, fakeRuntime } from '../../support/runtime.mts';

const DIR = '/repo/user-stories';
const CONFIG = `${DIR}/c.mts`;
const STEPS = `${DIR}/adapter/steps`;

const contractRuntime = async (contract: Record<string, unknown> = {}) => {
  const fs = memoryFileSystem({
    [`${STEPS}/navigation.mts`]: '',
    [`${STEPS}/assertions.mts`]: '',
    [`${STEPS}/navigation.test.mts`]: '',
    [`${STEPS}/README.md`]: '',
    // A proposal is not part of the library until accepted, so it is never loaded.
    [`${STEPS}/proposed/llm-1.mts`]: '',
  });
  const entries = await writeImportedStories(fs, DIR);
  const runtime = fakeRuntime({
    fs,
    modules: {
      [CONFIG]: {
        source: { repo: 'o/r', path: 'docs' },
        contract: { flows: '../flows', strings: 'strings.mts', appMap: 'app-map.mts', ...contract },
      },
      [`${STEPS}/navigation.mts`]: navigation,
      [`${STEPS}/assertions.mts`]: assertions,
      [`${DIR}/strings.mts`]: strings,
      [`${DIR}/app-map.mts`]: appMap,
    },
  });
  return { runtime, entries };
};

const cli = (runtime: FakeRuntime, ...argv: string[]) =>
  runCli([...argv, '--config', 'user-stories/c.mts'], runtime);

const lastLines = (runtime: FakeRuntime, count: number) =>
  runtime.logger.lines.slice(-count).map(([, message]) => message);

const SUMMARY = '32 scenarios: 1 ready, 1 device-only, 1 blocked, 29 pending, 0 needs-review';

describe('contract commands', () => {
  it('compiles the flows, then checks them', async () => {
    const { runtime } = await contractRuntime();
    assert.equal(await cli(runtime, 'compile'), 0);
    assert.deepEqual(lastLines(runtime, 2), [SUMMARY, '/repo/flows: 4 files written, 0 removed']);
    assert.ok(runtime.fs.files.has('/repo/flows/config.yaml'));
    assert.equal(await cli(runtime, 'compile', '--check'), 0);
    assert.deepEqual(lastLines(runtime, 1), ['/repo/flows is up to date']);
    assert.equal(await cli(runtime, 'compile', '--strict'), 1);
    assert.equal(await cli(runtime, 'compile', '--id', 'settings-044'), 0);
    assert.deepEqual(lastLines(runtime, 2), [
      '1 scenarios: 1 ready, 0 device-only, 0 blocked, 0 pending, 0 needs-review',
      '/repo/flows: 0 files written, 0 removed',
    ]);
  });

  it('writes and checks the reports, over every story only', async () => {
    const { runtime } = await contractRuntime();
    assert.equal(await cli(runtime, 'report'), 0);
    assert.deepEqual(lastLines(runtime, 2), [
      SUMMARY,
      `${DIR}/reports: 3 files written, 0 removed`,
    ]);
    assert.equal(await cli(runtime, 'report', '--check'), 0);
    assert.deepEqual(lastLines(runtime, 1), [`${DIR}/reports is up to date`]);
    assert.equal(await cli(runtime, 'report', '--area', 'send'), 2);
  });

  it('dry-runs runtime mode into a scratch directory, and runs nothing else yet', async () => {
    const { runtime } = await contractRuntime();
    assert.equal(await cli(runtime, 'run', '--runtime', '--dry-run', '--area', 'settings'), 0);
    assert.deepEqual(lastLines(runtime, 2), [
      '2 scenarios: 1 ready, 0 device-only, 0 blocked, 1 pending, 0 needs-review',
      'dry run: 1 plans emitted as 2 files in /tmp/story-contract-run-1; nothing was executed, and the directory is left for inspection',
    ]);
    assert.ok(runtime.fs.files.has('/tmp/story-contract-run-1/config.yaml'));
    assert.equal(await cli(runtime, 'run', '--runtime'), 1);
    assert.match(lastLines(runtime, 1)[0] ?? '', /only resolves and emits for now/);
    assert.equal(await cli(runtime, 'run', '--dry-run'), 1);
    assert.match(
      lastLines(runtime, 1)[0] ?? '',
      /run without --runtime executes the committed flows/,
    );
  });

  it('resolves a scenario by its reviewed override, and holds a stale one for review', async () => {
    const { runtime, entries } = await contractRuntime();
    const hash = entries.find((entry) => entry.id === 'home-001')?.scenarios[0]?.hash;
    const override = `${DIR}/overrides/home-001--custodial-with-a-username.yaml`;
    runtime.fs.files.set(override, toBytes(`hash: ${hash}\nactions:\n  - { kind: back }\n`));
    assert.equal(await cli(runtime, 'report'), 0);
    const status = toText(runtime.fs.files.get(`${DIR}/reports/status.md`) ?? new Uint8Array());
    assert.match(
      status,
      /\| `home-001--custodial-with-a-username` \| Custodial with a username \| {2}\| override home-001--custodial-with-a-username\.yaml \|/,
    );
    runtime.fs.files.set(override, toBytes('hash: sha256:old\nactions:\n  - { kind: back }\n'));
    assert.equal(await cli(runtime, 'compile'), 0);
    assert.deepEqual(lastLines(runtime, 3).slice(0, 2), [
      '32 scenarios: 1 ready, 1 device-only, 1 blocked, 28 pending, 1 needs-review',
      '1 scenarios need review: a reviewed entry for each went stale (see status.md)',
    ]);
  });

  it('checks no text without a string catalog', async () => {
    const { runtime } = await contractRuntime({ strings: undefined });
    assert.equal(await cli(runtime, 'compile'), 0);
    assert.deepEqual(
      lastLines(runtime, 2)[0],
      '32 scenarios: 1 ready, 1 device-only, 1 blocked, 29 pending, 0 needs-review',
    );
  });

  it('declines every navigation step without an app map', async () => {
    const { runtime } = await contractRuntime({ appMap: undefined });
    assert.equal(await cli(runtime, 'report'), 0);
    assert.equal(
      lastLines(runtime, 2)[0],
      '32 scenarios: 0 ready, 0 device-only, 1 blocked, 31 pending, 0 needs-review',
    );
    const pending = toText(
      runtime.fs.files.get(`${DIR}/reports/pending-steps.md`) ?? new Uint8Array(),
    );
    assert.match(pending, /\| screen not in the app map: "Settings" \|/);
  });

  it('fails without a contract section or step modules', async () => {
    const bare = fakeRuntime({ modules: { [CONFIG]: { source: { repo: 'o/r', path: 'docs' } } } });
    assert.equal(await cli(bare, 'compile'), 1);
    assert.match(lastLines(bare, 1)[0] ?? '', /has no contract section, which compile needs/);
    const { runtime } = await contractRuntime({ steps: 'nowhere' });
    assert.equal(await cli(runtime, 'compile'), 1);
    assert.match(
      lastLines(runtime, 1)[0] ?? '',
      /\/repo\/user-stories\/nowhere has no step modules/,
    );
  });
});
