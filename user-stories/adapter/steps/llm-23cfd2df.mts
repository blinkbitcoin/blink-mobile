// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-23cfd2df.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { fixture, Given, text, type } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given(
    'I am on "New API key" with a name typed',
    ({ navigateTo }) => {
      const path = navigateTo('New API key');
      return path === null ? null : [...path, type('Test key', text('e.g. BTCPay Server'))];
    },
    { fixtures: [fixture('account', { kind: 'custodial' })] },
  ),
];
