import assert from 'node:assert/strict';
import { before, it } from 'node:test';
import { fakePage } from './test-page.mts';

const SERVER = 'https://staging.blink.sv/lnurlpay/02ab';
let lnurlServer: typeof import('./lnurl.ts').lnurlServer;
before(async () => {
  fakePage();
  ({ lnurlServer } = await import('./lnurl.ts'));
});

it('does not know a wallet’s mode until the app tells it', async () => {
  assert.equal(lnurlServer(`${SERVER}/recover`, undefined)?.status, 404);
  const told = lnurlServer(`${SERVER}/mode`, '{"mode":"anon"}');
  assert.deepEqual(await told?.json(), { mode: 'anon' });
  assert.deepEqual(await lnurlServer(`${SERVER}/recover`, undefined)?.json(), { mode: 'anon' });
});

it('answers for nothing else', () => {
  assert.equal(lnurlServer('https://staging.blink.sv/lnurlpay/02ab', undefined), null);
});
