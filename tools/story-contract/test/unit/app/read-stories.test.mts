import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gherkinParser } from '../../../src/adapters/gherkin-parser.mts';
import { readStories, selectStories } from '../../../src/app/read-stories.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { writeImportedStories } from '../../support/contract.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const deps = (fs = memoryFileSystem()) => ({ fs, features: gherkinParser() });

const code = (expected: string) => (error: unknown) =>
  error instanceof StoryContractError && error.code === expected;

describe('readStories', () => {
  it('reads every story in index order, scenarios slugged', async () => {
    const fs = memoryFileSystem();
    const entries = await writeImportedStories(fs, '/s');
    const stories = await readStories(deps(fs), '/s');
    assert.deepEqual(
      stories.map((story) => story.entry.id),
      entries.map((entry) => entry.id),
    );
    const settings = stories.find((story) => story.entry.id === 'settings-044');
    assert.deepEqual(
      settings?.scenarios.map((scenario) => [scenario.slug, scenario.steps.length]),
      [['a-trial-account-has-no-login-methods-group', 3]],
    );
  });

  it('fails when the import has not run, or a feature is missing', async () => {
    await assert.rejects(readStories(deps(), '/s'), code('not-imported'));
    const fs = memoryFileSystem();
    await writeImportedStories(fs, '/s');
    fs.files.delete('/s/send/send-001.feature');
    await assert.rejects(readStories(deps(fs), '/s'), code('not-imported'));
  });
});

describe('selectStories', () => {
  it('selects by area or id, and scopes the flows to them', async () => {
    const fs = memoryFileSystem();
    await writeImportedStories(fs, '/s');
    const stories = await readStories(deps(fs), '/s');
    const all = selectStories(stories, { area: null, id: null });
    assert.equal(all.stories.length, stories.length);
    assert.deepEqual(all.scope, { area: null, storyId: null });
    const area = selectStories(stories, { area: 'home', id: null });
    assert.ok(area.stories.every((story) => story.entry.area === 'home'));
    assert.deepEqual(area.scope, { area: 'home', storyId: null });
    const one = selectStories(stories, { area: null, id: 'settings-044' });
    assert.deepEqual(one.scope, { area: 'settings', storyId: 'settings-044' });
    assert.throws(() => selectStories(stories, { area: 'nope', id: null }), code('usage'));
  });
});
