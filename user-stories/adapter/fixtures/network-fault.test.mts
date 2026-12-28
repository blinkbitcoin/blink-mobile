import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Rule } from '../network/rules.mts';
import { FAULTS, faultsFromStart, networkFaultFixture, proxyNetwork } from './network-fault.mts';

const recorded = () => {
  const calls: (readonly Rule[] | 'quiet')[] = [];
  const proxy = {
    rules: (next: readonly Rule[]) => void calls.push(next),
    quiet: async () => void calls.push('quiet'),
  };
  return { calls, network: proxyNetwork(proxy) };
};

describe('FAULTS', () => {
  it('names what a story may break, each as a rule for the network', () => {
    assert.deepEqual(FAULTS['backend-down'], { effect: 'refuse' });
    assert.deepEqual(FAULTS['currency-list'], {
      operations: ['currencyList', 'homeUnauthed'],
      effect: 'refuse',
    });
    assert.deepEqual(FAULTS['receive-address-create'], {
      operations: ['onChainAddressCreate'],
      effect: 'hold',
    });
    assert.deepEqual(FAULTS['two-factor-removal-refused'], {
      operations: ['userTotpDelete'],
      effect: 'answer',
      answer: {
        data: {
          userTotpDelete: {
            __typename: 'UserTotpDeletePayload',
            errors: [
              {
                __typename: 'GraphQLApplicationError',
                code: 'TOTP_REMOVAL_BALANCE_TOO_HIGH',
                message: 'Balance too high',
              },
            ],
            me: null,
          },
        },
      },
    });
  });
});

describe('the captcha GeeTest and Blink are played for', () => {
  const answered = (name: string) => {
    const rule = FAULTS[name];
    assert.ok(rule?.effect === 'answer');
    return rule;
  };

  it('gives the app a challenge to solve', () => {
    const { operations, answer } = answered('captcha-challenge');
    assert.deepEqual(operations, ['captchaCreateChallenge']);
    assert.deepEqual(answer, {
      data: {
        captchaCreateChallenge: {
          __typename: 'CaptchaCreateChallengePayload',
          errors: [],
          result: {
            __typename: 'CaptchaCreateChallengeResult',
            id: 'played-geetest-id',
            challengeCode: 'played-geetest-challenge',
            newCaptcha: true,
            failbackMode: false,
          },
        },
      },
    });
  });

  it('takes the solved one and sends the code', () => {
    const { operations, answer } = answered('captcha-passed');
    assert.deepEqual(operations, ['captchaRequestAuthCode']);
    assert.deepEqual(answer, {
      data: {
        captchaRequestAuthCode: {
          __typename: 'SuccessPayload',
          errors: [],
          success: true,
        },
      },
    });
  });
});

describe('networkFaultFixture', () => {
  it('turns a fault on, a second beside it, and one off again', async () => {
    const { calls, network } = recorded();
    const fixture = networkFaultFixture(network);
    assert.deepEqual(await fixture({ name: 'backend-down', on: 'true' }), { on: 'backend-down' });
    assert.deepEqual(await fixture({ name: 'currency-list', on: 'true' }), {
      on: 'backend-down,currency-list',
    });
    assert.deepEqual(await fixture({ name: 'backend-down', on: 'false' }), { on: 'currency-list' });
    // A fault comes on once the app's requests are at rest; one going off waits for nothing.
    assert.deepEqual(calls, [
      'quiet',
      [FAULTS['backend-down']],
      'quiet',
      [FAULTS['backend-down'], FAULTS['currency-list']],
      [FAULTS['currency-list']],
    ]);
    assert.deepEqual(network.on(), ['currency-list']);
  });

  it('keeps a fault that is already on as one', async () => {
    const { calls, network } = recorded();
    const fixture = networkFaultFixture(network);
    await fixture({ name: 'backend-down', on: 'true' });
    assert.deepEqual(await fixture({ name: 'backend-down', on: 'true' }), { on: 'backend-down' });
    assert.deepEqual(calls.at(-1), [FAULTS['backend-down']]);
  });

  it('fails on a fault it does not know, and on anything but true or false', async () => {
    const fixture = networkFaultFixture(recorded().network);
    await assert.rejects(
      fixture({ name: 'solar-flare', on: 'true' }),
      /network-fault: no fault "solar-flare" \(backend-down, currency-list, receive-address-create, two-factor-removal-refused, captcha-challenge, captcha-passed\)/,
    );
    await assert.rejects(fixture({ on: 'true' }), /network-fault: no fault "undefined"/);
    await assert.rejects(
      fixture({ name: 'backend-down', on: 'maybe' }),
      /network-fault: on must be true or false, not "maybe"/,
    );
  });

  it('fails with what to start when nothing stands between the app and the backend', async () => {
    await assert.rejects(
      networkFaultFixture(null)({ name: 'backend-down', on: 'true' }),
      /network-fault: no story proxy is running: start the fixtures with STORY_PROXY_PORT set \(pnpm stories:fixtures sets it\)/,
    );
  });
});

describe('faultsFromStart', () => {
  it('makes the network whole when a flow asks for none, and is nothing without a proxy', async () => {
    const { calls, network } = recorded();
    await networkFaultFixture(network)({ name: 'backend-down', on: 'true' });
    faultsFromStart(network, undefined);
    assert.deepEqual(calls.at(-1), []);
    assert.deepEqual(network.on(), []);
    faultsFromStart(null, undefined);
  });

  it('turns on the faults a flow starts with, and no other', async () => {
    const { calls, network } = recorded();
    await networkFaultFixture(network)({ name: 'backend-down', on: 'true' });
    faultsFromStart(network, 'currency-list,receive-address-create');
    assert.deepEqual(calls.at(-1), [FAULTS['currency-list'], FAULTS['receive-address-create']]);
    assert.deepEqual(network.on(), ['currency-list', 'receive-address-create']);
  });

  it('fails on a fault it does not know, and on any fault without a proxy', () => {
    assert.throws(
      () => faultsFromStart(recorded().network, 'solar-flare'),
      /network-fault: no fault "solar-flare"/,
    );
    assert.throws(
      () => faultsFromStart(null, 'currency-list'),
      /network-fault: no story proxy is running/,
    );
  });
});
