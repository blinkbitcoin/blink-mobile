// The controls of a module that open a screen, and the label a person (or a test) finds
// them by: a pressable whose handler navigates to a route, labelled by a translated
// accessibility label or title; or a button described as data, `{ title: LL…(), target:
// '<route>' }`. A control with no translated label of its own cannot be found, so it is left out.
import {
  attributesOf,
  nodesOf,
  nodesOfType,
  propertiesOf,
  stringOf,
  type t,
  translationKey,
} from './ast.mts';

export type Label = { readonly by: 'text' | 'a11y'; readonly key: string };

export type Trigger = { readonly route: string; readonly label: Label };

const HANDLERS = ['onPress', 'action', 'onAction'];
const TARGETS = ['target', 'route', 'screen'];

const isNavigate = (node: t.Node): node is t.CallExpression => {
  if (node.type !== 'CallExpression') return false;
  const { callee } = node;
  if (callee.type === 'Identifier') return callee.name === 'navigate';
  return (
    callee.type === 'MemberExpression' &&
    callee.property.type === 'Identifier' &&
    callee.property.name === 'navigate'
  );
};

/** The one route the code navigates to by name, or null for none or more than one. */
const routeIn = (node: t.Node): string | null => {
  const routes = new Set(
    nodesOf(node).flatMap((inner) =>
      isNavigate(inner) ? (stringOf(inner.arguments[0]) ?? []) : [],
    ),
  );
  return routes.size === 1 ? ([...routes][0] as string) : null;
};

/** The module's named functions that navigate to one route, by name. */
const handlersOf = (file: t.File): Map<string, string> =>
  new Map(
    nodesOfType(file, 'VariableDeclarator').flatMap((declarator) => {
      const route = declarator.init ? routeIn(declarator.init) : null;
      return declarator.id.type === 'Identifier' && route !== null
        ? [[declarator.id.name, route]]
        : [];
    }),
  );

const labelOf = (attributes: ReadonlyMap<string, t.Node>): Label | null => {
  const a11y = translationKey(attributes.get('accessibilityLabel'));
  if (a11y !== null) return { by: 'a11y', key: a11y };
  const title = translationKey(attributes.get('title'));
  return title === null ? null : { by: 'text', key: title };
};

const handlerRoute = (handler: t.Node | undefined, named: ReadonlyMap<string, string>) => {
  if (handler?.type === 'Identifier') return named.get(handler.name) ?? null;
  return handler === undefined ? null : routeIn(handler);
};

const pressables = (file: t.File, named: ReadonlyMap<string, string>): Trigger[] =>
  nodesOfType(file, 'JSXOpeningElement').flatMap((element) => {
    const attributes = attributesOf(element);
    const handler = HANDLERS.map((name) => attributes.get(name)).find(Boolean);
    const route = handlerRoute(handler, named);
    const label = route === null ? null : labelOf(attributes);
    return route === null || label === null ? [] : [{ route, label }];
  });

const dataButtons = (file: t.File): Trigger[] =>
  nodesOfType(file, 'ObjectExpression').flatMap((object) => {
    const fields = propertiesOf(object);
    const key = translationKey(fields.get('title'));
    const route = TARGETS.map((name) => stringOf(fields.get(name))).find((value) => value !== null);
    return key === null || route === undefined || route === null
      ? []
      : [{ route, label: { by: 'text', key } as const }];
  });

/** The controls of the module that open a screen, in source order. */
export const triggersOf = (file: t.File): Trigger[] => [
  ...pressables(file, handlersOf(file)),
  ...dataButtons(file),
];
