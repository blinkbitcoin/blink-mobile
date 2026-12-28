// The phone's keyboard, as a grey block with keys: up while a text field has the focus. It
// tells the app its height, as Android does; no story reads what is on it.
import { Keyboard as Web } from 'react-native-web';
import { listeners } from '../phone/phone.ts';

const HEIGHT = 258;
const DIGITS = ['123-', '456␣', '789⌫', ',0.↵'];
const LETTERS = ['qwertyuiop', 'asdfghjkl', '⇧zxcvbnm⌫', '?, .↵'];
const PANEL = `position:fixed;left:0;right:0;bottom:0;height:${HEIGHT}px;background:#e9eaf1;display:flex;flex-direction:column;gap:6px;padding:8px 6px 53px;box-sizing:border-box;z-index:99999;font:20px Roboto,sans-serif;color:#1b1b21;pointer-events:none`;
const ROW = 'flex:1;display:flex;gap:6px';
const KEY =
  'flex:1;background:#fff;border-radius:7px;display:flex;align-items:center;justify-content:center';

const events = new Map<string, ReturnType<typeof listeners<object>>>();
const listenersOf = (name: string) => {
  const known = events.get(name) ?? listeners<object>();
  events.set(name, known);
  return known;
};

let panel: HTMLElement | null = null;

const tell = (what: 'Show' | 'Hide', height: number): void => {
  const place = { screenX: 0, width: innerWidth };
  const event = {
    duration: 0,
    easing: 'keyboard',
    startCoordinates: { ...place, screenY: innerHeight, height: 0 },
    endCoordinates: { ...place, screenY: innerHeight - height, height },
  };
  listenersOf(`keyboardWill${what}`).tell(event);
  listenersOf(`keyboardDid${what}`).tell(event);
};

const NOT_TYPED_IN = ['checkbox', 'button', 'range'];
const isField = (target: unknown): target is HTMLInputElement | HTMLTextAreaElement =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement && !NOT_TYPED_IN.includes(target.type));

/** A field with keys of its own on the screen asks for no keyboard (showSoftInputOnFocus). */
const wantsKeyboard = (target: unknown): target is HTMLInputElement | HTMLTextAreaElement =>
  isField(target) && target.getAttribute('virtualkeyboardpolicy') !== 'manual';

const takesDigits = (field: HTMLInputElement | HTMLTextAreaElement): boolean =>
  ['numeric', 'tel', 'decimal'].includes(field.inputMode) || field.type === 'tel';

const div = (style: string, inside: (string | Node)[]): HTMLElement => {
  const made = document.createElement('div');
  made.style.cssText = style;
  made.append(...inside);
  return made;
};

const show = (field: HTMLInputElement | HTMLTextAreaElement): void => {
  const rows = takesDigits(field) ? DIGITS : LETTERS;
  const keys = rows.map((row) =>
    div(
      ROW,
      Array.from(row, (key) => div(KEY, [key])),
    ),
  );
  panel?.remove();
  panel = div(PANEL, keys);
  panel.dataset.storyIgnore = 'keyboard';
  panel.setAttribute('aria-hidden', 'true');
  document.body.append(panel);
  tell('Show', HEIGHT);
};
const hide = (): void => {
  if (panel === null) return;
  panel.remove();
  panel = null;
  tell('Hide', 0);
};

addEventListener('focusin', ({ target }) => {
  if (wantsKeyboard(target)) show(target);
  else hide();
});
addEventListener('focusout', () =>
  setTimeout(() => {
    if (!wantsKeyboard(document.activeElement)) hide();
  }, 0),
);

export const keyboard = {
  ...Web,
  isVisible: () => panel !== null,
  metrics: () => undefined,
  addListener: (name: string, listener: (event: object) => void) => listenersOf(name).add(listener),
  dismiss: () => (document.activeElement as HTMLElement | null)?.blur(),
  removeAllListeners: (name: string) => void events.delete(name),
  scheduleLayoutAnimation: () => {},
};
