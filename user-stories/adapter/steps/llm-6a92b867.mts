// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-6a92b867.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  a11y,
  expectVisible,
  scroll,
  Then,
  tap,
  text,
  When,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  When('the receipt is shown', () => [expectVisible(text('Share')), expectVisible(text('Close'))]),
  When('the user taps the arrow icon on the {string} row', (entry) => [
    scroll(a11y('Open ' + entry + ' in browser')),
    tap(a11y('Open ' + entry + ' in browser')),
  ]),
  Then('the Type row reads {string}', (value) => [
    expectVisible(text('Type')),
    expectVisible(text(value)),
  ]),
];
