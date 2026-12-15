// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-2d39d1f6.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  a11y,
  expectVisible,
  Then,
  tap,
  text,
  When,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  When('the user taps the copy icon on the {string} row', (row) => [tap(a11y('Copy ' + row))]),
  Then('the receipt opens', () => [
    expectVisible(text('Amount')),
    expectVisible(text('Recipient')),
  ]),
];
