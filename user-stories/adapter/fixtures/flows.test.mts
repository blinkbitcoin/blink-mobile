/*
 * The flows that follow a fixture on the phone (contract.fixtureFlows): account.yaml,
 * dev-switch.yaml and hide-keyboard.yaml, which every story starts with. They are Maestro flows
 * and need a device to run for real; here story-contract's reader of Maestro flows, the one a
 * Jest story uses, runs them on an app that only notes what is done to it, with the answers the
 * real fixtures give. So this says which way a flow goes for each kind
 * of account and in what order, and nothing about whether a screen has what the flow looks for:
 * the Jest stories and the emulator say that.
 *
 * The flows have a coverage rule of their own, at the end: every command runs in some case, and
 * every condition is both met and not met in some case.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import type { FixtureParams } from '@blinkbitcoin/story-contract/dsl';
import { parseAllDocuments, stringify } from 'yaml';
import { type AccountResult, accountFixture } from './account.mts';
import { devSwitchFixture } from './dev-switch.mts';
import type { Backend } from './internal/backend.mts';

/** What a flow names: by its text, or by its id, either a pattern. */
type Target = { pattern: string } | { idPattern: string };
type Command = string | Record<string, unknown>;
type Outputs = Record<string, Record<string, string>>;
type Reader = { runFlowFile: (app: unknown, file: string) => Promise<void> };

// Named at run time: the reader belongs to the Jest adapter, which is type-checked as the app is.
const reader = import.meta.resolve('@blinkbitcoin/story-contract/jest/flow');
const { runFlowFile } = (await import(reader)) as Reader;

const FLOWS = ['account.yaml', 'dev-switch.yaml', 'hide-keyboard.yaml'] as const;
/** The window of Android's keyboard, which hide-keyboard.yaml looks for. */
const KEYBOARD = '.*inputmethod.*';

// ---- the flows, each command and condition of them marked

/**
 * A copy of the flows in which every command first says that it is reached, as a coverage tool
 * marks a program: through the fixture script, the one command that tells the app a name.
 */
const folder = mkdtempSync(join(tmpdir(), 'fixture-flows-'));
after(() => rmSync(folder, { recursive: true, force: true }));
const commandsMarked = new Set<string>();
const conditions = new Map<string, { before: string; inside: string }>();
const reached = new Set<string>();
/** How often a condition was come to, and how often it was met. */
const counted = new Map<string, number>();

const nameOf = (command: Command): string =>
  typeof command === 'string' ? command : (Object.keys(command)[0] ?? '');

const marker = (place: string): Command => ({
  runScript: { file: 'run-fixture.js', env: { FIXTURE: `reached: ${place}` } },
});

const marked = (commands: readonly Command[], where: string): Command[] =>
  commands.flatMap((command, index) => {
    const place = `${where} > ${index + 1} ${nameOf(command)}`;
    commandsMarked.add(place);
    if (typeof command === 'string' || typeof command.runFlow !== 'object')
      return [marker(place), command];
    const flow = command.runFlow as { when?: unknown; commands?: Command[] };
    if (flow.commands === undefined) return [marker(place), command];
    const within = `${place}${flow.when === undefined ? '' : ` when ${JSON.stringify(flow.when)}`}`;
    if (flow.when !== undefined)
      conditions.set(within, {
        before: place,
        inside: `${within} > 1 ${nameOf(flow.commands[0] ?? '')}`,
      });
    return [marker(place), { runFlow: { ...flow, commands: marked(flow.commands, within) } }];
  });

for (const flow of FLOWS) {
  // The reader answers for itself that the keyboard's window is never there, since the virtual
  // phone has no keyboard. Here the phone is to have one or not, case by case, so the copy asks
  // for the window under a name the reader passes on. The last test holds the real name.
  const text = readFileSync(join(import.meta.dirname, flow), 'utf8').replaceAll(
    KEYBOARD,
    'keyboard',
  );
  const [head, commands] = parseAllDocuments(text).map((document) => document.toJS() as unknown);
  writeFileSync(
    join(folder, flow),
    `${stringify(head)}---\n${stringify(marked(commands as Command[], flow))}`,
  );
}

// ---- the app, which notes what is done to it

type Phone = {
  platform?: 'android' | 'ios';
  /** What is on the screen whenever the flow asks. */
  screen?: readonly string[];
};

const nameTarget = (target: Target): string =>
  'idPattern' in target ? `#${target.idPattern}` : `"${target.pattern}"`;

const phoneWith = (outputs: Outputs, { platform = 'android', screen = [] }: Phone) => {
  const done: string[] = [];
  const note = (what: string) => async () => void done.push(what);
  const app = {
    platform,
    outputs,
    tap: async (target: Target) => void done.push(`tap ${nameTarget(target)}`),
    // A tap at a point of the element, which the flows use to put the cursor at a field's end.
    tapField: async (target: Target) => void done.push(`tap ${nameTarget(target)}`),
    delay: async (ms: number) => void done.push(`wait ${ms} ms`),
    expectVisible: async (target: Target) => void done.push(`see ${nameTarget(target)}`),
    scroll: async (target: Target, direction: string) =>
      void done.push(`scroll ${direction} to ${nameTarget(target)}`),
    typeFocused: async (text: string) => void done.push(`type ${text}`),
    erase: note('erase'),
    submit: note('enter'),
    back: note('back'),
    stop: note('stop'),
    hideKeyboard: note('hide the keyboard'),
    settleScreen: async () => {},
    launch: async (options: object) => void done.push(`launch ${JSON.stringify(options)}`),
    openLink: async (url: string) => void done.push(`open ${url}`),
    setLocation: (latitude: number, longitude: number) =>
      void done.push(`be at ${latitude}, ${longitude}`),
    isVisible: async (target: Target) =>
      screen.some((shown) =>
        'idPattern' in target
          ? `#${target.idPattern}` === shown
          : new RegExp(`^(?:${target.pattern})$`).test(shown),
      ),
    fixture: async (name: string, params: FixtureParams) => {
      if (name.startsWith('reached: ')) {
        const place = name.slice('reached: '.length);
        reached.add(place);
        counted.set(place, (counted.get(place) ?? 0) + 1);
        return;
      }
      assert.equal(name, 'dev-switch', 'the only fixture a flow asks for');
      outputs[name] = { ...(await devSwitchFixture(params)) };
    },
  };
  return { app, done };
};

const run = async (flow: (typeof FLOWS)[number], outputs: Outputs, phone: Phone = {}) => {
  const { app, done } = phoneWith(outputs, phone);
  await runFlowFile(app, join(folder, flow));
  return done;
};

/** What the real account fixture answers, over a backend that takes every login. */
const accountFor = (params: FixtureParams): Promise<AccountResult> =>
  accountFixture({
    backend: {
      graphql: async () => ({ userLogin: { authToken: 'a token&more' } }),
      startLoginCountOver: async () => {},
      createDeviceAccount: async () => 'device-token',
    } as unknown as Backend,
    newNationalNumber: () => '70001234',
    pause: async () => {},
    now: () => 0,
  })(params);

const account = async (params: FixtureParams, phone?: Phone, more: Partial<AccountResult> = {}) =>
  run('account.yaml', { account: { ...(await accountFor(params)), ...more } }, phone);

/** A flow's steps from the first that reads so. */
const from = (done: readonly string[], step: string): readonly string[] => {
  assert.ok(done.includes(step), `${step} is not in:\n${done.join('\n')}`);
  return done.slice(done.indexOf(step));
};

const RUNNING = 'see "Blink logo|Balances|Set two-factor authentication.*"';
const threeTaps = (target: string) => [
  `tap ${target}`,
  'wait 200 ms',
  `tap ${target}`,
  'wait 200 ms',
  `tap ${target}`,
];
/** Every wallet made on the device starts with these two switches. */
const SWITCHES = [
  RUNNING,
  'open blink://dev-switch?nonCustodialEnabled=on',
  RUNNING,
  'open blink://dev-switch?restrictedRegion=off',
];
const made = (mode: string) => [
  'tap "Create new account"',
  'tap "Non-custodial"',
  'tap "Continue"',
  'see "Enhanced\\s+Mode"',
  `tap "${mode}\\s+Mode"`,
  'tap "Continue"',
  'see "Accept"',
  'tap "Accept"',
  'see "This is a non-custodial account"',
];
const DEVELOPER_SCREEN = [
  'tap "Settings"',
  'see "Settings"',
  'scroll down to #Version Build Text',
  ...threeTaps('#Version Build Text'),
  'see "Dev scenario|Apply dev scenario|Update Environment"',
];

describe('account.yaml', () => {
  it('starts the app logged in to a custodial account, by a link', async () => {
    assert.deepEqual(await account({ kind: 'custodial', username: 'none' }), [
      'stop',
      'open blink://dev-login?token=a%20token%26more&scenario=',
      'see "Balances|Set two-factor authentication.*"',
    ]);
  });

  it('upgrades a trial account to Level 1 with its phone number, as a person does', async () => {
    const done = await account(
      { kind: 'custodial', level: '0', username: 'none', upgradeToLevel1: 'true' },
      { screen: ['#keyboard'] },
      { devScenario: 'some:scenario' },
    );
    assert.deepEqual(done, [
      'stop',
      'open blink://dev-login?token=device-token&scenario=some%3Ascenario',
      'see "Balances|Set two-factor authentication.*"',
      'tap "Settings"',
      'tap "Your account:.*"',
      'scroll down to "Backup/upgrade account"',
      'tap "Backup/upgrade account"',
      'tap "Upgrade to Level 1"',
      'tap "^SMS$"',
      'tap "Use SMS"',
      'see "Enter your phone number.*"',
      'tap "\\+[0-9]{1,4}"',
      'type salv',
      'tap "El Salvador \\(\\+503\\)"',
      'tap #telephoneNumber',
      'erase',
      'type 70001234',
      'hide the keyboard',
      'tap "Send via SMS"',
      'see "6 Digit Code"',
      'tap "6 Digit Code"',
      'type 000000',
      'see "Welcome to Level 1"',
    ]);
  });

  it('starts the app logged out, and opens its tabs only when asked', async () => {
    const start = ['stop', 'open blink://dev-login', 'see "Create new account"'];
    assert.deepEqual(await account({ kind: 'logged-out' }), start);
    assert.deepEqual(await account({ kind: 'logged-out', loggedOutTabs: 'true' }), [
      ...start,
      ...threeTaps('"Blink logo"'),
      'scroll down to "Open logged-out tabs"',
      'tap "Open logged-out tabs"',
      'see "Balances|Send"',
    ]);
  });

  it('makes a non-custodial wallet in the mode asked for', async () => {
    assert.deepEqual(await account({ kind: 'non-custodial' }), [...SWITCHES, ...made('Enhanced')]);
    assert.deepEqual(await account({ kind: 'non-custodial', mode: 'incognito' }), [
      ...SWITCHES,
      ...made('Incognito'),
    ]);
  });

  it('saves a custodial profile first when the wallet is to be a second one', async () => {
    assert.deepEqual(await account({ kind: 'non-custodial', extraCustodial: 'true' }), [
      ...SWITCHES,
      ...threeTaps('"Blink logo"'),
      'scroll down to "^Local$"',
      'tap "^Local$"',
      'scroll down to #Input access token',
      'tap #Input access token',
      'type a token&more',
      'enter',
      'scroll up to "Save changes"',
      'tap "Save changes"',
      'launch {"clearState":false,"stopApp":true}',
      'see "Balances"',
      'tap "Settings"',
      'scroll down to "Switch account"',
      'tap "Switch account"',
      'tap "Add account"',
      ...made('Enhanced'),
    ]);
  });

  it('restores a wallet, and picks its mode only when the app asks for one', async () => {
    const restored = [
      ...SWITCHES,
      RUNNING,
      'open blink://dev-switch?scenario=account%3Arestore%3Avalid',
      'tap "Log in / Restore"',
      'tap "Non-custodial"',
      'tap "Continue"',
      'tap "Manual backup"',
      'tap "Paste"',
      'tap "Next 6 words"',
      'tap "Restore wallet, Backup phrase"',
      'see "Accept"',
      'tap "Accept"',
      'see "Select non-custodial mode|Welcome to non-custodial Blink|Balances"',
    ];
    const asks = { screen: ['Select non-custodial mode'] };
    const params = { kind: 'non-custodial', restored: 'true' };
    assert.deepEqual(await account(params), [...restored, 'see "Balances"']);
    for (const [mode, name] of [
      ['enhanced', 'Enhanced'],
      ['incognito', 'Incognito'],
    ] as const)
      assert.deepEqual(await account({ ...params, mode }, asks), [
        ...restored,
        `tap "${name}\\s+Mode"`,
        'tap "Continue"',
        'see "Balances"',
      ]);
  });

  it('seeds the contacts of a wallet, and goes back once more when the screen is still up', async () => {
    const seeded = (backs: number) => [
      ...DEVELOPER_SCREEN,
      'scroll down to "Seed contacts"',
      'tap "Seed contacts input"',
      'type maria',
      'tap "Seed contacts"',
      'see "Contacts seeded"',
      ...Array<string>(backs).fill('back'),
    ];
    const contacts = { contacts: 'maria' };
    const gone = await account({ kind: 'non-custodial' }, {}, contacts);
    assert.deepEqual(from(gone, 'tap "Settings"'), seeded(2));
    const still = await account({ kind: 'non-custodial' }, { screen: ['Seed contacts'] }, contacts);
    assert.deepEqual(from(still, 'tap "Settings"'), seeded(3));
  });

  it("sets a wallet's username, and goes back once more when the screen is still up", async () => {
    const set = (backs: number) => [
      ...DEVELOPER_SCREEN,
      'scroll down to "Set non-custodial username"',
      'tap #Input non-custodial username',
      'type satoshi',
      'tap "Set non-custodial username"',
      ...Array<string>(backs).fill('back'),
    ];
    const params = { kind: 'non-custodial', username: 'satoshi' };
    assert.deepEqual(from(await account(params), 'tap "Settings"'), set(2));
    const still = await account(params, { screen: ['Set non-custodial username'] });
    assert.deepEqual(from(still, 'tap "Settings"'), set(3));
  });

  it('gives a wallet its balance by a developer scenario, and comes back to Home', async () => {
    const applied = [
      ...DEVELOPER_SCREEN,
      'scroll down to "Apply dev scenario"',
      'tap #Input dev scenario',
      'erase',
      'type sc:fund:1000',
      'enter',
      'back',
    ];
    const home = 'see "Balances|Home|Secure your funds"';
    const params = { kind: 'non-custodial', bitcoinSats: '1000' };
    assert.deepEqual(from(await account(params), 'tap "Settings"'), [
      ...applied,
      home,
      'see "Send"',
    ]);
    // The developer screen still up, then Settings, then the backup prompt over Home.
    const screen = ['Apply dev scenario', 'Settings', 'Secure your funds'];
    assert.deepEqual(from(await account(params, { screen }), 'tap "Settings"'), [
      ...applied,
      'back',
      'back',
      home,
      'back',
      'see "Send"',
    ]);
    // Settings is also the name of a tab on Home: with both there, it is Home.
    const onHome = await account(params, { screen: ['Settings', 'Home'] });
    assert.deepEqual(from(onHome, 'tap "Settings"'), [...applied, home, 'see "Send"']);
  });
});

describe('dev-switch.yaml', () => {
  const flip = async (params: FixtureParams, phone?: Phone) =>
    run('dev-switch.yaml', { 'dev-switch': { ...(await devSwitchFixture(params)) } }, phone);
  const prompt = { screen: ['Secure your funds'] };

  it('opens the link of the switch once the app is up', async () => {
    assert.deepEqual(await flip({ name: 'graphql-outage', on: 'true' }), [
      RUNNING,
      'open blink://dev-switch?graphql=refused',
    ]);
  });

  it("puts the phone near the map's places when the switch says so", async () => {
    assert.equal(
      (await flip({ name: 'btcmap-fixture', on: 'nearby' })).at(-1),
      'be at 13.496743, -89.439462',
    );
  });

  it('closes the backup prompt a balance brings up, but for the story that is about it', async () => {
    assert.equal((await flip({ name: 'dev-scenario', on: 'sc:fund:1000' }, prompt)).at(-1), 'back');
    assert.equal(
      (await flip({ name: 'dev-scenario', on: 'sc:fund:50000' }, prompt)).at(-1),
      'open blink://dev-switch?scenario=sc%3Afund%3A50000',
    );
  });
});

describe('hide-keyboard.yaml', () => {
  it('presses nothing on Android when no keyboard is open: Back would leave the screen', async () => {
    assert.deepEqual(await run('hide-keyboard.yaml', {}), []);
    assert.deepEqual(await run('hide-keyboard.yaml', {}, { screen: ['#keyboard'] }), [
      'hide the keyboard',
    ]);
  });

  it('hides the keyboard on an iPhone, which has no Back to press by mistake', async () => {
    assert.deepEqual(await run('hide-keyboard.yaml', {}, { platform: 'ios' }), [
      'hide the keyboard',
    ]);
  });

  it("looks for Android's keyboard by the window it is in", () => {
    const text = readFileSync(join(import.meta.dirname, 'hide-keyboard.yaml'), 'utf8');
    assert.ok(text.includes(`id: '${KEYBOARD}'`));
  });
});

describe("the fixture flows' coverage", () => {
  it('every command runs in some case above', () => {
    assert.deepEqual(
      [...commandsMarked].filter((place) => !reached.has(place)),
      [],
    );
  });

  it('every condition is met in some case and not met in another', () => {
    const times = (place: string) => counted.get(place) ?? 0;
    const oneWay = [...conditions].flatMap(([condition, { before, inside }]) => {
      if (times(inside) === 0) return [`never met: ${condition}`];
      return times(inside) === times(before) ? [`always met: ${condition}`] : [];
    });
    assert.deepEqual(oneWay, []);
    assert.ok(conditions.size > 0);
  });
});
