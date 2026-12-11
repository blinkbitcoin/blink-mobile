import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  costOf,
  estimateTokens,
  IMAGE_TOKENS,
  imageMediaType,
  NO_USAGE,
  parseJsonLoosely,
  priceOf,
} from '../../../src/domain/llm.mts';

describe('LLM domain', () => {
  it('knows the media type of the screenshots it can send', () => {
    assert.equal(imageMediaType('shots/a-1.webp'), 'image/webp');
    assert.equal(imageMediaType('a.JPG'), 'image/jpeg');
    assert.equal(imageMediaType('a.svg'), null);
  });

  it('prices usage at the list price, and an unknown model as a dear one', () => {
    const usage = {
      inputTokens: 1_000_000,
      cacheWriteTokens: 1_000_000,
      cacheReadTokens: 1_000_000,
      outputTokens: 1_000_000,
    };
    assert.equal(costOf('claude-opus-5-5', usage), 4 + 5 + 0.2 + 20);
    assert.ok(priceOf('someone-else').output > priceOf('claude-opus-5-5').output);
    assert.equal(costOf('claude-opus-5-5', NO_USAGE), 0);
  });

  it('estimates tokens at four characters each, plus a flat allowance per image', () => {
    const images = [{ path: 'a.webp', mediaType: 'image/webp' }];
    assert.equal(estimateTokens({ context: 'abcd', prompt: 'abcde', images }), 3 + IMAGE_TOKENS);
  });

  it('reads JSON whole, fenced or braced, and gives up on none', () => {
    assert.deepEqual(parseJsonLoosely(' {"a":1} '), { a: 1 });
    assert.deepEqual(parseJsonLoosely('Here:\n```json\n{"a":2}\n```\nDone'), { a: 2 });
    assert.deepEqual(parseJsonLoosely('Sure! {"a":3} hope that helps'), { a: 3 });
    assert.equal(parseJsonLoosely('no json here'), undefined);
    assert.equal(parseJsonLoosely(''), undefined);
  });
});
