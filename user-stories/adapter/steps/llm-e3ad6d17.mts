// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-e3ad6d17.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { text, type, When } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  When('the user types {string} in the search bar', (value) => [type(value, text('Search'))]),
];
