// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-013b9bb3.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  backend,
  Given,
  hideKeyboard,
  runFixture,
  tap,
  text,
  type,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given(
    'I typed {string} on the Send to screen and pressed {string}',
    (value, label, { navigateTo }) => {
      const path = navigateTo('Send to');
      if (path === null) return null;
      return [...path, type(value, text('Invoice or Address')), hideKeyboard(), tap(text(label))];
    },
  ),
  Given(
    'a Blink user with 0 sats and ${int} in the dollar wallet who never flipped the direction',
    (dollars, { namespace, require }) => {
      if (namespace === 'non-custodial') {
        require(backend('spark-dollar-token'));
        return [runFixture('account', { kind: 'non-custodial' })];
      }
      return [
        runFixture('account', { kind: 'custodial', usdCents: String(Number(dollars) * 100) }),
      ];
    },
  ),
];
