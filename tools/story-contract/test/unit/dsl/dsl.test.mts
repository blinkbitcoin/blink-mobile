import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  a11y,
  back,
  backend,
  background,
  credentials,
  designId,
  device,
  expectDisabled,
  expectEnabled,
  expectNotVisible,
  expectSwitch,
  expectVisible,
  fixture,
  Given,
  hideKeyboard,
  launch,
  openLink,
  platform,
  runFixture,
  scroll,
  setDevSwitch,
  setNetwork,
  setSwitch,
  step,
  swipe,
  Then,
  tap,
  text,
  type,
  When,
  wait,
} from '../../../src/dsl/index.mts';

const build = () => [];

describe('step DSL', () => {
  it('builds definitions with defaults, a keyword when scoped', () => {
    assert.deepEqual(step('I wait', build), {
      expression: 'I wait',
      keyword: null,
      build,
      requires: [],
      fixtures: [],
      priority: 0,
      source: '',
    });
    assert.equal(Given('x', build).keyword, 'Given');
    assert.equal(When('x', build).keyword, 'When');
    assert.equal(Then('x', build).keyword, 'Then');
    const options = { requires: [device('camera')], fixtures: [fixture('account')], priority: 2 };
    assert.deepEqual(
      { ...step('x', build, options), build: null },
      { expression: 'x', keyword: null, build: null, ...options, source: '' },
    );
  });

  it('builds selectors and actions', () => {
    assert.deepEqual(
      [text('a'), a11y('b'), designId('c')],
      [
        { kind: 'text', value: 'a' },
        { kind: 'a11yLabel', value: 'b' },
        { kind: 'designId', value: 'c' },
      ],
    );
    const target = text('t');
    assert.deepEqual(
      [
        launch(),
        launch({ clearState: false }),
        tap(target),
        type('x'),
        type('x', target),
        expectVisible(target),
        expectNotVisible(target),
        expectEnabled(target),
        expectDisabled(target),
        scroll(),
        scroll(target),
        back(),
        openLink('blink://x'),
        background(),
        hideKeyboard(),
        wait(5),
        runFixture('account'),
        runFixture('account', { level: '1' }),
        setDevSwitch('flag', true),
        swipe('right', target),
        swipe('down'),
        setSwitch(target, false),
        setSwitch(target, true, [tap(target)]),
        expectSwitch(target, true),
        setNetwork(false),
      ],
      [
        { kind: 'launch', clearState: true },
        { kind: 'launch', clearState: false },
        { kind: 'tap', target },
        { kind: 'type', text: 'x', target: null },
        { kind: 'type', text: 'x', target },
        { kind: 'expectVisible', target },
        { kind: 'expectNotVisible', target },
        { kind: 'expectEnabled', target, enabled: true },
        { kind: 'expectEnabled', target, enabled: false },
        { kind: 'scroll', until: null },
        { kind: 'scroll', until: target },
        { kind: 'back' },
        { kind: 'openLink', url: 'blink://x' },
        { kind: 'background' },
        { kind: 'hideKeyboard' },
        { kind: 'wait', ms: 5 },
        { kind: 'runFixture', name: 'account', params: {} },
        { kind: 'runFixture', name: 'account', params: { level: '1' } },
        { kind: 'setDevSwitch', name: 'flag', on: true },
        { kind: 'swipe', from: target, direction: 'right' },
        { kind: 'swipe', from: null, direction: 'down' },
        { kind: 'setSwitch', target, on: false },
        { kind: 'setSwitch', target, on: true, after: [{ kind: 'tap', target }] },
        { kind: 'expectSwitch', target, on: true },
        { kind: 'setNetwork', online: false },
      ],
    );
    assert.deepEqual(fixture('fund', { sats: '10' }), { name: 'fund', params: { sats: '10' } });
  });

  it('builds requirement kinds, checked', () => {
    assert.deepEqual(
      [device('nfc'), backend('card'), credentials('breez'), platform('ios')],
      ['physical-device:nfc', 'backend:card', 'credentials:breez', 'platform:ios'],
    );
    assert.throws(
      () => device('No Camera'),
      (error: unknown) => error instanceof StoryContractError && error.code === 'config',
    );
  });
});
