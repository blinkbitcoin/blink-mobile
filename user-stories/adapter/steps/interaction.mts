// Taps, typing and going back: what a person does on a screen.
import { back, step, tap, text, type } from '../../../tools/story-contract/src/dsl/index.mts';

const tapText = (label: string) => [tap(text(label))];
const typeThenTap = (value: string, label: string) => [type(value), tap(text(label))];

export default [
  step('I tap {string}', tapText),
  step('I press {string}', tapText),
  step('I choose {string}', tapText),
  step('they tap {string}', tapText),
  step('the user taps {string}', tapText),
  step('I tap {string} and {string}', (first, second) => [tap(text(first)), tap(text(second))]),
  step('I type {string}', (value) => [type(value)]),
  step('I enter {string}', (value) => [type(value)]),
  step('I type {string} and press {string}', typeThenTap),
  step('I type {string} and tap {string}', typeThenTap),
  step('I press back', () => [back()]),
];
