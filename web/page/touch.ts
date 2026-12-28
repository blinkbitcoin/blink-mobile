// A touch belongs to what it began on, as on a phone. A browser sends the click of a touch to
// whatever is there when the finger lifts, so a window that opens under the finger would take
// the click of the touch that opened it, and close.
let began: Node | null = null;

addEventListener(
  'pointerdown',
  (event) => {
    began = event.target as Node;
  },
  true,
);

const sameTouch = (at: Node): boolean =>
  began === null || !began.isConnected || began.contains(at) || at.contains(began);

addEventListener(
  'click',
  (event) => {
    if (sameTouch(event.target as Node)) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  },
  true,
);

// A finger that comes up on the button it went down on presses it, on a phone, however far it
// has moved and whatever lies over the button there; a browser sends no click after a drag. It matters for what lies behind a sheet: a
// swipe there closes the sheet. Only for a bare button as large as the screen: a swipe on
// anything else may be a list's, or a gesture's.
const TAP_SLOP = 10;
let down: { target: Element; x: number; y: number } | null = null;

const isBackdrop = (element: Element): boolean => {
  const { width, height } = element.getBoundingClientRect();
  const fills = width >= innerWidth && height >= innerHeight;
  return fills && element.childElementCount === 0 && getComputedStyle(element).cursor === 'pointer';
};

addEventListener(
  'touchstart',
  ({ target, touches }) => {
    const [finger] = touches;
    down =
      finger === undefined || touches.length > 1
        ? null
        : { target: target as Element, x: finger.clientX, y: finger.clientY };
  },
  { capture: true, passive: true },
);

addEventListener(
  'touchend',
  ({ changedTouches }) => {
    const [finger] = changedTouches;
    if (down === null || finger === undefined) return;
    const { target, x, y } = down;
    down = null;
    const moved = Math.hypot(finger.clientX - x, finger.clientY - y) > TAP_SLOP;
    if (moved && isBackdrop(target)) (target as HTMLElement).click();
  },
  { capture: true, passive: true },
);
