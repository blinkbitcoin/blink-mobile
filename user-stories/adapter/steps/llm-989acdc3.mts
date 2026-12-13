// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-989acdc3.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { fixture, Given } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('a Blink user who has never transacted', () => [], {
    fixtures: [fixture('account', { kind: 'custodial' })],
  }),
];
