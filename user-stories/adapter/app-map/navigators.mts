// The app's navigators and the screens each declares, read from the module that defines
// them (app/navigation/root-navigator.tsx): `const X = create…Navigator()`, the component
// that renders `<X.Navigator>`, and every `<X.Screen name component options>`.
import {
  attributesOf,
  memberName,
  nodesOfType,
  propertiesOf,
  stringOf,
  type t,
  translationKey,
  translationKeys,
} from './ast.mts';

export type NavigatorSource = {
  readonly name: string;
  /** `tabs` for a tab navigator, `stack` for any other. */
  readonly kind: 'stack' | 'tabs';
  /** The component that renders it, which another navigator's screen may name. */
  readonly component: string | null;
  /** Its `initialRouteName` when that is a literal, else its first screen's route. */
  readonly initial: string | null;
};

export type ScreenSource = {
  readonly route: string;
  readonly navigator: string;
  /** The component the screen renders, as the module names it. */
  readonly component: string | null;
  /** The translation keys its title may take, in source order. */
  readonly titles: readonly string[];
  /** Whether a header shows its title. */
  readonly header: boolean;
  /** The translation key of its tab's accessibility label, on a tab navigator. */
  readonly tabLabel: string | null;
};

export type NavigationSource = {
  readonly navigators: readonly NavigatorSource[];
  readonly screens: readonly ScreenSource[];
};

const CREATE = /^create(\w*)Navigator$/;

/** `const X = create…Navigator<…>()`: each navigator's name and kind. */
const declaredNavigators = (file: t.File): [string, NavigatorSource['kind']][] =>
  nodesOfType(file, 'VariableDeclarator').flatMap((declarator) => {
    const { id, init } = declarator;
    if (id.type !== 'Identifier' || init?.type !== 'CallExpression') return [];
    const callee = init.callee.type === 'Identifier' ? CREATE.exec(init.callee.name) : null;
    if (callee === null) return [];
    return [[id.name, callee[0].includes('Tab') ? 'tabs' : 'stack']];
  });

/** Every named function or constant at the top of the module, with its body. */
const topLevel = (file: t.File): [string, t.Node][] =>
  file.program.body.flatMap((statement): [string, t.Node][] => {
    const inner: t.Node =
      statement.type === 'ExportNamedDeclaration' && statement.declaration
        ? statement.declaration
        : statement;
    if (inner.type === 'FunctionDeclaration' && inner.id) return [[inner.id.name, inner]];
    if (inner.type !== 'VariableDeclaration') return [];
    return inner.declarations.flatMap((declarator): [string, t.Node][] =>
      declarator.id.type === 'Identifier' ? [[declarator.id.name, declarator]] : [],
    );
  });

const elementsOf = (root: t.Node, navigator: string, member: string) =>
  nodesOfType(root, 'JSXOpeningElement').filter((element) => {
    const name = memberName(element);
    return name?.[0] === navigator && name[1] === member;
  });

/** The options object a screen gives, literal or returned by a function; null for any other. */
export const optionsObject = (node: t.Node | undefined): t.ObjectExpression | null => {
  if (node?.type === 'ObjectExpression') return node;
  if (node?.type !== 'ArrowFunctionExpression' && node?.type !== 'FunctionExpression') return null;
  if (node.body.type === 'ObjectExpression') return node.body;
  const returned = nodesOfType(node.body, 'ReturnStatement')[0]?.argument;
  return returned?.type === 'ObjectExpression' ? returned : null;
};

const screenOf = (navigator: string, element: t.JSXOpeningElement): ScreenSource | null => {
  const attributes = attributesOf(element);
  const route = stringOf(attributes.get('name'));
  if (route === null) return null;
  const component = attributes.get('component');
  const options = optionsObject(attributes.get('options'));
  const fields = options === null ? new Map<string, t.Node>() : propertiesOf(options);
  const shown = fields.get('headerShown');
  const title = fields.get('title');
  return {
    route,
    navigator,
    component: component?.type === 'Identifier' ? component.name : null,
    titles: title === undefined ? [] : translationKeys(title),
    header: !(shown?.type === 'BooleanLiteral' && !shown.value),
    tabLabel: translationKey(fields.get('tabBarAccessibilityLabel')),
  };
};

const navigatorOf = (
  file: t.File,
  [name, kind]: [string, NavigatorSource['kind']],
  screens: readonly ScreenSource[],
): NavigatorSource => {
  const owner = topLevel(file).find(([, body]) => elementsOf(body, name, 'Navigator').length > 0);
  const [element] = owner === undefined ? [] : elementsOf(owner[1], name, 'Navigator');
  const initial =
    element === undefined ? null : stringOf(attributesOf(element).get('initialRouteName'));
  return {
    name,
    kind,
    component: owner?.[0] ?? null,
    initial: initial ?? screens.find((screen) => screen.navigator === name)?.route ?? null,
  };
};

/** The navigators the module declares and their screens, in source order. */
export const readNavigation = (file: t.File): NavigationSource => {
  const declared = declaredNavigators(file);
  const names = new Set(declared.map(([name]) => name));
  const screens = nodesOfType(file, 'JSXOpeningElement').flatMap((element) => {
    const name = memberName(element);
    if (name === null || name[1] !== 'Screen' || !names.has(name[0])) return [];
    return screenOf(name[0], element) ?? [];
  });
  return { navigators: declared.map((item) => navigatorOf(file, item, screens)), screens };
};
