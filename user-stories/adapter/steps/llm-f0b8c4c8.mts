// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-f0b8c4c8.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { hideKeyboard, step, text, type } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  // The keyboard stays up after typing and can cover the button the next step taps (Send's
  // "Next"); a person closes it first.
  step('I type {string} in the {string} field', (value, field) => [
    type(value, text(field)),
    hideKeyboard(),
  ]),
];
