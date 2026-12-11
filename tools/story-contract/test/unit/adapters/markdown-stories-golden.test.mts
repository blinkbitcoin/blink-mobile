import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { parseArea } from '../../../src/adapters/markdown-stories-parser.mts';
import { renderJson } from '../../../src/domain/manifest.mts';
import { FIXTURES, fixtureSnapshot } from '../../support/fakes.mts';

/** Trimmed real area files against their reviewed parse; UPDATE_GOLDEN=1 rewrites the goldens. */
describe('MarkdownStoriesParser goldens', async () => {
  const { areas } = await fixtureSnapshot();

  it('has a sample of every area, with groups, metadata and multi-scenario stories', () => {
    const stories = areas.flatMap((file) => parseArea(file).stories);
    assert.equal(areas.length, 13);
    assert.ok(stories.some((story) => story.group !== null));
    assert.ok(stories.some((story) => story.metadata.target === true));
    assert.ok(
      stories.some(
        (story) => story.gherkin.filter((line) => line.trim().startsWith('Scenario:')).length > 1,
      ),
    );
  });

  for (const file of areas) {
    it(file.name, async () => {
      const golden = path.join(FIXTURES, 'golden', file.name.replace(/\.md$/, '.json'));
      const actual = renderJson(parseArea(file));
      if (process.env.UPDATE_GOLDEN === '1') await writeFile(golden, actual);
      assert.equal(actual, await readFile(golden, 'utf8'));
    });
  }
});
