// Where react-native-web's own styles, put together, mean something else than on a phone.
import { StyleSheet as Sheet } from 'react-native-web';

/** The selector of what has the style, however specific the browser's own rules are. */
const having = (style: object): string => {
  const { made } = Sheet.create({ made: style }) as { made: object };
  return `.${Sheet([made])[0].trim().split(/\s+/).join('.')}`;
};

const RULES = [
  // A view that takes no touches, or keeps them for itself, silences everything inside it; in a
  // page, a "box-none" view further in would hear touches again.
  ...['none', 'box-only'].map(
    (pointerEvents) => `${having({ pointerEvents }).repeat(3)} *{pointer-events:none!important}`,
  ),
  // A text that shares its room (`flex: 1`) in a box as high as what is in it has its own height,
  // unless the app gives it a least one.
  ...[having({ flex: 1 }), '[style*="flex: 1 1 0%"]'].map(
    (sharing) =>
      `[dir="auto"]${sharing}:not([class*="r-minHeight"],[style*="min-height"]){min-height:min-content}`,
  ),
];

const sheet = document.createElement('style');
sheet.textContent = RULES.join('\n');
document.head.append(sheet);
