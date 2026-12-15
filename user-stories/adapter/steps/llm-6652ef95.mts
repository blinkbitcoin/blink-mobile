// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-6652ef95.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, Then, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('the login method screen opens in create-account mode', () => [
    expectVisible(text('Select preferred login method.')),
  ]),
];
