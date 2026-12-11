import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPTY_APP_MAP, parseAppMap } from '../../../src/domain/app-map.mts';
import { navigation, renderAppMap, screenKey } from '../../../src/domain/navigation.mts';
import { APP_MAP, CONDITIONAL_MAP } from '../../support/app-map.mts';

const map = parseAppMap(APP_MAP);
const HOME = { kind: 'tap', target: { kind: 'a11yLabel', value: 'Home' } };
const SETTINGS = { kind: 'tap', target: { kind: 'a11yLabel', value: 'Settings' } };

const tapText = (value: string) => ({ kind: 'tap', target: { kind: 'text', value } });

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
    assert.deepEqual(navigation(map, 'settings', null), settings);
    assert.deepEqual(navigation(map, 'the Settings screen', null), settings);
    const security = navigation(map, 'Security screen', null);
    assert.equal(security.kind, 'route');
    assert.deepEqual(security.kind === 'route' ? security.actions.slice(0, 2) : [], [
      HOME,
      SETTINGS,
    ]);
    assert.equal(security.kind === 'route' ? security.actions.length : 0, 4);
  });

  it('prefers the one screen a name matches that has a path, and its route over a title', () => {
    const home = navigation(map, 'Home', null);
    assert.equal(home.kind === 'route' ? home.screen.route : '', 'Home');
    const transfer = navigation(map, 'Transfer', null);
    assert.equal(transfer.kind === 'route' ? transfer.screen.route : '', 'transfer');
  });

  it('carries what the screens on the path need', () => {
    const limits = navigation(map, 'Card limits', null);
    assert.deepEqual(limits.kind === 'route' ? limits.requires : null, ['backend:card']);
  });

  it('declines a screen it does not have, has no path to, or has more than one of', () => {
    assert.deepEqual(navigation(map, 'Card fees', null), {
      kind: 'none',
      reason: 'screen not in the app map: "Card fees"',
    });
    assert.deepEqual(navigation(map, 'Statements', null), {
      kind: 'none',
      reason: 'no path to the screen in the app map: "Statements"',
    });
    assert.deepEqual(navigation(map, 'Statement line', null), {
      kind: 'none',
      reason: 'no path to the screen in the app map: "Statement line"',
    });
    assert.deepEqual(navigation(map, 'Swap', null), {
      kind: 'none',
      reason: 'screen name is ambiguous in the app map (convert, exchange): "Swap"',
    });
    assert.equal(navigation(EMPTY_APP_MAP, 'Home', null).kind, 'none');
  });

  it("takes the first path that holds for the scenario's namespace, or says there is none", () => {
    const conditional = parseAppMap(CONDITIONAL_MAP);
    const via = (namespace: string | null, name = 'Terms') => {
      const found = navigation(conditional, name, namespace);
      return found.kind === 'route' ? found.actions : found.reason;
    };
    assert.deepEqual(via('logged-out'), [tapText('Log in')]);
    assert.deepEqual(via('custodial'), [
      { kind: 'tap', target: { kind: 'a11yLabel', value: 'Profile' } },
      tapText('Add account'),
    ]);
    assert.deepEqual(via('logged-out', 'wallet'), [tapText('Log in'), tapText('Accept')]);
    assert.equal(via('any'), 'no path to the screen for the any namespace in the app map: "Terms"');
    assert.equal(
      via('any', 'wallet'),
      'no path to the screen for the any namespace in the app map: "wallet"',
    );
    assert.equal(via(null), 'no path to the screen without a namespace in the app map: "Terms"');
    assert.deepEqual(via(null, 'profile'), [
      { kind: 'tap', target: { kind: 'a11yLabel', value: 'Profile' } },
    ]);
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
    assert.match(
      renderAppMap(parseAppMap(CONDITIONAL_MAP)),
      /\n- terms \[Root\] "Terms": Home › tap "Log in" \(logged-out only\) \| profile › tap "Add account" \(custodial, non-custodial only\)\n/,
    );
  });
});
