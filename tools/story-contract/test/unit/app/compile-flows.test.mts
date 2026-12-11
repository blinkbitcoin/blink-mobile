import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compileFlows } from '../../../src/app/compile-flows.mts';
import { selectStories } from '../../../src/app/read-stories.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { ALL_FLOWS } from '../../../src/domain/flows.mts';
import { toBytes } from '../../../src/domain/text.mts';
import { emitter, resolvedFixtures } from '../../support/contract.mts';
import { type MemoryFileSystem, memoryFileSystem } from '../../support/fakes.mts';

const flows = (fs: MemoryFileSystem) =>
  [...fs.files.keys()].filter((path) => path.startsWith('/f/')).toSorted();

const options = { directory: '/f', scope: ALL_FLOWS, check: false, strict: false, orphans: [] };

describe('compileFlows', () => {
  it('writes a flow per planned scenario and the config, then nothing on a re-run', async () => {
    const fs = memoryFileSystem({ '/f/README.md': "not the compiler's" });
    const { outcomes } = await resolvedFixtures(fs);
    const first = await compileFlows({ fs, emitter }, outcomes, options);
    assert.equal(first.kind, 'written');
    assert.deepEqual(flows(fs), [
      '/f/README.md',
      '/f/config.yaml',
      '/f/receive/receive-028--an-invoice.yaml',
      '/f/security/security-001--turning-biometrics-on.yaml',
      '/f/settings/settings-044--a-trial-account-has-no-login-methods-group.yaml',
    ]);
    assert.deepEqual(first.report.total.counts, {
      ready: 1,
      'device-only': 1,
      blocked: 1,
      pending: 29,
      'needs-review': 0,
      invalid: 0,
    });
    const again = await compileFlows({ fs, emitter }, outcomes, { ...options, check: true });
    assert.equal(again.kind, 'checked');
    assert.deepEqual(again.diff, { changed: [], removed: [] });
  });

  it('deletes stale flows, only in its scope; --check fails on them', async () => {
    const fs = memoryFileSystem();
    const { stories, outcomes } = await resolvedFixtures(fs);
    await compileFlows({ fs, emitter }, outcomes, options);
    fs.files.set('/f/settings/settings-999--gone.yaml', toBytes('x'));
    fs.files.set('/f/home/home-999--gone.yaml', toBytes('x'));
    await assert.rejects(
      compileFlows({ fs, emitter }, outcomes, { ...options, check: true }),
      (error: unknown) => error instanceof StoryContractError && error.code === 'drift',
    );
    const { stories: settings, scope } = selectStories(stories, { area: 'settings', id: null });
    const scoped = outcomes.filter((outcome) =>
      settings.some((story) => story.entry.id === outcome.storyId),
    );
    const result = await compileFlows({ fs, emitter }, scoped, { ...options, scope });
    assert.deepEqual(result.diff.removed, ['settings/settings-999--gone.yaml']);
    assert.ok(fs.files.has('/f/home/home-999--gone.yaml'));
    assert.ok(fs.files.has('/f/security/security-001--turning-biometrics-on.yaml'));
  });

  it('fails under --strict when any scenario is pending, listing them', async () => {
    const fs = memoryFileSystem();
    const { outcomes } = await resolvedFixtures(fs);
    await assert.rejects(
      compileFlows({ fs, emitter }, outcomes, { ...options, strict: true }),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'pending' &&
        /^29 scenario variants are pending \(--strict\):\n {2}account-\d+--[a-z0-9-]+ "/.test(
          error.message,
        ),
    );
    assert.deepEqual(flows(fs), []);
    const ready = outcomes.filter((outcome) => outcome.plan !== null);
    const strict = await compileFlows({ fs, emitter }, ready, { ...options, strict: true });
    assert.equal(strict.diff.changed.length, 4);
  });
});
