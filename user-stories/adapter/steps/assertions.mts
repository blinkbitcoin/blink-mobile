// What a person sees: text on screen, toasts, modals, screens, and the state of a button.
import {
  expectDisabled,
  expectEnabled,
  expectNotVisible,
  expectVisible,
  step,
  Then,
  text,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { composedText } from '../composed-text.mts';

const visible = (...labels: string[]) => labels.map((label) => expectVisible(text(label)));
const shows = (label: string) => visible(label);
/** A row the app composes from its label and value ("Language: Español"). */
const reads = (label: string) => composedText(label).map((selector) => expectVisible(selector));

export default [
  step('I see {string}', shows),
  step('I see {string} and {string}', (first, second) => visible(first, second)),
  step('I see {string}, {string} and {string}', (first, second, third) =>
    visible(first, second, third),
  ),
  step('I see {string} with {string}', (first, second) => visible(first, second)),
  Then('{string} is shown', shows),
  Then('the text {string}', shows),
  Then('the toast {string} appears', shows),
  Then('a toast reads {string}', shows),
  Then('the alert {string} appears', shows),
  Then('the alert {string} opens', shows),
  Then('an alert reads {string}', shows),
  Then('a sheet reads {string}', shows),
  Then('the modal {string} opens', shows),
  Then('the {string} modal opens', shows),
  Then('a modal titled {string} opens', shows),
  Then('{string} opens', shows),
  Then('the {string} screen opens', shows),
  Then('the {string} step opens', shows),
  Then('the screen reads {string}', shows),
  Then('the button reads {string}', shows),
  Then('the header reads {string}', shows),
  Then('the title reads {string}', shows),
  Then('the row reads {string}', reads),
  Then('the row still reads {string}', reads),
  Then('the Mode row reads {string}', reads),
  Then('back on Settings the row reads {string}', reads),
  Then('the Account group starts with {string}', reads),
  Then('the error line reads {string}', shows),
  Then('Settings reads {string}', reads),
  Then('Settings still reads {string}', reads),
  Then('{string} reads {string}', (_element, value) => reads(value)),
  Then('the {string} row reads {string}', (row, value) => visible(row, value)),
  Then('{string} is disabled', (label) => [expectDisabled(text(label))]),
  Then('the {string} button is disabled', (label) => [expectDisabled(text(label))]),
  Then('the button reads {string} and is disabled', (label) => [expectDisabled(text(label))]),
  Then('{string} is enabled', (label) => [expectEnabled(text(label))]),
  Then('the {string} button is enabled', (label) => [expectEnabled(text(label))]),
  Then('there is no {string} row', (label) => [expectNotVisible(text(label))]),
  Then('there is no {string} button', (label) => [expectNotVisible(text(label))]),
  Then('no {string} button is shown', (label) => [expectNotVisible(text(label))]),
];
