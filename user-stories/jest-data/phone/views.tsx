// Libraries that only draw. Nothing is drawn in Jest, so each is a plain view that keeps its
// props and children, which is all a story can look for.
import type React from 'react';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { phone } from './phone';

type Props = React.PropsWithChildren<Record<string, unknown>>;

export const plainView = (name: string) => {
  const Plain = ({ children, ...props }: Props) => <View {...props}>{children}</View>;
  Plain.displayName = name;
  return Plain;
};

/**
 * A view made of named parts, as a library offers `Sheet.Header` beside `Sheet`: every part
 * is a view too. A part's name starts with a capital, which nothing React reads of a view does.
 */
const viewWithParts = (name: string): unknown =>
  new Proxy(plainView(name) as unknown as Record<string, unknown>, {
    get: (target, part, receiver) => {
      if (typeof part !== 'string' || part in target || !/^[A-Z]/.test(part))
        return Reflect.get(target, part, receiver);
      target[part] = viewWithParts(`${name}.${part}`);
      return target[part];
    },
  });

/** A module whose every export is a plain view, such as an icon set. */
export const everyExportAView = (library: string) =>
  new Proxy({ __esModule: true } as Record<string, unknown>, {
    get: (target, name) => {
      if (typeof name !== 'string' || name === 'then') return undefined;
      target[name] ??= viewWithParts(`${library}.${name}`);
      return target[name];
    },
  });

type CameraProps = Props & {
  scanBarcode?: boolean;
  scanThrottleDelay?: number;
  onReadCode?: (event: { nativeEvent: { codeStringValue: string; codeFormat: string } }) => void;
};
/** How often the camera looks for a code, and how soon after it opens. */
const LOOK_MS = 100;
const FIRST_LOOK_MS = 10;

/**
 * The camera: a view that gives the app the code held before it (phone().camera), time and
 * again for as long as it is there, as react-native-camera-kit does. Between two readings it
 * waits as long as the app asks (scanThrottleDelay); an app that does not say waits two
 * seconds on an iPhone (CameraView.swift) and not at all on Android, where every look counts
 * (Camera.android.tsx passes -1, and QRCodeAnalyzer.kt then lets each one through).
 */
const Camera = (props: CameraProps) => {
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => {
    let lastRead = Number.NEGATIVE_INFINITY;
    const look = () => {
      const { scanBarcode, onReadCode, scanThrottleDelay = -1 } = latest.current;
      if (!scanBarcode || !onReadCode) return;
      const byDefault = phone().platform === 'ios' ? 2000 : 0;
      const pause = scanThrottleDelay < 0 ? byDefault : scanThrottleDelay;
      const code = phone().camera.sees();
      if (code === null || Date.now() - lastRead < pause) return;
      lastRead = Date.now();
      onReadCode({ nativeEvent: { codeStringValue: code, codeFormat: 'qr' } });
    };
    const first = setTimeout(look, FIRST_LOOK_MS);
    const others = setInterval(look, LOOK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(others);
    };
  }, []);
  const { children, ...rest } = props;
  return <View {...rest}>{children}</View>;
};
export const cameraKit = {
  __esModule: true,
  Camera,
  CameraType: { Back: 'back', Front: 'front' },
};

/** The price chart: its frame without the drawing, and no finger on it. */
export const chart = {
  __esModule: true,
  CartesianChart: ({
    children,
  }: {
    children: (args: { points: { y: unknown[] } }) => React.ReactNode;
  }) => <View testID="cartesian-chart">{children({ points: { y: [] } })}</View>,
  Line: () => null,
  useChartPressState: () => ({
    state: { x: { position: 0 }, y: { y: { value: { value: 0 }, position: 0 } } },
    isActive: false,
  }),
};

/**
 * The map: a frame holding its markers, which a story finds by their labels. Moving the
 * camera and redrawing a marker change only the drawing, so they do nothing here.
 */
export const maps = () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const moving = (name: string, methods: Record<string, () => void>) => {
    const Moving = forwardRef(({ children, ...props }: Props, ref: React.Ref<unknown>) => {
      useImperativeHandle(ref, () => methods);
      return <View {...props}>{children}</View>;
    });
    Moving.displayName = name;
    return Moving;
  };
  return {
    __esModule: true,
    default: moving('MapView', { animateToRegion: () => {}, animateCamera: () => {} }),
    Marker: moving('Marker', { redraw: () => {}, showCallout: () => {}, hideCallout: () => {} }),
    Circle: plainView('Circle'),
    Callout: plainView('Callout'),
  };
};

type Frame = { x: number; y: number; width: number; height: number };

/** Nothing is laid out on the virtual phone, so every view fills its window. */
const frame = (): Frame => {
  const { width, height } = jest.requireActual('react-native').Dimensions.get('window');
  return { x: 0, y: 0, width, height };
};

type Framed = React.Component<{ onLayout?: (event: unknown) => void }>;

/**
 * A view, text, field or list as React Native's own Jest stand-in keeps it, with the one thing
 * only a phone adds: where it is. A phone lays a view out once it is mounted and tells it so
 * (onLayout), and answers when the app measures it. The stand-in does neither, so an app that
 * waits for either waits for ever.
 */
export const laidOut = (standIn: string) => {
  const Base = jest.requireActual(standIn).default as new (...args: never[]) => Framed;
  return class LaidOut extends Base {
    private pending = new Set<unknown>();

    /** Later, never during the call: the phone answers from another thread. */
    protected later(answer: () => void): void {
      const timer: unknown = setTimeout(() => {
        this.pending.delete(timer);
        answer();
      }, 0);
      this.pending.add(timer);
    }

    componentDidMount(): void {
      this.later(() =>
        this.props.onLayout?.({
          nativeEvent: { layout: frame(), target: this },
          currentTarget: this,
          target: this,
          persist: () => {},
        }),
      );
    }

    /** A view that is gone is told nothing and answers nothing. */
    componentWillUnmount(): void {
      for (const timer of this.pending) clearTimeout(timer as never);
      this.pending.clear();
    }

    measure(answer: (...at: number[]) => void): void {
      const { x, y, width, height } = frame();
      this.later(() => answer(x, y, width, height, x, y));
    }

    measureInWindow(answer: (...at: number[]) => void): void {
      const { x, y, width, height } = frame();
      this.later(() => answer(x, y, width, height));
    }

    measureLayout(_relativeTo: unknown, answer: (...at: number[]) => void): void {
      const { x, y, width, height } = frame();
      this.later(() => answer(x, y, width, height));
    }
  };
};

type FieldProps = {
  autoFocus?: boolean;
  editable?: boolean;
  onFocus?: (event: unknown) => void;
  onBlur?: (event: unknown) => void;
};

/**
 * A text field, with the one thing its Jest stand-in leaves out: the keyboard. A phone has one
 * keyboard, which types into one field at a time. A field takes it when it is tapped and when
 * the app asks (`autoFocus` as it appears, `focus()` later), unless it cannot be edited; it
 * gives it up when the app asks (`blur()`) or when it is gone. The phone tells the field that
 * lost it (onBlur) and the one that got it (onFocus). The stand-in's own `focus`, `blur` and
 * `isFocused` do nothing and answer nothing.
 */
export const textField = () => {
  const Base = laidOut('@react-native/jest-preset/jest/mocks/TextInput') as unknown as new (
    ...args: never[]
  ) => React.Component<FieldProps> & {
    componentDidMount(): void;
    componentWillUnmount(): void;
    later(answer: () => void): void;
  };
  return class Field extends Base {
    private tell(handler: 'onFocus' | 'onBlur'): void {
      this.later(() =>
        this.props[handler]?.({
          nativeEvent: { target: 0 },
          currentTarget: this,
          target: this,
          persist: () => {},
        }),
      );
    }

    componentDidMount(): void {
      super.componentDidMount();
      if (this.props.autoFocus === true) this.focus();
    }

    /** A field that is gone has let go of the keyboard, and is told nothing. */
    componentWillUnmount(): void {
      const { keyboard } = phone().running;
      if (keyboard.field === this) {
        keyboard.field = null;
        keyboard.moves += 1;
      }
      super.componentWillUnmount();
    }

    focus(): void {
      const { keyboard } = phone().running;
      if (keyboard.field === this || this.props.editable === false) return;
      const before = keyboard.field as Field | null;
      keyboard.field = this;
      keyboard.moves += 1;
      before?.tell('onBlur');
      this.tell('onFocus');
    }

    blur(): void {
      const { keyboard } = phone().running;
      if (keyboard.field !== this) return;
      keyboard.field = null;
      keyboard.moves += 1;
      this.tell('onBlur');
    }

    isFocused(): boolean {
      return phone().running.keyboard.field === this;
    }
  };
};

type WindowProps = { visible?: boolean; onShow?: (event: unknown) => void; onDismiss?: () => void };

/**
 * React Native's Modal: a window of its own over the app's. Its Jest stand-in keeps what it
 * holds; a phone also says when the window is up (onShow), and an iPhone when it is gone
 * (onDismiss, which Android never sends).
 */
export const modal = () => {
  const Base = jest.requireActual('@react-native/jest-preset/jest/mocks/Modal').default as new (
    ...args: never[]
  ) => React.Component<WindowProps>;
  const isUp = (props: WindowProps) => props.visible !== false;
  return class Window extends Base {
    private mounted = false;

    private tell(was: boolean): void {
      const is = isUp(this.props);
      if (is === was) return;
      setTimeout(() => {
        if (!this.mounted || isUp(this.props) !== is) return;
        if (is) this.props.onShow?.({ nativeEvent: {} });
        else if (jest.requireActual('react-native').Platform.OS === 'ios') this.props.onDismiss?.();
      }, 0);
    }

    componentDidMount(): void {
      this.mounted = true;
      this.tell(false);
    }

    componentDidUpdate(before: WindowProps): void {
      this.tell(isUp(before));
    }

    componentWillUnmount(): void {
      this.mounted = false;
    }
  };
};

type AnimatedHolder = { value: Record<string, unknown> };
type AnimatedHandle = {
  jestAnimatedValues: { current: AnimatedHolder; holders?: AnimatedHolder[] };
};

/**
 * react-native-reanimated as it is, with one repair to how it runs under Jest. There it keeps
 * what an animation has made of a style beside each view that uses the style, but writes only
 * to the view that took the style last (`style.jestAnimatedValues.current = ...` in its
 * AnimatedComponent): the same fade on two views moves one and leaves the other where it
 * began. A phone moves every view the style is on, so here every one of them is written.
 */
export const animations = () => {
  const real = jest.requireActual('react-native-reanimated');
  const onEveryView = <Handle extends AnimatedHandle>(handle: Handle): Handle => {
    const kept = handle.jestAnimatedValues;
    if (kept.holders) return handle;
    const holders: AnimatedHolder[] = [];
    let latest = kept.current;
    Object.defineProperty(kept, 'holders', { value: holders });
    Object.defineProperty(kept, 'current', {
      get: () => ({
        get value() {
          return latest.value;
        },
        set value(next: Record<string, unknown>) {
          for (const holder of holders) holder.value = next;
          latest.value = next;
        },
      }),
      set: (holder: AnimatedHolder) => {
        latest = holder;
        if (!holders.includes(holder)) holders.push(holder);
      },
    });
    return handle;
  };
  return {
    ...real,
    __esModule: true,
    default: real.default,
    useAnimatedStyle: (...asked: unknown[]) => onEveryView(real.useAnimatedStyle(...asked)),
  };
};
