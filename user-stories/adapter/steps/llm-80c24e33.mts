// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-80c24e33.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { Given, runFixture } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('{string} is already in my contacts', (username) => [
    runFixture('account', { contacts: username }),
  ]),
];
