import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseOverrides } from './overrides.mts';

const STRINGS: Readonly<Record<string, string>> = { 'Home.send': 'Send', 'Home.title': 'Home' };

const context = {
  routes: new Set(['Home', 'send', 'card']),
  string: (key: string) => {
    const value = STRINGS[key];
    if (value === undefined) throw new Error(`no string at ${key}`);
    return value;
  },
};

const fails = (raw: unknown, fragment: string) =>
  assert.throws(
    () => parseOverrides(raw, context),
    (error: unknown) =>
      error instanceof Error &&
      error.message.startsWith('app-map.overrides.json: ') &&
      error.message.includes(fragment),
    fragment,
  );

describe('parseOverrides', () => {
  it('reads paths, names, landmarks and requirements, with the app strings filled in', () => {
    const overrides = parseOverrides(
      {
        $comment: 'why',
        requires: [{ routes: '^card', requires: ['backend:card'] }],
        screens: {
          send: {
            $comment: 'how',
            titles: ['Send'],
            reach: {
              from: 'Home',
              via: [{ scroll: { text: 'Home.send' } }, { tap: { a11y: 'Home.send' } }],
            },
            landmarks: [{ text: 'Home.title' }],
            requires: ['physical-device:camera'],
            namespaces: ['custodial'],
            startsIn: ['logged-out'],
          },
          card: { reach: { from: null, via: [] } },
          Home: { reach: null },
        },
      },
      context,
    );
    const [rule] = overrides.rules;
    assert.equal(rule?.routes.test('cardLimits'), true);
    assert.deepEqual(rule?.requires, ['backend:card']);
    assert.deepEqual(overrides.screens.get('send'), {
      titles: ['Send'],
      reach: {
        from: 'Home',
        actions: [
          { kind: 'scroll', until: { kind: 'text', value: 'Send' } },
          { kind: 'tap', target: { kind: 'a11yLabel', value: 'Send' } },
        ],
      },
      landmarks: [{ kind: 'text', value: 'Home' }],
      requires: ['physical-device:camera'],
      namespaces: ['custodial'],
      startsIn: ['logged-out'],
    });
    assert.deepEqual(overrides.screens.get('card'), {
      titles: [],
      reach: { from: null, actions: [] },
      requires: [],
    });
    assert.deepEqual(overrides.screens.get('Home'), { titles: [], reach: null, requires: [] });
    assert.deepEqual(parseOverrides({}, context), { rules: [], screens: new Map() });
  });

  it('fails on anything it does not know, naming where', () => {
    fails([], 'the file: must be an object');
    fails({ extra: 1 }, 'the file: has an unknown field "extra"');
    fails({ screens: [] }, 'screens: must be an object');
    fails(
      { screens: { nowhere: {} } },
      `screens.nowhere: "nowhere" is not a route the app's navigators declare`,
    );
    fails({ screens: { Home: 1 } }, 'screens.Home: must be an object');
    fails({ screens: { Home: { name: 'x' } } }, 'screens.Home: has an unknown field "name"');
    fails(
      { screens: { Home: { titles: 'Home' } } },
      'screens.Home.titles: must be a list of texts',
    );
    fails({ screens: { Home: { titles: [] } } }, 'screens.Home.titles: must be a list of texts');
    fails({ screens: { Home: { titles: [''] } } }, 'screens.Home.titles: must be a list of texts');
    fails(
      { screens: { Home: { reach: { from: null, via: [], how: 1 } } } },
      'has an unknown field "how"',
    );
    fails(
      { screens: { Home: { reach: { from: null } } } },
      'screens.Home.reach.via: must be a list',
    );
    fails(
      { screens: { Home: { reach: { from: 'gone', via: [] } } } },
      'screens.Home.reach.from: "gone" is not a route',
    );
    fails({ screens: { Home: { reach: { from: null, via: [3] } } } }, 'via[0]: must be an object');
    fails(
      { screens: { Home: { reach: { from: null, via: [{ tap: {}, scroll: {} }] } } } },
      'via[0]: must have one field',
    );
    fails(
      { screens: { Home: { reach: { from: null, via: [{ swipe: {} }] } } } },
      '"swipe" is not tap or scroll',
    );
    fails(
      { screens: { Home: { reach: { from: null, via: [{ tap: { id: 'x' } }] } } } },
      'via[0].tap: "id" is not text, a11y, prefix or rowPrefix',
    );
    const rowPrefix = parseOverrides(
      { screens: { Home: { reach: { from: null, via: [{ tap: { rowPrefix: 'Home.title' } }] } } } },
      context,
    );
    assert.deepEqual(rowPrefix.screens.get('Home')?.reach?.actions, [
      { kind: 'tap', target: { kind: 'textStartsWith', value: 'Home: ' } },
    ]);
    fails(
      { screens: { Home: { reach: { from: null, via: [{ tap: { text: 1 } }] } } } },
      'via[0].tap: needs a translation key',
    );
    fails({ screens: { Home: { landmarks: {} } } }, 'screens.Home.landmarks: must be a list');
    fails({ requires: [1] }, 'requires[0]: must be an object');
    fails(
      { requires: [{ routes: 1, requires: ['backend:card'] }] },
      'requires[0].routes: must be a pattern',
    );
    fails(
      { requires: [{ routes: 'x', requires: ['backend:card'], why: 1 }] },
      'has an unknown field "why"',
    );
    assert.throws(
      () => parseOverrides({ screens: { Home: { landmarks: [{ text: 'Home.gone' }] } } }, context),
      /no string at Home\.gone/,
    );
  });
});
