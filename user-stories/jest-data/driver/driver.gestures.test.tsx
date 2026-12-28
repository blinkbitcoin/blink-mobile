/** Scrolling, swiping and dragging: what a finger that moves does. */
import type { LayoutChangeEvent } from 'react-native';
import { SCREEN } from '../phone/screen';
import { above, freshPhone, onScreen, type Screen } from './test-app';

beforeEach(freshPhone);

/** gesture-handler in the copy the app under test loaded, as a screen draws. */
const gestures = (): typeof import('react-native-gesture-handler') =>
  jest.requireActual('react-native-gesture-handler');

/** A list that draws one more row each time it is scrolled a screen further. */
const longList = (props: Record<string, unknown> = {}): Screen =>
  function LongList({ React, native: { ScrollView, Text } }) {
    const [offset, setOffset] = React.useState(0);
    const across = Boolean(props.horizontal);
    const length = across ? SCREEN.width : SCREEN.height;
    return (
      <>
        <Text>{`At ${offset}`}</Text>
        <ScrollView
          onScroll={({ nativeEvent: { contentOffset } }) =>
            setOffset(across ? contentOffset.x : contentOffset.y)
          }
          {...props}
        >
          {Array.from({ length: 1 + Math.round(offset / length) }, (_row, at) => (
            <Text key={String(at)}>{`Row ${at}`}</Text>
          ))}
        </ScrollView>
      </>
    );
  };

describe('scrolling', () => {
  it('goes on until what it looks for is there', () =>
    onScreen(longList(), async (app) => {
      await app.scroll({ text: 'Row 3' });
      await app.expectVisible({ text: `At ${3 * SCREEN.height}` });
      await app.scroll({ text: `At ${SCREEN.height}` }, 'up');
      await app.expectNotVisible({ text: 'Row 3' });
    }));

  it('does not move a screen that already shows it', () =>
    onScreen(longList(), async (app) => {
      await app.scroll({ text: 'Row 0' });
      await app.expectVisible({ text: 'At 0' });
    }));

  it('fails when it never comes', () =>
    onScreen(longList({ horizontal: true }), async (app) => {
      await expect(app.scroll({ text: 'Row 1' })).rejects.toThrow(
        'not on screen after scrolling: "Row 1"',
      );
      await app.expectVisible({ text: 'At 0' });
    }));

  it('one screen, sideways too, and never past the start', () =>
    onScreen(longList({ horizontal: true }), async (app) => {
      await app.scroll(null, 'right');
      await app.expectVisible({ text: `At ${SCREEN.width}` });
      await app.scroll(null, 'left');
      await app.scroll(null, 'left');
      await app.expectVisible({ text: 'At 0' });
    }));

  it('starts an app that is about to start', () =>
    onScreen(longList(), async (app) => {
      await app.scroll(null);
      await app.expectVisible({ text: `At ${SCREEN.height}` });
    }));

  it('moves only what is on top', () =>
    onScreen(
      above(longList(), ({ native: { Modal, ScrollView, Text } }) => (
        <Modal visible>
          <ScrollView>
            <Text>Sheet</Text>
          </ScrollView>
        </Modal>
      )),
      async (app) => {
        await app.scroll(null);
        await app.expectVisible({ text: 'Sheet' });
      },
    ));
});

describe('after a scroll to an element', () => {
  /** Sections of rows, each section with a button of the same name that says whose it is. */
  const sections = (sizes: number[], around = true): Screen =>
    function Sections({ React, native: { ScrollView, Text, View } }) {
      const [tapped, setTapped] = React.useState('none');
      const all = sizes.map((size, section) => (
        <View key={String(section)}>
          <Text testID={`title-${section}`}>{`Section ${section}`}</Text>
          {Array.from({ length: size }, (_row, at) => (
            <Text key={String(at)}>{`Row ${section}.${at}`}</Text>
          ))}
          <Text onPress={() => setTapped(String(section))}>Edit</Text>
        </View>
      ));
      return (
        <>
          <Text>{`Tapped ${tapped}`}</Text>
          {around ? <ScrollView>{all}</ScrollView> : all}
        </>
      );
    };

  it('a match far from it in the list has gone off the edge', () =>
    onScreen(sections([1, 12, 1]), async (app) => {
      await app.tap({ text: 'Edit' });
      await app.expectVisible({ text: 'Tapped 0' });
      await app.scroll({ text: 'Section 2' });
      await app.tap({ text: 'Edit' });
      await app.expectVisible({ text: 'Tapped 1' });
    }));

  it('the closest one is meant when none is near', () =>
    onScreen(sections([1, 9, 40]), async (app) => {
      await app.scroll({ text: 'Row 2.22' });
      await app.tap({ text: 'Edit' });
      // Eighteen rows below it, against twenty-four above.
      await app.expectVisible({ text: 'Tapped 2' });
      await app.scroll({ text: 'Row 2.10' }, 'up');
      await app.tap({ text: 'Edit' });
      await app.expectVisible({ text: 'Tapped 1' });
    }));

  it('counts nothing where nothing scrolls, and forgets it once the list moves on', () =>
    onScreen(sections([1, 12, 1], false), async (app) => {
      await app.scroll({ text: 'Section 2' });
      await app.tap({ text: 'Edit' });
      await app.expectVisible({ text: 'Tapped 0' });
    }));

  it('leaves a match outside the list where it is', () =>
    onScreen(
      ({ native: { ScrollView, Text } }) => (
        <>
          <Text testID="fixed">Total</Text>
          <ScrollView>
            <Text>Here</Text>
            <Text testID="listed">Total</Text>
          </ScrollView>
        </>
      ),
      async (app) => {
        await app.scroll({ text: 'Here' });
        await app.expectBelow({ id: 'listed' }, { text: 'Total' });
      },
    ));
});

describe('a swipe across the screen', () => {
  it('moves the list the other way', () =>
    onScreen(longList(), async (app) => {
      await app.swipe(null, 'up');
      await app.expectVisible({ text: `At ${SCREEN.height}` });
      await app.swipe(null, 'down');
      await app.expectVisible({ text: 'At 0' });
    }));

  it('sideways moves a list that goes sideways', () =>
    onScreen(longList({ horizontal: true }), async (app) => {
      await app.swipe({ text: 'Row 0' }, 'left');
      await app.expectVisible({ text: `At ${SCREEN.width}` });
      await app.swipe(null, 'right');
      await app.expectVisible({ text: 'At 0' });
    }));

  it.each(['itself', 'by its control'])('pulled down, refreshes a list told how %s', (how) =>
    onScreen(
      ({ React, native: { RefreshControl, ScrollView, Text, requireNativeComponent } }) => {
        const List = requireNativeComponent<Record<string, unknown>>('RCTScrollView');
        const [turns, setTurns] = React.useState(0);
        const refresh = () => setTurns(turns + 1);
        return (
          <>
            <Text>{`Refreshed ${turns}`}</Text>
            {how === 'itself' ? (
              <List onRefresh={refresh} />
            ) : (
              <ScrollView
                refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
              />
            )}
          </>
        );
      },
      async (app) => {
        await app.swipe(null, 'down');
        await app.expectVisible({ text: 'Refreshed 1' });
        await app.swipe(null, 'up');
        await app.expectVisible({ text: 'Refreshed 1' });
      },
    ),
  );
});

/** A view that follows a finger through React Native's own responder system. */
const follower = (
  when: { atStart?: boolean; onMove?: boolean },
  style: Record<string, unknown> = {},
  around: (view: React.ReactNode, libraries: Parameters<Screen>[0]) => React.ReactNode = (view) =>
    view,
): Screen =>
  function Follower(libraries) {
    const {
      React,
      native: { PanResponder, Text, View },
    } = libraries;
    const [moved, setMoved] = React.useState('still');
    const responder = React.useRef(
      PanResponder.create({
        onStartShouldSetPanResponder: () => when.atStart ?? false,
        onMoveShouldSetPanResponder: () => when.onMove ?? false,
        onPanResponderRelease: (_event, { dx, dy }) =>
          setMoved(`${Math.round(dx)},${Math.round(dy)}`),
      }),
    ).current;
    return around(
      <View style={style} {...responder.panHandlers}>
        <Text>Card</Text>
        <Text>{`Moved ${moved}`}</Text>
      </View>,
      libraries,
    );
  };

describe('a view that follows a finger', () => {
  it.each([
    ['up', 0, -0.4],
    ['down', 0, 0.7],
    ['left', -0.8, 0],
    ['right', 0.8, 0],
  ] as const)('takes a swipe %s from where it starts', (direction, across, down) =>
    onScreen(follower({ atStart: true }), async (app) => {
      await app.swipe(null, direction);
      const [x, y] = [Math.round(across * SCREEN.width), Math.round(down * SCREEN.height)];
      await app.expectVisible({ text: `Moved ${x || 0},${y || 0}` });
    }),
  );

  it('may take it only once it moves', () =>
    onScreen(follower({ onMove: true }), async (app) => {
      await app.swipe({ text: 'Card' }, 'down');
      await app.expectNotVisible({ text: 'Moved still' });
    }));

  it('may tell only where it was let go', () =>
    onScreen(
      ({ React, native: { Text, View } }) => {
        const [released, setReleased] = React.useState('');
        return (
          <View
            onMoveShouldSetResponder={() => true}
            onResponderRelease={(event) => {
              event.persist();
              event.preventDefault();
              event.stopPropagation();
              setReleased(`at ${Math.round(event.nativeEvent.pageX)}`);
            }}
          >
            <Text>{`Released ${released}`}</Text>
          </View>
        );
      },
      async (app) => {
        await app.swipe(null, 'left');
        await app.expectVisible({ text: `Released at ${Math.round(0.1 * SCREEN.width)}` });
      },
    ));

  it('leaves it when it wants none', () =>
    onScreen(follower({}), async (app) => {
      await app.swipe(null, 'down');
      await app.expectVisible({ text: 'Moved still' });
    }));

  it('is not under a swipe across the screen when it is a strip along an edge', () =>
    onScreen(follower({ atStart: true }, { position: 'absolute', top: 0 }), async (app) => {
      await app.swipe(null, 'up');
      await app.expectVisible({ text: 'Moved still' });
      await app.swipe({ text: 'Card' }, 'up');
      await app.expectNotVisible({ text: 'Moved still' });
    }));

  it.each([
    ['of a height of its own', { position: 'absolute', top: 0, height: 500 }],
    ['pinned to both edges', { position: 'absolute', top: 0, bottom: 0 }],
  ])('is under it when laid over the others and %s', (_what, style) =>
    onScreen(follower({ atStart: true }, style), async (app) => {
      await app.swipe(null, 'up');
      await app.expectNotVisible({ text: 'Moved still' });
    }),
  );

  it('is under it in a window, wherever the window is in the tree', () =>
    onScreen(
      follower({ atStart: true }, {}, (view, { native: { Modal, View } }) => (
        <View style={{ position: 'absolute', top: 0 }}>
          <Modal visible>{view}</Modal>
        </View>
      )),
      async (app) => {
        await app.swipe(null, 'up');
        await app.expectNotVisible({ text: 'Moved still' });
      },
    ));
});

type Pan = ReturnType<typeof import('react-native-gesture-handler')['Gesture']['Pan']>;

/** A card with a drag of its own, written with gesture-handler's builder. */
const draggable = (
  shape: (pan: Pan) => Pan = (pan) => pan,
  around: (card: React.ReactNode, libraries: Parameters<Screen>[0]) => React.ReactNode = (card) =>
    card,
): Screen =>
  function Draggable(libraries) {
    const {
      React,
      native: { Text, View },
    } = libraries;
    const { Gesture, GestureDetector } = gestures();
    const [dragged, setDragged] = React.useState('still');
    const [width, setWidth] = React.useState(0);
    const pan = shape(
      Gesture.Pan()
        .runOnJS(true)
        .onEnd(({ translationX, translationY }) =>
          setDragged(`${Math.round(translationX)},${Math.round(translationY)}`),
        ),
    );
    return around(
      <GestureDetector gesture={pan}>
        <View>
          <View
            style={{ paddingHorizontal: 20 }}
            onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}
          >
            <View onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}>
              <Text>Handle</Text>
            </View>
          </View>
          <Text>{`Dragged ${dragged}`}</Text>
          <Text>{`Wide ${width}`}</Text>
        </View>
      </GestureDetector>,
      libraries,
    );
  };
const inWindow = (card: React.ReactNode, { native: { Modal } }: Parameters<Screen>[0]) => (
  <Modal visible>{card}</Modal>
);

describe('a drag of its own (gesture-handler)', () => {
  // As far as Maestro's swipe goes, four fifths of the screen.
  const across = Math.round(0.8 * SCREEN.width);
  const down = Math.round(0.8 * SCREEN.height);

  it.each([
    ['right', across, 0],
    ['left', -across, 0],
    ['down', 0, down],
    ['up', 0, -down],
  ] as const)('gets a finger put on it and moved %s', (direction, x, y) =>
    onScreen(draggable(), async (app) => {
      await app.swipe({ text: 'Handle' }, direction);
      await app.expectVisible({ text: `Dragged ${x},${y}` });
    }),
  );

  it('that does not start this way leaves the finger to one around it that does', () =>
    onScreen(
      ({ React, native: { Text, View } }) => {
        const { Gesture, GestureDetector } = gestures();
        const [dragged, setDragged] = React.useState('none');
        const pan = (name: string) =>
          Gesture.Pan()
            .runOnJS(true)
            .onEnd(() => setDragged(name));
        return (
          <GestureDetector gesture={pan('the page').activeOffsetX([-10, 10])}>
            <View>
              <GestureDetector gesture={pan('the sheet').activeOffsetY([-10, 10])}>
                <View>
                  <Text>Handle</Text>
                </View>
              </GestureDetector>
              <Text>{`Dragged ${dragged}`}</Text>
            </View>
          </GestureDetector>
        );
      },
      async (app) => {
        await app.swipe({ text: 'Handle' }, 'left');
        await app.expectVisible({ text: 'Dragged the page' });
        await app.swipe({ text: 'Handle' }, 'down');
        await app.expectVisible({ text: 'Dragged the sheet' });
      },
    ));

  it('made with a hook (a control) has been measured by then, with what is in it and around it', () =>
    onScreen(
      ({ React, native: { Text, View } }) => {
        const { GestureDetector, usePanGesture } = gestures();
        const [sizes, setSizes] = React.useState<Record<string, number[]>>({});
        const measured = (name: string) => (event: LayoutChangeEvent) => {
          // React Native's own views keep the event for later (KeyboardAvoidingView does).
          event.persist();
          const { width } = event.nativeEvent.layout;
          setSizes((before) => ({ ...before, [name]: [...(before[name] ?? []), width] }));
        };
        const pan = usePanGesture({ disableReanimated: true });
        return (
          <View onLayout={measured('around')}>
            <GestureDetector gesture={pan}>
              <View style={{ paddingHorizontal: 20 }} onLayout={measured('track')}>
                <View onLayout={measured('thumb')}>
                  <Text>Handle</Text>
                </View>
              </View>
            </GestureDetector>
            <Text>{JSON.stringify(sizes)}</Text>
          </View>
        );
      },
      async (app) => {
        // As it appeared, and then as a control: the thumb has what the track's padding leaves.
        const whole = [SCREEN.width, SCREEN.width];
        const thumb = [SCREEN.width, SCREEN.width - 40];
        const sizes = JSON.stringify({ thumb, track: whole, around: whole });
        await app.swipe({ text: 'Handle' }, 'right');
        await app.expectVisible({ text: sizes });
        // Once is enough: a phone measures a view again only when it changes.
        await app.swipe({ text: 'Handle' }, 'left');
        await app.expectVisible({ text: sizes });
      },
    ));

  it('written with the builder (a page, a sheet) is not measured: its size is not a control’s', () =>
    onScreen(draggable(), async (app) => {
      await app.swipe({ text: 'Handle' }, 'right');
      // Still as it appeared, the padding around it not taken off.
      await app.expectVisible({ text: `Wide ${SCREEN.width}` });
    }));

  it('does not move while it is switched off', () =>
    onScreen(
      draggable((pan) => pan.enabled(false)),
      async (app) => {
        await app.swipe({ text: 'Handle' }, 'right');
        await app.expectVisible({ text: 'Dragged still' });
      },
    ));

  it.each([
    ['begins and fails at a tap, the finger not having moved', true, 'begun, over'],
    ['is not touched by a tap while it is switched off', false, ''],
  ])('%s', (_what, enabled, said) => {
    const told: string[] = [];
    return onScreen(
      ({ native: { Text } }) => {
        const { Gesture, GestureDetector } = gestures();
        const pan = Gesture.Pan()
          .runOnJS(true)
          .enabled(enabled)
          .onBegin(() => void told.push('begun'))
          .onEnd(() => void told.push('dragged'))
          .onFinalize(() => void told.push('over'));
        return (
          <GestureDetector gesture={pan}>
            <Text>Handle</Text>
          </GestureDetector>
        );
      },
      async (app) => {
        await app.tap({ text: 'Handle' });
        expect(told.join(', ')).toBe(said);
      },
    );
  });

  it('in a window takes a swipe across the screen', () =>
    onScreen(draggable(undefined, inWindow), async (app) => {
      await app.swipe(null, 'down');
      await app.expectVisible({ text: `Dragged 0,${SCREEN.height}` });
    }));

  it('in the app’s own window is left alone by one', () =>
    onScreen(draggable(), async (app) => {
      await app.swipe(null, 'down');
      await app.expectVisible({ text: 'Dragged still' });
    }));

  it.each([
    ['starts past an active offset', (pan: Pan) => pan.activeOffsetY(10), 'down', true],
    ['not the other way', (pan: Pan) => pan.activeOffsetY(10), 'up', false],
    ['starts either way with two', (pan: Pan) => pan.activeOffsetY([-10, 10]), 'up', true],
    ['not across it', (pan: Pan) => pan.activeOffsetY([-10, 10]), 'left', false],
    ['starts sideways past its own', (pan: Pan) => pan.activeOffsetX([-10, 10]), 'right', true],
    ['fails past a fail offset', (pan: Pan) => pan.failOffsetY([-10, 10]), 'down', false],
    ['within it, starts', (pan: Pan) => pan.failOffsetY([-10, 10]), 'right', true],
    ['off, never', (pan: Pan) => pan.enabled(false), 'down', false],
  ] as const)('in a window %s', (_what, shape, direction, starts) =>
    onScreen(draggable(shape, inWindow), async (app) => {
      await app.swipe(null, direction);
      const still = app.expectVisible({ text: 'Dragged still' });
      if (starts) await expect(still).rejects.toThrow('not on screen');
      else await still;
    }),
  );

  it('made with a hook takes its events through its detector', () =>
    onScreen(
      ({ React, native: { Text, View } }) => {
        const { GestureDetector, usePanGesture } = gestures();
        const [dragged, setDragged] = React.useState('still');
        const pan = usePanGesture({
          disableReanimated: true,
          onDeactivate: ({ translationX }) => setDragged(String(Math.round(translationX))),
        });
        return (
          <GestureDetector gesture={pan}>
            <View>
              <Text>{`Dragged ${dragged}`}</Text>
            </View>
          </GestureDetector>
        );
      },
      async (app) => {
        await app.swipe({ text: 'Dragged still' }, 'right');
        await app.expectVisible({ text: `Dragged ${SCREEN.width}` });
      },
    ));

  it('leaves an element with another kind of gesture alone', () =>
    onScreen(
      ({ React, native: { Text, View } }) => {
        const { Gesture, GestureDetector } = gestures();
        const [tapped, setTapped] = React.useState('no');
        return (
          <GestureDetector
            gesture={Gesture.Tap()
              .runOnJS(true)
              .onEnd(() => setTapped('yes'))}
          >
            <View>
              <Text>{`Tapped ${tapped}`}</Text>
            </View>
          </GestureDetector>
        );
      },
      async (app) => {
        await app.swipe({ text: 'Tapped no' }, 'right');
        await app.tap({ text: 'Tapped no' });
        await app.expectVisible({ text: 'Tapped no' });
      },
    ));
});

describe('a pager (gesture-handler), which no story names', () => {
  it('is turned by a sideways swipe, four fifths of the screen as Maestro’s is', () =>
    onScreen(draggable(), async (app) => {
      await app.swipe(null, 'left');
      await app.expectVisible({ text: `Dragged ${Math.round(-0.8 * SCREEN.width)},0` });
    }));

  it.each([
    ['switched off', (pan: Pan) => pan.enabled(false)],
    ['switched off by a shared value', (pan: Pan) => pan.enabled({ value: false } as never)],
    ['one that goes up and down', (pan: Pan) => pan.activeOffsetY([-10, 10])],
  ])('is not turned when it is %s', (_what, shape) =>
    onScreen(draggable(shape), async (app) => {
      await app.swipe(null, 'left');
      await app.expectVisible({ text: 'Dragged still' });
    }),
  );

  it('is passed by for a list that goes sideways', () =>
    onScreen(
      above(draggable(), ({ native: { ScrollView } }) => <ScrollView horizontal />),
      async (app) => {
        await app.swipe(null, 'left');
        await app.expectVisible({ text: 'Dragged still' });
      },
    ));
});
