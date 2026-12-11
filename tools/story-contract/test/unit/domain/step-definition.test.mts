import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { stepDefinitionsOf } from '../../../src/domain/step-definition.mts';
import { step, tap, text } from '../../../src/dsl/index.mts';

const invalid = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'invalid-step-library' &&
  error.message.includes(fragment);

describe('stepDefinitionsOf', () => {
  it('tags each definition with its module', () => {
    const [definition] = stepDefinitionsOf('tap.mts', [
      step('I tap {string}', (label) => [tap(text(label))]),
    ]);
    assert.equal(definition?.source, 'tap.mts');
    assert.equal(definition?.expression, 'I tap {string}');
  });

  it('fails on a module that exports anything but a list of steps', () => {
    assert.throws(
      () => stepDefinitionsOf('a.mts', undefined),
      invalid('a.mts: the default export'),
    );
    assert.throws(() => stepDefinitionsOf('a.mts', [{}]), invalid('a.mts: item 1 is not a step'));
    assert.throws(() => stepDefinitionsOf('a.mts', [null]), invalid('item 1'));
  });

  it('fails on a requirement outside the vocabulary', () => {
    const bad = { ...step('x', () => []), requires: ['camera'] };
    assert.throws(
      () => stepDefinitionsOf('a.mts', [bad]),
      (error: unknown) =>
        error instanceof StoryContractError && error.message.startsWith('a.mts: \'x\': "camera"'),
    );
  });
});
