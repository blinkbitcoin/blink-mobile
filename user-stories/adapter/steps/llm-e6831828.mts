// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-e6831828.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { fixture, Given } from '../../../tools/story-contract/src/dsl/index.mts';
import { openSettings } from '../routes.mts';

export default [
  Given('I am logged in', () => [], { fixtures: [fixture('account', { kind: 'custodial' })] }),
  Given('I am on Settings', openSettings),
];
