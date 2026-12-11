// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-91793b50.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectVisible,
  Given,
  setDevSwitch,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('the non-custodial feature is disabled by remote configuration', () => [
    setDevSwitch('non-custodial', false),
  ]),
  Then('the full onboarding flow opens', () => [expectVisible(text('Full onboarding'))]),
];
