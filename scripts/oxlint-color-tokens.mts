// oxlint rules that carry the colour token migration (see app/rne-theme/colors.ts).
// Main enforces the same two guards with ESLint's no-restricted-syntax and
// no-restricted-properties; this app lints with Biome and oxlint, so they live here as
// an oxlint JS plugin, wired up in oxlint.config.mts.
//
//   color-tokens/no-legacy  an appearance-named token (grey2, primary, _white, ...) read
//                           off a palette: colors.grey2, theme.colors.grey2,
//                           darkColors?.grey0, colors['grey2'], and destructured
//                           ({ grey2 } = colors, ({ colors: { grey2 } }) => ...).
//                           A key looked up at runtime (colors[name]) stays invisible.
//   color-tokens/no-static  a static* token, which never inverts with the theme, read
//                           anywhere: allowed only in the files oxlint.config.mts lists.
//                           Any other use needs an `oxlint-disable-next-line
//                           color-tokens/no-static -- <why it must not invert>` comment.

/** The deprecated names that have a semantic token to move to (themed.d.ts marks each
 *  one `@deprecated`). blue5 is deprecated too, but has no replacement until design rules
 *  on it; main only warns on it, and oxlint runs with --deny-warnings here, so it is left
 *  out. The other legacy blues (_blue, _lightBlue, _sky) now have their static* tokens. */
export const LEGACY_NAME =
  /^(white|black|primary|grey[0-7]|red|error9|backdropWhite|backdropWhiter|_(white|black|lightGrey|lighterGrey|lightBlue|darkGrey|cardPill|blue|orange|sky|green|primary1|primary2|warningLight))$/;

/** The deprecated blue with no semantic token yet. */
export const LEGACY_BLUES = ['blue5'];

/** The static* tokens: the static* keys of colors.ts, one for one. */
export const STATIC_NAMES = [
  'staticWhite',
  'staticBlack',
  'staticLightGrey',
  'staticLighterGrey',
  'staticDarkGrey',
  'staticCardPill',
  'staticCardBackground',
  'staticBrandOrange',
  'staticSuccess',
  'staticBrandYellow',
  'staticBrandSunset',
  'staticWarningBackground',
  'staticBlue',
  'staticBrightBlue',
  'staticPaleBlue',
];

/** What a palette is called: `colors`, or any `somethingColors`. */
const PALETTE = /^(colors|\w+Colors)$/;

const LEGACY_MESSAGE =
  'Deprecated color token: use the semantic token instead (see app/rne-theme/colors.ts).';
const STATIC_MESSAGE =
  'static* colors never invert with the theme: use them only on a surface that never inverts (see the allowlist in oxlint.config.mts).';

type Node = { type: string; [key: string]: unknown };
type Context = { report: (descriptor: { node: Node; message: string }) => void };

/** The name a key or property spells: an identifier, or a string literal. */
const keyName = (node: Node, computed: boolean): string | undefined => {
  if (!computed && node.type === 'Identifier') return node.name as string;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  return undefined;
};

/** `colors`, `fooColors`, `x.colors` or `x.fooColors` (optional chains included). */
const isPalette = (node: Node | null): boolean => {
  if (!node) return false;
  if (node.type === 'Identifier') return PALETTE.test(node.name as string);
  if (node.type === 'MemberExpression' && !node.computed) {
    return PALETTE.test((node.property as Node).name as string);
  }
  return false;
};

/** The keys an object pattern destructures, with the node to report on each. */
const patternKeys = (pattern: Node): { name: string; node: Node }[] =>
  (pattern.properties as Node[]).flatMap((property) => {
    if (property.type !== 'Property') return [];
    const name = keyName(property.key as Node, property.computed as boolean);
    return name === undefined ? [] : [{ name, node: property.key as Node }];
  });

/** Whether an object pattern destructures a palette: its source, or its own key. */
const destructuresPalette = (pattern: Node): boolean => {
  const parent = pattern.parent as Node;
  if (parent.type === 'VariableDeclarator') return isPalette(parent.init as Node);
  if (parent.type === 'AssignmentExpression') return isPalette(parent.right as Node);
  if (parent.type === 'Property') {
    const name = keyName(parent.key as Node, parent.computed as boolean);
    return name !== undefined && PALETTE.test(name);
  }
  return false;
};

const noLegacy = {
  meta: { type: 'suggestion', docs: { description: 'Disallow the deprecated colour token names' } },
  create(context: Context) {
    return {
      MemberExpression(node: Node) {
        const name = keyName(node.property as Node, node.computed as boolean);
        if (name !== undefined && LEGACY_NAME.test(name) && isPalette(node.object as Node)) {
          context.report({ node: node.property as Node, message: LEGACY_MESSAGE });
        }
      },
      ObjectPattern(node: Node) {
        if (!destructuresPalette(node)) return;
        for (const key of patternKeys(node)) {
          if (LEGACY_NAME.test(key.name))
            context.report({ node: key.node, message: LEGACY_MESSAGE });
        }
      },
    };
  },
};

const noStatic = {
  meta: {
    type: 'problem',
    docs: { description: 'Allow the static* colour tokens only where listed' },
  },
  create(context: Context) {
    return {
      MemberExpression(node: Node) {
        const name = keyName(node.property as Node, node.computed as boolean);
        if (name !== undefined && STATIC_NAMES.includes(name)) {
          context.report({ node: node.property as Node, message: STATIC_MESSAGE });
        }
      },
      ObjectPattern(node: Node) {
        for (const key of patternKeys(node)) {
          if (STATIC_NAMES.includes(key.name))
            context.report({ node: key.node, message: STATIC_MESSAGE });
        }
      },
    };
  },
};

export default {
  meta: { name: 'color-tokens' },
  rules: { 'no-legacy': noLegacy, 'no-static': noStatic },
};
