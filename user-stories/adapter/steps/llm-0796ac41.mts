// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-0796ac41.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, Then, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('the Transfer screen opens', () => [expectVisible(text('Transfer funds'))]),
  Then('a row reads {string} with {string}', (first, second) => [
    expectVisible(text(first)),
    expectVisible(text(second)),
  ]),
  Then('the note reads {string}', (message) => [expectVisible(text(message))]),
];
