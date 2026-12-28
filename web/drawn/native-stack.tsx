// A stack of screens, which on a phone is a native view that says when a screen has moved in.
// The browser's version shows the next screen at once and says nothing, so a screen that waits
// for `transitionEnd` to load what it shows would wait forever.
import { NativeStackView as Drawn } from '@react-navigation/native-stack/lib/module/views/NativeStackView.js';
import * as React from 'react';

/** Long enough for the new screen to be drawn first, as when it moves in. */
const MOVE_MS = 100;

type Props = {
  state: { index: number; routes: { key: string }[] };
  navigation: { emit: (event: { type: string; target: string; data: object }) => void };
};

export const NativeStackView = (props: Props) => {
  const { state, navigation } = props;
  const key = state.routes[state.index]?.key ?? '';
  const before = React.useRef<string | null>(null);
  React.useEffect(() => {
    const from = before.current;
    before.current = key;
    const say = (type: 'transitionStart' | 'transitionEnd') => {
      if (from !== null && from !== key && state.routes.some((route) => route.key === from))
        navigation.emit({ type, target: from, data: { closing: true } });
      navigation.emit({ type, target: key, data: { closing: false } });
    };
    say('transitionStart');
    const timer = setTimeout(() => say('transitionEnd'), MOVE_MS);
    return () => clearTimeout(timer);
    // Only another screen on top is a move; the rest of the state changes without one.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return <Drawn {...props} />;
};
