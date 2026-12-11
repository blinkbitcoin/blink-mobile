// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-409de114.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { credentials, fixture, Given } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('a non-custodial user on {string}', (screen, { navigateTo }) => navigateTo(screen), {
    fixtures: [fixture('account', { kind: 'non-custodial' })],
    requires: [credentials('breez')],
  }),
];
