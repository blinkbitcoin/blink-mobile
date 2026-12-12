// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-14130976.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { device, expectVisible, Then, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Then('the QR scanner opens', () => [expectVisible(text('Scan QR'))], {
    requires: [device('camera')],
  }),
];
