import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { a11y, step, tap, text } from '../../../src/dsl/index.mts';
import {
  i18nStringCatalog,
  openStringCatalog,
  parseStep,
  stepTester,
} from '../../../src/testing/index.mts';

const LIBRARY = [
  step('I tap {string}', (label) => [tap(text(label))]),
  { ...step('I open Settings', () => [tap(a11y('Settings'))]), source: 'navigation.mts' },
];

describe('testing helpers', () => {
  it('reads a Gherkin step line', () => {
    assert.deepEqual(parseStep('  And I tap "Send" '), { keyword: 'And', text: 'I tap "Send"' });
    assert.throws(
      () => parseStep('I tap "Send"'),
      (error: unknown) => error instanceof StoryContractError && error.code === 'usage',
    );
  });

  it('resolves lines to actions as compiling does', async () => {
    const steps = stepTester(LIBRARY);
    assert.deepEqual(await steps.actions('When I tap "Send"'), [tap(text('Send'))]);
    assert.deepEqual(await steps.actions(['Given I open Settings', 'When I tap "Send"']), [
      tap(a11y('Settings')),
      tap(text('Send')),
    ]);
    assert.equal((await steps.resolve('When I fly')).kind, 'pending');
  });

  it('fails naming every pending step, text checked against the catalog', async () => {
    const steps = stepTester(LIBRARY, i18nStringCatalog({ send: 'Send' }));
    await assert.rejects(
      steps.actions(['When I tap "maria"', 'Then I fly']),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'pending' &&
        error.message ===
          'text not in app: "maria" (When I tap "maria")\nno step matches: Then I fly',
    );
    assert.ok(openStringCatalog().has('x'));
  });

  it('names the module of a definition that has one in an ambiguity', async () => {
    const twice = [...LIBRARY, { ...LIBRARY[1], source: 'other.mts' }] as typeof LIBRARY;
    await assert.rejects(
      stepTester(twice).actions('When I open Settings'),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.message.includes("(navigation.mts) and 'I open Settings' (other.mts)"),
    );
  });
});
