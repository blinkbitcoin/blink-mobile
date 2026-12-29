import { networkFaults, type Rule } from '@blinkbitcoin/story-contract/network';

/*
 * `network-fault`: something a story breaks between the app and the backend, with no code
 * in the app. The faults and their rules are Blink's: the operation names are the app's own
 * requests. On an emulator story-contract's story proxy applies the rules; its virtual phone
 * applies the same ones itself in a Jest story (jest-data/app/story.ts).
 */
export const FAULTS: Readonly<Record<string, Rule>> = {
  /** Blink is down: nothing connects, requests and the live connection alike. */
  'backend-down': { effect: 'refuse' },
  /** The list of currencies cannot be loaded: both requests that bring it fail. */
  'currency-list': { operations: ['currencyList', 'homeUnauthed'], effect: 'refuse' },
  /** Asking for a new on-chain receive address never comes back. */
  'receive-address-create': { operations: ['onChainAddressCreate'], effect: 'hold' },
  /**
   * Blink refuses to take two-factor off: the balance is over what it allows without it. The
   * app acts on the code; the message is not Blink's own wording, which no test here has seen.
   */
  'two-factor-removal-refused': {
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
  },
  /**
   * Blink hands out a captcha to solve. The backend under test cannot: a challenge comes from
   * GeeTest's servers, which only Blink's own backend has behind it.
   */
  'captcha-challenge': {
    operations: ['captchaCreateChallenge'],
    effect: 'answer',
    answer: {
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
    },
  },
  /** Blink takes the solved captcha and sends the code. No text message goes out. */
  'captcha-passed': {
    operations: ['captchaRequestAuthCode'],
    effect: 'answer',
    answer: {
      data: {
        captchaRequestAuthCode: { __typename: 'SuccessPayload', errors: [], success: true },
      },
    },
  },
};

const faults = networkFaults(FAULTS);

/** The network as a flow's account starts with it (story-contract's docs/jest.md). */
export const faultsFromStart = faults.fromStart;
/** The `network-fault` fixture: turns one of the faults above on or off. */
export const networkFaultFixture = faults.fixture;
