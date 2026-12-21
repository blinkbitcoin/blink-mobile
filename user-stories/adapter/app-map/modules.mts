// The app's modules as a graph: what a module imports (named imports followed through
// barrels to the module that defines them), and the module a screen's component comes from.
// Only app/ is read: packages, generated code and tests are not where a screen's controls are.
import path from 'node:path/posix';
import { nodesOfType, parseModule, type t } from './ast.mts';

/** The text of a repository file by its path from the root, or null when there is none. */
export type SourceReader = (file: string) => string | null;

const EXTENSIONS = ['', '.tsx', '.ts', '/index.tsx', '/index.ts'];
const READ = /^app\/.*\.tsx?$/;
const SKIPPED = /\.(?:spec|test)\.tsx?$|^app\/(?:graphql\/generated|i18n\/)/;
const DEPTH = 8;

export type Modules = {
  /** The module as a tree, or null when it is not one that is read. */
  treeOf(file: string): t.File | null;
  /** The module a specifier names from a module, or null for a package or what is not read. */
  resolve(from: string, specifier: string): string | null;
  /** The module that defines an export of a module, re-exports followed. */
  definitionOf(file: string, name: string, depth?: number): string;
  /** The modules a module (one that is read) imports, its type-only imports aside, in order. */
  importsOf(file: string): readonly string[];
  /** The module a component a module (one that is read) names comes from, wrappers followed. */
  componentOf(file: string, name: string, depth?: number): string | null;
};

const isRead = (file: string): boolean => READ.test(file) && !SKIPPED.test(file);

const exportedName = (node: t.Identifier | t.StringLiteral): string =>
  node.type === 'Identifier' ? node.name : node.value;

/** Whether the module itself declares the export (not a re-export). */
const declares = (file: t.File, name: string): boolean =>
  file.program.body.some((statement) => {
    if (statement.type === 'ExportDefaultDeclaration') return name === 'default';
    if (statement.type !== 'ExportNamedDeclaration' || statement.source) return false;
    const declared = nodesOfType(statement, 'Identifier').map((node) => node.name);
    return declared.includes(name);
  });

/** The source module and local name of a re-export of the name, each kind that could hold it. */
const reexports = (file: t.File, name: string): [string, string][] =>
  file.program.body.flatMap((statement): [string, string][] => {
    if (statement.type === 'ExportAllDeclaration') return [[statement.source.value, name]];
    if (statement.type !== 'ExportNamedDeclaration' || !statement.source) return [];
    const { value } = statement.source;
    return statement.specifiers.flatMap((specifier): [string, string][] =>
      specifier.type === 'ExportSpecifier' && exportedName(specifier.exported) === name
        ? [[value, specifier.local.name]]
        : [],
    );
  });

const importedName = (specifier: t.ImportDeclaration['specifiers'][number]): string | null => {
  if (specifier.type !== 'ImportSpecifier') return null;
  return specifier.importKind === 'type' ? '' : exportedName(specifier.imported);
};

export const moduleGraph = (read: SourceReader): Modules => {
  const parsed = new Map<string, t.File | null>();
  const parsedOf = (file: string): t.File | null => {
    if (!parsed.has(file)) {
      const text = isRead(file) ? read(file) : null;
      parsed.set(file, text === null ? null : parseModule(text));
    }
    return parsed.get(file) ?? null;
  };

  const resolve = (from: string, specifier: string): string | null => {
    const relative = specifier.startsWith('.') ? path.join(path.dirname(from), specifier) : null;
    const base = specifier.startsWith('@app/') ? `app/${specifier.slice(5)}` : relative;
    if (base === null) return null;
    return (
      EXTENSIONS.map((extension) => `${base}${extension}`).find(
        (file) => parsedOf(file) !== null,
      ) ?? null
    );
  };

  const definitionOf = (file: string, name: string, depth = 0): string => {
    const tree = parsedOf(file) as t.File;
    if (depth >= DEPTH || declares(tree, name)) return file;
    for (const [specifier, local] of reexports(tree, name)) {
      const target = resolve(file, specifier);
      if (target === null) continue;
      const found = definitionOf(target, local, depth + 1);
      if (found !== target || declares(parsedOf(target) as t.File, local)) return found;
    }
    return file;
  };

  const importsOf = (file: string): string[] => {
    const tree = parsedOf(file) as t.File;
    const files = nodesOfType(tree, 'ImportDeclaration').flatMap((declaration) => {
      const target =
        declaration.importKind === 'type' ? null : resolve(file, declaration.source.value);
      if (target === null) return [];
      return declaration.specifiers.flatMap((specifier) => {
        const name = importedName(specifier);
        if (name === '') return [];
        return name === null ? [target] : [definitionOf(target, name)];
      });
    });
    return [...new Set(files)];
  };

  const componentOf = (file: string, name: string, depth = 0): string | null => {
    if (depth >= DEPTH) return null;
    const tree = parsedOf(file) as t.File;
    const imported = nodesOfType(tree, 'ImportDeclaration').flatMap((declaration) =>
      declaration.specifiers
        .filter((specifier) => specifier.local.name === name)
        .map(
          (specifier) => [declaration.source.value, importedName(specifier) ?? 'default'] as const,
        ),
    );
    for (const [specifier, exported] of imported) {
      const target = resolve(file, specifier);
      return target === null ? null : definitionOf(target, exported);
    }
    const local = nodesOfType(tree, 'VariableDeclarator').find(
      (declarator) => declarator.id.type === 'Identifier' && declarator.id.name === name,
    );
    return local === undefined ? null : wrapped(file, local, depth);
  };

  /** A local wrapper's component: the innermost element it renders, or what it wraps. */
  const wrapped = (file: string, local: t.VariableDeclarator, depth: number): string | null => {
    const rendered = nodesOfType(local, 'JSXOpeningElement')
      .filter((element) => element.selfClosing && element.name.type === 'JSXIdentifier')
      .map((element) => (element.name as t.JSXIdentifier).name);
    const passed = nodesOfType(local, 'CallExpression').flatMap((call) =>
      call.arguments.flatMap((argument) => (argument.type === 'Identifier' ? [argument.name] : [])),
    );
    for (const candidate of [...rendered, ...passed]) {
      const found = componentOf(file, candidate, depth + 1);
      if (found !== null) return found;
    }
    return null;
  };

  return { treeOf: parsedOf, resolve, definitionOf, importsOf, componentOf };
};

/** How many imports away each module is from the start, the start at 0. */
export const importDistances = (modules: Modules, start: string): Map<string, number> => {
  const distances = new Map([[start, 0]]);
  let frontier = [start];
  for (let depth = 1; frontier.length > 0; depth++) {
    frontier = [...new Set(frontier.flatMap((file) => modules.importsOf(file)))].filter(
      (file) => !distances.has(file),
    );
    for (const file of frontier) distances.set(file, depth);
  }
  return distances;
};
