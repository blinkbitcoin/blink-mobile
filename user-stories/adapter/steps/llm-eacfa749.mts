// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-eacfa749.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectNotVisible,
  expectVisible,
  Then,
  text,
  When,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('no Card row is shown', () => [expectNotVisible(text('Card'))]),
  Then('the {string} checks open', (title) => [expectVisible(text(title))]),
  Then('the Lightning address benefits step opens', () => [
    expectVisible(text('Set up Custom Lightning Address')),
  ]),
  When('the payment succeeds', () => [expectVisible(text('Sent'))]),
];
