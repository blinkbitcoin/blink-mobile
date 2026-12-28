/** Where keys go, and where they are lost. */
import type { TextInputProps } from 'react-native';
import { phone } from '../phone/phone';
import { above, freshPhone, onScreen, type Screen } from './test-app';

beforeEach(freshPhone);

/** Fields one under the other, each with its label, that say what they hold and what befell them. */
const fields = (...each: ({ label: string; start?: string } & TextInputProps)[]): Screen =>
  function Fields({ React, native: { Text, TextInput, View } }) {
    const [held, setHeld] = React.useState<Record<string, string>>(
      Object.fromEntries(each.map(({ label, start }) => [label, start ?? ''])),
    );
    const [sent, setSent] = React.useState('nothing');
    return (
      <>
        {each.map(({ label, start: _start, ...props }) => (
          <View key={label}>
            <Text>{label}</Text>
            <TextInput
              testID={label}
              value={held[label]}
              onChangeText={(text) => setHeld((before) => ({ ...before, [label]: text }))}
              onSubmitEditing={({ nativeEvent }) => setSent(nativeEvent.text)}
              {...props}
            />
          </View>
        ))}
        <Text>{each.map(({ label }) => `${label}=${held[label]}`).join(';')}</Text>
        <Text>{`Sent: "${sent}"`}</Text>
      </>
    );
  };
const reads = (text: string) => ({ pattern: text });
const onAndroid = () => phone().platform === 'android';

describe('typing', () => {
  it('goes to the field that was tapped, after what it holds', () =>
    onScreen(fields({ label: 'Name', start: 'Al' }, { label: 'Note' }), async (app) => {
      await app.type('ice', { id: 'Name' });
      await app.expectVisible(reads('Name=Alice;Note='));
    }));

  it('goes to the field under a label that was tapped, or in a box that was', () =>
    onScreen(
      ({ React, native: { Text, TextInput, View } }) => {
        const [first, setFirst] = React.useState('');
        const [second, setSecond] = React.useState('');
        return (
          <>
            <Text>Label</Text>
            <TextInput value={first} onChangeText={setFirst} />
            <View accessibilityLabel="Box">
              <TextInput value={second} onChangeText={setSecond} />
            </View>
            <Text>{`${first}/${second}`}</Text>
          </>
        );
      },
      async (app) => {
        await app.type('one', { text: 'Label' });
        await app.type('two', { text: 'Box' });
        await app.expectVisible({ text: 'one/two' });
      },
    ));

  it('goes on in the field in focus when none is named, and nothing to type clears it', () =>
    onScreen(fields({ label: 'Name' }, { label: 'Note' }), async (app) => {
      await app.type('one', { id: 'Note' });
      await app.type(' two', null);
      await app.expectVisible(reads('Name=;Note=one two'));
      await app.type('', null);
      await app.expectVisible(reads('Name=;Note='));
    }));

  it('goes to the only field there is, when nothing was tapped', () =>
    onScreen(fields({ label: 'Name' }), async (app) => {
      await app.expectVisible(reads('Name='));
      await app.typeFocused('Al');
      await app.expectVisible(reads('Name=Al'));
    }));

  it('goes to the field the app gave the keyboard as it came up', () =>
    onScreen(fields({ label: 'Name' }, { label: 'Note', autoFocus: true }), async (app) => {
      await app.expectVisible(reads('Name=;Note='));
      await app.typeFocused('x');
      await app.expectVisible(reads('Name=;Note=x'));
    }));

  it('stays with the field the app gave the keyboard before a tap on something else', () =>
    onScreen(
      above(
        fields({ label: 'Name' }, { label: 'Note', autoFocus: true }),
        ({ native: { Text } }) => <Text onPress={() => {}}>Elsewhere</Text>,
      ),
      async (app) => {
        await app.tap({ text: 'Elsewhere' });
        await app.typeFocused('x');
        await app.expectVisible(reads('Name=;Note=x'));
      },
    ));

  it('follows the keyboard when the app moves it to another field after the tap', () =>
    onScreen(
      ({ React, native: { Text, TextInput } }) => {
        const second = React.useRef<React.ComponentRef<typeof TextInput>>(null);
        const [first, setFirst] = React.useState('');
        const [text, setText] = React.useState('');
        return (
          <>
            <TextInput
              testID="first"
              value={first}
              onChangeText={setFirst}
              onPressIn={() => setTimeout(() => second.current?.focus(), 20)}
            />
            <TextInput ref={second} value={text} onChangeText={setText} />
            <Text>{`${first}/${text}`}</Text>
          </>
        );
      },
      async (app) => {
        await app.tap({ id: 'first' });
        await app.settleScreen();
        await app.typeFocused('x');
        await app.expectVisible({ text: '/x' });
      },
    ));

  it('with nothing in focus, goes to the first thing on an Android screen if that is a field', () =>
    onScreen(fields({ label: 'Name' }, { label: 'Note' }), async (app) => {
      await app.expectVisible(reads('Name=;Note='));
      await app.typeFocused('x');
      await app.expectVisible(reads(onAndroid() ? 'Name=x;Note=' : 'Name=;Note='));
      await app.erase();
      await app.expectVisible(reads('Name=;Note='));
    }));

  it('with nothing in focus, is lost when a button is what comes first', () =>
    onScreen(
      above(
        ({ native: { Pressable, Text } }) => (
          <>
            <Pressable onPress={() => {}}>
              <Text>Button</Text>
            </Pressable>
          </>
        ),
        fields({ label: 'Name', start: 'Al' }, { label: 'Note' }),
      ),
      async (app) => {
        await app.expectVisible({ text: 'Button' });
        await app.typeFocused('x');
        await app.erase();
        await app.submit();
        await app.expectVisible(reads('Name=Al;Note='));
      },
    ));

  it('with nothing in focus, passes texts and views by that take no focus', () =>
    onScreen(
      above(
        ({ native: { Text, TextInput } }) => (
          <>
            <TextInput editable={false} value="Fixed" />
            <Text>
              Words <Text onPress={() => {}}>and a link</Text>
            </Text>
            <Text accessible={false} onPress={() => {}}>
              Quiet
            </Text>
          </>
        ),
        fields({ label: 'Name' }, { label: 'Note' }),
      ),
      async (app) => {
        await app.expectVisible({ text: 'Fixed' });
        await app.typeFocused('x');
        await app.expectVisible(reads(onAndroid() ? 'Name=x;Note=' : 'Name=;Note='));
      },
    ));

  it.each([
    ['a text that takes a press', { onPress: () => {} }],
    ['a text that takes a long press', { onLongPress: () => {} }],
    ['a text that is one element for a screen reader', { accessible: true }],
  ])('with nothing in focus, is lost on %s', (_what, props) =>
    onScreen(
      above(
        ({ native: { Text } }) => (
          <>
            <Text {...props}>First</Text>
          </>
        ),
        fields({ label: 'Name' }, { label: 'Note' }),
      ),
      async (app) => {
        await app.expectVisible({ text: 'First' });
        await app.typeFocused('x');
        await app.expectVisible(reads('Name=;Note='));
      },
    ),
  );

  it('is lost while a dialog of the phone is over the field', () =>
    onScreen(
      ({ native, ...rest }) => {
        rest.React.useEffect(() => native.Alert.alert('Wait'), []);
        return fields({ label: 'Name', autoFocus: true })({ native, ...rest });
      },
      async (app) => {
        await app.expectVisible({ text: 'Wait' });
        await app.typeFocused('x');
        await app.tap({ text: 'OK' });
        await app.expectVisible(reads('Name='));
      },
    ));

  it('is lost when the field in focus went away with its screen', () =>
    onScreen(
      ({ React, native: { Text, TextInput, View } }) => {
        const [there, setThere] = React.useState(true);
        const [text, setText] = React.useState('');
        return (
          <>
            {there && <TextInput testID="field" value={text} onChangeText={setText} />}
            <View accessible>
              <Text onPress={() => setThere(false)}>Close</Text>
            </View>
            <Text>{`Holds ${text}`}</Text>
          </>
        );
      },
      async (app) => {
        await app.type('a', { id: 'field' });
        await app.tap({ text: 'Close' });
        await app.typeFocused('b');
        await app.expectVisible({ text: 'Holds a' });
      },
    ));

  it('means the computer by the name each phone has for it', () =>
    onScreen(fields({ label: 'Address' }), async (app) => {
      const typed = 'user@10.0.2.2';
      await app.type(typed, { id: 'Address' });
      await app.expectVisible({ text: typed });
      await app.expectVisible({ pattern: 'Address=user@10\\.0\\.2\\.2' });
      expect(app.screenText()).toContain(onAndroid() ? 'user@10.0.2.2' : 'user@localhost');
    }));

  it('ends with Enter, which sends what the field holds', () =>
    onScreen(fields({ label: 'Name' }), async (app) => {
      await app.type('Al', { id: 'Name' });
      await app.submit();
      await app.expectVisible({ text: 'Sent: "Al"' });
    }));

  it('ends with Enter in a field that keeps its own text', () =>
    onScreen(fields({ label: 'Name', value: undefined }), async (app) => {
      await app.tap({ id: 'Name' });
      await app.submit();
      await app.expectVisible({ text: 'Sent: ""' });
    }));

  it('does nothing before the app is started', async () => {
    const { driverFor } = jest.requireActual<typeof import('./test-app')>('./test-app');
    const app = driverFor(fields({ label: 'Name' }));
    await app.typeFocused('x');
    await app.erase();
    await app.submit();
    expect(app.screenText()).toBe('(the app is not running)');
  });
});

describe('a field that selects its text as it takes focus', () => {
  it('has its text replaced by the first key', () =>
    onScreen(fields({ label: 'Pin', start: '1234', selectTextOnFocus: true }), async (app) => {
      await app.type('98', { id: 'Pin' });
      await app.expectVisible(reads('Pin=98'));
    }));

  it('takes no more keys than its longest text', () =>
    onScreen(
      fields({ label: 'Pin', start: '1234', selectTextOnFocus: true, maxLength: 3 }),
      async (app) => {
        await app.type('98765', { id: 'Pin' });
        await app.expectVisible(reads('Pin=987'));
      },
    ));

  it('takes none when it cannot be edited', () =>
    onScreen(
      fields(
        { label: 'Pin', start: '1', selectTextOnFocus: true, editable: false },
        { label: 'Code', start: '2', selectTextOnFocus: true, readOnly: true },
      ),
      async (app) => {
        await app.type('9', { id: 'Pin' });
        await app.type('9', { id: 'Code' });
        await app.expectVisible(reads('Pin=1;Code=2'));
      },
    ));

  it('is told of every key, its selection and its end, as on a phone', async () => {
    const told: string[] = [];
    const say =
      (name: string) =>
      (event?: {
        nativeEvent?: { key?: string; text?: string; selection?: { start: number; end: number } };
      }) =>
        void told.push(
          [
            name,
            event?.nativeEvent?.key,
            event?.nativeEvent?.text,
            event?.nativeEvent?.selection?.end,
          ]
            .filter((part) => part !== undefined)
            .join(' '),
        );
    await onScreen(
      ({ native: { TextInput } }) => (
        <TextInput
          testID="own"
          defaultValue="old"
          selectTextOnFocus
          onFocus={say('focus') as never}
          onSelectionChange={say('selection') as never}
          onKeyPress={say('key') as never}
          onChange={say('change') as never}
          onEndEditing={say('end') as never}
          onBlur={say('blur') as never}
        />
      ),
      (app) => app.type('ab', { id: 'own' }),
    );
    expect(told).toEqual([
      'focus',
      'selection 3',
      'key a',
      'change a 1',
      'selection 1',
      'key b',
      'change ab 2',
      'selection 2',
      'end ab',
      'blur',
    ]);
  });

  it('starts empty when it holds nothing', () =>
    onScreen(
      ({ native: { Text, TextInput }, React }) => {
        const [text, setText] = React.useState('');
        return (
          <>
            <TextInput testID="own" selectTextOnFocus onChangeText={setText} />
            <Text>{`Holds ${text}`}</Text>
          </>
        );
      },
      async (app) => {
        await app.type('ab', { id: 'own' });
        await app.expectVisible({ text: 'Holds ab' });
      },
    ));
});
