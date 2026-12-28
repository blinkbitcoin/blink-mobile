import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { text, textMatches, textStartsWith } from '@blinkbitcoin/story-contract/dsl';
import { composedText } from './composed-text.mts';

describe('composedText', () => {
  it('finds a text the app has whole as it is, a separator in it or not', () => {
    assert.deepEqual(composedText('Send'), [text('Send')]);
    assert.deepEqual(composedText('Teleport'), [text('Teleport')]);
  });

  it('finds a row the app composes by its fixed head and its value', () => {
    assert.deepEqual(composedText('Language: Español'), [
      textStartsWith('Language: '),
      textMatches('.*Español'),
    ]);
    assert.deepEqual(composedText('Priority ~ 10m'), [
      textStartsWith('Priority ~ '),
      textMatches('.*10m'),
    ]);
  });

  it('takes the value as it is written, not as a pattern', () => {
    assert.deepEqual(
      composedText('Fee: 1.5 (about $2)')[1],
      textMatches('.*1\\.5 \\(about \\$2\\)'),
    );
  });

  it('takes a separator the text starts with as part of it', () => {
    assert.deepEqual(composedText(': on'), [text(': on')]);
  });
});
