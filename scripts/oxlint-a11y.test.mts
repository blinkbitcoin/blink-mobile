import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RuleTester } from 'oxlint/plugins-dev';
import plugin, { DEFAULT_OPTIONS, elementName, type Options } from './oxlint-a11y.mts';

RuleTester.describe = describe;
RuleTester.it = it;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

type Config = {
  jsPlugins: string[];
  rules: Record<string, unknown>;
};
const { default: config, A11Y_OPTIONS }: { default: Config; A11Y_OPTIONS: Partial<Options> } =
  await import(pathToFileURL(path.join(root, 'oxlint.config.mts')).href);

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

type Rule = Parameters<RuleTester['run']>[1];
const rule = plugin.rules['accessible-name'] as unknown as Rule;

const control = { messageId: 'control' };
const input = { messageId: 'input' };
const image = { messageId: 'image' };

tester.run('accessible-name: controls', rule, {
  valid: [
    // A name prop, of any kind that may hold text.
    '<Pressable onPress={go} accessibilityLabel={LL.common.close()} />',
    '<Pressable onPress={go} accessibilityLabel="Close" />',
    '<Pressable onPress={go} aria-label={label} />',
    '<Pressable onPress={go} accessibilityLabel={`Close ${name}`} />',
    '<Pressable onPress={go} accessibilityLabel={`Close`} />',
    '<Pressable onPress={go} accessibilityLabel={open ? LL.a() : LL.b()} />',
    // Visible text: a Text with content, even only a value.
    '<Pressable onPress={go}><Text>Send</Text></Pressable>',
    '<Pressable onPress={go}><Text>{amount}</Text></Pressable>',
    '<Pressable onPress={go}><Text>{0}</Text></Pressable>',
    '<Pressable onPress={go}><Text><Bold>x</Bold></Text></Pressable>',
    '<Pressable onPress={go}><View><Text>{LL.common.send()}</Text></View></Pressable>',
    '<Pressable onPress={go}><><Text>Send</Text></></Pressable>',
    // Text written straight in, or passed through.
    '<Chip onPress={go}>Send</Chip>',
    '<Chip onPress={go}>{"Send"}</Chip>',
    '<Chip onPress={go}>{`Send ${n}`}</Chip>',
    '<Chip onPress={go}>{LL.common.send()}</Chip>',
    '<Pressable onPress={go}>{children}</Pressable>',
    '<Pressable onPress={go}>{props.children}</Pressable>',
    // A text prop, a named or labelled element inside.
    '<Button title={LL.common.send()} onPress={go} />',
    '<Row text="Send" onPress={go} />',
    '<Pressable onPress={go}><Chip label="Send" /></Pressable>',
    '<Pressable onPress={go}><Icon accessibilityLabel="Send" /></Pressable>',
    {
      code: '<Pressable onPress={go}><Pill currency="BTC" /></Pressable>',
      options: [{ namedComponents: ['Pill'] }],
    },
    // A component that names itself is checked where it is written, not where used.
    { code: '<Keypad onPress={go} />', options: [{ namedComponents: ['Keypad'] }] },
    // Conditions: the branches that draw something all have text.
    '<Pressable onPress={go}>{ready && <Text>Send</Text>}</Pressable>',
    '<Pressable onPress={go}>{ready && <><Text>Send</Text></>}</Pressable>',
    '<Pressable onPress={go}>{ready ? <Text>Send</Text> : null}</Pressable>',
    '<Pressable onPress={go}>{ready ? undefined : <Text>Wait</Text>}</Pressable>',
    '<Pressable onPress={go}>{ready ? <Text>Send</Text> : <Text>Wait</Text>}</Pressable>',
    "<Chip onPress={go}>{ready ? 'Send' : null}</Chip>",
    // A variable the component declares, by what it holds.
    'function A() { const content = <Text>Send</Text>; return <Pressable onPress={go}>{content}</Pressable> }',
    'function A() { let other; const content = <Text>Send</Text>; return <Pressable onPress={go}>{content}</Pressable> }',
    'function A() { const a = <Pressable onPress={go}>{content}</Pressable>; const content = <Text>Send</Text>; return a }',
    // Spreads: a label function, props passed through, an object that names or hides it.
    {
      code: '<Pressable onPress={go} {...labelled(LL.a())} />',
      options: [{ labelFunctions: ['labelled'] }],
    },
    '<Pressable onPress={go} {...props} />',
    '<Pressable onPress={go} {...props.button} />',
    '<Pressable onPress={go} {...{ accessibilityLabel: label }} />',
    "<Pressable onPress={go} {...{ 'aria-label': label }} />",
    '<Pressable onPress={go} {...{ ...rest }} />',
    '<Pressable onPress={go} {...(own ? { accessibilityLabel: label } : { accessible: false })} />',
    '<Pressable onPress={go} {...(own && { accessibilityLabel: label })} />',
    // Kept from screen readers on purpose: a backdrop, a wrapper that only catches touches.
    '<Pressable onPress={dismiss} accessible={false} />',
    '<TouchableOpacity onPress={go} importantForAccessibility="no" />',
    '<Pressable onPress={go} importantForAccessibility="no-hide-descendants" />',
    '<Pressable onPress={go} accessibilityElementsHidden />',
    '<Pressable onPress={go} aria-hidden={true} />',
    // A Text with onPress is a link with its own text, and anything else is no control.
    '<Text onPress={go}>Terms</Text>',
    '<View />',
    '<View><Icon accessible={false} /></View>',
  ],
  invalid: [
    // Nothing to read.
    '<Pressable onPress={go} />',
    '<TouchableOpacity onPress={go}><Icon name="close" /></TouchableOpacity>',
    '<Switch value={on} onValueChange={set} />',
    '<Pressable>{icon}</Pressable>',
    '<Pressable onPress={go}>{item.icon}</Pressable>',
    '<Pressable onPress={go}>{render}</Pressable>',
    '<Pressable onPress={go}>{({ pressed }) => <Icon />}</Pressable>',
    '<Pressable onPress={go}>{...items}</Pressable>',
    '<Pressable onPress={go}>   </Pressable>',
    '<Pressable onPress={go}>{/* nothing */}</Pressable>',
    '<Pressable onPress={go}>{" "}</Pressable>',
    '<Pressable onPress={go}>{1}</Pressable>',
    '<Pressable onPress={go}><Text /></Pressable>',
    '<Pressable onPress={go}><Text>  </Text></Pressable>',
    '<Pressable onPress={go}><Text>{null}</Text></Pressable>',
    '<Pressable onPress={go}><Text>{""}</Text></Pressable>',
    '<Pressable onPress={go}><Text>{/* c */}</Text></Pressable>',
    '<Pressable onPress={go}><View importantForAccessibility="no-hide-descendants"><Text>x</Text></View></Pressable>',
    '<Pressable onPress={go}><></></Pressable>',
    // Empty, blank or absent names.
    '<Pressable onPress={go} accessibilityLabel="" />',
    '<Pressable onPress={go} accessibilityLabel=" " />',
    '<Pressable onPress={go} accessibilityLabel={``} />',
    '<Pressable onPress={go} accessibilityLabel={undefined} />',
    '<Pressable onPress={go} accessibilityLabel={null} />',
    '<Pressable onPress={go} accessibilityLabel={false} />',
    '<Pressable onPress={go} title="" />',
    // A spinner, or nothing at all, in place of the text.
    '<Pressable onPress={go}>{loading ? <Spinner /> : <Text>Send</Text>}</Pressable>',
    '<Pressable onPress={go}>{ready ? null : false}</Pressable>',
    '<Pressable onPress={go}>{ready && <Icon />}</Pressable>',
    // A variable that holds no text, one it cannot see, or one used in its own value.
    'function A() { const content = <Spinner />; return <Pressable onPress={go}>{content}</Pressable> }',
    'function A({ content }) { return <Pressable onPress={go}>{content}</Pressable> }',
    'function A() { let content; return <Pressable onPress={go}>{content}</Pressable> }',
    'const content = <Pressable onPress={go}>{content}</Pressable>',
    // Spreads that do not name it in every case.
    '<Pressable onPress={go} {...testProps("close")} />',
    '<Pressable onPress={go} {...a.labelled("close")} />',
    '<Pressable onPress={go} {...{ testID: "close" }} />',
    '<Pressable onPress={go} {...{ accessible: true }} />',
    '<Pressable onPress={go} {...{ accessible: hidden }} />',
    '<Pressable onPress={go} {...(own ? { accessibilityLabel: label } : {})} />',
    '<Pressable onPress={go} {...[]} />',
    // A name prop that is not one: the attribute is namespaced.
    '<Pressable onPress={go} a:accessibilityLabel="x" />',
    // onLongPress alone makes a control too.
    '<Row onLongPress={go} />',
    // A branch that draws a variable it cannot see.
    '<Pressable onPress={go}>{ready ? icon : null}</Pressable>',
    'function A(props) { const { content } = props; return <Pressable onPress={go}>{content}</Pressable> }',
  ].map((code) => ({ code, errors: [control] })),
});

tester.run('accessible-name: inputs', rule, {
  valid: [
    '<TextInput accessibilityLabel={LL.a()} />',
    '<TextInput placeholder={LL.a()} />',
    '<TextInput label="Amount" />',
    { code: '<Input placeholder="0" />', options: [{ inputs: ['Input'] }] },
  ],
  invalid: [
    '<TextInput value={v} />',
    '<TextInput placeholder="" />',
    { code: '<Input />', options: [{ inputs: ['Input'] }] },
  ].map((test) => ({ ...(typeof test === 'string' ? { code: test } : test), errors: [input] })),
});

tester.run('accessible-name: images', rule, {
  valid: [
    '<Image source={logo} accessibilityLabel={LL.a()} />',
    '<Image source={logo} accessible={false} />',
    '<Svg importantForAccessibility="no" />',
    // Inside a control, or an element that is named or hidden: that element carries it.
    '<Pressable onPress={go} accessibilityLabel="Close"><Icon name="close" /></Pressable>',
    '<Button title="Send" icon={<Icon name="send" />} />',
    '<View accessible accessibilityLabel="Paid"><Svg /></View>',
    '<View accessibilityElementsHidden><Image source={x} /></View>',
    '<Pressable onPress={go}>{list.map(() => <Icon />)}</Pressable>',
    // An SVG module's component, marked or named.
    "import Logo from './logo.svg'; const a = <Logo accessible={false} />",
    // Not an image.
    "import Logo from './logo.png'; const a = <Logo />",
    '<BlinkIcon name="x" />',
    { code: "import Logo from './logo.svg'; const a = <Logo />", options: [{ imageModules: '' }] },
  ],
  invalid: [
    ...[
      '<Image source={logo} />',
      '<Svg width={4} />',
      '<View><Icon name="info" /></View>',
      '<Row icon={<Icon name="info" />} />',
    ].map((code) => ({ code, errors: [image] })),
    {
      code: "import Logo, { Mark } from './logo.svg'; const a = <><Logo /><Mark /></>",
      errors: [image, image],
    },
    { code: '<BlinkIcon name="x" />', options: [{ images: ['BlinkIcon'] }], errors: [image] },
  ],
});

tester.run('accessible-name: files', rule, {
  valid: [
    { code: '<Pressable onPress={go} />', filename: 'screen.spec.tsx' },
    { code: '<Pressable onPress={go} />', filename: 'screen.test.tsx' },
    { code: '<Pressable onPress={go} />', filename: 'x.tsx', options: [{ ignore: 'x\\.tsx$' }] },
  ],
  invalid: [
    { code: '<Pressable onPress={go} />', filename: 'screen.tsx', errors: [control] },
    {
      code: '<Pressable onPress={go} />',
      filename: 'screen.spec.tsx',
      options: [{ ignore: '' }],
      errors: [control],
    },
  ],
});

tester.run('accessible-name: a member element and an element prop', rule, {
  valid: [
    {
      code: '<ListItem onPress={go}><ListItem.Title>Send</ListItem.Title></ListItem>',
      options: [{ textComponents: ['ListItem.Title'] }],
    },
    '<Pressable onPress={go} accessibilityLabel=<Text>x</Text> />',
  ],
  invalid: [{ code: '<ListItem onPress={go}><ListItem.Title /></ListItem>', errors: [control] }],
});

describe('elementName', () => {
  it('joins a member name with dots', () => {
    const name = {
      type: 'JSXMemberExpression',
      object: {
        type: 'JSXMemberExpression',
        object: { type: 'JSXIdentifier', name: 'A' },
        property: { type: 'JSXIdentifier', name: 'B' },
      },
      property: { type: 'JSXIdentifier', name: 'C' },
    };
    assert.equal(elementName(name), 'A.B.C');
  });
});

describe('oxlint.config.mts', () => {
  it('turns the rule on as an error, with the app’s options and no baseline', () => {
    assert.ok(config.jsPlugins.includes('./scripts/oxlint-a11y.mts'));
    assert.deepEqual(config.rules['a11y/accessible-name'], ['error', A11Y_OPTIONS]);
  });

  it('adds to the rule’s defaults rather than dropping them', () => {
    for (const key of ['images', 'inputs', 'textComponents'] as const) {
      for (const name of DEFAULT_OPTIONS[key]) {
        assert.ok(A11Y_OPTIONS[key]?.includes(name), `${key}: ${name}`);
      }
    }
  });

  it('names only components the app declares', () => {
    const sources = fs
      .readdirSync(path.join(root, 'app'), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx') && !file.endsWith('.spec.tsx'))
      .map((file) => fs.readFileSync(path.join(root, 'app', file), 'utf8'))
      .join('\n');
    for (const name of A11Y_OPTIONS.namedComponents ?? []) {
      assert.match(sources, new RegExp(`(const|function) ${name}\\b`), name);
    }
  });
});
