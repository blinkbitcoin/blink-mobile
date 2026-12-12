// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-085b7d12.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, Given, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('a Lightning invoice is shown', ({ navigateTo }) => {
    const receive = navigateTo('Receive');
    return receive === null ? null : [...receive, expectVisible(text('Lightning invoice'))];
  }),
];
