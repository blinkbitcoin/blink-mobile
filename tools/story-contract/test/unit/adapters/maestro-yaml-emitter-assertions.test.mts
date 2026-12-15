import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultSelectorStrategy } from '../../../src/adapters/default-selector-strategy.mts';
import { maestroYamlEmitter } from '../../../src/adapters/maestro-yaml-emitter.mts';
import type { Action, ExecutionPlan } from '../../../src/domain/ir.mts';
import {
  a11y,
  dynamicText,
  expectBelow,
  expectSwitch,
  expectVisible,
  launch,
  scroll,
  text,
} from '../../../src/dsl/index.mts';

const emit = (actions: readonly Action[]): string => {
  const emitter = maestroYamlEmitter({
    selectors: defaultSelectorStrategy(),
    fixtureScript: '../fixtures/run.js',
    fixtureFlows: {},
    namespaces: null,
    storyScript: null,
  });
  const plan: ExecutionPlan = {
    storyId: 'send-001',
    area: 'send',
    namespace: null,
    fixture: null,
    scenario: 'S',
    slug: 's',
    scenarioHash: 'sha256:0',
    actions,
    requirements: [],
  };
  const flow = emitter.emit([plan]).find((file) => file.path === 'send/send-001--s.yaml');
  assert.ok(flow !== undefined);
  return new TextDecoder().decode(flow.bytes);
};

describe('MaestroYamlEmitter positional and state-agnostic assertions', () => {
  it('emits expectSwitch without checked when on is omitted', () => {
    const yaml = emit([expectSwitch(a11y('Biometric'))]);
    assert.ok(
      yaml.includes(
        '- extendedWaitUntil:\n    visible:\n      text: Biometric\n      rightOf:\n        text: Biometric\n    timeout: 15000\n',
      ),
      yaml,
    );
  });

  it('emits expectBelow using Maestro relative below selector', () => {
    const yaml = emit([expectBelow(text('Dollar'), text('Bitcoin'))]);
    assert.ok(
      yaml.includes(
        '- extendedWaitUntil:\n    visible:\n      text: Dollar\n      below:\n        text: Bitcoin\n    timeout: 15000\n',
      ),
      yaml,
    );
  });

  it('emits dynamicText as a literal text selector', () => {
    const yaml = emit([expectVisible(dynamicText('satoshi@blink.sv'))]);
    assert.ok(yaml.includes('text: satoshi@blink\\.sv'), yaml);
  });

  it('emits scrollUntilVisible with direction UP when scrolling up', () => {
    const yaml = emit([scroll(text('You Earned'), 'up')]);
    assert.ok(yaml.includes('direction: UP'), yaml);
    assert.ok(yaml.includes('speed: 90'), yaml);
  });

  it('emits stopApp on launch when requested', () => {
    const yaml = emit([launch({ clearState: false, stopApp: true })]);
    assert.ok(yaml.includes('stopApp: true'), yaml);
  });
});
