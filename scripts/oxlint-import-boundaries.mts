// oxlint rules that keep code in its layer and account namespace (see "Code
// Organization" in docs/architecture.md). Main enforces the same two policies with
// ESLint's import/no-restricted-paths and @typescript-eslint/no-restricted-imports; this
// app lints with Biome and oxlint, so they live here as an oxlint JS plugin, wired up in
// oxlint.config.mts.
//
//   import-boundaries/no-cross-namespace  custodial code reaching self-custodial code, or
//                           the other way round. Checked on the path an import resolves
//                           to, so an alias, a relative path, a type import, a re-export,
//                           a dynamic import() and a require() are all caught.
//   import-boundaries/layers  an import, as written, that crosses a layer: the rows of
//                           LAYERS below, one per row of the Enforcement table.
//
// Specs (*.spec.*, and everything outside app/) are left out: main's sit in __tests__,
// out of these rules' reach, and ours sit beside the code they test.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The self-custodial namespace: its own tree and its two screen trees. */
const SELF_CUSTODIAL = [
  'app/self-custodial',
  'app/screens/self-custodial',
  'app/screens/settings-screen/self-custodial',
];
const CUSTODIAL = ['app/custodial'];

/** The hard boundary between the two account namespaces, on resolved paths. */
const ZONES = [
  {
    target: CUSTODIAL,
    from: SELF_CUSTODIAL,
    message: 'Custodial code must not depend on self-custodial code.',
  },
  {
    target: SELF_CUSTODIAL,
    from: CUSTODIAL,
    message: 'Self-custodial code must not depend on custodial code.',
  },
];

const SDK = '@breeztech';
const SDK_MESSAGE = 'The Breez SDK is only imported inside app/self-custodial.';

/** The layer rules, on the import as written. `files` and `except` are folders;
 *  `forbidden` names a module or folder (it and everything under it), `allowed` carves
 *  folders back out of it. */
const LAYERS: {
  files: string[];
  except?: string[];
  rules: { forbidden: string[]; allowed?: string[]; message: string }[];
}[] = [
  {
    files: ['app/types'],
    rules: [
      {
        forbidden: [
          '@app/graphql/generated',
          SDK,
          '@app/hooks',
          '@app/screens',
          '@app/custodial',
          '@app/self-custodial',
        ],
        message:
          "app/types holds the ports and the app's own types. It must not depend on GraphQL, the SDK, hooks, screens or an account namespace.",
      },
    ],
  },
  {
    files: ['app/utils', 'app/hooks', 'app/components', 'app/config', 'app/store', 'app/graphql'],
    rules: [
      {
        forbidden: ['@app/screens'],
        message: 'Shared code must not depend on a screen. Move what both need out of the screen.',
      },
      { forbidden: [SDK], message: SDK_MESSAGE },
    ],
  },
  {
    files: ['app/custodial', 'app/self-custodial'],
    rules: [
      {
        forbidden: ['@app/screens'],
        message:
          'An account namespace must not depend on a screen. Move what both need to app/types or into the namespace.',
      },
    ],
  },
  {
    files: ['app/screens'],
    except: ['app/screens/self-custodial', 'app/screens/settings-screen/self-custodial'],
    rules: [
      {
        forbidden: ['@app/custodial', '@app/self-custodial'],
        allowed: ['@app/custodial/components', '@app/self-custodial/components'],
        message:
          "A shared screen reads account data through the hooks in app/hooks. Only a namespace's components may be rendered here.",
      },
      { forbidden: [SDK], message: SDK_MESSAGE },
    ],
  },
];

/** `name` is `folder` or lies under it. */
const within = (name: string, folder: string): boolean =>
  name === folder || name.startsWith(`${folder}/`);
const withinAny = (name: string, folders: string[]): boolean =>
  folders.some((folder) => within(name, folder));

/** The linted file, relative to the repo, or undefined when no rule here applies to it. */
const appFile = (filename: string): string | undefined => {
  const file = path.relative(ROOT, filename).split(path.sep).join('/');
  if (!file.startsWith('app/') || /\.spec\.[cm]?[jt]sx?$/.test(file)) return undefined;
  return file;
};

/** Where a specifier points, relative to the repo: an @app/ alias or a relative path.
 *  A package stays as written. */
export const resolveSpecifier = (file: string, specifier: string): string => {
  if (specifier.startsWith('@app/')) return `app/${specifier.slice('@app/'.length)}`;
  if (specifier.startsWith('.')) return path.posix.join(path.posix.dirname(file), specifier);
  return specifier;
};

type Node = { type: string; [key: string]: unknown };
type Context = {
  filename: string;
  report: (descriptor: { node: Node; message: string }) => void;
};

const stringLiteral = (node: unknown): node is Node & { value: string } =>
  !!node && (node as Node).type === 'Literal' && typeof (node as Node).value === 'string';

/** Calls `check` with every module the file reaches by a static specifier. `all` adds
 *  dynamic import(), require() and `import x = require()` to the import and re-export
 *  declarations. */
const visitSpecifiers = (check: (source: Node & { value: string }) => void, all: boolean) => {
  const declaration = (node: Node) => {
    if (stringLiteral(node.source)) check(node.source);
  };
  const visitors: Record<string, (node: Node) => void> = {
    ImportDeclaration: declaration,
    ExportNamedDeclaration: declaration,
    ExportAllDeclaration: declaration,
  };
  if (!all) return visitors;
  return {
    ...visitors,
    ImportExpression: declaration,
    CallExpression(node: Node) {
      const callee = node.callee as Node;
      const [argument] = node.arguments as Node[];
      if (callee.type === 'Identifier' && callee.name === 'require' && stringLiteral(argument)) {
        check(argument);
      }
    },
    TSExternalModuleReference(node: Node) {
      if (stringLiteral(node.expression)) check(node.expression);
    },
  };
};

const noCrossNamespace = {
  meta: {
    type: 'problem',
    docs: { description: 'Keep the custodial and self-custodial namespaces apart' },
  },
  create(context: Context) {
    const file = appFile(context.filename);
    if (!file) return {};
    const zones = ZONES.filter((zone) => withinAny(file, zone.target));
    if (zones.length === 0) return {};
    return visitSpecifiers((source) => {
      const target = resolveSpecifier(file, source.value);
      for (const zone of zones) {
        if (withinAny(target, zone.from)) context.report({ node: source, message: zone.message });
      }
    }, true);
  },
};

/** `@scope/x` names the folder `@scope` by its first segment too: `@breeztech` covers
 *  every package of the scope. */
const reaches = (specifier: string, module: string): boolean => within(specifier, module);

const layers = {
  meta: { type: 'suggestion', docs: { description: 'Keep imports inside their layer' } },
  create(context: Context) {
    const file = appFile(context.filename);
    if (!file) return {};
    const rules = LAYERS.filter(
      (layer) => withinAny(file, layer.files) && !withinAny(file, layer.except ?? []),
    ).flatMap((layer) => layer.rules);
    if (rules.length === 0) return {};
    return visitSpecifiers((source) => {
      for (const rule of rules) {
        const forbidden = rule.forbidden.some((module) => reaches(source.value, module));
        const allowed = (rule.allowed ?? []).some((module) => reaches(source.value, module));
        if (forbidden && !allowed) context.report({ node: source, message: rule.message });
      }
    }, false);
  },
};

export default {
  meta: { name: 'import-boundaries' },
  rules: { 'no-cross-namespace': noCrossNamespace, layers },
};
