/*
 * A network fault that answers a request itself, as the phone applies it: what the story
 * proxy does for an app on an emulator (story-contract's own tests hold that half).
 */

import { breakNetwork } from '@blinkbitcoin/story-contract/jest';
import { closeServers, outOfTheBox, serve } from '@blinkbitcoin/story-contract/jest/testing';
import { Platform } from 'react-native';
import { FAULTS } from '../../adapter/fixtures/network-fault.mts';

const asking = async (operationName: string) => {
  const port = await serve((_request, response) => response.end('"the backend"'));
  return fetch(`http://localhost:${port}/graphql`, {
    method: 'POST',
    body: JSON.stringify({ operationName }),
  });
};

describe(`a network fault that answers, on ${Platform.OS}`, () => {
  beforeEach(outOfTheBox);
  afterEach(closeServers);

  it('answers the request it names with what it holds, as the backend would have', async () => {
    const refused = FAULTS['two-factor-removal-refused'];
    breakNetwork(['two-factor-removal-refused'], [refused as never]);
    const response = await asking('userTotpDelete');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(await response.json()).toEqual((refused as { answer: unknown }).answer);
  });

  it('answers nothing once the fault is off', async () => {
    breakNetwork([], []);
    expect(await (await asking('userTotpDelete')).json()).toBe('the backend');
  });
});
