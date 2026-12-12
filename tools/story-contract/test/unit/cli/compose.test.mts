import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { flowEmitter, importDeps, reporters, verifyDeps } from '../../../src/cli/compose.mts';
import { parseImportConfig } from '../../../src/domain/config.mts';
import { parseContractConfig } from '../../../src/domain/contract-config.mts';
import { toText } from '../../../src/domain/text.mts';
import { launch } from '../../../src/dsl/index.mts';
import { fakeRuntime } from '../../support/runtime.mts';

describe('importDeps', () => {
  it('wires the configured source and the runtime file system', () => {
    const runtime = fakeRuntime();
    const deps = importDeps(parseImportConfig({ source: { repo: 'o/r', path: 'docs' } }), runtime);
    assert.equal(deps.source.name, 'o/r');
    assert.equal(deps.fs, runtime.fs);
    assert.equal(typeof deps.parser.parse, 'function');
    assert.equal(typeof deps.writer.render, 'function');
    assert.equal(typeof deps.features.parse, 'function');
  });
  it('wires verify to the runtime file system and the Gherkin parser', () => {
    const runtime = fakeRuntime();
    const deps = verifyDeps(runtime);
    assert.equal(deps.fs, runtime.fs);
    assert.equal(typeof deps.features.parse, 'function');
  });

  it('points the flows at the fixture script relative to them', () => {
    const contract = {
      ...parseContractConfig({ flows: '/repo/.maestro/stories' }),
      fixtureScript: '/repo/user-stories/adapter/fixtures/run-fixture.js',
      fixtureFlows: { x: '/repo/user-stories/adapter/fixtures/x.yaml' },
    };
    const plan = {
      storyId: 'a-001',
      area: 'a',
      scenario: 'S',
      slug: 's',
      namespace: null,
      fixture: null,
      scenarioHash: 'h',
      actions: [launch(), { kind: 'runFixture' as const, name: 'x', params: {} }],
      requirements: [],
    };
    const [, flow] = flowEmitter(contract).emit([plan]);
    assert.match(
      toText(flow?.bytes ?? new Uint8Array()),
      /file: \.\.\/\.\.\/\.\.\/user-stories\/adapter\/fixtures\/run-fixture\.js/,
    );
    assert.match(
      toText(flow?.bytes ?? new Uint8Array()),
      /runFlow:\n {4}file: \.\.\/\.\.\/\.\.\/user-stories\/adapter\/fixtures\/x\.yaml/,
    );
    const namespaced = flowEmitter({
      ...contract,
      namespaces: {
        tag: 'account',
        values: new Map(),
        requires: new Map(),
        rules: [],
        required: false,
        overrides: 'o',
        fixture: { name: 'account', param: 'namespace' },
      },
    }).emit([{ ...plan, namespace: 'custodial' }]);
    assert.equal(namespaced[1]?.path, 'custodial/a/a-001--s.yaml');
    assert.match(toText(namespaced[1]?.bytes ?? new Uint8Array()), /- account:custodial\n/);
  });

  it('points the flows at the story marker relative to them, when coverage is collected', () => {
    const contract = {
      ...parseContractConfig({ flows: '/repo/.maestro/stories' }),
      coverage: {
        root: '/repo',
        include: ['app/**'],
        exclude: [],
        storyScript: '/repo/tools/story-contract/maestro/story-start.js',
        raw: '/r',
        out: '/o',
        decisions: '/d.json',
        jest: null,
        knip: null,
      },
    };
    const plan = {
      storyId: 'a-001',
      area: 'a',
      scenario: 'S',
      slug: 's',
      namespace: null,
      fixture: null,
      scenarioHash: 'h',
      actions: [launch()],
      requirements: [],
    };
    const [, flow] = flowEmitter(contract).emit([plan]);
    assert.match(
      toText(flow?.bytes ?? new Uint8Array()),
      /file: \.\.\/\.\.\/\.\.\/tools\/story-contract\/maestro\/story-start\.js/,
    );
    const [, unmarked] = flowEmitter({ ...contract, coverage: null }).emit([plan]);
    assert.doesNotMatch(toText(unmarked?.bytes ?? new Uint8Array()), /story-start/);
  });

  it('reports as JSON and Markdown', () => {
    assert.equal(reporters().length, 2);
  });
});
