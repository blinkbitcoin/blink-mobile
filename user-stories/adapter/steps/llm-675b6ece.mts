// Proposed by story-contract propose (claude, claude-opus-5-5), batch llm-675b6ece.
// Not part of the step library until reviewed and accepted: story-contract accept <this file>.
import {
  a11y,
  expectVisible,
  fixture,
  Given,
  setSwitch,
  tap,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given(
    'a PIN {string} is set and biometrics is off',
    (pin, { navigateTo }) => {
      if (!/^\d{4}$/.test(pin)) return null;
      const path = navigateTo('security');
      if (path === null) return null;
      const digits = pin.split('').map((digit) => tap(text(digit)));
      return [
        ...path,
        setSwitch(a11y('PIN code'), true, [
          expectVisible(text('Set your PIN code')),
          ...digits,
          expectVisible(text('Verify your PIN code')),
          ...digits,
        ]),
      ];
    },
    { fixtures: [fixture('account', {})] },
  ),
];
