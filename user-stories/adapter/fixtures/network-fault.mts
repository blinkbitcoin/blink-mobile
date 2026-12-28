import type { FixtureParams } from '@blinkbitcoin/story-contract/dsl';
import type { Rule } from '../network/rules.mts';

/*
 * `network-fault`: something a story breaks between the app and the backend, with no code
 * in the app (network/rules.mts). The faults and their rules are Blink's: the operation
 * names are the app's own requests. On an emulator the story proxy applies the rules; the
 * Jest adapter's virtual phone applies the same ones itself (jest-data/app/story.ts).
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

/** Where the rules take effect, and which faults are on there. */
export type Network = {
  on(): readonly string[];
  /** Resolves once the app's requests are at rest (network/rules.mts, QUIET_MS). */
  quiet(): Promise<void>;
  /** These faults are on from now, and no other. */
  turn(names: readonly string[], rules: readonly Rule[]): void;
};

/** The network of an app on an emulator: the story proxy in front of the backend. */
export const proxyNetwork = (proxy: {
  rules(next: readonly Rule[]): void;
  quiet(): Promise<void>;
}): Network => {
  let names: readonly string[] = [];
  return {
    on: () => names,
    quiet: () => proxy.quiet(),
    turn: (next, rules) => {
      names = next;
      proxy.rules(rules);
    },
  };
};

const NO_PROXY =
  'network-fault: no story proxy is running: start the fixtures with STORY_PROXY_PORT set (pnpm stories:fixtures sets it)';

const known = (name: string | undefined): string => {
  if (name === undefined || !(name in FAULTS))
    throw new Error(
      `network-fault: no fault "${String(name)}" (${Object.keys(FAULTS).join(', ')})`,
    );
  return name;
};

const turn = (network: Network, names: readonly string[]): void =>
  network.turn(
    names,
    names.map((name) => FAULTS[name] as Rule),
  );

/**
 * The network as a flow's account starts with it: whole, whatever the flow before left on,
 * but for the faults the account asks for (comma-separated), which are then on before its
 * login. That is the only way to a fault the app must never have seen the other side of:
 * what a request brought once, the app keeps and shows.
 */
export const faultsFromStart = (network: Network | null, asked: string | undefined): void => {
  const names = asked ? asked.split(',').map(known) : [];
  if (network) turn(network, names);
  else if (names.length > 0) throw new Error(NO_PROXY);
};

export const networkFaultFixture =
  (network: Network | null) =>
  async ({ name, on }: FixtureParams): Promise<{ readonly on: string }> => {
    const fault = known(name);
    if (on !== 'true' && on !== 'false')
      throw new Error(`network-fault: on must be true or false, not "${String(on)}"`);
    if (!network) throw new Error(NO_PROXY);
    // Under an app that has loaded what it shows, not among the requests it is still making.
    if (on === 'true') await network.quiet();
    const others = network.on().filter((other) => other !== fault);
    const names = on === 'true' ? [...others, fault] : others;
    turn(network, names);
    return { on: names.join(',') };
  };
