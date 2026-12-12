import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultSelectorStrategy } from '../../../src/adapters/default-selector-strategy.mts';
import { maestroYamlEmitter } from '../../../src/adapters/maestro-yaml-emitter.mts';
import { toText } from '../../../src/domain/text.mts';
import { expectVisible, launch, text } from '../../../src/dsl/index.mts';

const emitter = maestroYamlEmitter({
  selectors: defaultSelectorStrategy(),
  fixtureFlows: {},
  fixtureScript: 'fixtures/run.js',
  namespaces: null,
  storyScript: null,
});

describe('MaestroYamlEmitter after a launch', () => {
  it('lets a check right after a launch wait for the app to start, and no other', () => {
    const [, flow] = emitter.emit([
      {
        storyId: 'send-001',
        area: 'send',
        namespace: null,
        fixture: null,
        scenario: 'Cold start',
        slug: 'cold-start',
        scenarioHash: 'sha256:x',
        actions: [launch(), expectVisible(text('Send')), expectVisible(text('Receive'))],
        requirements: [],
      },
    ]);
    const yaml = toText(flow?.bytes ?? new Uint8Array());
    assert.match(yaml, /text: Send\n {4}timeout: 180000\n/);
    assert.match(yaml, /text: Receive\n {4}timeout: 15000\n/);
  });
});
