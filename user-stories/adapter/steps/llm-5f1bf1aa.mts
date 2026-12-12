// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-5f1bf1aa.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { expectVisible, Then, text } from '../../../tools/story-contract/src/dsl/index.mts';

export default [Then('the send destination screen opens', () => [expectVisible(text('Send to'))])];
