/** What a tap does and, above all, what it must not do. */
import { phone } from '../phone/phone';
import { driverFor, freshPhone, onScreen, type Screen } from './test-app';

beforeEach(freshPhone);

/** A button that counts its presses. */
const counter = (props: Record<string, unknown> = {}): Screen =>
  function Counter({ React, native: { Pressable, Text } }) {
    const [count, setCount] = React.useState(0);
    return (
      <>
        <Pressable onPress={() => setCount((before) => before + 1)} {...props}>
          <Text>Add one</Text>
        </Pressable>
        <Text>{`Count ${count}`}</Text>
      </>
    );
  };

describe('a tap', () => {
  it('presses the control around the text it names, once', () =>
    onScreen(counter(), async (app) => {
      await app.tap({ text: 'Add one' });
      await app.expectVisible({ text: 'Count 1' });
    }));

  it('does nothing on a control that stays disabled', () =>
    onScreen(counter({ disabled: true }), async (app) => {
      await app.tap({ text: 'Add one' });
      await app.expectVisible({ text: 'Count 0' });
    }));

  it('is not lost when the app draws the row anew while the finger is on it', () => {
    let redraw = () => {};
    const Rows: Screen = ({ React, native: { Pressable, Text } }) => {
      const [, setTurn] = React.useState(0);
      const [opened, setOpened] = React.useState(false);
      redraw = () => setTurn((turn) => turn + 1);
      // A new component on every render, so React takes the old row out and puts a new one in.
      const Row = () => (
        <Pressable onPressIn={() => setTimeout(redraw, 20)} onPress={() => setOpened(true)}>
          <Text>Create</Text>
        </Pressable>
      );
      return opened ? <Text>Opened</Text> : <Row />;
    };
    return onScreen(Rows, async (app) => {
      await app.tap({ text: 'Create' });
      await app.expectVisible({ text: 'Opened' });
    });
  });

  // Each of them reads something else of the event a finger is told by.
  it.each([
    'Button',
    'Pressable',
    'TouchableHighlight',
    'TouchableNativeFeedback',
    'TouchableOpacity',
    'TouchableWithoutFeedback',
  ] as const)('presses a %s of React Native', (kind) =>
    onScreen(
      ({ React, native }) => {
        const [count, setCount] = React.useState(0);
        const press = () => setCount((before) => before + 1);
        const { Button, Text, View } = native;
        const Touchable = native[kind] as typeof native.TouchableOpacity;
        return (
          <>
            {kind === 'Button' ? (
              <Button title="Press" onPress={press} />
            ) : (
              <Touchable onPress={press}>
                <View>
                  <Text>Press</Text>
                </View>
              </Touchable>
            )}
            <Text>{`Count ${count}`}</Text>
          </>
        );
      },
      async (app) => {
        await app.tap({ text: 'Press' });
        await app.expectVisible({ text: 'Count 1' });
        await app.tap({ text: 'Press' });
        await app.expectVisible({ text: 'Count 2' });
      },
    ),
  );

  it('waits for what it names to show', () =>
    onScreen(
      ({ React, native: { Text } }) => {
        const [there, setThere] = React.useState(false);
        const [pressed, setPressed] = React.useState(false);
        React.useEffect(() => void setTimeout(() => setThere(true), 200), []);
        if (pressed) return <Text>Pressed</Text>;
        return there ? <Text onPress={() => setPressed(true)}>Late</Text> : null;
      },
      async (app) => {
        await app.tap({ text: 'Late' });
        await app.expectVisible({ text: 'Pressed' });
      },
    ));

  it('fails naming what never shows, with what the screen reads instead', () =>
    onScreen(counter(), async (app) => {
      await expect(app.tap({ text: 'Send' })).rejects.toThrow(
        /^not on screen: "Send"\non screen: Add one \| Count 0/,
      );
      await expect(app.tap({ id: 'send' })).rejects.toThrow('not on screen: id /send/');
      await expect(app.tap({ pattern: 'Send .*' })).rejects.toThrow('not on screen: /Send .*/');
    }));

  it('needs an app that runs', async () => {
    await expect(driverFor(counter()).tap({ text: 'Add one' })).rejects.toThrow(
      'the app is not running: launch it first',
    );
  });

  it('waits for a control that is greyed out while its screen comes up', () =>
    onScreen(
      ({ React, native: { Pressable, Text } }) => {
        const [ready, setReady] = React.useState(false);
        const [sent, setSent] = React.useState(false);
        React.useEffect(() => void setTimeout(() => setReady(true), 350), []);
        return (
          <Pressable disabled={!ready} onPress={() => setSent(true)}>
            <Text>{sent ? 'Sent' : 'Send'}</Text>
          </Pressable>
        );
      },
      async (app) => {
        await app.tap({ text: 'Send' });
        await app.expectVisible({ text: 'Sent' });
      },
    ));

  it('presses nothing when what it named has gone by the time the screen is at rest', () => {
    let leave = () => {};
    return onScreen(
      ({ React, native: { Text, TextInput } }) => {
        const [gone, setGone] = React.useState(false);
        const [text, setText] = React.useState('');
        leave = () => setGone(true);
        return gone ? (
          <>
            <Text>Next screen</Text>
            <TextInput accessibilityLabel="Field" value={text} onChangeText={setText} />
          </>
        ) : (
          <Text onPress={() => setText('pressed')}>Skip</Text>
        );
      },
      async (app) => {
        await app.expectVisible({ text: 'Skip' });
        // The screen moves on by itself while the tap waits for an answer still on its way.
        const answer = new AbortController();
        phone().running.requests.add(answer);
        setTimeout(() => {
          leave();
          phone().running.requests.delete(answer);
        }, 100);
        await app.tap({ text: 'Skip' });
        await app.expectVisible({ text: 'Next screen' });
        expect(app.screenText()).toContain('last tap: "Skip" had left the screen, nothing pressed');
        // The keys typed next go nowhere either.
        await app.typeFocused('hello');
        await app.expectNotVisible({ text: 'hello' });
        await app.expectNotVisible({ text: 'pressed' });
      },
    );
  });

  it('waits for what an animation still moves', () =>
    onScreen(
      ({ React, native: { Text, View } }) => {
        const [step, setStep] = React.useState(1);
        const [pressed, setPressed] = React.useState('');
        React.useEffect(() => {
          if (step < 10) setTimeout(() => setStep(step + 1), 30);
        }, [step]);
        return (
          <>
            <View style={{ opacity: step / 10 }}>
              <Text onPress={() => setPressed(`at step ${step}`)}>Go</Text>
            </View>
            <Text>{`Pressed ${pressed}`}</Text>
          </>
        );
      },
      async (app) => {
        await app.tap({ text: 'Go' });
        await app.expectVisible({ text: 'Pressed at step 10' });
      },
    ));

  it('says so when the screen never came to rest', () =>
    onScreen(
      ({ native: { ActivityIndicator, Text } }) => (
        <>
          <ActivityIndicator />
          <Text>Busy</Text>
        </>
      ),
      async (app) => {
        await app.tap({ text: 'Busy' });
        expect(app.screenText()).toContain(
          'last tap: "Busy" on nothing that takes a press, the screen still changing',
        );
      },
    ));

  it('waits for a request on its way and for a screen being moved in', () =>
    onScreen(counter(), async (app) => {
      await app.expectVisible({ text: 'Add one' });
      const { running } = phone();
      const request = new AbortController();
      const screen = {};
      running.requests.add(request);
      running.moving.add(screen);
      setTimeout(() => running.requests.delete(request), 100);
      setTimeout(() => running.moving.delete(screen), 250);
      const began = Date.now();
      await app.tap({ text: 'Add one' });
      expect(Date.now() - began).toBeGreaterThanOrEqual(250);
      expect(app.screenText()).not.toContain('still changing');
    }));
});

/** Two buttons that say which of them was pressed. */
const twoButtons = (
  draw: (which: (name: string) => () => void, libraries: Parameters<Screen>[0]) => React.ReactNode,
): Screen =>
  function TwoButtons(libraries) {
    const [pressed, setPressed] = libraries.React.useState('nothing');
    const { Text } = libraries.native;
    return (
      <>
        {draw((name) => () => setPressed(name), libraries)}
        <Text>{`Pressed ${pressed}`}</Text>
      </>
    );
  };
const COVER = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

describe('what a finger lands on', () => {
  it('is the sheet laid over an element that lets touches through', () =>
    onScreen(
      twoButtons((press, { native: { Pressable, Text, View } }) => (
        <View>
          <View pointerEvents="none">
            <Text onPress={press('the text')}>Amount</Text>
          </View>
          <Pressable style={COVER} onPress={press('the sheet')} />
          <View style={[COVER, { display: 'none' }]} />
          <View style={COVER} pointerEvents="box-none" />
          <View style={{ position: 'absolute', top: 0 }} />
          <View />
        </View>
      )),
      async (app) => {
        await app.tap({ text: 'Amount' });
        await app.expectVisible({ text: 'Pressed the sheet' });
      },
    ));

  it('is what is around it when no sheet lies over it, and never the element itself', () =>
    onScreen(
      twoButtons((press, { native: { Pressable, Text, View } }) => (
        <Pressable onPress={press('the card')}>
          <View style={{ pointerEvents: 'none' }}>
            <Text onPress={press('the text')}>Amount</Text>
          </View>
        </Pressable>
      )),
      async (app) => {
        await app.tap({ text: 'Amount' });
        await app.expectVisible({ text: 'Pressed the card' });
      },
    ));

  it('is not a view that takes only the touches of what is in it, nor one in a box-only view', () =>
    onScreen(
      twoButtons((press, { native: { Pressable, Text, View } }) => (
        <View>
          <Pressable onPress={press('the outer')}>
            <Pressable pointerEvents="box-none" onPress={press('the box')}>
              <Text>Through</Text>
            </Pressable>
          </Pressable>
          <Pressable pointerEvents="box-only" onPress={press('the whole')}>
            <Text onPress={press('the part')}>Inside</Text>
          </Pressable>
        </View>
      )),
      async (app) => {
        await app.tap({ text: 'Through' });
        await app.expectVisible({ text: 'Pressed the outer' });
        await app.tap({ text: 'Inside' });
        await app.expectVisible({ text: 'Pressed the whole' });
      },
    ));

  it('is nothing where nothing takes a press', () =>
    onScreen(counter(), async (app) => {
      await app.tap({ text: 'Count 0' });
      expect(app.screenText()).toContain('last tap: "Count 0" on nothing that takes a press');
    }));

  it('passes a text or a field that is switched off by', () =>
    onScreen(
      twoButtons((press, { native: { Pressable, Text, TextInput } }) => (
        <Pressable onPress={press('the row')}>
          <Text disabled onPress={press('the text')}>
            Off
          </Text>
          <TextInput editable={false} value="Fixed" onPressIn={press('the field')} />
        </Pressable>
      )),
      async (app) => {
        await app.tap({ text: 'Off' });
        await app.expectVisible({ text: 'Pressed the row' });
        await app.tap({ text: 'Fixed' });
        await app.expectVisible({ text: 'Pressed the row' });
      },
    ));
});

describe('what covers the screen', () => {
  it('a window over the app: what is under it cannot be tapped', () =>
    onScreen(
      ({ native: { Modal, Text } }) => (
        <>
          <Text>Under</Text>
          <Modal visible>
            <Text>Over</Text>
          </Modal>
        </>
      ),
      async (app) => {
        await app.expectVisible({ text: 'Over' });
        await expect(app.tap({ text: 'Under' })).rejects.toThrow('not on screen: "Under"');
      },
    ));

  it("goes to a dialog's button before its title of the same words on Android, where a test is told which of them takes a tap", () =>
    onScreen(
      ({ React, native: { Alert, Text } }) => {
        const [answer, setAnswer] = React.useState('nothing');
        const ask = () =>
          Alert.alert('Confirm', 'Sure?', [
            { text: 'Confirm', onPress: () => setAnswer('confirmed') },
          ]);
        return <Text onPress={ask}>{`Answered ${answer}`}</Text>;
      },
      async (app) => {
        await app.tap({ text: 'Answered nothing' });
        await app.tap({ text: 'Confirm' });
        await app.expectVisible({
          text: phone().platform === 'android' ? 'Answered confirmed' : 'Sure?',
        });
      },
    ));

  it("the phone's own dialog: its button closes it and tells the app, its words do nothing", () =>
    onScreen(
      twoButtons((press, { native: { Alert, Text } }) => (
        <Text
          onPress={() =>
            Alert.alert('Delete it?', 'For good', [
              { text: 'Keep' },
              { text: 'Delete', onPress: press('delete') },
            ])
          }
        >
          Remove
        </Text>
      )),
      async (app) => {
        await app.tap({ text: 'Remove' });
        await app.expectNotVisible({ text: 'Remove' });
        await app.tap({ text: 'For good' });
        await app.expectVisible({ text: 'Delete it?' });
        await app.tap({ text: 'Keep' });
        await app.expectVisible({ text: 'Pressed nothing' });
        await app.tap({ text: 'Remove' });
        await app.tap({ text: 'Delete' });
        await app.expectVisible({ text: 'Pressed delete' });
      },
    ));
});

describe('whether a control is enabled', () => {
  it('is its own to say, not that of a disabled wrapper around it', () =>
    onScreen(
      ({ native: { Pressable, Text } }) => (
        <Pressable disabled>
          <Pressable onPress={() => {}}>
            <Text>Row</Text>
          </Pressable>
        </Pressable>
      ),
      async (app) => {
        await app.expectEnabled({ text: 'Row' }, true);
        await expect(app.expectEnabled({ text: 'Row' }, false)).rejects.toThrow('"Row" is enabled');
      },
    ));

  it('is said in any of the ways React Native has', () =>
    onScreen(
      ({ native: { Pressable, Text, TextInput, View } }) => (
        <>
          <Pressable disabled>
            <Text>One</Text>
          </Pressable>
          <View accessibilityState={{ disabled: true }}>
            <Text>Two</Text>
          </View>
          <View aria-disabled>
            <Text>Three</Text>
          </View>
          <TextInput editable={false} value="Four" />
          <Text>Five</Text>
        </>
      ),
      async (app) => {
        for (const text of ['One', 'Two', 'Three', 'Four'])
          await app.expectEnabled({ text }, false);
        await app.expectEnabled({ text: 'Five' }, true);
        await expect(app.expectEnabled({ text: 'One' }, true)).rejects.toThrow('"One" is disabled');
      },
    ));

  it('is waited for', () =>
    onScreen(
      ({ React, native: { Pressable, Text } }) => {
        const [ready, setReady] = React.useState(false);
        React.useEffect(() => void setTimeout(() => setReady(true), 200), []);
        return (
          <Pressable disabled={!ready}>
            <Text>Next</Text>
          </Pressable>
        );
      },
      (app) => app.expectEnabled({ text: 'Next' }, true),
    ));
});
