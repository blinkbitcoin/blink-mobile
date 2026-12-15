// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-5537029d.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { launch, When } from '../../../tools/story-contract/src/dsl/index.mts';

export default [When('I restart the app', () => [launch({ clearState: false, stopApp: true })])];
