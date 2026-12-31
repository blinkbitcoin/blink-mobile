// Removes the Suspense hooks @graphql-codegen/typescript-react-apollo writes into
// app/graphql/generated.ts. `pnpm dev:codegen` runs it right after graphql-codegen (a
// codegen hook would not do: codegen skips writing an unchanged file, and the hook with it).
//
// The plugin types a Suspense hook's options as optional even when the query's variables
// are required, which Apollo Client 4's useSuspenseQuery rejects, and no plugin version
// offers a switch. The app uses none of them; a screen that wants Suspense calls
// `useSuspenseQuery(SomeDocument, { variables })` from @apollo/client/react directly,
// which is what Apollo Client 4 recommends and types correctly.
//
// Strict on purpose: it fails when a Suspense hook survives or the two counts disagree,
// so a change in the plugin's output cannot leave a half-processed file behind.
import fs from 'node:fs';
import path from 'node:path';

const GENERATED = path.resolve('app/graphql/generated.ts');

// One hook: from 4.4 the plugin writes a `// @ts-ignore` line and two overload signatures
// (plain options, and options or skipToken) before the implementation; 4.3 wrote the
// implementation alone.
const HOOK =
  /^(?:\/\/ @ts-ignore\n)?(?:export function use\w+SuspenseQuery\([^\n)]*\): [^\n;]*;\n)*export function use(\w+)SuspenseQuery\(baseOptions\?: [^\n)]*\) \{\n {10}const options = [^\n]*\n {10}return ApolloReactHooks\.useSuspenseQuery<[^\n]*>\(\w+, options\);\n {8}\}\n/gm;
const RESULT_TYPE =
  /^export type (\w+)SuspenseQueryHookResult = ReturnType<typeof use\w+SuspenseQuery>;\n/gm;

export const strip = (file: string): void => {
  const source = fs.readFileSync(file, 'utf8');
  const hooks = source.match(HOOK)?.length ?? 0;
  const resultTypes = source.match(RESULT_TYPE)?.length ?? 0;
  if (hooks !== resultTypes) {
    throw new Error(`${file}: ${hooks} Suspense hooks but ${resultTypes} result types`);
  }

  const stripped = source.replace(HOOK, '').replace(RESULT_TYPE, '');
  if (/SuspenseQuery/.test(stripped)) {
    throw new Error(`${file}: a Suspense hook in a form this script does not know survived`);
  }

  fs.writeFileSync(file, stripped);
  // biome-ignore lint/suspicious/noConsole: build script reports what it stripped
  console.log(`strip-suspense-hooks: removed ${hooks} Suspense hooks from ${file}`);
};

// Only generated.ts carries hooks; any other path is left alone.
export const run = (args: readonly string[], generated: string = GENERATED): void => {
  for (const file of args.map((arg) => path.resolve(arg))) {
    if (file === generated) strip(file);
  }
};

if (import.meta.main) run(process.argv.slice(2));
