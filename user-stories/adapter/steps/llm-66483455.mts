// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-66483455.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { backend, fixture, Given } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('I am logged in and no notification category is disabled', () => [], {
    fixtures: [fixture('account', { kind: 'custodial' })],
  }),
  Given('I am logged in on Staging with no card', () => [], {
    fixtures: [fixture('account', { kind: 'custodial' })],
    requires: [backend('card')],
  }),
];
