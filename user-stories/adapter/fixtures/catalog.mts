// What Blink's fixtures make on the local backend, and the parameters each takes: the
// story-contract config's fixtureCatalog, which `propose` tells the model and holds its
// proposals to. The fixtures take their parameters from here, so the two never drift.
// Values are text, as the fixture service takes them.

export default {
  account: {
    description:
      'The account a flow starts in, made fresh for every flow and logged in. A step asks for what it needs; its requests are merged into the account the variant starts in.',
    params: {
      kind: 'custodial | non-custodial | logged-out: the variant’s namespace',
      level: '0 | 1 | 2 (0 creates a device account; a phone login starts at 1)',
      mode: 'enhanced | incognito: a non-custodial wallet’s mode (the default: enhanced); a non-custodial wallet takes kind and mode alone',
      username: 'a username to give the account (a fresh account each run, whoever held it)',
      freeUsername: 'a username to release on the local backend before the flow so it is available',
      freeEmail:
        'an email address to release on the local backend before the flow so it is available',
      bitcoinSats: 'whole sats paid into the Bitcoin wallet over lightning: a received transaction',
      usdCents: 'whole cents paid into the Dollar wallet over lightning',
      contacts: 'usernames, comma-separated, the account has paid a sat each: its contacts',
      extraCustodial:
        'true: also save a custodial profile on the device for non-custodial multi-account flows',
      quizRewards:
        'true: mark the custodial phone account eligible for Learn quiz rewards on the local backend',
      allQuizzes:
        'true: mark every Learn quiz question completed for a custodial account in MongoDB',
      upgradeToLevel1:
        'true: upgrade the trial Level 0 device account to Level 1 via local phone login, landing on Welcome to Level 1',
      loggedOutTabs:
        'true: open the Primary tab navigator while logged out (via the dev screen button)',
      sparkDollar:
        'true: enable Spark Dollar / Stable Balance dev override on a non-custodial wallet',
      restored:
        'true: restore the non-custodial wallet from a recovery phrase through the app’s restore screens instead of making a new one; the app then holds it backed up and already introduced',
      twoFactor:
        'true: two-factor authentication is on for the account, switched on as a person does it (the setup key, then an authenticator’s code); the flow still starts logged in, and no code it types is ever right',
      faults:
        'network faults that are on from before the login, comma-separated (the network-fault fixture names them): for what the app must never have loaded, such as currency-list',
      devScenario:
        'optional dev-scenario key to set on DeveloperScreen before upgrading a custodial trial account',
    },
  },
  user: {
    description:
      'Another Blink user with a username: made once, and the same user for every flow that names it.',
    params: { username: 'the username' },
  },
  'network-fault': {
    description:
      'Breaks something between the app and the backend, with no code in the app: on an emulator the story proxy does it, in a Jest story the virtual phone. Every flow starts with none on.',
    params: {
      name: 'backend-down (nothing connects) | currency-list (the requests that bring the list of currencies fail) | receive-address-create (asking for a new on-chain address never comes back) | two-factor-removal-refused (Blink refuses to take two-factor off) | captcha-challenge (Blink hands out a captcha) | captcha-passed (Blink takes the solved captcha)',
      on: 'true | false',
    },
  },
  'dev-switch': {
    description:
      'Sets a developer switch of the app (a feature flag, a fixture, an outage) before the steps.',
    params: {
      name: 'non-custodial | stable-balance | region-gate | ios-password-manager | sanctioned-region | graphql-outage | lnurl-outage | send-fault | btcmap-fixture | circles-fixture | dev-scenario',
      on: 'true | false | off | drop | fail | history | nearby | active | quiet | <scenario-key>',
    },
  },
};
