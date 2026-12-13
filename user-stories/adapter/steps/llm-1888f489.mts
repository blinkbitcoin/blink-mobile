// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-1888f489.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import { Given, runFixture } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given(
    'the {string} screen from Bitcoin to Dollar with {word} sats available',
    (screen, amount, { navigateTo }) => {
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(amount)) return null;
      const path = navigateTo(screen);
      return path === null
        ? null
        : [runFixture('account', { bitcoinSats: amount.replaceAll(',', '') }), ...path];
    },
  ),
];
