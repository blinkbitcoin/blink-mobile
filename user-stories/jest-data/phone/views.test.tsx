/*
 * What a phone does with the views an app puts on it, beyond keeping them: it says where they
 * are, moves its one keyboard between text fields, and says when a window is up or gone. The
 * libraries are imported by their own names, as the app imports them.
 */
import { BlurView } from '@react-native-community/blur';
import { act, render, screen } from '@testing-library/react-native';
import { createRef, useLayoutEffect, useState } from 'react';
import { Modal, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { Camera, CameraType } from 'react-native-camera-kit';
import MapView, { Callout, Circle, Marker } from 'react-native-maps';
import Animated, {
  getAnimatedStyle,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { CartesianChart, Line, useChartPressState } from 'victory-native';
import { factoryReset, phone } from './phone';
import { SCREEN } from './screen';
import { everyExportAView } from './views';

const FULL = { x: 0, y: 0, width: SCREEN.width, height: SCREEN.height };
type Field = React.ComponentRef<typeof TextInput>;
/** Long enough for what the phone answers "later" to have been said. */
const soon = () => act(async () => void (await new Promise((done) => setTimeout(done, 10))));

beforeEach(() => {
  factoryReset();
  phone().platform = Platform.OS as 'android' | 'ios';
});

describe('where a view is', () => {
  it.each([
    ['a view', View],
    ['a text', Text],
    ['a list', ScrollView],
    ['a text field', TextInput],
  ])('tells %s once it is there, and not before', async (_what, Shown) => {
    const told: unknown[] = [];
    const drawing = render(
      <Shown onLayout={({ nativeEvent }) => told.push({ ...nativeEvent.layout })} />,
    );
    expect(told).toEqual([]);
    await drawing;
    await soon();
    expect(told).toEqual([FULL]);
  });

  it('tells it in an event the app may keep', async () => {
    const kept: unknown[] = [];
    const keep = (event: { persist: () => void }) => {
      event.persist();
      kept.push(event);
    };
    await render(<TextInput autoFocus onLayout={keep} onFocus={keep} />);
    await soon();
    expect(kept).toHaveLength(2);
  });

  it('answers when the app measures one, later and not during the call', async () => {
    const view = createRef<React.ComponentRef<typeof View>>();
    await render(<View ref={view} />);
    const answers: Record<string, number[]> = {};
    const kept =
      (name: string) =>
      (...at: number[]) => {
        answers[name] = at;
      };
    view.current?.measure(kept('measure'));
    view.current?.measureInWindow(kept('measureInWindow'));
    view.current?.measureLayout(view.current, kept('measureLayout'));
    expect(answers).toEqual({});
    await soon();
    const { width, height } = SCREEN;
    expect(answers).toEqual({
      measure: [0, 0, width, height, 0, 0],
      measureInWindow: [0, 0, width, height],
      measureLayout: [0, 0, width, height],
    });
  });

  it('tells a view that is gone nothing, and answers it nothing', async () => {
    const said = jest.fn();
    const view = createRef<React.ComponentRef<typeof View>>();
    await render(<View ref={view} onLayout={said} />);
    view.current?.measure(said);
    said.mockClear();
    await screen.unmount();
    await soon();
    expect(said).not.toHaveBeenCalled();
  });
});

describe('the keyboard', () => {
  const heard: string[] = [];
  const field = (name: string) => ({
    testID: name,
    onFocus: () => void heard.push(`${name} has it`),
    onBlur: () => void heard.push(`${name} lost it`),
  });
  beforeEach(() => {
    heard.length = 0;
  });

  it('goes to a field that asks for it as it appears', async () => {
    const pin = createRef<Field>();
    await render(<TextInput ref={pin} autoFocus {...field('pin')} />);
    await soon();
    expect(pin.current?.isFocused()).toBe(true);
    expect(heard).toEqual(['pin has it']);
  });

  it('goes to no field that does not ask', async () => {
    const pin = createRef<Field>();
    await render(<TextInput ref={pin} {...field('pin')} />);
    await soon();
    expect(pin.current?.isFocused()).toBe(false);
    expect(phone().running.keyboard).toEqual({ field: null, moves: 0 });
  });

  it('leaves one field for another, and tells both', async () => {
    const [name, note] = [createRef<Field>(), createRef<Field>()];
    await render(
      <>
        <TextInput ref={name} {...field('name')} />
        <TextInput ref={note} {...field('note')} />
      </>,
    );
    name.current?.focus();
    note.current?.focus();
    expect(heard).toEqual([]);
    await soon();
    expect(heard).toEqual(['name has it', 'name lost it', 'note has it']);
    expect([name.current?.isFocused(), note.current?.isFocused()]).toEqual([false, true]);
    expect(phone().running.keyboard.moves).toBe(2);
  });

  it('goes away when the field that has it lets go, and only then', async () => {
    const [name, note] = [createRef<Field>(), createRef<Field>()];
    await render(
      <>
        <TextInput ref={name} {...field('name')} />
        <TextInput ref={note} {...field('note')} />
      </>,
    );
    name.current?.focus();
    note.current?.blur();
    expect(name.current?.isFocused()).toBe(true);
    name.current?.blur();
    expect(phone().running.keyboard).toEqual({ field: null, moves: 2 });
    await soon();
    expect(heard).toEqual(['name has it', 'name lost it']);
  });

  it('does not move for a field that has it already', async () => {
    const name = createRef<Field>();
    await render(<TextInput ref={name} {...field('name')} />);
    name.current?.focus();
    name.current?.focus();
    await soon();
    expect(heard).toEqual(['name has it']);
    expect(phone().running.keyboard.moves).toBe(1);
  });

  it('never goes to a field that cannot be edited', async () => {
    const amount = createRef<Field>();
    await render(<TextInput ref={amount} autoFocus editable={false} {...field('amount')} />);
    amount.current?.focus();
    await soon();
    expect(amount.current?.isFocused()).toBe(false);
    expect(heard).toEqual([]);
  });

  it('goes away with the field that had it, which is told nothing', async () => {
    await render(<TextInput autoFocus {...field('name')} />);
    heard.length = 0;
    await screen.unmount();
    await soon();
    expect(phone().running.keyboard).toEqual({ field: null, moves: 2 });
    expect(heard).toEqual([]);
  });

  it('stays where it is when another field goes', async () => {
    const name = createRef<Field>();
    const both = (note: boolean) => (
      <>
        <TextInput ref={name} autoFocus />
        {note ? <TextInput /> : null}
      </>
    );
    await render(both(true));
    await screen.rerender(both(false));
    expect(name.current?.isFocused()).toBe(true);
    expect(phone().running.keyboard.moves).toBe(1);
  });
});

describe('a window over the app', () => {
  const heard: string[] = [];
  const sheet = (visible?: boolean) => (
    <Modal
      visible={visible}
      onShow={() => void heard.push('up')}
      onDismiss={() => void heard.push('gone')}
    />
  );
  beforeEach(() => {
    heard.length = 0;
  });
  const GONE = Platform.OS === 'ios' ? ['gone'] : [];

  it('says when it is up, and only an iPhone when it is gone', async () => {
    await render(sheet(true));
    await soon();
    expect(heard).toEqual(['up']);
    await screen.rerender(sheet(false));
    await soon();
    expect(heard).toEqual(['up', ...GONE]);
  });

  it('is up unless it is told otherwise', async () => {
    await render(sheet());
    await soon();
    expect(heard).toEqual(['up']);
  });

  it('says nothing while it stays as it is', async () => {
    await render(sheet(false));
    await screen.rerender(sheet(false));
    await soon();
    expect(heard).toEqual([]);
  });

  it('says nothing of a window closed before it was up', async () => {
    // Opened and closed as one: a busy computer leaves no moment between the two.
    const Brief = () => {
      const [up, setUp] = useState(true);
      useLayoutEffect(() => setUp(false), []);
      return sheet(up);
    };
    await render(<Brief />);
    await soon();
    expect(heard).toEqual(GONE);
  });

  it('says nothing once the screen that had it is gone', async () => {
    await render(sheet(true));
    heard.length = 0;
    await screen.unmount();
    await soon();
    expect(heard).toEqual([]);
  });

  it('comes and goes the same for an app that does not listen', async () => {
    await render(<Modal visible />);
    await soon();
    await screen.rerender(<Modal visible={false} />);
    await soon();
    expect(screen.toJSON()).toBeNull();
  });
});

describe('an animation', () => {
  it('moves every view its style is on', async () => {
    let fade: { value: number } = { value: 0 };
    const Fading = ({ still = false }: { still?: boolean }) => {
      const opacity = useSharedValue(1);
      fade = opacity;
      const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
      return (
        <>
          <Animated.View testID="first" style={style} />
          <Animated.View testID="second" style={still ? null : style} />
        </>
      );
    };
    const styleOf = getAnimatedStyle as unknown as (view: unknown) => { opacity: number };
    const solid = () => ['first', 'second'].map((id) => styleOf(screen.getByTestId(id)).opacity);
    const fadeTo = async (value: number) => {
      await act(async () => {
        fade.value = value;
      });
      await soon();
    };
    await render(<Fading />);
    await fadeTo(0);
    expect(solid()).toEqual([0, 0]);
    // One that is given the style again after going without it is moved with the other again.
    await screen.rerender(<Fading still />);
    await screen.rerender(<Fading />);
    await fadeTo(0.5);
    expect(solid()).toEqual([0.5, 0.5]);
  });
});

describe('a library that only draws', () => {
  it('is a view with the props and children it is given', async () => {
    await render(
      <BlurView testID="blur" blurAmount={5}>
        <Text>under glass</Text>
      </BlurView>,
    );
    expect(screen.getByTestId('blur').props.blurAmount).toBe(5);
    expect(screen.getByText('under glass')).toBeOnTheScreen();
  });

  it('has parts, each a view of its own and the same one every time', () => {
    const { Sheet } = everyExportAView('sheets') as {
      Sheet: { Header: { displayName: string }; displayName: string; missing?: unknown };
    };
    expect(Sheet.Header.displayName).toBe('sheets.Sheet.Header');
    expect(Sheet.Header).toBe(Sheet.Header);
    expect(Sheet.displayName).toBe('sheets.Sheet');
    expect(Sheet.missing).toBeUndefined();
  });

  it('is no promise, and nothing but names is one of its exports', () => {
    const library = everyExportAView('sheets') as Record<string | symbol, unknown>;
    expect(library.then).toBeUndefined();
    expect(library[Symbol.iterator]).toBeUndefined();
    expect((library.Sheet as Record<symbol, unknown>)[Symbol.iterator]).toBeUndefined();
  });

  it('draws the price chart as a frame, with no point on it and no finger', async () => {
    const Chart = CartesianChart as unknown as React.ComponentType<{
      children: (given: { points: { y: unknown[] } }) => React.ReactNode;
    }>;
    const Drawn = Line as unknown as React.ComponentType;
    const Pressed = () => {
      const { isActive } = useChartPressState({ x: 0, y: { y: 0 } });
      return <Text>{isActive ? 'pressed' : 'untouched'}</Text>;
    };
    await render(
      <Chart>
        {({ points }) => (
          <>
            <Text>{points.y.length} points</Text>
            <Drawn />
            <Pressed />
          </>
        )}
      </Chart>,
    );
    expect(screen.getByTestId('cartesian-chart')).toHaveTextContent('0 pointsuntouched');
  });

  it('shows the map as its markers, which take what moves only the drawing', async () => {
    const map = createRef<React.ComponentRef<typeof MapView>>();
    const place = { latitude: 13.49, longitude: -89.38 };
    const marker = createRef<React.ComponentRef<typeof Marker>>();
    await render(
      <MapView ref={map}>
        <Marker ref={marker} accessibilityLabel="Hope House" coordinate={place}>
          <Callout>
            <Text>Hope House</Text>
          </Callout>
        </Marker>
        <Circle testID="around" center={place} radius={10} />
      </MapView>,
    );
    map.current?.animateToRegion({ ...place, latitudeDelta: 1, longitudeDelta: 1 });
    map.current?.animateCamera({ zoom: 3 });
    marker.current?.redraw();
    marker.current?.showCallout();
    marker.current?.hideCallout();
    expect(screen.getByLabelText('Hope House')).toHaveTextContent('Hope House');
    expect(screen.getByTestId('around')).toBeOnTheScreen();
  });
});

describe('the camera', () => {
  /** A scanner as the app has one: every reading it was given. */
  const scanner = async (more: Record<string, unknown> = {}) => {
    const read: unknown[] = [];
    const drawing = await render(
      <Camera
        cameraType={CameraType.Back}
        scanBarcode
        onReadCode={({ nativeEvent }) => void read.push(nativeEvent)}
        {...more}
      />,
    );
    return { read, drawing };
  };
  const pass = (ms: number) =>
    act(async () => void (await new Promise((done) => setTimeout(done, ms))));

  it('reads nothing while there is no code before it', async () => {
    const { read } = await scanner();
    await pass(30);
    expect(read).toEqual([]);
  });

  it('reads the code held before it', async () => {
    phone().camera.sees = () => 'a code';
    const { read } = await scanner();
    expect(read).toEqual([]);
    await pass(30);
    expect(read).toEqual([{ codeStringValue: 'a code', codeFormat: 'qr' }]);
  });

  it('reads it again and again, as often as each phone does or the app asks', async () => {
    phone().camera.sees = () => 'a code';
    const { read } = await scanner(Platform.OS === 'ios' ? { scanThrottleDelay: 100 } : {});
    await pass(350);
    expect(read.length).toBeGreaterThan(1);
  });

  it('looks anew each time', async () => {
    let seen: string | null = null;
    phone().camera.sees = () => seen;
    const { read } = await scanner({ scanThrottleDelay: 20 });
    await pass(30);
    expect(read).toEqual([]);
    seen = 'held up later';
    await pass(150);
    expect(read[0]).toMatchObject({ codeStringValue: 'held up later' });
  });

  it('reads no code for an app that asks for none', async () => {
    phone().camera.sees = () => 'a code';
    const { read } = await scanner({ scanBarcode: false });
    await pass(30);
    await render(<Camera cameraType={CameraType.Front} scanBarcode />);
    await pass(30);
    expect(read).toEqual([]);
  });

  it('is off once its view is gone', async () => {
    phone().camera.sees = () => 'a code';
    const { read, drawing } = await scanner({ scanThrottleDelay: 20 });
    await drawing.unmount();
    await pass(60);
    expect(read).toEqual([]);
  });
});
