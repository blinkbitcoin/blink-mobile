// Reading the app's TypeScript as a syntax tree (@babel/parser, already in the app's
// dependency tree), never with regular expressions: the navigators, the screens' options and
// the controls that navigate are all found by their shape.
import { parse } from '@babel/parser';
import type * as t from '@babel/types';

export type { t };

/** A TypeScript or TSX module as a tree. */
export const parseModule = (code: string): t.File =>
  parse(code, { sourceType: 'module', plugins: ['typescript', 'jsx'] });

const SKIP: ReadonlySet<string> = new Set([
  'loc',
  'start',
  'end',
  'extra',
  'comments',
  'leadingComments',
  'trailingComments',
  'innerComments',
]);

const isNode = (value: unknown): value is t.Node =>
  typeof value === 'object' && value !== null && typeof (value as t.Node).type === 'string';

/** The node's children, in source order. */
const childrenOf = (node: t.Node): t.Node[] =>
  Object.entries(node)
    .filter(([key]) => !SKIP.has(key))
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter(isNode);

/** Every node under the root, the root included, depth first, in source order. */
export const nodesOf = (root: t.Node): t.Node[] => [root, ...childrenOf(root).flatMap(nodesOf)];

/** The nodes of one type under the root. */
export const nodesOfType = <Type extends t.Node['type']>(
  root: t.Node,
  type: Type,
): Extract<t.Node, { type: Type }>[] =>
  nodesOf(root).filter((node): node is Extract<t.Node, { type: Type }> => node.type === type);

/** `LL.A.b()`, a translation with no arguments, as its key `A.b`; anything else is null. */
export const translationKey = (node: t.Node | null | undefined): string | null => {
  if (node?.type !== 'CallExpression' || node.arguments.length > 0) return null;
  const path: string[] = [];
  let at: t.Node = node.callee;
  while (at.type === 'MemberExpression' && at.property.type === 'Identifier') {
    path.unshift(at.property.name);
    at = at.object;
  }
  return at.type === 'Identifier' && at.name === 'LL' && path.length > 0 ? path.join('.') : null;
};

/** Every translation key the expression calls for, in source order. */
export const translationKeys = (node: t.Node): string[] =>
  nodesOf(node).flatMap((inner) => translationKey(inner) ?? []);

/** A JSX element's attributes by name, with the expressions they hold. */
export const attributesOf = (element: t.JSXOpeningElement): Map<string, t.Node> =>
  new Map(
    element.attributes.flatMap((attribute) => {
      if (attribute.type !== 'JSXAttribute' || attribute.name.type !== 'JSXIdentifier') return [];
      const { value } = attribute;
      const held = value?.type === 'JSXExpressionContainer' ? value.expression : value;
      return held === null || held === undefined ? [] : [[attribute.name.name, held]];
    }),
  );

/** `Name.Member` in JSX (`RootNavigator.Screen`) as its two parts, or null. */
export const memberName = (element: t.JSXOpeningElement): readonly [string, string] | null => {
  const { name } = element;
  return name.type === 'JSXMemberExpression' && name.object.type === 'JSXIdentifier'
    ? [name.object.name, name.property.name]
    : null;
};

/** A string literal's value, or null. */
export const stringOf = (node: t.Node | undefined): string | null =>
  node?.type === 'StringLiteral' ? node.value : null;

/** The object of an object property by its name, the value of each other kind skipped. */
export const propertiesOf = (object: t.ObjectExpression): Map<string, t.Node> =>
  new Map(
    object.properties.flatMap((property) =>
      property.type === 'ObjectProperty' && property.key.type === 'Identifier'
        ? [[property.key.name, property.value]]
        : [],
    ),
  );
