// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-b00f1bba.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  expectVisible,
  Given,
  runFixture,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { trialAccount } from './state.mts';

export default [
  Then('the banner reads {string}', (message) => [expectVisible(text(message))]),
  Then('the banner reads {string} over {string}', (name, line) => [
    expectVisible(text(name)),
    expectVisible(text(line)),
  ]),
  Then('the transaction history opens', () => [expectVisible(text('Transaction History'))]),
  Given(
    'I am a level-zero user with no username',
    () => [runFixture('account', { kind: 'custodial', level: '0' })],
    trialAccount,
  ),
];
