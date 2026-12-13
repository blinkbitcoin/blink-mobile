// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-cefd881b.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { tap, text, When } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  When('I enter a PIN', () => [tap(text('1')), tap(text('2')), tap(text('3')), tap(text('4'))]),
];
