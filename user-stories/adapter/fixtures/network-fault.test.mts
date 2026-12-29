import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { proxyNetwork, type Rule } from '@blinkbitcoin/story-contract/network';
import { FAULTS, faultsFromStart, networkFaultFixture } from './network-fault.mts';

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

describe('the fixture and an account that starts with a fault', () => {
  it('put Blink’s own faults in effect, each by its name', async () => {
    const turned: (readonly Rule[])[] = [];
    const network = proxyNetwork({
      rules: (next) => void turned.push(next),
      quiet: async () => {},
    });
    faultsFromStart(network, 'currency-list');
    const fixture = networkFaultFixture(network);
    assert.deepEqual(await fixture({ name: 'backend-down', on: 'true' }), {
      on: 'currency-list,backend-down',
    });
    assert.deepEqual(turned, [
      [FAULTS['currency-list']],
      [FAULTS['currency-list'], FAULTS['backend-down']],
    ]);
  });
});
