import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gherkinParser } from '../../../src/adapters/gherkin-parser.mts';
import { planImport } from '../../../src/app/import-plan.mts';
import { type ErrorCode, StoryContractError } from '../../../src/domain/errors.mts';
import type { ManifestEntry } from '../../../src/domain/manifest.mts';
import type { SourceRecord } from '../../../src/domain/source.mts';
import type { ParsedFeature } from '../../../src/domain/story.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';
import { planDeps } from '../../support/deps.mts';
import { FIXTURE_SHA, fixtureSnapshot } from '../../support/fakes.mts';

const LIMIT = 30_000_000;

const fileText = (plan: ReturnType<typeof planImport>, path: string): string =>
  toText(plan.files.find((file) => file.path === path)?.bytes ?? new Uint8Array());

const failsWith = (code: ErrorCode) => (error: unknown) =>
  error instanceof StoryContractError && error.code === code;

const reading = (change: (feature: ParsedFeature) => ParsedFeature) => ({
  ...planDeps(),
  features: {
    parse: (path: string, text: string) => change(gherkinParser().parse(path, text)),
  },
});

describe('planImport', async () => {
  const snapshot = await fixtureSnapshot();

  it('plans a feature per story, the manifest, the source record, the verbatim files and the shots', () => {
    const plan = planImport(planDeps(), snapshot, { ref: 'main', shotsLimitBytes: LIMIT });
    const paths = plan.files.map((file) => file.path);
    assert.equal(plan.entries.length, 28);
    assert.equal(paths.filter((path) => path.endsWith('.feature')).length, 28);
    for (const path of [
      'index.json',
      'source.json',
      'glossary.md',
      'upstream/no_shots.json',
      'upstream/decisions.json',
    ]) {
      assert.ok(paths.includes(path), path);
    }
    assert.equal(paths.filter((path) => path.startsWith('shots/')).length, snapshot.shots.length);
    assert.equal(fileText(plan, 'glossary.md'), toText(snapshot.glossary.bytes));
    assert.equal(plan.shots.mode, 'copy');
  });

  it('records the source so a check can re-derive it', () => {
    const plan = planImport(planDeps(), snapshot, { ref: 'v1', shotsLimitBytes: LIMIT });
    const record = JSON.parse(fileText(plan, 'source.json')) as SourceRecord;
    assert.equal(record.ref, 'v1');
    assert.equal(record.sha, FIXTURE_SHA);
    assert.ok(record.files.includes('glossary.md') && record.files.includes('send.md'));
    assert.deepEqual(record.files, record.files.toSorted());
  });

  it('annotates stories with their shots and why they have none', () => {
    const plan = planImport(planDeps(), snapshot, { ref: 'main', shotsLimitBytes: LIMIT });
    const { stories } = JSON.parse(fileText(plan, 'index.json')) as { stories: ManifestEntry[] };
    const shot = stories.find((entry) => entry.shots.length > 0);
    const noShot = stories.find((entry) => entry.noShot !== null);
    assert.ok(shot && noShot?.noShot);
    assert.ok(shot.shots.every((path) => path.startsWith('shots/')));
    assert.ok(fileText(plan, shot.file).includes(`@shot:${shot.id}`));
    assert.ok(fileText(plan, noShot.file).includes(`@no-shot:${noShot.noShot.kind}`));
  });

  it('links the shots upstream instead of copying them when they are over the limit', () => {
    const plan = planImport(planDeps(), snapshot, { ref: 'main', shotsLimitBytes: 1 });
    assert.equal(plan.shots.mode, 'link');
    assert.ok(!plan.files.some((file) => file.path.startsWith('shots/')));
    const linked = plan.entries.find((entry) => entry.shots.length > 0);
    assert.ok(linked?.shots[0]?.startsWith(`${snapshot.browseUrl}/shots/`));
  });

  it('fails on a duplicate id', () => {
    const [first] = snapshot.areas;
    const doubled = {
      ...snapshot,
      areas: [
        ...snapshot.areas,
        { ...first, name: first?.name ?? '', bytes: first?.bytes ?? new Uint8Array() },
      ],
    };
    assert.throws(
      () => planImport(planDeps(), doubled, { ref: 'main', shotsLimitBytes: LIMIT }),
      failsWith('duplicate-id'),
    );
  });

  it('fails when a written feature does not read back as written', () => {
    const one = { ...snapshot, areas: snapshot.areas.slice(0, 1) };
    const changes: ((feature: ParsedFeature) => ParsedFeature)[] = [
      (feature) => ({ ...feature, tags: feature.tags.slice(1) }),
      (feature) => ({ ...feature, tags: feature.tags.map((tag) => `${tag}x`) }),
      (feature) => ({ ...feature, scenarios: [] }),
    ];
    for (const change of changes) {
      assert.throws(
        () => planImport(reading(change), one, { ref: 'main', shotsLimitBytes: LIMIT }),
        failsWith('invalid-feature'),
      );
    }
  });

  it("keeps the story's own Feature tags after the import's", () => {
    const area = {
      name: 'send.md',
      bytes: toBytes(
        '# Send\n\n## send-001: One\n\nProse.\n\n```gherkin\n@custodial\nFeature: F\n\n  @any\n  Scenario: S\n    When I go\n```\n',
      ),
    };
    const plan = planImport(
      planDeps(),
      { ...snapshot, areas: [area] },
      { ref: 'main', shotsLimitBytes: LIMIT },
    );
    const text = fileText(plan, 'send/send-001.feature');
    const feature = gherkinParser().parse('send-001.feature', text);
    assert.equal(feature.tags.at(-1), '@custodial');
    assert.equal(feature.tags[0], '@id:send-001');
    assert.match(text, /\n {2}@any\n {2}Scenario: S\n/);
  });

  it('writes the text the writer renders', () => {
    const plan = planImport(
      planDeps(),
      { ...snapshot, areas: snapshot.areas.slice(0, 1) },
      { ref: 'main', shotsLimitBytes: LIMIT },
    );
    const feature = plan.files.find((file) => file.path.endsWith('.feature'));
    assert.deepEqual(feature?.bytes, toBytes(fileText(plan, feature?.path ?? '')));
  });
});
