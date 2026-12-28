/** What counts as on the screen, which of several matches is meant, and what is below what. */
import { phone } from '../phone/phone';
import { driverFor, freshPhone, onScreen, type Screen } from './test-app';

beforeEach(freshPhone);

const onAndroid = () => phone().platform === 'android';
const texts =
  (...lines: string[]): Screen =>
  ({ native: { Text } }) =>
    lines.map((line) => <Text key={line}>{line}</Text>);

describe('a text looked for', () => {
  it('is the whole of what an element reads, in any case', () =>
    onScreen(texts('Send money'), async (app) => {
      await app.expectVisible({ text: 'send MONEY' });
      await app.expectVisible({ pattern: 'send .*' });
      await expect(app.expectVisible({ text: 'Send' })).rejects.toThrow('not on screen: "Send"');
      await expect(app.expectVisible({ pattern: 'Send' })).rejects.toThrow('not on screen: /Send/');
    }));

  it('is what it is, not a pattern; a pattern spans lines', () =>
    onScreen(texts('1.5', 'two\nlines'), async (app) => {
      await app.expectVisible({ text: '1.5' });
      await expect(app.expectVisible({ text: '1x5' })).rejects.toThrow('not on screen');
      await app.expectVisible({ pattern: 'two.lines' });
    }));

  it('may be a label, a field’s value or what it shows while empty', () =>
    onScreen(
      ({ native: { TextInput, View } }) => (
        <>
          <View accessibilityLabel="Logo" />
          <View aria-label="Menu" />
          <TextInput value="Alice" />
          <TextInput defaultValue="Bob" />
          <TextInput placeholder="Name" />
        </>
      ),
      async (app) => {
        for (const text of ['Logo', 'Menu', 'Alice', 'Bob', 'Name'])
          await app.expectVisible({ text });
      },
    ));

  it('reads in the case the app draws it in, its links on their own', () =>
    onScreen(
      ({ native: { Text } }) => (
        <>
          <Text style={{ textTransform: 'uppercase' }}>big</Text>
          <Text style={[{ textTransform: 'lowercase' }, null]}>SMALL</Text>
          <Text style={{ textTransform: 'capitalize' }}>two words</Text>
          <Text>
            See <Text onPress={() => {}}>the fees</Text> <Text>first</Text>
          </Text>
        </>
      ),
      async (app) => {
        await app.expectVisible({ text: 'See the fees first' });
        await app.expectVisible({ text: 'the fees' });
        await expect(app.expectVisible({ text: 'first' })).rejects.toThrow('not on screen');
        expect(app.screenText()).toBe(
          'on screen: BIG | small | Two Words | See the fees first | the fees',
        );
      },
    ));

  it('is not an identifier, which is looked for as one', () =>
    onScreen(
      ({ native: { View } }) => (
        <>
          <View testID="send-button" />
          <View nativeID="menu" />
        </>
      ),
      async (app) => {
        await app.expectVisible({ id: 'send-.*' });
        await app.expectVisible({ id: 'menu' });
        await expect(app.expectVisible({ text: 'menu' })).rejects.toThrow('not on screen');
      },
    ));
});

describe('of several matches', () => {
  /** Rows that say which of them was tapped. */
  const rows = (
    draw: (
      tapped: (name: string) => () => void,
      libraries: Parameters<Screen>[0],
    ) => React.ReactNode,
  ): Screen =>
    function Rows(libraries) {
      const [tapped, setTapped] = libraries.React.useState('none');
      const { Text } = libraries.native;
      return (
        <>
          {draw((name) => () => setTapped(name), libraries)}
          <Text>{`Tapped: ${tapped}`}</Text>
        </>
      );
    };

  it('one in the exact case is meant before one in another', () =>
    onScreen(
      rows((tapped, { native: { Text } }) => (
        <>
          <Text onPress={tapped('first')}>SEND</Text>
          <Text onPress={tapped('second')}>Send</Text>
        </>
      )),
      async (app) => {
        await app.tap({ text: 'Send' });
        await app.expectVisible({ text: 'Tapped: second' });
        await app.tap({ pattern: 'SEND' });
        await app.expectVisible({ text: 'Tapped: first' });
      },
    ));

  it('the innermost is meant, and among those the first', () =>
    onScreen(
      ({ native: { Text, View } }) => (
        <>
          <View accessibilityLabel="Card" testID="outer">
            <Text testID="inner">Card</Text>
          </View>
          <Text testID="later">Card</Text>
        </>
      ),
      async (app) => {
        await app.tap({ text: 'Card' });
        // What a tap leaves in focus is what a field under it would be looked for from.
        await app.expectBelow({ id: 'later' }, { text: 'Card' });
        await expect(app.expectBelow({ id: 'inner' }, { text: 'Card' })).rejects.toThrow(
          'id /inner/ is not below "Card"',
        );
      },
    ));

  it.each([
    ['a pressable view', { focusable: true }],
    ['a switch', { accessibilityRole: 'switch' }],
    ['a switch by its web role', { role: 'switch' }],
    ['a view with the role of a button', { role: 'button' }],
  ] as const)('Android means the one that takes a click: %s', (_what, props) =>
    onScreen(
      ({ native: { Text, View } }) => (
        <>
          <Text testID="title">Transfer</Text>
          <View accessibilityLabel="Transfer" {...props} />
          <Text testID="end">End</Text>
        </>
      ),
      async (app) => {
        // On Android the title is above the one meant, on an iPhone it is the one meant.
        const below = app.expectBelow({ id: 'title' }, { text: 'End' });
        await expect(below).rejects.toThrow('is not below');
        await app.tap({ text: 'Transfer' });
        const meant = app.expectBelow({ text: 'Transfer' }, { text: 'Transfer' });
        // Below the first match there is another; below the clickable one there is none.
        if (onAndroid()) await expect(meant).rejects.toThrow('is not below');
        else await meant;
      },
    ),
  );

  it('a text field takes a click, and a part of a text does not', () =>
    onScreen(
      ({ native: { Text, TextInput } }) => (
        <>
          <Text>
            <Text accessibilityRole="button" onPress={() => {}}>
              Name
            </Text>{' '}
            of the account
          </Text>
          <TextInput placeholder="Name" />
        </>
      ),
      async (app) => {
        const meant = app.expectBelow({ text: 'Name' }, { text: 'Name' });
        if (onAndroid()) await expect(meant).rejects.toThrow('is not below');
        else await meant;
      },
    ));
});

describe('a text the two phones word differently', () => {
  it('is looked for as the phone at hand has it, and in no other wording', () =>
    onScreen(
      ({ React, native: { Text } }) => {
        const [chosen, setChosen] = React.useState('nothing');
        const mine = onAndroid() ? 'Google Drive' : 'Apple iCloud';
        return (
          <>
            <Text onPress={() => setChosen(mine)}>{mine}</Text>
            <Text>{`Chose ${chosen}`}</Text>
          </>
        );
      },
      async (app) => {
        await app.tap({ text: 'Google Drive', iphone: 'Apple iCloud' });
        await app.expectVisible({
          text: 'Chose Google Drive',
          iphone: 'Chose Apple iCloud',
        });
        await expect(
          app.expectVisible({ text: 'Apple iCloud', iphone: 'Google Drive' }),
        ).rejects.toThrow(`not on screen: "${onAndroid() ? 'Apple iCloud' : 'Google Drive'}"`);
      },
    ));
});

describe('a title and its switch with one label', () => {
  /** A settings row as the app has one, and what its switch says. */
  const Row: Screen = ({ React, native: { Switch, Text } }) => {
    const [on, setOn] = React.useState(false);
    return (
      <>
        <Text>PIN code</Text>
        <Switch
          testID="pin-switch"
          accessibilityLabel="PIN code"
          value={on}
          onValueChange={setOn}
        />
        <Text>{on ? 'Set' : 'Not set'}</Text>
      </>
    );
  };

  it('a tap by the switch’s id flips it, and flips it back', () =>
    onScreen(Row, async (app) => {
      await app.expectVisible({ text: 'Not set' });
      await app.tap({ id: 'pin-switch' });
      await app.expectVisible({ text: 'Set' });
      await app.tap({ id: 'pin-switch' });
      await app.expectVisible({ text: 'Not set' });
    }));

  it('a tap by the label goes to the title on an iPhone, which says of nothing that it takes one', () =>
    onScreen(Row, async (app) => {
      await app.tap({ text: 'PIN code' });
      await app.expectVisible({ text: onAndroid() ? 'Set' : 'Not set' });
    }));

  it('a switch that is switched off as a control stays as it is', () =>
    onScreen(
      ({ React, native: { Switch, Text } }) => {
        const [on, setOn] = React.useState(false);
        return (
          <>
            <Switch disabled accessibilityLabel="PIN code" value={on} onValueChange={setOn} />
            <Text>{on ? 'Set' : 'Not set'}</Text>
          </>
        );
      },
      async (app) => {
        await app.expectVisible({ text: 'Not set' });
        await app.tap({ text: 'PIN code' });
        await app.expectVisible({ text: 'Not set' });
      },
    ));
});

describe('what is not on the screen', () => {
  it('is what is fully transparent or not laid out, and all in it', () =>
    onScreen(
      ({ native: { Text, View } }) => {
        const faded = { jestAnimatedStyle: { value: { opacity: -0.001 } } };
        return (
          <>
            <View style={{ opacity: 0 }}>
              <Text>Clear</Text>
            </View>
            <View style={{ opacity: 1 }} {...faded}>
              <Text>Faded</Text>
            </View>
            <View style={{ display: 'none' }}>
              <Text>Gone</Text>
            </View>
            <View style={{ opacity: 0.01 }}>
              <Text>Faint</Text>
            </View>
          </>
        );
      },
      async (app) => {
        await app.expectVisible({ text: 'Faint' });
        for (const text of ['Clear', 'Faded', 'Gone']) await app.expectNotVisible({ text });
      },
    ));

  it.each([
    ['aria-hidden', { 'aria-hidden': true }],
    ['accessibilityElementsHidden', { accessibilityElementsHidden: true }],
  ])('on an iPhone is what is hidden from a screen reader (%s), not on Android', (_name, props) =>
    onScreen(
      ({ native: { Text, View } }) => (
        <>
          <View {...props}>
            <Text>Quiet</Text>
          </View>
          <Text>Loud</Text>
        </>
      ),
      async (app) => {
        await app.expectVisible({ text: 'Loud' });
        expect(await app.isVisible({ text: 'Quiet' })).toBe(onAndroid());
      },
    ),
  );

  it.each([
    ['aria-modal', { 'aria-modal': true }],
    ['accessibilityViewIsModal', { accessibilityViewIsModal: true }],
  ])('on an iPhone is what lies beside a view that is modal (%s)', (_name, props) =>
    onScreen(
      ({ native: { Text, View } }) => (
        <>
          <Text>Beside</Text>
          <View {...props}>
            <Text>Sheet</Text>
          </View>
        </>
      ),
      async (app) => {
        await app.expectVisible({ text: 'Sheet' });
        expect(await app.isVisible({ text: 'Beside' })).toBe(onAndroid());
      },
    ),
  );

  it('is the app under the topmost window', () =>
    onScreen(
      ({ native: { Modal, Text, requireNativeComponent } }) => {
        const Overlay = requireNativeComponent<Record<string, unknown>>('RNSFullWindowOverlay');
        return (
          <>
            <Text>App</Text>
            <Overlay>
              <Text>Toast</Text>
            </Overlay>
            <Modal visible>
              <Text>First window</Text>
              <Modal visible>
                <Text>Second window</Text>
              </Modal>
            </Modal>
          </>
        );
      },
      async (app) => {
        await app.expectVisible({ text: 'Second window' });
        for (const text of ['App', 'Toast', 'First window']) await app.expectNotVisible({ text });
      },
    ));

  it('is the app under an overlay that says it is modal', () =>
    onScreen(
      ({ native: { Text, requireNativeComponent } }) => {
        const Overlay = requireNativeComponent<Record<string, unknown>>('RNSFullWindowOverlay');
        return (
          <>
            <Text>App</Text>
            <Overlay accessibilityContainerViewIsModal>
              <Text>Sheet</Text>
            </Overlay>
          </>
        );
      },
      async (app) => {
        await app.expectVisible({ text: 'Sheet' });
        await app.expectNotVisible({ text: 'App' });
      },
    ));

  it('is a tab that is not open, a screen under another, and a header switched off', () =>
    onScreen(
      ({ native: { Text, requireNativeComponent } }) => {
        const view = (name: string) => requireNativeComponent<Record<string, unknown>>(name);
        const [Stack, Screen, Header] = [
          view('RNSScreenStack'),
          view('RNSScreen'),
          view('RNSScreenStackHeaderConfig'),
        ];
        return (
          <>
            <Screen activityState={0}>
              <Text>Other tab</Text>
            </Screen>
            <Screen activityState={2}>
              <Stack>
                <Screen>
                  <Text>Under</Text>
                </Screen>
                <Screen>
                  <Header hidden>
                    <Text>Hidden title</Text>
                  </Header>
                  <Text>Top</Text>
                </Screen>
              </Stack>
            </Screen>
          </>
        );
      },
      async (app) => {
        await app.expectVisible({ text: 'Top' });
        for (const text of ['Other tab', 'Under', 'Hidden title'])
          await app.expectNotVisible({ text });
      },
    ));

  it('is waited for to go, and named when it stays', () =>
    onScreen(
      ({ React, native: { Text } }) => {
        const [there, setThere] = React.useState(true);
        React.useEffect(() => void setTimeout(() => setThere(false), 150), []);
        return (
          <>
            {there && <Text>Loading</Text>}
            <Text>Stays</Text>
          </>
        );
      },
      async (app) => {
        await app.expectNotVisible({ text: 'Loading' });
        await expect(app.expectNotVisible({ text: 'Stays' })).rejects.toThrow(
          'still visible: "Stays"',
        );
      },
    ));

  it('is everything while no app runs', async () => {
    expect(await driverFor(texts('Up')).isVisible({ text: 'Up' })).toBe(false);
  });
});

describe('what is below what', () => {
  it('goes by the order from the top down', () =>
    onScreen(texts('Today', 'Coffee', 'Yesterday'), async (app) => {
      await app.expectBelow({ text: 'Coffee' }, { text: 'Today' });
      await expect(app.expectBelow({ text: 'Today' }, { text: 'Coffee' })).rejects.toThrow(
        '"Today" is not below "Coffee"',
      );
    }));

  it('has a screen’s header above it all, and an outer screen’s above an inner one’s', () =>
    onScreen(
      ({ native: { Text, requireNativeComponent } }) => {
        const view = (name: string) => requireNativeComponent<Record<string, unknown>>(name);
        const [Screen, Header] = [view('RNSScreen'), view('RNSScreenStackHeaderConfig')];
        return (
          <Screen>
            <Screen>
              <Text>Body</Text>
              <Header>
                <Text>Inner title</Text>
              </Header>
            </Screen>
            <Header>
              <Text>Outer title</Text>
            </Header>
          </Screen>
        );
      },
      async (app) => {
        await app.expectBelow({ text: 'Inner title' }, { text: 'Outer title' });
        await app.expectBelow({ text: 'Body' }, { text: 'Inner title' });
        await expect(app.expectBelow({ text: 'Outer title' }, { text: 'Body' })).rejects.toThrow(
          '"Outer title" is not below "Body"',
        );
      },
    ));

  it('keeps a header that stands alone', () =>
    onScreen(
      ({ native: { Text, requireNativeComponent } }) => {
        const Header = requireNativeComponent<Record<string, unknown>>(
          'RNSScreenStackHeaderConfig',
        );
        return (
          <Header>
            <Text>Title</Text>
            <Text>Subtitle</Text>
          </Header>
        );
      },
      (app) => app.expectBelow({ text: 'Subtitle' }, { text: 'Title' }),
    ));
});

describe('a switch', () => {
  /** One of the system's, one the app draws itself, and one that only says how it is. */
  const Switches: Screen = ({ React, native: { Pressable, Switch, Text, View } }) => {
    const [system, setSystem] = React.useState(false);
    const [own, setOwn] = React.useState(false);
    return (
      <>
        <Switch accessibilityLabel="System" value={system} onValueChange={setSystem} />
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Own"
          accessibilityState={{ checked: own }}
          onPress={() => setOwn(!own)}
        />
        <View aria-label="Aria" aria-checked />
        <Text>{`${system} ${own}`}</Text>
      </>
    );
  };

  it('is flipped only when it is not yet as asked, with what the app then asks', () =>
    onScreen(Switches, async (app) => {
      const asked = jest.fn(async () => {});
      await app.setSwitch({ text: 'System' }, true, asked);
      await app.setSwitch({ text: 'Own' }, true, asked);
      await app.expectVisible({ text: 'true true' });
      expect(asked).toHaveBeenCalledTimes(2);
      await app.setSwitch({ text: 'System' }, true, asked);
      expect(asked).toHaveBeenCalledTimes(2);
    }));

  it('reads on or off, however it says so', () =>
    onScreen(Switches, async (app) => {
      await app.expectSwitch({ text: 'System' }, false);
      await app.expectSwitch({ text: 'Own' }, null);
      await app.expectSwitch({ text: 'Aria' }, true);
      await expect(app.expectSwitch({ text: 'System' }, true)).rejects.toThrow(
        'no switch "System" that is on',
      );
      await expect(app.expectSwitch({ text: 'Aria' }, false)).rejects.toThrow(
        'no switch "Aria" that is off',
      );
      await expect(app.expectSwitch({ text: 'Missing' }, null)).rejects.toThrow(
        /^no switch "Missing"\n/,
      );
    }));

  it('that does not take the flip fails the story', () =>
    onScreen(
      ({ native: { Switch } }) => <Switch accessibilityLabel="Stuck" value={false} />,
      async (app) => {
        await expect(app.setSwitch({ text: 'Stuck' }, true, async () => {})).rejects.toThrow(
          'no switch "Stuck" that is on',
        );
      },
    ));
});

describe('what a failure says', () => {
  it('has the requests, rejections and errors that came before it', () =>
    onScreen(texts('Home', 'Home '), async (app) => {
      await app.expectVisible({ text: 'Home' });
      phone().failed.push('500 localhost/graphql', '500 localhost/graphql');
      phone().uncaught.push('Error: lost');
      phone().reported.push('Error: seen');
      expect(app.screenText()).toBe(
        'on screen: Home | Home \nrequests a server refused: 500 localhost/graphql\nrejections the app left unhandled: Error: lost\nerrors the app reported: Error: seen',
      );
    }));
});
