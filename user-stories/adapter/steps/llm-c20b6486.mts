// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-c20b6486.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { fixture, Given } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('my account has no username yet', () => [], {
    fixtures: [fixture('account', { kind: 'custodial' })],
  }),
];
