import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPTY_APP_MAP, parseAppMap } from '../../../src/domain/app-map.mts';
import { navigation, renderAppMap, screenKey } from '../../../src/domain/navigation.mts';
import { APP_MAP } from '../../support/app-map.mts';

const map = parseAppMap(APP_MAP);
const HOME = { kind: 'tap', target: { kind: 'a11yLabel', value: 'Home' } };
const SETTINGS = { kind: 'tap', target: { kind: 'a11yLabel', value: 'Settings' } };

describe('screenKey', () => {
  it('compares names without case, a leading "the" or a trailing "screen"', () => {
    assert.equal(screenKey('  The   Card  Screen '), 'card');
    assert.equal(screenKey('the "Map" tab'), '"map"');
    assert.equal(screenKey('What’s included'), "what's included");
    assert.equal(screenKey('Settings page'), 'settings');
  });
});

describe('navigation', () => {
  it('reaches a screen by its route or a title, from the start, checking its first landmark', () => {
    const settings = {
      kind: 'route',
      screen: map.screens[2],
      actions: [
        HOME,
        SETTINGS,
        { kind: 'expectVisible', target: { kind: 'text', value: 'Settings' } },
      ],
      requires: [],
    };
    assert.deepEqual(navigation(map, 'settings'), settings);
    assert.deepEqual(navigation(map, 'the Settings screen'), settings);
    const security = navigation(map, 'Security screen');
    assert.equal(security.kind, 'route');
    assert.deepEqual(security.kind === 'route' ? security.actions.slice(0, 2) : [], [
      HOME,
      SETTINGS,
    ]);
    assert.equal(security.kind === 'route' ? security.actions.length : 0, 4);
  });

  it('prefers the one screen a name matches that has a path, and its route over a title', () => {
    const home = navigation(map, 'Home');
    assert.equal(home.kind === 'route' ? home.screen.route : '', 'Home');
    const transfer = navigation(map, 'Transfer');
    assert.equal(transfer.kind === 'route' ? transfer.screen.route : '', 'transfer');
  });

  it('carries what the screens on the path need', () => {
    const limits = navigation(map, 'Card limits');
    assert.deepEqual(limits.kind === 'route' ? limits.requires : null, ['backend:card']);
  });

  it('declines a screen it does not have, has no path to, or has more than one of', () => {
    assert.deepEqual(navigation(map, 'Card fees'), {
      kind: 'none',
      reason: 'screen not in the app map: "Card fees"',
    });
    assert.deepEqual(navigation(map, 'Statements'), {
      kind: 'none',
      reason: 'no path to the screen in the app map: "Statements"',
    });
    assert.deepEqual(navigation(map, 'Statement line'), {
      kind: 'none',
      reason: 'no path to the screen in the app map: "Statement line"',
    });
    assert.deepEqual(navigation(map, 'Swap'), {
      kind: 'none',
      reason: 'screen name is ambiguous in the app map (convert, exchange): "Swap"',
    });
    assert.equal(navigation(EMPTY_APP_MAP, 'Home').kind, 'none');
  });
});

describe('renderAppMap', () => {
  it('lists the navigators, then each screen with its path, landmarks and needs', () => {
    const text = renderAppMap(map);
    assert.match(text, /^- navigator Root \(stack\)\n- navigator Tabs \(tabs\) in Primary\n/);
    assert.match(text, /\n- Primary \[Root\] "Home": no path \(navigateTo declines it\)\n/);
    assert.match(text, /\n- Home \[Tabs\] "Home": start › tap a11yLabel "Home"; shows "Send"\n/);
    assert.match(
      text,
      /\n- security \[Root\] "Security and Privacy" \/ "security screen": settings › scroll to "Security and Privacy" › tap "Security and Privacy"\n/,
    );
    assert.match(
      text,
      /\n- cardDashboard \[Root\] "Card": Home › tap "Card"; shows a11yLabel "Card"; needs backend:card\n/,
    );
    const bare = renderAppMap(
      parseAppMap({
        navigators: [{ name: 'Root', kind: 'stack', host: null }],
        screens: [
          {
            route: 'x',
            navigator: 'Root',
            titles: [],
            reach: { from: null, actions: [{ kind: 'scroll', until: null }, { kind: 'back' }] },
            landmarks: [],
            requires: [],
          },
        ],
      }),
    );
    assert.equal(bare, '- navigator Root (stack)\n- x [Root]: start › scroll › {"kind":"back"}');
    assert.equal(renderAppMap(EMPTY_APP_MAP), '');
  });
});
