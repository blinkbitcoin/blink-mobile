import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultSelectorStrategy } from '../../../src/adapters/default-selector-strategy.mts';
import { maestroYamlEmitter } from '../../../src/adapters/maestro-yaml-emitter.mts';
import type { Action, ExecutionPlan } from '../../../src/domain/ir.mts';
import { toText } from '../../../src/domain/text.mts';
import {
  a11y,
  back,
  background,
  expectDisabled,
  expectEnabled,
  expectNotVisible,
  expectSwitch,
  expectVisible,
  hideKeyboard,
  launch,
  openLink,
  runFixture,
  scroll,
  setDevSwitch,
  setNetwork,
  setSwitch,
  swipe,
  tap,
  text,
  textMatches,
  textStartsWith,
  type,
  wait,
} from '../../../src/dsl/index.mts';
import { caseCheck, tapping } from '../../support/maestro-casing.mts';

/** Maestro's variable, spelled out once. */
const APP_ID = ['$', '{APP_ID}'].join('');

const emitter = maestroYamlEmitter({
  selectors: defaultSelectorStrategy(),
  fixtureFlows: {},
  fixtureScript: 'fixtures/run.js',
  namespaces: null,
  storyScript: null,
});

const plan = (overrides: Partial<ExecutionPlan> = {}): ExecutionPlan => ({
  storyId: 'send-001',
  area: 'send',
  namespace: null,
  fixture: null,
  scenario: 'Pay: an "invoice"',
  slug: 'pay-an-invoice',
  scenarioHash: 'sha256:x',
  actions: [launch()],
  requirements: [],
  ...overrides,
});

/** The commands part of the flow one action emits. */
const commands = (action: Action): string => {
  const [, flow] = emitter.emit([plan({ actions: [action] })]);
  return toText(flow?.bytes ?? new Uint8Array()).split('\n---\n')[1] ?? '';
};

const SNAPSHOTS: readonly [Action, string][] = [
  [launch(), '- launchApp:\n    clearState: true\n'],
  [launch({ clearState: false }), '- launchApp:\n    clearState: false\n'],
  // Text in the story's case first; any case only as a fallback, which the run warns about.
  [tap(text('Send')), tapping('Send')],
  [tap(a11y('Settings')), tapping('Settings')],
  [tap(text('$5.00 (1.5%)?')), tapping('\\$5\\.00 \\(1\\.5%\\)\\?', '$5.00 (1.5%)?')],
  [tap(textStartsWith('Pay $5 ')), '- tapOn:\n    text: Pay \\$5 .*\n'],
  [
    expectVisible(textMatches('Pay .+ sats')),
    '- extendedWaitUntil:\n    visible:\n      text: Pay .+ sats\n    timeout: 15000\n',
  ],
  [type('maria'), '- inputText: maria\n'],
  [type('maria', text('To')), `${tapping('To')}- inputText: maria\n`],
  // Waits for it to show, up to 15s, as a screen that loads may take longer than a moment.
  [
    expectVisible(text('Sent')),
    `- extendedWaitUntil:\n    visible:\n      text: Sent\n    timeout: 15000\n${caseCheck('Sent')}`,
  ],
  // A check that something is absent, and a scroll, wait for the screen to settle first.
  [
    expectNotVisible(text('Sent')),
    '- waitForAnimationToEnd:\n    timeout: 5000\n- assertNotVisible:\n    text: Sent\n',
  ],
  [expectEnabled(text('Next')), '- assertVisible:\n    text: Next\n    enabled: true\n'],
  [expectDisabled(text('Next')), '- assertVisible:\n    text: Next\n    enabled: false\n'],
  [scroll(), '- scroll\n'],
  [
    scroll(text('Help')),
    [
      '- waitForAnimationToEnd:',
      '    timeout: 5000',
      '- scrollUntilVisible:\n    element:\n      text: (?-i)Help\n    centerElement: true\n    optional: true',
      `- runFlow:\n    label: 'story-contract: case differs: "Help"'`,
      '    when:\n      notVisible:\n        text: (?-i)Help',
      '    commands:\n      - scrollUntilVisible:\n          element:\n            text: Help\n          centerElement: true',
      '',
    ].join('\n'),
  ],
  // A pattern is matched as it is: no case to prefer.
  [
    scroll(textMatches('Pay .+')),
    '- waitForAnimationToEnd:\n    timeout: 5000\n- scrollUntilVisible:\n    element:\n      text: Pay .+\n    centerElement: true\n',
  ],
  [
    swipe('right', a11y('Slide to send')),
    '- swipe:\n    from:\n      text: Slide to send\n    direction: RIGHT\n',
  ],
  [swipe('down'), '- swipe:\n    direction: DOWN\n'],
  // A switch already in the state asked for is left alone; then its state is checked.
  [
    setSwitch(a11y('Biometric'), false),
    [
      '- waitForAnimationToEnd:',
      '    timeout: 5000',
      '- runFlow:',
      '    when:',
      '      visible:',
      '        text: Biometric',
      '        checked: true',
      '        rightOf:',
      '          text: Biometric',
      '    commands:',
      '      - tapOn:',
      '          text: Biometric',
      '          checked: true',
      '          rightOf:',
      '            text: Biometric',
      '- extendedWaitUntil:',
      '    visible:',
      '      text: Biometric',
      '      checked: false',
      '      rightOf:',
      '        text: Biometric',
      '    timeout: 15000',
      '',
    ].join('\n'),
  ],
  // What the app asks for after the tap (a PIN to set) runs before the state is checked.
  [
    setSwitch(a11y('PIN code'), true, [expectVisible(textMatches('Set your .+'))]),
    [
      '- waitForAnimationToEnd:',
      '    timeout: 5000',
      '- runFlow:',
      '    when:',
      '      visible:',
      '        text: PIN code',
      '        checked: false',
      '        rightOf:',
      '          text: PIN code',
      '    commands:',
      '      - tapOn:',
      '          text: PIN code',
      '          checked: false',
      '          rightOf:',
      '            text: PIN code',
      '      - extendedWaitUntil:',
      '          visible:',
      '            text: Set your .+',
      '          timeout: 15000',
      '- extendedWaitUntil:',
      '    visible:',
      '      text: PIN code',
      '      checked: true',
      '      rightOf:',
      '        text: PIN code',
      '    timeout: 15000',
      '',
    ].join('\n'),
  ],
  [
    expectSwitch(a11y('Biometric'), true),
    '- extendedWaitUntil:\n    visible:\n      text: Biometric\n      checked: true\n      rightOf:\n        text: Biometric\n    timeout: 15000\n',
  ],
  [setNetwork(false), '- setAirplaneMode: enabled\n'],
  [setNetwork(true), '- setAirplaneMode: disabled\n'],
  [back(), '- back\n'],
  [openLink('blink://send'), '- openLink: blink://send\n'],
  [background(), '- pressKey: Home\n'],
  [hideKeyboard(), '- hideKeyboard\n'],
  [wait(500), '- waitForAnimationToEnd:\n    timeout: 500\n'],
  [type('', null), '- eraseText: 50\n'],
  [
    wait(3000),
    '- extendedWaitUntil:\n    visible: __story_contract_sleep__\n    timeout: 3000\n    optional: true\n',
  ],
  [
    runFixture('account', { kind: 'custodial' }),
    '- runScript:\n    file: ../fixtures/run.js\n    env:\n      FIXTURE: account\n      FIXTURE_PARAMS: \'{"kind":"custodial"}\'\n',
  ],
  [
    setDevSwitch('non-custodial', false),
    '- runScript:\n    file: ../fixtures/run.js\n    env:\n      FIXTURE: dev-switch\n      FIXTURE_PARAMS: \'{"name":"non-custodial","on":"false"}\'\n',
  ],
];

/** The story marker for a part of the send flow, as the emitter writes it. */
const marker = (phase: string) => [
  '- runScript:',
  '    file: ../../scripts/story-start.js',
  '    env:',
  '      STORY: custodial/send/send-001--pay-an-invoice',
  `      PHASE: ${phase}`,
];

describe('MaestroYamlEmitter', () => {
  it('puts a flow that goes offline back online however it ends', () => {
    const [, offline] = emitter.emit([plan({ actions: [launch(), setNetwork(false)] })]);
    assert.match(
      toText(offline?.bytes ?? new Uint8Array()),
      /\nonFlowComplete:\n {2}- setAirplaneMode: disabled\n---\n/,
    );
    const [, online] = emitter.emit([plan()]);
    assert.doesNotMatch(toText(online?.bytes ?? new Uint8Array()), /onFlowComplete/);
  });

  it('emits each action as its Maestro commands', () => {
    for (const [action, expected] of SNAPSHOTS)
      assert.equal(commands(action), expected, JSON.stringify(action));
  });

  it('writes a header naming the story, app id from the environment, and tags', () => {
    const [config, flow] = emitter.emit([plan()]);
    assert.equal(config?.path, 'config.yaml');
    assert.equal(
      toText(config?.bytes ?? new Uint8Array()),
      '# Generated by story-contract: every flow compiled from the user stories. Do not edit.\nflows:\n  - "*/*.yaml"\n',
    );
    assert.equal(flow?.path, 'send/send-001--pay-an-invoice.yaml');
    assert.equal(
      toText(flow?.bytes ?? new Uint8Array()),
      [
        '# Generated by story-contract from send-001, scenario "Pay: an "invoice"".',
        '# Do not edit: change the step library, an override or the story, then compile again.',
        `appId: ${APP_ID}`,
        'name: \'send-001: Pay: an "invoice"\'',
        'tags:',
        '  - story',
        '  - send',
        '  - send-001',
        '---',
        '- launchApp:',
        '    clearState: true',
        '',
      ].join('\n'),
    );
  });

  it('tags a flow that needs a physical device', () => {
    const requirements = [
      { kind: 'backend:card' as const, reason: 'r' },
      { kind: 'physical-device:camera' as const, reason: 'r' },
    ];
    const [, flow] = emitter.emit([plan({ requirements })]);
    assert.match(
      toText(flow?.bytes ?? new Uint8Array()),
      /tags:\n {2}- story\n {2}- send\n {2}- send-001\n {2}- device\n---/,
    );
  });

  it('selects by id when a strategy gives one', () => {
    const byId = maestroYamlEmitter({
      selectors: { target: (selector) => ({ by: 'id', value: selector.value }) },
      fixtureFlows: {},
      fixtureScript: 'f.js',
      namespaces: null,
      storyScript: null,
    });
    const [, flow] = byId.emit([plan({ actions: [tap(text('send-button'))] })]);
    assert.match(toText(flow?.bytes ?? new Uint8Array()), /- tapOn:\n {4}id: send-button\n$/);
  });

  it('puts a namespaced flow under its namespace, tags it, and finds the script from there', () => {
    const namespaced = maestroYamlEmitter({
      selectors: defaultSelectorStrategy(),
      fixtureFlows: {},
      fixtureScript: 'fixtures/run.js',
      namespaces: { tag: 'account' },
      storyScript: null,
    });
    const [config, flow] = namespaced.emit([
      plan({ namespace: 'custodial', actions: [runFixture('account')] }),
    ]);
    assert.match(toText(config?.bytes ?? new Uint8Array()), /flows:\n {2}- "\*\/\*\/\*\.yaml"\n$/);
    assert.equal(flow?.path, 'custodial/send/send-001--pay-an-invoice.yaml');
    const written = toText(flow?.bytes ?? new Uint8Array());
    assert.match(
      written,
      /tags:\n {2}- story\n {2}- send\n {2}- send-001\n {2}- account:custodial\n---/,
    );
    assert.match(written, /file: \.\.\/\.\.\/fixtures\/run\.js/);
  });

  it('marks where a flow’s setup and its steps begin, when coverage is collected', () => {
    const marked = maestroYamlEmitter({
      selectors: defaultSelectorStrategy(),
      fixtureFlows: {},
      fixtureScript: 'fixtures/run.js',
      namespaces: { tag: 'account' },
      storyScript: 'scripts/story-start.js',
    });
    const flowCommands = (actions: ExecutionPlan['actions']) =>
      toText(
        marked.emit([plan({ namespace: 'custodial', actions })])[1]?.bytes ?? new Uint8Array(),
      ).split('\n---\n')[1];
    const fixture = [
      '- runScript:',
      '    file: ../../fixtures/run.js',
      '    env:',
      '      FIXTURE: account',
      '      FIXTURE_PARAMS: "{}"',
    ];
    const LAUNCH = ['- launchApp:', '    clearState: true'];
    const TAP = tapping('Send').trimEnd().split('\n');
    assert.equal(
      flowCommands([launch(), runFixture('account'), tap(text('Send')), runFixture('account')]),
      [
        ...LAUNCH,
        ...marker('setup'),
        ...fixture,
        ...marker('steps'),
        ...TAP,
        ...fixture,
        ...marker('end'),
        '',
      ].join('\n'),
    );
    assert.equal(
      flowCommands([launch(), tap(text('Send'))]),
      [...LAUNCH, ...marker('setup'), ...marker('steps'), ...TAP, ...marker('end'), ''].join('\n'),
    );
    assert.equal(
      flowCommands([launch(), runFixture('account')]),
      [...LAUNCH, ...marker('setup'), ...fixture, ...marker('steps'), ...marker('end'), ''].join(
        '\n',
      ),
    );
    assert.equal(flowCommands([tap(text('Send'))]), [...TAP, ''].join('\n'));
  });

  it('follows a fixture’s script with its flow, found from the flow’s folder', () => {
    const withFlows = maestroYamlEmitter({
      selectors: defaultSelectorStrategy(),
      fixtureFlows: { account: 'fixtures/account.yaml' },
      fixtureScript: 'fixtures/run.js',
      namespaces: { tag: 'account' },
      storyScript: null,
    });
    const [, flow] = withFlows.emit([
      plan({
        namespace: 'custodial',
        actions: [runFixture('account', { kind: 'custodial' }), runFixture('card')],
      }),
    ]);
    assert.equal(
      toText(flow?.bytes ?? new Uint8Array()).split('\n---\n')[1],
      [
        '- runScript:',
        '    file: ../../fixtures/run.js',
        '    env:',
        '      FIXTURE: account',
        `      FIXTURE_PARAMS: '{"kind":"custodial"}'`,
        '- runFlow:',
        '    file: ../../fixtures/account.yaml',
        '- runScript:',
        '    file: ../../fixtures/run.js',
        '    env:',
        '      FIXTURE: card',
        '      FIXTURE_PARAMS: "{}"',
        '',
      ].join('\n'),
    );
  });

  it('writes every command out in full, never as an alias Maestro cannot read', () => {
    const [, flow] = emitter.emit([
      plan({
        actions: [scroll(text('Help')), expectNotVisible(text('Sent')), scroll(text('More'))],
      }),
    ]);
    const written = toText(flow?.bytes ?? new Uint8Array());
    assert.equal(written.match(/waitForAnimationToEnd/g)?.length, 3);
    assert.doesNotMatch(written, /[&*]a\d/);
  });

  it('owns its config and the flows in area folders, nothing else', () => {
    const owned = ['config.yaml', 'send/send-001--pay.yaml', 'custodial/send/send-001--pay.yaml'];
    const foreign = ['README.md', 'send/notes.md', 'fixtures/run.js', 'a/b/c/d.yaml', 'x.yaml'];
    assert.deepEqual(owned.filter(emitter.owns), owned);
    assert.deepEqual(foreign.filter(emitter.owns), []);
  });
});
