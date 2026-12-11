import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPTY_APP_MAP, parseAppMap } from '../../../src/domain/app-map.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { APP_MAP, NAVIGATORS, SCREENS } from '../../support/app-map.mts';

const failsWith = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'config' &&
  error.message.includes(fragment);

const withScreen = (patch: Record<string, unknown>) => ({
  navigators: NAVIGATORS,
  screens: [...SCREENS, { ...SCREENS[1], route: 'extra', ...patch }],
});

describe('parseAppMap', () => {
  it('reads the navigators and the screens as they are', () => {
    assert.deepEqual(parseAppMap(APP_MAP), APP_MAP);
    assert.deepEqual(parseAppMap(EMPTY_APP_MAP), EMPTY_APP_MAP);
  });

  it('fails on a malformed map, naming where', () => {
    const cases: readonly [unknown, string][] = [
      [null, 'app map: the map must be a mapping'],
      [{ navigators: {}, screens: [] }, 'navigators must be a list'],
      [{ navigators: [[]], screens: [] }, 'navigators[0] must be a mapping'],
      [
        { navigators: [{ name: '', kind: 'stack', host: null }], screens: [] },
        'navigators[0].name',
      ],
      [{ navigators: [{ name: 'A', kind: 'stack', host: 3 }], screens: [] }, 'navigators[0].host'],
      [withScreen({ route: 1 }), 'screens[11].route must be a name'],
      [withScreen({ titles: 'Home' }), 'screens[11].titles must be a list'],
      [withScreen({ titles: [''] }), 'screens[11].titles[0] must be a name'],
      [withScreen({ reach: 'Home' }), 'screens[11].reach must be a mapping'],
      [withScreen({ reach: [] }), 'screens[11].reach is an empty list: give null for no path'],
      [
        withScreen({ reach: [{ from: null, actions: [], namespaces: [] }] }),
        'screens[11].reach[0].namespaces is empty',
      ],
      [
        withScreen({ reach: { from: null, actions: [], namespaces: [''] } }),
        'screens[11].reach.namespaces[0] must be a name',
      ],
      [
        withScreen({ reach: { from: null, actions: [{ kind: 'fly' }] } }),
        'app map: screens[11].reach: action 1 has an unknown kind "fly"',
      ],
      [
        withScreen({ reach: { from: null, actions: {} } }),
        'screens[11].reach.actions must be a list',
      ],
      [withScreen({ landmarks: ['Send'] }), 'screens[11].landmarks[0] must be a selector'],
      [withScreen({ requires: ['card'] }), '"card" is not a requirement'],
    ];
    for (const [raw, fragment] of cases)
      assert.throws(() => parseAppMap(raw), failsWith(fragment), fragment);
  });

  it('fails on a name listed twice, or a link to nothing', () => {
    const cases: readonly [unknown, string][] = [
      [
        { navigators: [...NAVIGATORS, NAVIGATORS[0]], screens: SCREENS },
        'navigator "Root" is listed twice',
      ],
      [
        { navigators: NAVIGATORS, screens: [...SCREENS, SCREENS[0]] },
        'route "Primary" is listed twice',
      ],
      [
        {
          navigators: [...NAVIGATORS, { name: 'X', kind: 'stack', host: 'nowhere' }],
          screens: SCREENS,
        },
        'navigator X names no screen: "nowhere"',
      ],
      [withScreen({ navigator: 'Drawer' }), 'screen extra names no navigator: "Drawer"'],
      [
        withScreen({ reach: { from: 'gone', actions: [] } }),
        `screen extra's reach names no screen: "gone"`,
      ],
      [
        withScreen({
          reach: [
            { from: 'Home', actions: [] },
            { from: 'gone', actions: [] },
          ],
        }),
        `screen extra's reach names no screen: "gone"`,
      ],
    ];
    for (const [raw, fragment] of cases)
      assert.throws(() => parseAppMap(raw), failsWith(fragment), fragment);
  });

  it('fails on a path that leads back on itself', () => {
    const loop = {
      navigators: [{ name: 'Tabs', kind: 'tabs', host: null }],
      screens: [
        { ...SCREENS[1], route: 'a', reach: { from: 'b', actions: [] } },
        { ...SCREENS[1], route: 'b', reach: { from: 'a', actions: [] } },
      ],
    };
    assert.throws(() => parseAppMap(loop), failsWith('the path to a leads back to itself'));
    const branching = {
      ...loop,
      screens: [
        { ...SCREENS[1], route: 'a', reach: { from: null, actions: [] } },
        {
          ...SCREENS[1],
          route: 'b',
          reach: [
            { from: 'a', actions: [] },
            { from: 'c', actions: [] },
          ],
        },
        { ...SCREENS[1], route: 'c', reach: { from: 'b', actions: [] } },
      ],
    };
    assert.throws(() => parseAppMap(branching), failsWith('the path to b leads back to itself'));
  });
});
