import assert from 'node:assert/strict';
import { it } from 'node:test';
import { takes } from './typed.ts';

const cases: [keyboard: string | undefined, typed: string | null, taken: boolean][] = [
  ['number-pad', '12', true],
  ['number-pad', '1.2', false],
  ['numeric', '-1.2', true],
  ['decimal-pad', '1,2', true],
  ['decimal-pad', '-1', false],
  ['phone-pad', '+503 1234', true],
  ['phone-pad', 'abc', false],
  ['email-address', 'a@b', true],
  [undefined, 'anything', true],
  // Something deleted: nothing is typed.
  ['number-pad', null, true],
];
for (const [keyboard, typed, taken] of cases)
  it(`${keyboard ?? 'any keyboard'} ${taken ? 'takes' : 'refuses'} ${JSON.stringify(typed)}`, () => {
    assert.equal(takes(keyboard, typed), taken);
  });
