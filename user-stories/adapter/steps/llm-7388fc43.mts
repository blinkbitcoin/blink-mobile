// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-7388fc43.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { Given, runFixture } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('I am logged in to a custodial account with the username {string}', (username) => [
    runFixture('account', { kind: 'custodial', username }),
  ]),
];
