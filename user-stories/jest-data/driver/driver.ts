/**
 * The Jest data adapter's driver: carries out a story's actions on the app's element tree.
 *
 * "Data" because nothing is drawn. The app's real code runs in Node, React keeps the screen as
 * a tree of elements, and this driver reads that tree and calls the handlers a touch would
 * call. One method per action of story-contract's plan, each doing what the Maestro command
 * the same action compiles to does on an emulator.
 */
import { dirname, join } from 'node:path';
import {
  factoryReset,
  killApp,
  type PlayedServer,
  phone,
  type SystemDialog,
  setOnline,
} from '../phone/phone';
import { SCREEN } from '../phone/screen';
import { host as computer } from '../phone/system';
import { runFlowFile } from './maestro-flow';

/** What an element must read as, or the id it carries. A pattern covers the whole of it. */
/**
 * What a step points at. The plans are compiled for Android; where the app words a thing
 * another way on an iPhone, `iphone` is the wording there ("Google Drive", "Apple iCloud").
 */
export type Target = { text: string; iphone?: string } | { pattern: string } | { id: string };

type Host = {
  type: string;
  props: Record<string, unknown>;
  children: (Host | string)[];
  parent: Host | null;
  /** React's own record of the element, which leads to the components around it. */
  unstable_fiber?: Fiber | null;
};

type Fiber = {
  type: unknown;
  memoizedProps?: Record<string, unknown> | null;
  /** The component itself, when a class drew the element. */
  stateNode?: unknown;
  return: Fiber | null;
};

type Library = typeof import('@testing-library/react-native/pure');
type Direction = 'up' | 'down' | 'left' | 'right';

export type AppUnderTest = {
  /** The app's root component, required anew: every start is a new JavaScript runtime. */
  load: () => React.ComponentType;
  /** What reads as the way back on a screen, for a phone without a back key. */
  backButton: Target;
  /** Where the fixture service listens (`story-contract fixtures`). */
  fixturesUrl: string;
  /** The Maestro flow that follows each fixture on the phone: `contract.fixtureFlows`. */
  fixtureFlows: Record<string, string>;
  /**
   * Fixtures that are about the phone and not the backend, which the test carries out itself
   * and does not ask the fixture service for: a network fault, which on an emulator the
   * service's proxy applies and here the phone's own network does.
   */
  localFixtures?: Record<
    string,
    (params: Record<string, string>) => Record<string, string> | Promise<Record<string, string>>
  >;
  /**
   * The part of a fixture's request that is about the phone, carried out before the service
   * is asked: it gets the request and returns what is left of it for the service.
   */
  onPhone?: (name: string, params: Record<string, string>) => Record<string, string>;
  /** Whether the stand-ins send the app's backend requests through the story proxy. */
  throughProxy?: boolean;
  /** Outside hosts the app asks and does without when they do not answer. */
  unreachable: readonly string[];
  /** Outside hosts the app may reach: a host, or `.suffix` for every host under it. */
  reachable: readonly string[];
  /** GraphQL fields the app asks for that the backend under test does not have. */
  absentOnBackend: readonly string[];
  /** Outside addresses a local server answers for: the start of an address, to its stand-in. */
  standIns: Readonly<Record<string, string>>;
  /** Outside servers the test plays itself: the start of an address, to what answers there. */
  servers: Readonly<Record<string, PlayedServer>>;
  /** What the app's Firebase console sets in Remote Config, which a fetch brings to the phone. */
  remoteConfig: Readonly<Record<string, string>>;
  /**
   * What a link asks of the app that only its debug build does (a test login, a developer
   * switch), or null for a link every build takes the same way.
   */
  debugOnly: (link: string) => string | null;
};

/** A run may shorten every wait, to sort a large run's failures sooner (STORY_WAIT_CAP_MS). */
const CAP_MS = Number(process.env.STORY_WAIT_CAP_MS) || Number.POSITIVE_INFINITY;
/** How long a tap looks for its element, as Maestro's own limit. */
const LOOKUP_MS = 17000;
/** How long a check waits for the app to show something: the Maestro output's SHOW_MS. */
export const SHOW_MS = 15000;
/** How long a check right after a start waits: the Maestro output's START_MS. */
export const START_MS = 180000;
const POLL_MS = 50;
/**
 * How long Maestro watches the app after a touch before it goes on to the next command
 * (its Android driver's WINDOW_UPDATE_TIMEOUT_MS): what the app had timed to happen within
 * that has happened by then.
 */
const AFTER_TOUCH_MS = 750;
/** The longest a tap waits for a screen that keeps changing, as Maestro's own limit. */
const SETTLE_MS = 3000;
/** The size a control reports when a gesture needs it measured: as wide as the screen. */
const CONTROL = { x: 0, y: 0, width: SCREEN.width, height: 56 };
const DRAG = 'PanGestureHandler';
/** How much of the screen Maestro's swipe across it covers. */
const ACROSS = 0.8;
/** The bar react-native-screens draws along the top of a screen, whatever its place in the tree. */
const SCREEN_HEADER = 'RNSScreenStackHeaderConfig';
const STACK_SCREENS = ['RNSScreen', 'RNSModalScreen'];
/** About how many texts fit between the middle of a phone's screen and its edge. */
const HALF_A_SCREEN = 8;

const capped = (ms: number) => Math.min(ms, CAP_MS);

/**
 * The computer the phone's emulator runs on is `10.0.2.2` to an Android emulator and
 * `localhost` to an iPhone simulator. A plan is compiled for Android and names it the first
 * way, in what it looks for and in what it types; as an iPhone it means the second. What the
 * test setup itself wrote with the Android name (a fixture's user) reads the same on both, so
 * as an iPhone a text is looked for under either name.
 */
/**
 * A window of its own above the app's: a modal, and on an iPhone react-native-screens' overlay
 * over the whole window when it says it is modal, which hides the app under it from a test as
 * from a screen reader (`accessibilityContainerViewIsModal`).
 */
const aWindow = (host: Host): boolean =>
  host.type === 'Modal' ||
  (host.type === 'RNSFullWindowOverlay' && host.props.accessibilityContainerViewIsModal === true);

const ANDROID_HOST = /10(\\?)\.0\1\.2\1\.2/g;
const hostNamed = (text: string): string =>
  phone().platform === 'ios' ? text.replace(ANDROID_HOST, 'localhost') : text;

/** The wording a step looks for on the phone at hand. */
const wordingOf = (target: { text: string; iphone?: string }): string =>
  (phone().platform === 'ios' ? target.iphone : undefined) ?? target.text;

const describe = (target: Target): string => {
  if ('text' in target) return `"${wordingOf(target)}"`;
  return 'id' in target ? `id /${target.id}/` : `/${target.pattern}/`;
};

/** 2 for a match in the exact case, 1 in any case, 0 for none: Maestro's order of preference. */
const matcher = (target: Target): ((value: unknown) => 0 | 1 | 2) => {
  if ('text' in target) {
    const said = wordingOf(target);
    const wanted = [...new Set([hostNamed(said), said])];
    const folded = wanted.map((text) => text.toLowerCase());
    return (value) =>
      typeof value !== 'string'
        ? 0
        : wanted.includes(value)
          ? 2
          : folded.includes(value.toLowerCase())
            ? 1
            : 0;
  }
  const named = 'id' in target ? target.id : hostNamed(target.pattern);
  const source = 'id' in target || named === target.pattern ? named : `${named}|${target.pattern}`;
  const exact = new RegExp(`^(?:${source})$`, 's');
  const anyCase = new RegExp(`^(?:${source})$`, 'is');
  return (value) =>
    typeof value !== 'string' ? 0 : exact.test(value) ? 2 : anyCase.test(value) ? 1 : 0;
};

/**
 * An element's style as it is now. react-native-reanimated keeps what its animations have made
 * of a style beside the element under Jest (`jestAnimatedStyle`), and leaves `style` as it
 * began: the two together are what a phone draws, as the library's own test matcher reads them.
 */
const styleOf = (host: Host): Record<string, unknown> =>
  Object.assign(
    {},
    ...[host.props.style].flat(Number.POSITIVE_INFINITY as 1).filter(Boolean),
    (host.props.jestAnimatedStyle as { value?: Record<string, unknown> } | undefined)?.value,
  );

/** A drag gesture as react-native-gesture-handler keeps it, by either of its APIs. */
type Drag = {
  handlerTag: number;
  type?: string;
  handlerName?: string;
  config: Record<string, unknown>;
  detectorCallbacks?: { jsEventHandler?: (event: unknown) => void };
};
/** The library's registry: by tag, what its hooks made and what its builder did. */
type Registry = Record<'findGesture' | 'findHandler', (tag: number) => Drag | undefined>;

/** What an event of React Native's has on it to call, whatever it is about. */
const ignored = () => {};
const EVENT = { persist: ignored, preventDefault: ignored, stopPropagation: ignored };

/** The padding an element keeps free at its left and right edges. */
const padding = (host: Host): [number, number] => {
  const style = styleOf(host);
  const first = (...names: string[]) =>
    names.map((name) => style[name]).find((value) => typeof value === 'number') ?? 0;
  return [
    first('paddingLeft', 'paddingStart', 'paddingHorizontal', 'padding') as number,
    first('paddingRight', 'paddingEnd', 'paddingHorizontal', 'padding') as number,
  ];
};

/** Fully transparent: a spring that fades a view out ends a hair below nothing. */
const transparent = (host: Host): boolean => {
  const { opacity } = styleOf(host);
  return typeof opacity === 'number' && opacity <= 0;
};

/** Where an animation has put an element and how solid it is: what changes while one runs. */
const placeOf = (host: Host): string => {
  const { transform, opacity } = styleOf(host);
  return transform === undefined && opacity === undefined
    ? ''
    : JSON.stringify([transform, opacity]);
};

/** The roles React Native reports to Android as taking a click, whatever the view does with one. */
const CLICKED_ROLES = new Set(['button', 'imagebutton', 'togglebutton']);

/**
 * What Android reports as clickable, which Maestro prefers among matches: a view that takes a
 * press (React Native makes a focusable view clickable), a switch, a text field, and a view
 * of its own with the role of a button (a handle that is dragged, say). Never a plain text.
 */
const clickable = (host: Host): boolean =>
  (host.type === 'View' && host.props.focusable === true) ||
  host.type === 'TextInput' ||
  host.props.accessibilityRole === 'switch' ||
  host.props.role === 'switch' ||
  (CLICKED_ROLES.has(String(host.props.role ?? host.props.accessibilityRole)) &&
    (host.type !== 'Text' || host.parent?.type !== 'Text'));

/**
 * What Android lets take focus: a text field that can be edited, and a view or a text of its
 * own that React Native marks as focusable or as one element for a screen reader (a text that
 * takes a press is one, unless it says otherwise).
 */
const focusable = (host: Host): boolean => {
  const { props } = host;
  if (host.type === 'TextInput') return props.editable !== false;
  if (host.type === 'View') return props.focusable === true || props.accessible === true;
  if (host.type !== 'Text' || host.parent?.type === 'Text') return false;
  return Boolean(
    props.accessible ??
      (typeof props.onPress === 'function' || typeof props.onLongPress === 'function'),
  );
};

/** A text as the phone shows it: its own style may change its case. */
const textOf = (host: Host): string => {
  const text = host.children
    .map((child) => (typeof child === 'string' ? child : textOf(child)))
    .join('');
  const transform = styleOf(host).textTransform;
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize')
    return text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
  return text;
};

// The test's own waiting runs on the computer's clock and network, not the app's.
const sleep = (ms: number) => new Promise((resolve) => computer().setTimeout(resolve, ms));

export class Driver {
  private library: Library | null = null;
  private user: ReturnType<Library['userEvent']['setup']> | null = null;
  private focused: Host | null = null;
  /** The last tap landed where its target had been, on a screen that had moved on without it. */
  private missed = false;
  /** What the last tap pressed, for a failure's message. */
  private lastTap = '';
  /** How many times the phone's keyboard had moved when the last tap landed. */
  private keyboardMoves = 0;
  private startPending = false;
  /** When the last thing done to the app was done. */
  private actedAt = 0;
  /** The element the story last scrolled to, which is then in the middle of the screen. */
  private centred: Host | null = null;
  private readonly scrolled = new WeakMap<Host, number>();
  private readonly laidOut = new WeakSet<Host>();
  private readonly dialogHosts = new WeakMap<SystemDialog, Host[]>();
  /** What each fixture answered: `output.<fixture>` in a Maestro flow. */
  readonly outputs: Record<string, Record<string, string>> = {};

  constructor(private readonly app: AppUnderTest) {}

  get platform(): 'android' | 'ios' {
    return phone().platform;
  }

  // ---- the app's life on the phone

  /** Starts the app, after clearing its data when asked: Maestro's launchApp. */
  async launch({ clearState, stopApp }: { clearState: boolean; stopApp?: boolean }): Promise<void> {
    if (clearState) this.clearAppData();
    if (this.library && stopApp === false) {
      // Already running: brought back to the front.
      await this.appState('active');
      return;
    }
    // Maestro goes on from a tap only once the screen has stopped changing, so what the tap
    // set off (saving what was picked) has been answered before the app is stopped.
    if (this.library) await this.settled();
    await this.stop();
    phone().launchLink = null;
    // Started when the next action needs it. A fixture's flow usually starts the app again
    // with its own link straight away, and a start nobody looks at only costs time.
    this.startPending = true;
  }

  /** The app's process ends; what it stored stays. */
  async stop(): Promise<void> {
    this.startPending = false;
    if (!this.library) return;
    const { screen } = this.library;
    await screen.unmount();
    this.library = null;
    this.user = null;
    this.focused = null;
    this.centred = null;
    killApp();
  }

  /** A link opened on the phone: delivered to the running app, or what a stopped app starts with. */
  async openLink(url: string): Promise<void> {
    // A release build takes a link made for the debug build as one it does not know: it opens
    // and does nothing, and the story would go on without what the link was to set up.
    const asks = phone().build === 'release' ? this.app.debugOnly(url) : null;
    if (asks)
      throw new Error(
        `${url.split('?')[0]} is answered by a debug build of the app only (${asks}), and this story runs on a release build, which would take no notice of it`,
      );
    if (this.startPending) await this.start();
    if (!this.library) {
      phone().launchLink = url;
      await this.start();
      return;
    }
    // The system takes a moment to hand a link to an app that is running: what the app was in
    // the middle of when the link was sent is done by the time it arrives.
    await this.settled();
    for (const listener of [...phone().running.linkListeners]) listener({ url });
    await this.settle();
  }

  /** The Home key: the app goes to the background and stays there until it is opened again. */
  async background(): Promise<void> {
    await this.appState('background');
  }

  /**
   * Back: Android's back key. An iPhone has none (Maestro's `back` does nothing there), so the
   * step is what a person does to go back on one: the screen's back button; with a sheet or
   * dialog up, a drag down or a tap beside it, which asks the window to close as Android's key
   * does; with neither, a swipe from the left edge, which the stack answers unless the screen
   * switched the gesture off. A story about the swipe itself says so, and the back button is
   * then left alone; and one that stands before a prompt an iPhone closes by a button alone
   * names the button.
   */
  async back({ iphone }: { iphone?: 'swipe' | { tap: string } } = {}): Promise<void> {
    if (typeof iphone === 'object' && this.platform === 'ios')
      return this.tap({ text: iphone.tap });
    // The key goes to whatever is on top when it is pressed, and nothing says what that should
    // be: it is pressed once what was done last has played out, a sheet the app was about to
    // open included.
    if (this.library) await this.playedOut();
    const dialog = phone().running.dialogs.at(-1);
    if (dialog?.cancelable) {
      // What the phone lets a person close goes first: by Back, or on an iPhone by the
      // sheet's own close button.
      phone().running.dialogs.pop();
      await this.interact(async () => dialog.onDismiss?.());
      return;
    }
    if (this.platform === 'ios') {
      await this.settled();
      if (iphone !== 'swipe' && this.find(this.app.backButton)) {
        await this.tap(this.app.backButton);
        return;
      }
      if (dialog) return;
      const sheet = this.windowOnTop();
      if (sheet) {
        if (typeof sheet.props.onRequestClose === 'function')
          (sheet.props.onRequestClose as () => void)();
        await this.settle();
        return;
      }
      const screen = this.onScreen().findLast((host) => STACK_SCREENS.includes(host.type));
      if (
        screen &&
        screen.props.gestureEnabled !== false &&
        typeof screen.props.onDismissed === 'function'
      ) {
        (screen.props.onDismissed as (event: unknown) => void)({
          nativeEvent: { dismissCount: 1 },
        });
        await this.settle();
      }
      return;
    }
    // Back does nothing to a dialog the app did not let it close.
    if (dialog) return;
    // A person presses the key once what they did last has played out: a sheet on its way out
    // is gone by then.
    await this.settled();
    // A window over the app's takes the key, and the app under it never hears of it: Android
    // asks the window to close.
    const over = this.windowOnTop();
    if (over) {
      if (typeof over.props.onRequestClose === 'function')
        (over.props.onRequestClose as () => void)();
      await this.settle();
      return;
    }
    const { DeviceEventEmitter } = jest.requireActual('react-native');
    DeviceEventEmitter.emit('hardwareBackPress');
    await this.settle();
  }

  async setNetwork({ online }: { online: boolean }): Promise<void> {
    setOnline(online);
  }

  setLocation(latitude: number, longitude: number): void {
    phone().location = { latitude, longitude };
  }

  /**
   * A story's wait. Maestro ends every command by waiting for the screen to stop changing, so
   * the wait starts once what was done before it has played out: what a text typed last
   * brought up is there, and has come to rest, before the time asked for begins.
   */
  async wait(ms: number): Promise<void> {
    if (this.library) await this.settled();
    await this.delay(ms);
  }

  /** Time passing and nothing else: the pause between the taps of one Maestro command. */
  async delay(ms: number): Promise<void> {
    if (this.library) await this.pause(ms);
    else await sleep(ms);
  }

  /** There is no keyboard on the virtual phone, so nothing it could cover. */
  async hideKeyboard(): Promise<void> {}

  // ---- fixtures

  /** Asks the fixture service, and keeps its answer as Maestro's fixture script does. */
  async fixture(name: string, params: Record<string, string>): Promise<void> {
    const local = this.app.localFixtures?.[name];
    if (local) {
      this.outputs[name] = await local(params);
      return;
    }
    const asked = this.app.onPhone?.(name, params) ?? params;
    const response = await computer().fetch(`${this.app.fixturesUrl}/fixture`, {
      method: 'POST',
      // Not kept for the next call: by then the service may be closing it, which resets the call.
      headers: { 'Content-Type': 'application/json', Connection: 'close' },
      body: JSON.stringify({ name, params: asked }),
    });
    const body = await response.text();
    if (response.status !== 200)
      throw new Error(`story fixture "${name}" failed (${response.status}): ${body}`);
    this.outputs[name] = JSON.parse(body);
  }

  /** A fixture, then its flow on the phone: the same Maestro file the emulator runs. */
  async runFixture(name: string, params: Record<string, string>): Promise<void> {
    await this.fixture(name, params);
    const flow = this.app.fixtureFlows[name];
    if (flow) await runFlowFile(this, flow);
  }

  async setDevSwitch(name: string, on: boolean): Promise<void> {
    await this.runFixture('dev-switch', { name, on: String(on) });
  }

  // ---- what a person does

  async tap(target: Target): Promise<void> {
    await this.waitFor(target, LOOKUP_MS);
    // As Maestro does before it taps: wait until the screen has stopped changing. A row that is
    // drawn again while a finger is on it loses the press.
    const atRest = await this.settled();
    let host = this.find(target);
    // A control that is greyed out while its screen comes up is not pressed yet: a person
    // waits for it to come alive. For as long as a tap waits for a screen to settle; a control
    // that stays greyed out is then pressed as it is, and does nothing.
    const until = Date.now() + capped(SETTLE_MS);
    while (host && this.greyedOut(host) && Date.now() < until) {
      await this.pause();
      host = this.find(target);
    }
    this.missed = host === null;
    this.keyboardMoves = phone().running.keyboard.moves;
    if (!host) {
      // As Maestro does when what it found has gone by the time the screen is at rest: it taps
      // the place where it was. A screen that moved on by itself has something else there,
      // which this finger does not press, and no field takes the keys typed next.
      this.focused = null;
      this.lastTap = `${describe(target)} had left the screen, nothing pressed`;
      return;
    }
    this.focused = host;
    this.lastTap = `${describe(target)} on ${this.takerOf(host)}${atRest ? '' : ', the screen still changing'}`;
    // The system's own switch turns over under a finger and reports the change; no press of it
    // reaches the app.
    const { onChange } = host.props;
    if (this.switchState(host) !== null && typeof onChange === 'function') {
      if (this.enabled(host)) await this.flip(host, !this.switchState(host));
    } else await this.press(host);
    if (!this.onScreen().includes(host)) this.lastTap += ', gone after the press';
  }

  /** What takes a press on an element: the nearest thing around it that listens for one. */
  private takerOf(host: Host): string {
    const listens = ['onPress', 'onClick', 'onResponderRelease', 'onStartShouldSetResponder'];
    for (let at: Host | null = this.landsOn(host); at; at = at.parent)
      if (listens.some((name) => typeof at?.props[name] === 'function'))
        return `${at.type}${this.enabled(at) ? '' : ' (disabled)'}`;
    return 'nothing that takes a press';
  }

  /** Types into the field tapped, or the one in focus. Nothing to type clears it. */
  async type(text: string, target: Target | null): Promise<void> {
    if (target) await this.tap(target);
    // Maestro goes on from a tap only once the screen has stopped changing, so what it types
    // goes to the field the tap brought up: a sheet has slid away and the next screen is there.
    else await this.settled();
    if (text === '') await this.erase();
    else await this.typeFocused(hostNamed(text));
  }

  /**
   * Keys go to the field that has the keyboard, and nowhere when none has it: Maestro types
   * blind, and its inputText, eraseText and Enter pass with no field to take them.
   */
  async typeFocused(text: string): Promise<void> {
    if (this.missed) return;
    const field = this.focusedField() ?? (await this.focusedByAKey());
    if (!field) return;
    // A field that selects its text as it takes focus has all of it selected when the first
    // key comes, and a key typed over a selection takes its place.
    if (field.props.selectTextOnFocus === true)
      await this.interact(() => this.typeOver(field, text));
    else await this.interact(() => this.need(this.user).type(field as never, text));
  }

  async erase(): Promise<void> {
    const field = this.focusedField() ?? (await this.focusedByAKey());
    if (!field) return;
    await this.interact(() => this.need(this.user).clear(field as never));
  }

  /** The keyboard's Enter key, on the field in focus. */
  async submit(): Promise<void> {
    const field = this.focusedField();
    if (!field) return;
    const { fireEvent } = this.need(this.library);
    await this.interact(async () =>
      fireEvent(field as never, 'submitEditing', {
        nativeEvent: { text: field.props.value ?? '' },
      }),
    );
  }

  /** Scrolls until the target is on screen, drawing more of a long list on the way. */
  async scroll(until: Target | null, direction: Direction = 'down'): Promise<void> {
    if (this.startPending) await this.start();
    if (until === null) {
      await this.scrollBy(direction);
      return;
    }
    const deadline = Date.now() + capped(60000);
    while (!this.find(until)) {
      if (Date.now() > deadline)
        throw new Error(`not on screen after scrolling: ${describe(until)}\n${this.screenText()}`);
      await this.scrollBy(direction);
      await this.pause();
    }
    // As the Maestro flow scrolls: until it is on screen, and then to the middle of it.
    this.centred = null;
    this.centred = this.find(until);
  }

  /**
   * A swipe across the screen goes to what is on top: a window over the app's when there is
   * one. A view there that follows a finger takes it (a sheet pulled down); or else it moves
   * what scrolls there, and pulled down from the top, a list that refreshes does. A swipe on an
   * element is that element's own gesture.
   */
  async swipe(from: Target | null, direction: Direction): Promise<void> {
    if (this.startPending) await this.start();
    // A swipe with no element named goes to whatever is on top when the finger comes down, and
    // nothing says what that should be: as with the Back key, it comes once what was done last
    // has played out. Maestro ends the command before it by waiting for the screen to stop
    // changing, so a sheet the last tap closed is gone and the screen under it takes the swipe.
    if (from === null && this.library) await this.playedOut();
    // A finger on an element with a drag of its own moves that; anywhere else it moves the page.
    const on = from === null ? null : await this.waitFor(from, LOOKUP_MS);
    if (on && (await this.drag(on, direction))) return;
    if (await this.dragAcross(direction, on)) return;
    if (!on && (await this.dragOnTop(direction))) return;
    if (direction === 'down') {
      // A list is told how to refresh either itself (`onRefresh`) or by the refresh control it
      // is given (`refreshControl`, as a plain scroll view is): pulled down, either refreshes.
      const refreshOf = (host: Host): unknown =>
        host.props.onRefresh ??
        (host.props.refreshControl as { props?: { onRefresh?: unknown } } | undefined)?.props
          ?.onRefresh;
      const refreshable = this.onTop().find((host) => typeof refreshOf(host) === 'function');
      if (refreshable) {
        (refreshOf(refreshable) as () => void)();
        await this.settle();
        return;
      }
    }
    if ((direction === 'left' || direction === 'right') && (await this.dragLoose(direction)))
      return;
    // A finger moving up brings what is below onto the screen, and so on.
    const reveals: Record<Direction, Direction> = {
      up: 'down',
      down: 'up',
      left: 'right',
      right: 'left',
    };
    await this.scrollBy(reveals[direction]);
  }

  /** Flips the switch unless it is already as asked, does what the app then asks, and checks it. */
  async setSwitch(target: Target, on: boolean, after: () => Promise<void>): Promise<void> {
    await this.waitForSwitch(target, null);
    // As the Maestro flow decides whether to flip it: by how the switch reads once the screen
    // has stopped changing. One whose setting is still on its way from the backend reads off.
    await this.settled();
    const found = await this.waitForSwitch(target, null);
    if (this.switchState(found) !== on) {
      await this.flip(found, on);
      await after();
    }
    await this.waitForSwitch(target, on);
  }

  // ---- what a person sees

  /** In any case: the Maestro output only warns when the screen has the text in another case. */
  async expectVisible(target: Target, timeoutMs = SHOW_MS): Promise<void> {
    await this.waitFor(target, timeoutMs);
  }

  async expectNotVisible(target: Target, timeoutMs = LOOKUP_MS): Promise<void> {
    if (this.startPending) await this.start();
    const until = Date.now() + capped(timeoutMs);
    while (this.find(target)) {
      if (Date.now() > until)
        throw new Error(`still visible: ${describe(target)}\n${this.screenText()}`);
      await this.pause();
    }
  }

  /** Whether it is on screen now, once the screen has stopped changing: a Maestro `when`. */
  async isVisible(target: Target): Promise<boolean> {
    if (this.startPending) await this.start();
    if (!this.library) return false;
    await this.settled();
    return this.find(target) !== null;
  }

  /**
   * The target comes after the anchor. Nothing is drawn here, so "below" is the order from the
   * top of the screen down: the order of the tree, which is lower on a screen laid out top to
   * bottom, with a screen's header first, since that is drawn along its top wherever it is in
   * the tree.
   */
  async expectBelow(target: Target, anchor: Target): Promise<void> {
    const until = Date.now() + capped(SHOW_MS);
    for (;;) {
      await this.waitFor(anchor, SHOW_MS);
      const all = this.fromTheTop();
      const after = all.slice(all.indexOf(this.find(anchor) as Host) + 1);
      const matches = matcher(target);
      if (after.some((host) => this.scoreOf(host, target, matches) > 0)) return;
      if (Date.now() > until)
        throw new Error(
          `${describe(target)} is not below ${describe(anchor)}\n${this.screenText()}`,
        );
      await this.pause();
    }
  }

  async expectEnabled(target: Target, enabled: boolean): Promise<void> {
    const until = Date.now() + capped(LOOKUP_MS);
    for (;;) {
      const host = await this.waitFor(target, LOOKUP_MS);
      if (this.enabled(host) === enabled) return;
      if (Date.now() > until)
        throw new Error(
          `${describe(target)} is ${enabled ? 'disabled' : 'enabled'}\n${this.screenText()}`,
        );
      await this.pause();
    }
  }

  async expectSwitch(target: Target, on: boolean | null): Promise<void> {
    await this.waitForSwitch(target, on);
  }

  /** Lets what is moving on the screen come to rest: Maestro's waitForAnimationToEnd. */
  async settleScreen(): Promise<void> {
    if (this.startPending) await this.start();
    if (this.library) await this.settled();
  }

  /** What the screen reads, for a failure's message. */
  screenText(): string {
    if (!this.library) return '(the app is not running)';
    const lines = this.onScreen().flatMap((host) =>
      this.readings(host).filter(
        (reading): reading is string => typeof reading === 'string' && reading !== '',
      ),
    );
    const failed = [...new Set(phone().failed)].slice(-6);
    const uncaught = [...new Set(phone().uncaught)].slice(-6);
    const reported = [...new Set(phone().reported)].slice(-4);
    return `on screen: ${[...new Set(lines)].slice(0, 60).join(' | ')}${
      failed.length > 0 ? `\nrequests a server refused: ${failed.join(' | ')}` : ''
    }${uncaught.length > 0 ? `\nrejections the app left unhandled: ${uncaught.join(' | ')}` : ''}${
      reported.length > 0 ? `\nerrors the app reported: ${reported.join(' | ')}` : ''
    }${this.lastTap ? `\nlast tap: ${this.lastTap}` : ''}`;
  }

  // ---- inside: the app's process

  private clearAppData(): void {
    const keep = phone();
    factoryReset();
    // Clearing an Android app's data takes its keystore entries too; an iPhone's keychain
    // outlives the app.
    if (keep.platform === 'ios') phone().keychain = keep.keychain;
    // The person's password manager is not the app's: what it holds stays.
    phone().passwordManager = keep.passwordManager;
    phone().unreachable = new Set(this.app.unreachable);
    phone().reachable = [...this.app.reachable];
    phone().absent = [...this.app.absentOnBackend];
    phone().standIns = { ...this.app.standIns };
    phone().servers = { ...this.app.servers };
    phone().remoteConfig.console = { ...this.app.remoteConfig };
    phone().platform = keep.platform;
    // Clearing an app's data does not install another build of it, or change the phone.
    phone().build = keep.build;
    phone().attested = keep.attested;
    phone().biometrics = keep.biometrics;
    phone().camera = keep.camera;
    phone().photo = keep.photo;
    phone().nfc = keep.nfc;
    phone().faults = keep.faults;
    phone().throughProxy = this.app.throughProxy ?? false;
  }

  private async start(): Promise<void> {
    await this.stop();
    // Every start is a new JavaScript runtime, and the developer flag is the installed
    // build's: on in a debug build; off in a release build, whose bundle Metro wrote it into
    // as `false`. Nothing here compiles it in, so each module reads it as it loads.
    (globalThis as { __DEV__?: boolean }).__DEV__ = phone().build === 'debug';
    jest.resetModules();
    const library: Library = jest.requireActual('@testing-library/react-native/pure');
    const React = jest.requireActual('react');
    const App = this.app.load();
    this.library = library;
    this.user = library.userEvent.setup();
    await library.render(React.createElement(App));
    await this.settle();
  }

  private async appState(state: 'active' | 'background'): Promise<void> {
    if (this.startPending) await this.start();
    phone().running.appState = state;
    for (const listener of [...phone().running.appStateListeners]) listener(state);
    await this.settle();
  }

  private need<T>(value: T | null): T {
    if (!value) throw new Error('the app is not running: launch it first');
    return value;
  }

  private async interact(action: () => Promise<unknown>): Promise<void> {
    await action();
    await this.settle();
    this.actedAt = Date.now();
  }

  /**
   * What was done last has played out: all the app timed, when it was done, to happen within
   * the time Maestro watches the app after a touch has happened, and the screen is at rest.
   * A phone gives the app that time before the next key; here a story is never slower than
   * the app, so a key would land before a sheet the app opens a moment after a tap.
   */
  private async playedOut(): Promise<void> {
    const until = this.actedAt + AFTER_TOUCH_MS;
    const timed = () =>
      [...phone().running.due.values()].some((due) => due >= this.actedAt && due <= until);
    while (Date.now() < until && timed()) await this.pause();
    await this.settled();
  }

  /** Lets what the last action started reach the screen. */
  private async settle(): Promise<void> {
    await this.need(this.library).act(async () => {
      await sleep(0);
    });
  }

  private async pause(ms = POLL_MS): Promise<void> {
    await this.need(this.library).act(async () => {
      await sleep(ms);
    });
  }

  /**
   * Nothing asked of the backend is unanswered, and the screen is the same twice running: what
   * it reads, and where each element is, since one that slides or fades is still changing.
   */
  /** Waits for the screen to come to rest; false when it was still changing when the wait ran out. */
  private async settled(): Promise<boolean> {
    const began = Date.now();
    const until = began + capped(SETTLE_MS);
    let last: string | null = null;
    let wasIdle = false;
    for (;;) {
      const hosts = this.onScreen();
      const now = hosts
        .map(
          (host) =>
            `${host.type}:${this.readings(host).filter(Boolean).join('|')}:${placeOf(host)}`,
        )
        .join('\n');
      // A spinner is a screen still changing: what it stands for has not finished.
      const spinning = hosts.some(
        (host) => host.type === 'ActivityIndicator' && host.props.animating !== false,
      );
      // Unanswered requests are read twice running too: between an answer and what the app asks
      // next, or between its asking and the request leaving, there is a moment with none out.
      const idle = phone().running.requests.size === 0;
      // A screen the phone is moving in or out is a screen still changing, though nothing of
      // the move reaches the element tree.
      const moving = phone().running.moving.size > 0;
      if (idle && wasIdle && now === last && !spinning && !moving) return true;
      if (Date.now() > until) return false;
      wasIdle = idle;
      last = now;
      await this.pause();
    }
  }

  // ---- inside: touches

  private async press(host: Host): Promise<void> {
    const dialog = phone().running.dialogs.at(-1);
    if (dialog && this.dialogHosts.get(dialog)?.includes(host)) {
      // A button closes the dialog and tells the app; its title and message take no tap.
      const onPress = host.props.onPress as (() => void) | undefined;
      if (!onPress) return;
      phone().running.dialogs.pop();
      await this.interact(async () => onPress());
      return;
    }
    const landed = this.landsOn(host);
    await this.touch(landed);
    await this.interact(() => this.fingerOn(landed));
  }

  /**
   * A finger down on an element and up again, taken by the nearest thing around it that takes
   * a press. Both in one instant: a finger that stays down while time passes loses its press
   * when the app draws the element anew meanwhile, on a phone as here, and whether it does is
   * then a matter of chance (an app that asks its backend again and again redraws all along).
   */
  private async fingerOn(host: Host): Promise<void> {
    const { act } = this.need(this.library);
    const finger = {
      ...EVENT,
      nativeEvent: {
        identifier: 0,
        locationX: 0,
        locationY: 0,
        pageX: 0,
        pageY: 0,
        target: 0,
        timestamp: Date.now(),
        touches: [],
        changedTouches: [],
      },
      currentTarget: { measure: ignored },
      target: {},
    };
    for (let at: Host | null = host; at; at = at.parent) {
      const { props } = at;
      if (!this.takesTouches(at)) continue;
      // A text or a view of its own that listens for a press, or else a control, which React
      // Native asks whether it takes the finger and then tells of it going down and up.
      const own = ['onPressIn', 'onPressOut', 'onPress'];
      const listens = own.some((name) => typeof props[name] === 'function');
      const off =
        (at.type === 'Text' && props.disabled === true) ||
        (at.type === 'TextInput' && props.editable === false);
      const asks = props.onStartShouldSetResponder as (() => unknown) | undefined;
      const told =
        listens && !off
          ? own
          : typeof asks === 'function' && asks()
            ? ['onResponderGrant', 'onResponderRelease']
            : null;
      if (!told) continue;
      await act(async () => {
        for (const name of told)
          if (typeof props[name] === 'function')
            (props[name] as (event: unknown) => void)({
              ...finger,
              dispatchConfig: { registrationName: name },
            });
      });
      return;
    }
  }

  /** Whether `pointerEvents`, its own or that of what is around it, lets an element be touched. */
  private takesTouches(host: Host): boolean {
    if (['none', 'box-none'].includes(String(this.pointerEvents(host)))) return false;
    for (let at = host.parent; at; at = at.parent)
      if (['none', 'box-only'].includes(String(this.pointerEvents(at)))) return false;
    return true;
  }

  /**
   * A tap is a finger put down and lifted. An element that is the whole area of a drag
   * gesture takes it as that gesture does on a phone: the drag begins where the finger is,
   * the middle of the element, and fails when the finger lifts without having moved.
   */
  private async touch(host: Host): Promise<void> {
    const gesture =
      (await this.dragReadyOn(host)) ?? (host.parent && (await this.dragReadyOn(host.parent)));
    if (!gesture || this.plain(gesture.config.enabled) === false) return;
    const { State } = jest.requireActual('react-native-gesture-handler');
    await this.sendGesture(gesture, 'right', [
      { state: State.BEGAN, oldState: State.UNDETERMINED, moved: 0 },
      { state: State.FAILED, oldState: State.BEGAN, moved: 0 },
    ]);
  }

  /**
   * What a finger on an element lands on. One that lets touches through (`pointerEvents` none)
   * never takes it: it goes to the sheet drawn over the same spot, which is a later child of
   * the same parent, or of a parent further out, laid over the whole of it. With no such sheet
   * it is the element's own, and reaches what is around it.
   */
  private landsOn(host: Host): Host {
    let through: Host | null = null;
    for (let at: Host | null = host; at && !through; at = at.parent)
      if (this.pointerEvents(at) === 'none') through = at;
    for (let at = through; at?.parent; at = at.parent) {
      const above = at.parent.children.slice(at.parent.children.indexOf(at) + 1);
      const sheet = above.findLast(
        (child): child is Host => typeof child !== 'string' && this.covers(child),
      );
      if (sheet) return sheet;
    }
    return host;
  }

  private pointerEvents(host: Host): unknown {
    return host.props.pointerEvents ?? styleOf(host).pointerEvents;
  }

  /** Laid over the whole of its parent, drawn, and taking touches itself. */
  private covers(host: Host): boolean {
    const style = styleOf(host);
    const events = this.pointerEvents(host);
    if (events === 'none' || events === 'box-none' || style.display === 'none') return false;
    if (style.position !== 'absolute') return false;
    return ['top', 'left', 'right', 'bottom'].every((edge) => style[edge] === 0);
  }

  /** The control an element is, or is part of: the nearest thing around it that takes a press. */
  private controlOf(host: Host): Host | null {
    for (let at: Host | null = host; at; at = at.parent)
      if (
        ['onStartShouldSetResponder', 'onPress'].some(
          (name) => typeof at?.props[name] === 'function',
        )
      )
        return at;
    return null;
  }

  /** Whether the control a press on this element reaches says it is disabled. */
  private greyedOut(host: Host): boolean {
    const control = this.controlOf(host);
    return control !== null && !this.enabled(control);
  }

  /**
   * Types into a field whose text is all selected: the first key replaces what it held, the
   * rest follow it. The events are the ones a phone's field sends, in its order: touched and
   * in focus, the selection, each key and the text it leaves, then the field is left, as at
   * the end of every typing here. A key past the field's longest text is pressed and changes
   * nothing; a field that is not editable takes none.
   */
  private async typeOver(field: Host, text: string): Promise<void> {
    const { act } = this.need(this.library);
    const { editable, readOnly, maxLength } = field.props;
    if (readOnly === true || (readOnly === undefined && editable === false)) return;
    const event = (nativeEvent: Record<string, unknown>) => ({
      ...EVENT,
      nativeEvent,
      currentTarget: {},
      target: {},
    });
    const send = async (name: string, payload: unknown): Promise<void> => {
      const handler = field.props[name];
      if (typeof handler === 'function')
        await act(async () => void (handler as (given: unknown) => void)(payload));
    };
    const select = (start: number, end: number) =>
      send('onSelectionChange', event({ selection: { start, end } }));
    const held = String(field.props.value ?? field.props.defaultValue ?? '');

    await send('onPressIn', event({}));
    await send('onFocus', event({ target: 0 }));
    await send('onPressOut', event({}));
    await select(0, held.length);
    let now = '';
    for (const key of text) {
      await send('onKeyPress', event({ key }));
      const next = now + key;
      if (typeof maxLength === 'number' && next.length > maxLength) continue;
      const end = { start: next.length, end: next.length };
      await send('onChange', event({ text: next, target: 0, eventCount: 0, selection: end }));
      await send('onChangeText', next);
      await select(end.start, end.end);
      // A field the app keeps the text of shows what the app made of the key.
      now = typeof field.props.value === 'string' ? field.props.value : next;
    }
    await send('onEndEditing', event({ text: now, target: 0 }));
    await send('onBlur', event({ target: 0 }));
  }

  /**
   * The field the keyboard types into, or null when no field has it. The app may move the
   * keyboard itself (a field that asks for it as it appears, or is handed it in code): where
   * it went since the last tap is where it is. Otherwise it is where that tap put it, or else
   * where the app put it before.
   */
  private focusedField(): Host | null {
    if (!this.library) return null;
    const all = this.onScreen();
    const { keyboard } = phone().running;
    const asked = keyboard.field
      ? (all.find(
          (host) =>
            host.type === 'TextInput' && host.unstable_fiber?.return?.stateNode === keyboard.field,
        ) ?? null)
      : null;
    if (asked && keyboard.moves !== this.keyboardMoves) return asked;
    return this.fieldAt(this.focused, all, asked);
  }

  /**
   * A key that arrives while nothing has focus: Android then gives focus to the first view on
   * the screen that can take it, top window first, in the order of the tree, and the key with
   * it. A text field there has the keyboard from then on; a button does nothing with a letter.
   * An iPhone gives focus to nothing, and the key is lost.
   */
  private async focusedByAKey(): Promise<Host | null> {
    if (!this.library || this.platform !== 'android') return null;
    const first = this.onTop().find(focusable);
    if (first?.type !== 'TextInput') return null;
    const field = first.unstable_fiber?.return?.stateNode as { focus?: () => void } | undefined;
    await this.interact(async () => field?.focus?.());
    return this.focusedField();
  }

  private fieldAt(host: Host | null, all: Host[], asked: Host | null): Host | null {
    if (host && host.type === 'TextInput' && all.includes(host)) return host;
    const fields = all.filter((candidate) => candidate.type === 'TextInput');
    if (!host || !all.includes(host)) return asked ?? (fields.length === 1 ? fields[0] : null);
    const inside = fields.find((candidate) => this.within(candidate, host));
    if (inside) return inside;
    return (
      all.slice(all.indexOf(host) + 1).find((candidate) => candidate.type === 'TextInput') ?? asked
    );
  }

  private within(host: Host, ancestor: Host): boolean {
    for (let at: Host | null = host; at; at = at.parent) if (at === ancestor) return true;
    return false;
  }

  private scrollables(): Host[] {
    return this.onTop().filter((host) => host.type === 'RCTScrollView');
  }

  /** Moves everything that scrolls one screen further, as a finger dragging the screen does. */
  private async scrollBy(direction: Direction): Promise<void> {
    const { fireEvent } = this.need(this.library);
    this.centred = null;
    const sideways = direction === 'left' || direction === 'right';
    const step = direction === 'down' || direction === 'right' ? 1 : -1;
    for (const list of this.scrollables()) {
      if (Boolean(list.props.horizontal) !== sideways) continue;
      const length = sideways ? SCREEN.width : SCREEN.height;
      const offset = Math.max(0, (this.scrolled.get(list) ?? 0) + step * length);
      this.scrolled.set(list, offset);
      const along = (value: number) => (sideways ? { x: value, y: 0 } : { x: 0, y: value });
      const size = (value: number) =>
        sideways ? { width: value, height: SCREEN.height } : { width: SCREEN.width, height: value };
      const nativeEvent = {
        contentOffset: along(offset),
        contentSize: size(offset + 2 * length),
        layoutMeasurement: size(length),
      };
      // One at a time, each taken in before the next: an event left unanswered keeps what the
      // app changes afterwards from being drawn until something else is touched.
      for (const event of ['scrollBeginDrag', 'scroll', 'scrollEndDrag', 'momentumScrollEnd'])
        await fireEvent(list as never, event, { ...EVENT, nativeEvent });
    }
    await this.settle();
  }

  /**
   * A finger dragged across the screen, as React Native's responder system hands it out: the
   * views under it are asked, the innermost first, whether they take a touch that has started
   * or one that moves, and the first to say yes gets the whole drag, up to its release.
   * Nothing is laid out here, so for a swipe across the screen every view on top counts as
   * under the finger.
   */
  private async dragAcross(direction: Direction, on: Host | null): Promise<boolean> {
    // A finger put on an element is on that element and on what is around it, and on nothing
    // else on the screen: only those are asked, the innermost first.
    const around: Host[] = [];
    for (let at = on; at; at = at.parent) around.push(at);
    // A swipe across the screen starts in the middle of it (Maestro's paths below), which a
    // strip along the top or bottom edge, and what is in it, is not under.
    const takers = (
      on
        ? around
        : this.onTop()
            .reverse()
            .filter((host) => !this.alongAnEdge(host))
    ).filter((host) => typeof host.props.onMoveShouldSetResponder === 'function');
    if (takers.length === 0) return false;
    // The path Maestro's swipe takes in each direction, in parts of the screen.
    const paths: Record<Direction, [number, number, number, number]> = {
      up: [0.5, 0.5, 0.5, 0.1],
      down: [0.5, 0.2, 0.5, 0.9],
      left: [0.9, 0.5, 0.1, 0.5],
      right: [0.1, 0.5, 0.9, 0.5],
    };
    const [fromX, fromY, toX, toY] = paths[direction];
    const STEPS = 8;
    const began = Date.now();
    const at = (step: number) => ({
      x: SCREEN.width * (fromX + ((toX - fromX) * step) / STEPS),
      y: SCREEN.height * (fromY + ((toY - fromY) * step) / STEPS),
      time: began + step * 16,
    });
    // One finger, as the responder system describes it to a view: where it went down, where it
    // was a moment ago and where it is now.
    const touch = (step: number, down: boolean) => {
      const [start, before, now] = [at(0), at(Math.max(0, step - 1)), at(step)];
      const finger = {
        identifier: 0,
        pageX: now.x,
        pageY: now.y,
        locationX: now.x,
        locationY: now.y,
        timestamp: now.time,
      };
      return {
        nativeEvent: { ...finger, touches: down ? [finger] : [], changedTouches: [finger] },
        touchHistory: {
          touchBank: [
            {
              touchActive: down,
              startPageX: start.x,
              startPageY: start.y,
              startTimeStamp: start.time,
              currentPageX: now.x,
              currentPageY: now.y,
              currentTimeStamp: now.time,
              previousPageX: before.x,
              previousPageY: before.y,
              previousTimeStamp: before.time,
            },
          ],
          numberActiveTouches: down ? 1 : 0,
          indexOfSingleActiveTouch: 0,
          mostRecentTimeStamp: now.time,
        },
        ...EVENT,
      };
    };
    const tell = (host: Host, handler: string, event: unknown): unknown =>
      typeof host.props[handler] === 'function'
        ? (host.props[handler] as (given: unknown) => unknown)(event)
        : undefined;

    for (const host of takers) {
      const atStart = tell(host, 'onStartShouldSetResponder', touch(0, true)) === true;
      if (!atStart && tell(host, 'onMoveShouldSetResponder', touch(1, true)) !== true) continue;
      await this.interact(async () => {
        tell(host, 'onResponderGrant', touch(atStart ? 0 : 1, true));
        if (atStart) tell(host, 'onResponderStart', touch(0, true));
        for (let step = 1; step <= STEPS; step += 1)
          tell(host, 'onResponderMove', touch(step, true));
        tell(host, 'onResponderEnd', touch(STEPS, false));
        tell(host, 'onResponderRelease', touch(STEPS, false));
      });
      return true;
    }
    return false;
  }

  /**
   * Whether an element is in a strip along the top or bottom edge of the screen: a view laid
   * over the others (`position: absolute`) that is pinned to one of the two edges and not the
   * other, with no height of its own, is as tall as what it holds and sits at that edge (a
   * message that slides in from the top, a bar along the bottom). Nothing is laid out here, so
   * this is read from the style, and such a strip is taken to end short of the middle.
   */
  private alongAnEdge(host: Host): boolean {
    // Up to the window it is in: a modal is laid out against the screen, wherever it is in the tree.
    for (let at: Host | null = host; at && at.type !== 'Modal'; at = at.parent) {
      const style = styleOf(at);
      if (style.position !== 'absolute' || style.height !== undefined) continue;
      if ((style.top === undefined) !== (style.bottom === undefined)) return true;
    }
    return false;
  }

  /**
   * A swipe on an element with a drag gesture of its own (react-native-gesture-handler): the
   * nearest one around it that starts when a finger moves this way gets the finger's path. A
   * control gets it from its middle to past the edge of the screen, as gesture-handler's own
   * test helper sends it; a page or a sheet, written with the builder, as far as Maestro's
   * swipe goes (`dragLoose`).
   */
  private async drag(host: Host, direction: Direction): Promise<boolean> {
    for (let at: Host | null = host; at; at = at.parent) {
      const gesture = await this.dragReadyOn(at);
      if (!gesture || !this.startsOn(gesture.config, direction)) continue;
      // A drag that is switched off does not move, as on a phone.
      if (this.plain(gesture.config.enabled) === false) return true;
      await this.sendDrag(gesture, direction, gesture.handlerName === DRAG ? ACROSS : 1);
      return true;
    }
    return false;
  }

  /**
   * A swipe across a window over the app's (a modal), where no view took the finger through
   * the responder system: a sheet there with a drag gesture of its own takes it, as it follows
   * a finger put anywhere on it. Every view fills its window here, so the finger is on the
   * sheet. The app's own window is left alone: a view with a drag there is one control among
   * the others, which a swipe across the screen may pass by, and a story names it instead.
   */
  private async dragOnTop(direction: Direction): Promise<boolean> {
    if (!this.windowOnTop()) return false;
    // A person swipes once what they did last has played out: a sheet on its way in is there.
    await this.settled();
    // The innermost first, as a finger reaches what is drawn last.
    for (const host of this.onTop().reverse()) {
      const gesture = this.dragOn(host);
      if (!gesture || this.plain(gesture.config.enabled) === false) continue;
      if (!this.startsOn(gesture.config, direction)) continue;
      await this.sendDrag(gesture, direction, 1);
      return true;
    }
    return false;
  }

  /**
   * The drag among the gestures attached to an element: those whose tags it carries (made with
   * the hooks, and kept in gesture-handler's own registry), and those of a detector
   * around it written with gesture-handler's builder API (`Gesture.Pan()`), which attaches
   * them to the element in native code and leaves no trace of them on it. The detector is one
   * of the components between the element and the next element out.
   */
  private dragOn(host: Host): Drag | undefined {
    const { registry } = this.gestures();
    const tags = Array.isArray(host.props.handlerTags) ? (host.props.handlerTags as number[]) : [];
    const attached = tags.map((tag) => registry.findGesture(tag));
    for (
      let fiber = host.unstable_fiber?.return;
      fiber && typeof fiber.type !== 'string';
      fiber = fiber.return
    ) {
      const built = fiber.memoizedProps?.gesture as { toGestureArray?: () => Drag[] } | undefined;
      if (typeof built?.toGestureArray === 'function') attached.push(...built.toGestureArray());
    }
    return attached.find((one) => one?.type === DRAG || one?.handlerName === DRAG);
  }

  /**
   * Whether a drag gesture starts when a finger moves across the screen this way, by
   * gesture-handler's own rule: it fails past a fail offset, starts past an active offset, and
   * with neither set starts on any move.
   */
  private startsOn(config: Record<string, unknown>, direction: Direction): boolean {
    const sideways = direction === 'left' || direction === 'right';
    const sign = direction === 'right' || direction === 'down' ? 1 : -1;
    const moved = { X: sideways ? sign * SCREEN.width : 0, Y: sideways ? 0 : sign * SCREEN.height };
    const edge = (name: string): number | null => {
      const value = this.plain(config[name]);
      return typeof value === 'number' ? value : null;
    };
    const past = (kind: 'failOffset' | 'activeOffset'): boolean | null => {
      let set = false;
      for (const axis of ['X', 'Y'] as const) {
        const [start, end] = [edge(`${kind}${axis}Start`), edge(`${kind}${axis}End`)];
        if (start !== null || end !== null) set = true;
        if ((start !== null && moved[axis] < start) || (end !== null && moved[axis] > end))
          return true;
      }
      return set ? false : null;
    };
    if (past('failOffset')) return false;
    // No active offset of its own: it starts once the finger has moved at all.
    return past('activeOffset') ?? true;
  }

  /** A setting that may be a plain value or one of Reanimated's shared values. */
  private plain(value: unknown): unknown {
    return value !== null && typeof value === 'object' && 'value' in value
      ? (value as { value: unknown }).value
      : value;
  }

  /**
   * A sideways swipe that names no element, or one outside any drag: a pager written with
   * gesture-handler's builder API (`Gesture.Pan()`), which leaves no trace of its gesture on
   * the elements. The newest such drag that is switched on and goes that way gets it, as the
   * screen on top is the newest.
   */
  private async dragLoose(direction: Direction): Promise<boolean> {
    if (this.scrollables().some((list) => Boolean(list.props.horizontal))) return false;
    const { registry, newest } = this.gestures();
    for (let tag = newest; tag > 0; tag -= 1) {
      const gesture = registry.findHandler(tag);
      if (gesture?.handlerName !== DRAG || this.plain(gesture.config.enabled) === false) continue;
      if (!this.startsOn(gesture.config, direction)) continue;
      // Maestro's swipe across the screen goes from a tenth in from one edge to a tenth in from
      // the other: four fifths of the width, which a carousel as wide as the screen takes as
      // one page. A whole width it takes as a page already turned, and turns a second.
      await this.sendDrag(gesture, direction, ACROSS);
      return true;
    }
    return false;
  }

  /**
   * The finger's whole path, from the middle of the element to past the edge of the screen, in
   * the events gesture-handler's native side sends: it begins, becomes active, moves, ends.
   * No move comes after the end, unlike from gesture-handler's own test helper: a gesture that
   * takes one as a move undoes what its end began.
   */
  private async sendDrag(gesture: Drag, direction: Direction, reach: number): Promise<void> {
    const { State } = jest.requireActual('react-native-gesture-handler');
    const sideways = direction === 'left' || direction === 'right';
    const sign = direction === 'right' || direction === 'down' ? 1 : -1;
    const whole = sign * reach * (sideways ? SCREEN.width : SCREEN.height);
    await this.sendGesture(gesture, direction, [
      { state: State.BEGAN, oldState: State.UNDETERMINED, moved: 0 },
      { state: State.ACTIVE, oldState: State.BEGAN, moved: 0 },
      { state: State.ACTIVE, moved: whole / 2 },
      { state: State.ACTIVE, moved: whole },
      { state: State.END, oldState: State.ACTIVE, moved: whole },
    ]);
  }

  /** A finger's states on a gesture, each with how far it has moved from the middle of the element. */
  private async sendGesture(
    gesture: Drag,
    direction: Direction,
    path: { state: number; oldState?: number; moved: number }[],
  ): Promise<void> {
    const { DeviceEventEmitter } = jest.requireActual('react-native');
    const sideways = direction === 'left' || direction === 'right';
    const sign = direction === 'right' || direction === 'down' ? 1 : -1;
    const at = (moved: number) => {
      const x = CONTROL.width / 2 + (sideways ? moved : 0);
      const y = CONTROL.height / 2 + (sideways ? 0 : moved);
      return {
        x,
        y,
        absoluteX: x,
        absoluteY: y,
        translationX: sideways ? moved : 0,
        translationY: sideways ? 0 : moved,
        velocityX: sideways && moved !== 0 ? sign * 1000 : 0,
        velocityY: !sideways && moved !== 0 ? sign * 1000 : 0,
        numberOfPointers: 1,
      };
    };
    const { handlerTag } = gesture;
    await this.interact(async () => {
      for (const { state, oldState, moved } of path) {
        const hook = gesture.detectorCallbacks?.jsEventHandler;
        if (hook) {
          // A gesture made with the hooks takes its events through its detector.
          hook({
            state,
            handlerTag,
            handlerData: at(moved),
            ...(oldState === undefined ? {} : { oldState }),
          });
        } else {
          const name =
            oldState === undefined ? 'onGestureHandlerEvent' : 'onGestureHandlerStateChange';
          DeviceEventEmitter.emit(name, {
            ...at(moved),
            state,
            handlerTag,
            ...(oldState === undefined ? {} : { oldState }),
          });
        }
      }
    });
  }

  /** gesture-handler's own registry of what is attached, in the copy the app loaded. */
  private gestures(): { registry: Registry; newest: number } {
    const handlers = join(dirname(require.resolve('react-native-gesture-handler')), 'handlers');
    const registry = jest.requireActual(join(handlers, 'handlersRegistry'));
    // Tags are handed out in order, so the next one bounds every gesture there is.
    const newest = jest.requireActual(join(handlers, 'getNextHandlerTag')).getNextHandlerTag() - 1;
    return { registry, newest };
  }

  /**
   * The drag of an element. A control's (made with the hooks) comes once it has been measured:
   * drawn anew, it has a new one. A page or a sheet, written with the builder, is not the size
   * of a control, and what size it is nothing here can say.
   */
  private async dragReadyOn(host: Host): Promise<Drag | undefined> {
    const drag = this.dragOn(host);
    if (drag?.type !== DRAG) return drag;
    await this.layOut(host);
    return this.dragOn(host);
  }

  /**
   * A phone has measured every view before a finger reaches it. Nothing is measured here, so
   * the views around a gesture that ask for their size get one before it starts.
   */
  private async layOut(detector: Host): Promise<void> {
    const { fireEvent } = this.need(this.library);
    // The control is as wide as the screen; a view inside it has what its parents' padding
    // leaves, so the middle of the control is the middle of what is inside it too.
    const asking = new Map<Host, typeof CONTROL>();
    const visit = (host: Host, box: typeof CONTROL): void => {
      if (typeof host.props.onLayout === 'function') asking.set(host, box);
      const [left, right] = padding(host);
      const inside = { ...box, x: left, width: Math.max(0, box.width - left - right) };
      for (const child of host.children) if (typeof child !== 'string') visit(child, inside);
    };
    visit(detector, CONTROL);
    for (let at = detector.parent, level = 0; at && level < 3; at = at.parent, level += 1)
      if (typeof at.props.onLayout === 'function') asking.set(at, CONTROL);
    const fresh = [...asking].filter(([host]) => !this.laidOut.has(host));
    if (fresh.length === 0) return;
    for (const [host, layout] of fresh) {
      this.laidOut.add(host);
      await fireEvent(host as never, 'layout', { ...EVENT, nativeEvent: { layout } });
    }
    await this.settle();
  }

  // ---- inside: reading the screen

  private async waitFor(target: Target, timeoutMs: number, atLeast: 1 | 2 = 1): Promise<Host> {
    if (this.startPending) await this.start();
    const until = Date.now() + capped(timeoutMs);
    for (;;) {
      const host = this.find(target, atLeast);
      if (host) return host;
      if (Date.now() > until)
        throw new Error(`not on screen: ${describe(target)}\n${this.screenText()}`);
      await this.pause();
    }
  }

  private scoreOf(host: Host, target: Target, matches: (value: unknown) => 0 | 1 | 2): number {
    const values = 'id' in target ? [host.props.testID, host.props.nativeID] : this.readings(host);
    return Math.max(0, ...values.map(matches));
  }

  /**
   * The element Maestro picks among several that match: one in the exact case before one in
   * another, never one with a match inside it (the innermost is what it points at), on Android
   * one that takes a click before one that does not, and then the first in reading order.
   */
  private find(target: Target, atLeast: 1 | 2 = 1): Host | null {
    const all = this.onScreen();
    const inView = this.leftByScroll(this.matching(target, atLeast, all), all);
    const clickFirst = phone().platform === 'android';
    return (clickFirst && inView.find(clickable)) || inView[0] || null;
  }

  /** The best matches among what is on screen, in reading order, each the innermost of its own. */
  private matching(target: Target, atLeast: 1 | 2, all: Host[]): Host[] {
    const matches = matcher(target);
    const found = new Map<Host, number>();
    for (const host of all) {
      const score = this.scoreOf(host, target, matches);
      if (score >= atLeast) found.set(host, score);
    }
    const best = Math.max(0, ...found.values());
    const around = new Set<Host>();
    for (const [host, score] of found) {
      if (score !== best) continue;
      for (let at = host.parent; at; at = at.parent) if (found.get(at) === best) around.add(at);
    }
    return [...found.keys()].filter((host) => found.get(host) === best && !around.has(host));
  }

  /**
   * The matches a scroll has left on the screen. A story that scrolled to an element has it in
   * the middle of the screen, as Maestro centres what it scrolls to, and what is far from it in
   * the same list has gone off the edge, where Maestro does not find it. Nothing is laid out
   * here, so how far is not known and it is counted in texts instead: a match with fewer than
   * HALF_A_SCREEN texts between it and the element is taken to be on the screen with it (a row
   * and the heading above it stay together), and failing any, the closest one is. A match
   * outside the list does not move with it.
   */
  private leftByScroll(matches: Host[], all: Host[]): Host[] {
    const { centred } = this;
    if (matches.length < 2 || !centred || !all.includes(centred)) return matches;
    // The list the story scrolled: the outermost one the element is in.
    let list: Host | null = null;
    for (let at = centred.parent; at; at = at.parent) if (at.type === 'RCTScrollView') list = at;
    if (!list) return matches;
    const inList = matches.filter((host) => this.within(host, list as Host));
    if (inList.length < 2) return matches;
    const from = all.indexOf(centred);
    const away = (host: Host): number => {
      const [first, last] = [all.indexOf(host), from].sort((one, other) => one - other);
      return all
        .slice(first + 1, last)
        .filter((between) => between.type === 'Text' && between.parent?.type !== 'Text').length;
    };
    const near = inList.filter((host) => away(host) < HALF_A_SCREEN);
    const kept =
      near.length > 0
        ? near
        : [inList.reduce((one, other) => (away(other) < away(one) ? other : one))];
    return matches.filter((host) => kept.includes(host) || !inList.includes(host));
  }

  /** What an element reads as to a person or a screen reader: its text, label, value, hint. */
  private readings(host: Host): unknown[] {
    const { props } = host;
    const readings: unknown[] = [props.accessibilityLabel, props['aria-label']];
    // A whole text, and a link inside one: Android gives a pressable part of a text a node of
    // its own, so a person can point at "the fee schedule" in a sentence.
    if (
      host.type === 'Text' &&
      (host.parent?.type !== 'Text' || typeof props.onPress === 'function')
    )
      readings.push(textOf(host));
    if (host.type === 'TextInput')
      readings.push(props.value, props.defaultValue, props.placeholder);
    return readings;
  }

  /**
   * Whether the phone keeps an element, and all in it, from what reads the screen for a test.
   * An iPhone gives a test the tree it gives a screen reader, so what is hidden from the one
   * (`accessibilityElementsHidden`, `aria-hidden`, what is beside a view that says it is modal)
   * is hidden from the other. Android gives a test every view it has laid out, those marked
   * not important for accessibility included (UiAutomator, which Maestro reads the screen
   * through, asks for them): nothing a screen reader is told hides a view there. Neither sees
   * what is not laid out at all.
   */
  private keptFromTests(host: Host): boolean {
    if (styleOf(host).display === 'none') return true;
    if (this.platform === 'android') return false;
    if (host.props['aria-hidden'] || host.props.accessibilityElementsHidden) return true;
    return (host.parent as Host).children.some(
      (beside) =>
        typeof beside !== 'string' &&
        beside !== host &&
        Boolean(beside.props['aria-modal'] ?? beside.props.accessibilityViewIsModal),
    );
  }

  /**
   * Every element a person could see, in reading order. One that is fully transparent is not
   * seen, nor is anything in it: how a message that slid away stays in the tree. A modal is a
   * window of its own above the app's, so while one is open the topmost one is the screen.
   */
  private onScreen(): Host[] {
    const { screen } = this.need(this.library);
    // A system dialog is a window of its own over the app: while it is up, it is the screen.
    const dialog = phone().running.dialogs.at(-1);
    if (dialog) return this.hostsOf(dialog);
    const seen: Host[] = [];
    let modal: { from: number; to: number } | null = null;
    const visit = (host: Host): void => {
      for (const child of this.shown(host)) {
        if (typeof child === 'string') continue;
        if (this.keptFromTests(child)) continue;
        if (transparent(child)) continue;
        const from = seen.length;
        seen.push(child);
        visit(child);
        if (aWindow(child) && (modal === null || from > modal.from))
          modal = { from, to: seen.length };
      }
    };
    visit(screen.container as unknown as Host);
    const top = modal as { from: number; to: number } | null;
    return top ? seen.slice(top.from, top.to) : seen;
  }

  /** The topmost window over the app's own, if one is up (`aWindow`). */
  private windowOnTop(): Host | null {
    return this.onScreen().findLast(aWindow) ?? null;
  }

  /** What a finger on the screen can reach: what the topmost window holds, or else the app's own. */
  private onTop(): Host[] {
    const over = this.windowOnTop();
    const all = this.onScreen();
    return over ? all.filter((host) => host !== over && this.within(host, over)) : all;
  }

  private hostsOf(dialog: SystemDialog): Host[] {
    const known = this.dialogHosts.get(dialog);
    if (known) return known;
    const text = (value: string, onPress?: () => void): Host => ({
      type: 'Text',
      props: onPress ? { onPress, accessibilityRole: 'button' } : {},
      children: [value],
      parent: null,
    });
    const hosts = [
      ...[dialog.title, dialog.message, ...(dialog.details ?? [])]
        .filter((value) => value !== '')
        .map((value) => text(value)),
      ...dialog.buttons.map((button) => text(button.text, button.onPress ?? (() => {}))),
    ];
    this.dialogHosts.set(dialog, hosts);
    return hosts;
  }

  /**
   * What is on screen from its top down: the order of the tree, but with each screen's header,
   * and all in it, ahead of the rest of that screen.
   */
  private fromTheTop(): Host[] {
    const headerOf = (host: Host): Host | null => {
      for (let at: Host | null = host; at; at = at.parent) if (at.type === SCREEN_HEADER) return at;
      return null;
    };
    const headers = new Map<Host, Host[]>();
    const rest: Host[] = [];
    for (const host of this.onScreen()) {
      const header = headerOf(host);
      if (!header) rest.push(host);
      else headers.set(header, [...(headers.get(header) ?? []), host]);
    }
    const ordered: Host[] = [];
    for (const host of rest) {
      // A screen comes before what is in it, so an outer screen's header is above an inner one's.
      for (const header of [...headers.keys()]) {
        if (!this.within(host, header.parent as Host)) continue;
        ordered.push(...(headers.get(header) as Host[]));
        headers.delete(header);
      }
      ordered.push(host);
    }
    return [...ordered, ...[...headers.values()].flat()];
  }

  /**
   * What of an element's children is in the window. react-native-screens takes a screen it is
   * told is inactive (`activityState` 0: a tab that is not the open one) out of the window,
   * views and all, and a stack of screens shows only its top one. A header it is told to hide
   * (`hidden`: the screen's `headerShown: false`) is not drawn either, nor are the buttons and
   * title it holds: an iPhone hides the navigation bar, Android takes the toolbar out.
   */
  private shown(host: Host): (Host | string)[] {
    const attached = host.children.filter(
      (child) =>
        typeof child === 'string' ||
        (child.type === 'RNSScreen'
          ? child.props.activityState !== 0
          : child.type !== SCREEN_HEADER || child.props.hidden !== true),
    );
    if (host.type !== 'RNSScreenStack') return attached;
    const screens = attached.filter(
      // A screen presented as a modal is a host of its own on an iPhone.
      (child): child is Host => typeof child !== 'string' && STACK_SCREENS.includes(child.type),
    );
    return screens.slice(-1);
  }

  /**
   * Whether an element says it is enabled: it and what is around it, up to the control it is
   * part of. What that control is in has its own say about itself only: a card that is
   * switched off as a button leaves the buttons in it as they are.
   */
  private enabled(host: Host): boolean {
    const control = this.controlOf(host);
    for (let at: Host | null = host; at; at = at.parent) {
      const { props } = at;
      const state = props.accessibilityState as { disabled?: boolean } | undefined;
      if (
        state?.disabled === true ||
        props['aria-disabled'] === true ||
        props.disabled === true ||
        (at.type === 'TextInput' && props.editable === false)
      )
        return false;
      if (at === control) return true;
    }
    return true;
  }

  // ---- inside: switches

  private switchState(host: Host): boolean | null {
    const state = host.props.accessibilityState as { checked?: unknown } | undefined;
    // React Native's own switch says it as `value` on an iPhone and as `on` on Android.
    const { value: held, on, 'aria-checked': aria } = host.props;
    for (const value of [held, on, state?.checked, aria])
      if (typeof value === 'boolean') return value;
    return null;
  }

  private async waitForSwitch(target: Target, on: boolean | null): Promise<Host> {
    if (this.startPending) await this.start();
    const matches = matcher(target);
    const until = Date.now() + capped(SHOW_MS);
    for (;;) {
      const found = this.onScreen().find((host) => {
        const state = this.switchState(host);
        if (state === null || (on !== null && state !== on)) return false;
        return this.scoreOf(host, target, matches) > 0;
      });
      if (found) return found;
      if (Date.now() > until)
        throw new Error(
          `no switch ${describe(target)}${on === null ? '' : on ? ' that is on' : ' that is off'}\n${this.screenText()}`,
        );
      await this.pause();
    }
  }

  private async flip(host: Host, on: boolean): Promise<void> {
    const { fireEvent } = this.need(this.library);
    // The system switch reports a change of value; one the app draws itself is pressed.
    if (typeof host.props.onChange === 'function') {
      await this.interact(async () =>
        fireEvent(host as never, 'change', { nativeEvent: { value: on, target: 0 } }),
      );
      return;
    }
    await this.press(host);
  }
}
