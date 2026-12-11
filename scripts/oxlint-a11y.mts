// a11y/accessible-name: every interactive control, every text input and every
// meaningful non-text element (an image, an SVG, an icon) has an accessible name.
//
// A name is what a screen reader reads out, and what an E2E flow (Maestro) selects an
// element by when it goes by visible text or accessibility label rather than test ID.
//
// The plugin is self-contained and knows nothing of this app: which components are
// controls, inputs, images and text, and which props name them, are its options, with
// React Native's (and @rn-vui's) as the defaults. It is written to move as it is to
// shared-workflows' app-tooling, the app's own lists then staying in oxlint.config.mts.

export type Options = {
  /** Components that are always controls, pressable or toggled, whatever their props. */
  controls: string[];
  /** Props that make any other component (bar a text component) a control. */
  interactionProps: string[];
  /** Text inputs: named by a name prop or one of `inputNameProps`. */
  inputs: string[];
  /** Non-text elements: named by a name prop, or marked decorative. */
  images: string[];
  /** A component imported from a module that matches this (an SVG file) is an image too.
   *  Empty: none. */
  imageModules: string;
  /** Components that render their children as visible text. */
  textComponents: string[];
  /** Components that give themselves a name, checked where they are written: one inside a
   *  control is its text, and one with an interaction prop needs no name from its caller. */
  namedComponents: string[];
  /** Props that are an accessible name on any element. */
  nameProps: string[];
  /** Props a control renders as its visible text (a button's title). */
  textProps: string[];
  /** Props that name an input besides `nameProps`: its placeholder, its visible label. */
  inputNameProps: string[];
  /** Functions whose result, spread into an element's props, carries a name. */
  labelFunctions: string[];
  /** Files the rule skips, matched against the file name. Empty: none. */
  ignore: string;
};

export const DEFAULT_OPTIONS: Options = {
  controls: [
    'Pressable',
    'TouchableOpacity',
    'TouchableHighlight',
    'TouchableWithoutFeedback',
    'TouchableNativeFeedback',
    'Switch',
    'Button',
    'CheckBox',
  ],
  interactionProps: ['onPress', 'onLongPress'],
  inputs: ['TextInput'],
  images: ['Image', 'Svg', 'Icon'],
  imageModules: String.raw`\.svg$`,
  textComponents: ['Text'],
  namedComponents: [],
  nameProps: ['accessibilityLabel', 'aria-label', 'accessibilityLabelledBy', 'aria-labelledby'],
  textProps: ['title', 'text', 'label'],
  inputNameProps: ['placeholder', 'label'],
  labelFunctions: [],
  ignore: String.raw`\.(spec|test|stories)\.[cm]?[jt]sx?$`,
};

export const MESSAGES = {
  control:
    'This control has no accessible name: give it visible text or a translated accessibilityLabel.',
  input: 'This input has no accessible name: give it an accessibilityLabel or a placeholder.',
  image:
    'This element has no accessible name: give it an accessibilityLabel, or mark it decorative (accessible={false}).',
};

type Node = { type: string; parent?: Node; [key: string]: unknown };
type Context = {
  filename: string;
  options: Partial<Options>[];
  report: (descriptor: { node: Node; messageId: keyof typeof MESSAGES }) => void;
};

/** `Text`, `ListItem.Title`: the name an element is written with. */
export const elementName = (name: Node): string =>
  name.type === 'JSXMemberExpression'
    ? `${elementName(name.object as Node)}.${(name.property as Node).name as string}`
    : (name.name as string);

const nameOf = (element: Node): string =>
  elementName((element.openingElement as Node).name as Node);

const attributes = (element: Node): Node[] => (element.openingElement as Node).attributes as Node[];

const attribute = (element: Node, names: string[]): Node | undefined =>
  attributes(element).find(
    (node) => node.type === 'JSXAttribute' && names.includes((node.name as Node).name as string),
  );

/** What a prop is set to: a literal's value, an expression's node, `true` for a bare prop. */
const propValue = (prop: Node): unknown => {
  const value = prop.value as Node | null;
  if (value === null) return true;
  if (value.type === 'Literal') return value.value;
  const expression = value.type === 'JSXExpressionContainer' ? (value.expression as Node) : value;
  if (expression.type === 'Literal') return expression.value;
  if (expression.type === 'Identifier' && expression.name === 'undefined') return undefined;
  if (expression.type === 'TemplateLiteral' && (expression.expressions as Node[]).length === 0) {
    return (expression.quasis as Node[])
      .map((quasi) => (quasi.value as { cooked: string }).cooked)
      .join('');
  }
  return expression;
};

/** A prop that may hold text: anything but an empty or blank string, null, undefined or
 *  false. An expression (a translation, a value) counts: its text is only known at run
 *  time. */
const hasValue = (element: Node, names: string[]): boolean => {
  const prop = attribute(element, names);
  if (!prop) return false;
  const value = propValue(prop);
  if (typeof value === 'string') return value.trim() !== '';
  return value !== undefined && value !== null && value !== false;
};

const isPropOneOf = (element: Node, name: string, expected: unknown[]): boolean => {
  const prop = attribute(element, [name]);
  return !!prop && expected.includes(propValue(prop));
};

/** Kept from screen readers: the element and all it holds. */
const hidesDescendants = (element: Node): boolean =>
  isPropOneOf(element, 'importantForAccessibility', ['no-hide-descendants']) ||
  isPropOneOf(element, 'accessibilityElementsHidden', [true]) ||
  isPropOneOf(element, 'aria-hidden', [true]);

/** Kept from screen readers: the element itself. */
const isDecorative = (element: Node): boolean =>
  isPropOneOf(element, 'accessible', [false]) ||
  isPropOneOf(element, 'importantForAccessibility', ['no']) ||
  hidesDescendants(element);

/** A spread that names the element, or keeps it from screen readers: a label function's
 *  result, props passed through (`{...props}`, `{...rest}`) whose name is the caller's
 *  to give, or an object written in place that sets a name prop or `accessible: false`,
 *  in every branch of a condition. */
const spreadCovers = (argument: Node, options: Options): boolean => {
  switch (argument.type) {
    case 'CallExpression': {
      const callee = argument.callee as Node;
      return callee.type === 'Identifier' && options.labelFunctions.includes(callee.name as string);
    }
    case 'Identifier':
    case 'MemberExpression':
      return true;
    case 'ObjectExpression':
      return (argument.properties as Node[]).some((property) => {
        if (property.type === 'SpreadElement') {
          return spreadCovers(property.argument as Node, options);
        }
        const key = property.key as Node;
        const name = (key.name ?? key.value) as string;
        const value = property.value as Node;
        if (name === 'accessible') return value.type === 'Literal' && value.value === false;
        return options.nameProps.includes(name);
      });
    case 'ConditionalExpression':
      return (
        spreadCovers(argument.consequent as Node, options) &&
        spreadCovers(argument.alternate as Node, options)
      );
    case 'LogicalExpression':
      return spreadCovers(argument.right as Node, options);
    default:
      return false;
  }
};

const spreadsName = (element: Node, options: Options): boolean =>
  attributes(element).some(
    (node) => node.type === 'JSXSpreadAttribute' && spreadCovers(node.argument as Node, options),
  );

const hasOwnName = (element: Node, options: Options): boolean =>
  hasValue(element, options.nameProps) || spreadsName(element, options);

/** A text component's content: any text, or any value. `{amount}` in a Text is text. */
const textContentIn = (children: Node[]): boolean =>
  children.some((child) => {
    if (child.type === 'JSXText') return (child.value as string).trim() !== '';
    if (child.type !== 'JSXExpressionContainer') return true;
    const expression = child.expression as Node;
    if (expression.type === 'JSXEmptyExpression') return false;
    if (expression.type === 'Literal') return expression.value !== null && expression.value !== '';
    return true;
  });

/** What a variable holds, when a block round it declares it with a value: `{content}`
 *  after `const content = <Text>…</Text>` in the same component. */
const localValue = (identifier: Node): Node | undefined => {
  for (let node = identifier.parent; node; node = node.parent) {
    if (node.type !== 'BlockStatement' && node.type !== 'Program') continue;
    for (const statement of node.body as Node[]) {
      if (statement.type !== 'VariableDeclaration') continue;
      for (const declarator of statement.declarations as Node[]) {
        const id = declarator.id as Node;
        const init = declarator.init as Node | null;
        // Not one it is used in: `const x = <View>{x}</View>` would never end.
        const within =
          !!init &&
          (identifier.start as number) >= (init.start as number) &&
          (identifier.end as number) <= (init.end as number);
        if (id.type === 'Identifier' && id.name === identifier.name && init && !within) {
          return init;
        }
      }
    }
  }
  return undefined;
};

/** Visible text, or a name, somewhere in these children: a text component with content, a
 *  named element, an element's text prop, or text written straight in (a string, a
 *  translation call, `children` passed through). A variable counts by what it holds when
 *  the component declares it; any other (`{icon}` from props) does not: it is as likely
 *  an element as text. */
const childrenHaveText = (children: Node[], options: Options): boolean =>
  children.some((child) => {
    if (child.type === 'JSXText') return (child.value as string).trim() !== '';
    if (child.type === 'JSXExpressionContainer') {
      return expressionHasText(child.expression as Node, options);
    }
    if (child.type === 'JSXFragment') return childrenHaveText(child.children as Node[], options);
    if (child.type === 'JSXElement') return elementHasText(child, options);
    return false;
  });

const expressionHasText = (expression: Node, options: Options): boolean => {
  switch (expression.type) {
    case 'Literal':
      return typeof expression.value === 'string' && expression.value.trim() !== '';
    case 'TemplateLiteral':
    case 'CallExpression':
      return true;
    case 'Identifier': {
      if (expression.name === 'children') return true;
      const value = localValue(expression);
      return !!value && expressionHasText(value, options);
    }
    case 'MemberExpression':
      return (expression.property as Node).name === 'children';
    case 'JSXElement':
      return elementHasText(expression, options);
    case 'JSXFragment':
      return childrenHaveText(expression.children as Node[], options);
    case 'LogicalExpression':
      return expressionHasText(expression.right as Node, options);
    case 'ConditionalExpression': {
      // Each branch that draws something has to name it: a spinner in place of the
      // label leaves the control without one. A branch that draws nothing is `a && b`.
      const drawn = [expression.consequent as Node, expression.alternate as Node].filter(
        (branch) => !drawsNothing(branch),
      );
      return drawn.length > 0 && drawn.every((branch) => expressionHasText(branch, options));
    }
    default:
      return false;
  }
};

const drawsNothing = (node: Node): boolean =>
  (node.type === 'Literal' && (node.value === null || node.value === false)) ||
  (node.type === 'Identifier' && node.name === 'undefined');

const elementHasText = (element: Node, options: Options): boolean => {
  if (hidesDescendants(element)) return false;
  if (options.textComponents.includes(nameOf(element))) {
    return textContentIn(element.children as Node[]);
  }
  return (
    options.namedComponents.includes(nameOf(element)) ||
    hasOwnName(element, options) ||
    hasValue(element, options.textProps) ||
    childrenHaveText(element.children as Node[], options)
  );
};

const accessibleName = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require an accessible name on every control, text input and meaningful non-text element',
    },
    messages: MESSAGES,
    schema: [{ type: 'object' }],
  },
  create(context: Context) {
    const options: Options = { ...DEFAULT_OPTIONS, ...context.options[0] };
    if (options.ignore && new RegExp(options.ignore).test(context.filename)) return {};
    const imageModules = options.imageModules ? new RegExp(options.imageModules) : undefined;
    const importedImages = new Set<string>();

    const isControl = (element: Node) =>
      options.controls.includes(nameOf(element)) ||
      (!options.textComponents.includes(nameOf(element)) &&
        attribute(element, options.interactionProps) !== undefined);
    const isNamed = (element: Node) => options.namedComponents.includes(nameOf(element));

    /** An image inside a control, or inside an element that is named or hidden, takes no
     *  name of its own: the control or the element carries it. */
    const coveredByAncestor = (element: Node) => {
      for (let node = element.parent; node; node = node.parent) {
        if (node.type !== 'JSXElement') continue;
        if (isControl(node) || hasOwnName(node, options) || hidesDescendants(node)) return true;
      }
      return false;
    };

    const report = (element: Node, messageId: keyof typeof MESSAGES) =>
      context.report({ node: element.openingElement as Node, messageId });

    return {
      ImportDeclaration(node: Node) {
        if (!imageModules?.test((node.source as Node).value as string)) return;
        for (const specifier of node.specifiers as Node[]) {
          importedImages.add((specifier.local as Node).name as string);
        }
      },
      JSXElement(element: Node) {
        if (isNamed(element) || isDecorative(element) || hasOwnName(element, options)) return;
        const name = nameOf(element);
        if (options.inputs.includes(name)) {
          if (!hasValue(element, options.inputNameProps)) report(element, 'input');
        } else if (isControl(element)) {
          const named =
            hasValue(element, options.textProps) ||
            childrenHaveText(element.children as Node[], options);
          if (!named) report(element, 'control');
        } else if (options.images.includes(name) || importedImages.has(name)) {
          if (!coveredByAncestor(element)) report(element, 'image');
        }
      },
    };
  },
};

export default {
  meta: { name: 'a11y' },
  rules: { 'accessible-name': accessibleName },
};
