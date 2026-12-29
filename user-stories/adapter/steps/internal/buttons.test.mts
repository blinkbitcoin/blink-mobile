import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buttonName, nameOf } from './buttons.mts';

describe('buttonName', () => {
  it('gives a button that shares its text with a title its full name', () => {
    assert.equal(buttonName('Set Lightning address'), 'Set Lightning address, Confirm');
    assert.equal(buttonName('Confirm'), 'Confirm, PIN code');
    assert.equal(buttonName('Restore wallet'), 'Restore wallet, Backup phrase');
  });

  it('leaves out the word "button"', () => {
    assert.equal(buttonName('Confirm button'), 'Confirm, PIN code');
    assert.equal(buttonName('Send button'), 'Send');
  });

  it('gives any other button the text it reads', () => {
    assert.equal(buttonName('Send'), 'Send');
  });
});

describe('nameOf', () => {
  it('takes only a label that ends in "button" for a button', () => {
    assert.equal(nameOf('Restore wallet button'), 'Restore wallet, Backup phrase');
    assert.equal(nameOf('Restore wallet'), 'Restore wallet');
  });
});
