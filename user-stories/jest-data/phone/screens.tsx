// react-native-screens' native half for a stack of screens. Its JavaScript is the real one and
// says which screens a stack holds; the phone shows the last of them, moves one in and the
// other out, and tells each screen so: that it is about to come into view or to leave it
// (onWillAppear, onWillDisappear) and, once the move is over, that it has (onAppear,
// onDisappear). React Native's Jest stand-in for a native view tells nobody anything, so an
// app that waits for a screen's transition to end would wait for ever.
import type React from 'react';
import { phone } from './phone';

type Told = 'onWillAppear' | 'onAppear' | 'onWillDisappear' | 'onDisappear';
type ScreenProps = React.PropsWithChildren<
  { activityState?: number; stackAnimation?: string; transitionDuration?: number } & Partial<
    Record<Told, (event: unknown) => void>
  >
>;
type NativeView<Props> = new (...args: never[]) => React.Component<Props>;

/**
 * How long each of the library's Android transitions runs, from its own animation files
 * (android/src/main/res, Android 13 on): any not named here is the default.
 */
const ANDROID_MS: Record<string, number> = {
  default: 450,
  none: 20,
  fade: 150,
  fade_from_bottom: 350,
  slide_from_bottom: 400,
  slide_from_right: 400,
  slide_from_left: 400,
  ios_from_right: 200,
  ios_from_left: 200,
};
/** An iPhone's own push, and the library's default for the animations it runs itself there. */
const IPHONE_PUSH_MS = 350;
const IPHONE_OWN_MS = 500;

/** How long the move takes. The first screen of a stack is there at once, on either phone. */
const transitionMs = (by: ScreenProps | null): number => {
  const { stackAnimation = 'default', transitionDuration = IPHONE_OWN_MS } = by ?? {
    stackAnimation: 'none',
  };
  if (phone().platform === 'android') return ANDROID_MS[stackAnimation] ?? ANDROID_MS.default;
  if (stackAnimation === 'none') return 0;
  return stackAnimation === 'default' ? IPHONE_PUSH_MS : transitionDuration;
};

type StackScreen = React.Component<ScreenProps> & {
  /** Stacks right inside this screen: what the screen is told, their top screens are told too. */
  readonly inside: Set<Stack>;
  /** On its way in or out: the move has begun and is not over. */
  readonly moving: boolean;
  /** Its place among the stack's screens, and whether the stack may show it. */
  position(): number;
  active(): boolean;
  move(to: 'in' | 'out', ms: number): void;
  tell(event: Told): void;
};
type Stack = {
  top: StackScreen | null;
  around: () => StackScreen | null;
  join(screen: StackScreen): void;
  leave(screen: StackScreen): void;
};
type Place = { stack: Stack; index: number };

/**
 * What the app gets from `requireNativeComponent`: React Native's own Jest stand-in for every
 * native view but a stack of screens and the screens in it.
 */
export const requireNativeComponent = () => {
  const { Children, cloneElement, createContext, createElement } = jest.requireActual(
    'react',
  ) as typeof React;
  const standIn = jest.requireActual('@react-native/jest-preset/jest/mocks/requireNativeComponent')
    .default as (name: string) => unknown;
  /** Where a screen is in the stack that holds it: null for a screen no stack holds (a tab's). */
  const PlaceInStack = createContext<Place | null>(null);
  /** The stack's screen a stack is right inside of, which takes it along when it moves. */
  const ScreenAround = createContext<StackScreen | null>(null);

  const screen = (name: string) => {
    const Base = standIn(name) as NativeView<ScreenProps>;
    return class Screen extends Base implements StackScreen {
      static contextType = PlaceInStack;
      readonly inside = new Set<Stack>();
      // What it was told last, as the library keeps it: it is told each thing once, and that
      // it leaves only after it was told that it comes.
      private coming = false;
      private shown = false;
      private mounted = false;
      private pending = new Set<unknown>();

      private place(): Place | null {
        return this.context as Place | null;
      }

      get moving(): boolean {
        return phone().running.moving.has(this);
      }

      /** Asked by the stack that holds it, so it has a place. */
      position(): number {
        return (this.place() as Place).index;
      }

      active(): boolean {
        return this.props.activityState !== 0;
      }

      componentDidMount(): void {
        this.mounted = true;
        this.place()?.stack.join(this);
      }

      /** A screen that is gone is told nothing. */
      componentWillUnmount(): void {
        this.mounted = false;
        this.forget();
        this.place()?.stack.leave(this);
      }

      private forget(): void {
        for (const timer of this.pending) clearTimeout(timer as never);
        this.pending.clear();
        phone().running.moving.delete(this);
      }

      /** Later, never during the call: the phone answers from another thread. */
      private later(ms: number, answer: () => void): void {
        const timer: unknown = setTimeout(() => {
          this.pending.delete(timer);
          answer();
        }, ms);
        this.pending.add(timer);
      }

      /**
       * A stack right inside a screen that is itself on its way says nothing of its own: the
       * screen around it is told, and that reaches the stack's top screen.
       */
      private own(event: Told): void {
        if (!this.place()?.stack.around()?.moving) this.tell(event);
      }

      move(to: 'in' | 'out', ms: number): void {
        if (!this.mounted) return;
        this.forget();
        phone().running.moving.add(this);
        this.later(0, () => this.own(to === 'in' ? 'onWillAppear' : 'onWillDisappear'));
        this.later(ms, () => {
          phone().running.moving.delete(this);
          this.own(to === 'in' ? 'onAppear' : 'onDisappear');
        });
      }

      tell(event: Told): void {
        if (!this.mounted) return;
        const due = {
          onWillAppear: !this.coming,
          onAppear: !this.shown,
          onWillDisappear: this.coming,
          onDisappear: this.shown,
        }[event];
        if (!due) return;
        if (event === 'onWillAppear' || event === 'onWillDisappear')
          this.coming = event === 'onWillAppear';
        else this.shown = event === 'onAppear';
        this.props[event]?.({
          nativeEvent: {},
          currentTarget: this,
          target: this,
          persist: () => {},
        });
        for (const stack of this.inside) stack.top?.tell(event);
      }

      render(): React.ReactNode {
        // What is in a screen is not in the screen's stack: a tab's screen in it is no stack's.
        return createElement(
          PlaceInStack.Provider,
          { value: null },
          createElement(
            ScreenAround.Provider,
            { value: this.place() ? this : null },
            super.render(),
          ),
        );
      }
    };
  };

  const stack = (name: string) => {
    const Base = standIn(name) as NativeView<React.PropsWithChildren>;
    return class StackOfScreens extends Base implements Stack {
      static contextType = ScreenAround;
      top: StackScreen | null = null;
      private readonly screens = new Set<StackScreen>();
      private readonly seen = new WeakSet<StackScreen>();
      private readonly places: Place[] = [];

      around(): StackScreen | null {
        return this.context as StackScreen | null;
      }

      join(screen: StackScreen): void {
        this.screens.add(screen);
      }

      leave(screen: StackScreen): void {
        this.screens.delete(screen);
      }

      componentDidMount(): void {
        this.around()?.inside.add(this);
        this.arrange();
      }

      componentDidUpdate(): void {
        this.arrange();
      }

      componentWillUnmount(): void {
        this.around()?.inside.delete(this);
      }

      /**
       * The stack shows the last of its screens it may show. When that is another one than
       * before, the one that was showing moves out and this one in, the leaving one told first.
       * A screen new to the stack says how it comes; back at one that was there, the one
       * leaving says how it goes.
       */
      private arrange(): void {
        const before = this.top;
        const known = new Set([...this.screens].filter((screen) => this.seen.has(screen)));
        for (const screen of this.screens) this.seen.add(screen);
        let top: StackScreen | null = null;
        for (const screen of this.screens)
          if (screen.active() && (top === null || screen.position() > top.position())) top = screen;
        if (top === before || top === null) return;
        this.top = top;
        const ms = transitionMs(before === null ? null : (known.has(top) ? before : top).props);
        before?.move('out', ms);
        top.move('in', ms);
      }

      render(): React.ReactNode {
        const drawn = super.render() as React.ReactElement;
        const placed = Children.map(this.props.children, (child, index) => {
          this.places[index] ??= { stack: this, index };
          return createElement(PlaceInStack.Provider, { value: this.places[index] }, child);
        });
        return cloneElement(drawn, undefined, placed);
      }
    };
  };

  const views: Record<string, unknown> = {
    RNSScreenStack: stack('RNSScreenStack'),
    RNSScreen: screen('RNSScreen'),
    // A screen presented as a modal is a view of its own on an iPhone.
    RNSModalScreen: screen('RNSModalScreen'),
  };
  return (name: string): unknown => views[name] ?? standIn(name);
};
