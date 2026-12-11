import {
  backend,
  device,
  expectEnabled,
  expectNotVisible,
  expectVisible,
  Given,
  step,
  Then,
  text,
  When,
} from '../../../../src/dsl/index.mts';

export default [
  Then('the header reads {string}', (value) => [expectVisible(text(value))]),
  Then('the title reads {string}', (value) => [expectVisible(text(value))]),
  Then('there is no {string} group', (value) => [expectNotVisible(text(value))]),
  Then('the device prompt {string} appears', (value) => [expectVisible(text(value))]),
  Then('{string} is on', (value) => [expectEnabled(text(value))]),
  Given('a Lightning invoice is shown', () => [], { requires: [backend('lightning')] }),
  Given('my device has an enrolled fingerprint', () => [], { requires: [device('biometrics')] }),
  step('I switch {string} on', (label) => [{ kind: 'tap', target: text(label) }]),
  When('I pass the prompt', () => []),
];
