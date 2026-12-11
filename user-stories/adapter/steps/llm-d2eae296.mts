// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-d2eae296.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { When } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  When('I start the migration', ({ navigateTo }) => navigateTo('accountMigrationEntry')),
];
