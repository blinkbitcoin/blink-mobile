import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderRefresh } from '../../../src/adapters/markdown-refresh.mts';
import { refreshReport } from '../../../src/app/refresh.mts';
import { diffSnapshots, freshKeys, type StorySnapshot } from '../../../src/domain/refresh.mts';
import { buildReport } from '../../../src/domain/report.mts';

const story = (id: string, hash: string, scenarios: StorySnapshot['scenarios']): StorySnapshot => ({
  id,
  area: 'send',
  hash,
  scenarios,
});

const BEFORE = [
  story('send-001', 'h1', [{ key: 'send-001--pay', hash: 'a', namespaces: ['custodial'] }]),
  story('send-002', 'h2', [{ key: 'send-002--gone', hash: 'b', namespaces: [] }]),
  story('send-003', 'h3', [{ key: 'send-003--same', hash: 'c', namespaces: ['custodial'] }]),
];

const AFTER = [
  story('send-001', 'h1x', [
    { key: 'send-001--pay', hash: 'a2', namespaces: ['custodial', 'non-custodial'] },
  ]),
  story('send-003', 'h3', [{ key: 'send-003--same', hash: 'c', namespaces: ['custodial'] }]),
  story('send-004', 'h4', [{ key: 'send-004--new', hash: 'd', namespaces: ['unclassified'] }]),
];

describe('refresh', () => {
  it('says which stories and scenarios were added, changed and removed', () => {
    const changes = diffSnapshots(BEFORE, AFTER);
    assert.deepEqual(changes.stories, [
      { id: 'send-001', area: 'send', change: 'changed' },
      { id: 'send-004', area: 'send', change: 'added' },
      { id: 'send-002', area: 'send', change: 'removed' },
    ]);
    assert.deepEqual(
      changes.scenarios.map((item) => [item.key, item.change]),
      [
        ['send-001--pay', 'changed'],
        ['send-004--new', 'added'],
        ['send-002--gone', 'removed'],
      ],
    );
    assert.deepEqual([...freshKeys(changes)], ['send-001--pay', 'send-004--new']);
  });

  it('renders the changes by area and namespace, what needs review and what no rule classifies', () => {
    const changes = diffSnapshots(BEFORE, AFTER);
    const status = buildReport([], [{ entry: 'override x.yaml' }]);
    const report = refreshReport({ from: 'aaa', to: 'bbb' }, changes, status);
    assert.deepEqual(report.unclassified, ['send-004--new']);
    const text = renderRefresh(report);
    assert.match(text, /Upstream: aaa → bbb\./);
    assert.match(
      text,
      /\| send \| 1 \| 1 \| 1 \|\n\n- added: `send-004`\n- changed: `send-001`\n- removed: `send-002`/,
    );
    assert.match(
      text,
      /\| send \| custodial \| 0 \| 1 \| 0 \|\n\| send \| non-custodial \| 0 \| 1 \| 0 \|\n/,
    );
    assert.match(
      text,
      /\| send \| unclassified \| 1 \| 0 \| 0 \|\n\| send \| {2}\| 0 \| 0 \| 1 \|\n/,
    );
    assert.match(
      text,
      /Reviewed entries for no scenario:\n\n- override x\.yaml is for no scenario/,
    );
    assert.match(text, /- `send-004--new`\n$/);
    const quiet = renderRefresh(
      refreshReport({ from: null, to: 'bbb' }, diffSnapshots([], []), buildReport([])),
    );
    assert.match(quiet, /Upstream: \(nothing imported\) → bbb\./);
    assert.match(quiet, /## Needs review \(0\)/);
    assert.doesNotMatch(quiet, /Reviewed entries for no scenario/);
    assert.match(quiet, /no rule classifies \(0\)\n\nNone\.\n$/);
  });
});
