import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { gql } = require('@apollo/client') as typeof import('@apollo/client');
const { addTypenameToDocument } =
  require('@apollo/client/utilities') as typeof import('@apollo/client/utilities');
const { gqlPluckFromCodeStringSync } =
  require('@graphql-tools/graphql-tag-pluck') as typeof import('@graphql-tools/graphql-tag-pluck');
const { print: printGql } = require('graphql') as typeof import('graphql');

/** Plucks the gql documents from `source` (skipping @client ones) and prints them with __typename added. */
export function buildGql(filepath: string, source: string): string {
  const result = gqlPluckFromCodeStringSync(filepath, source);
  const asStr = result
    .filter((item: { body: string }) => !item.body.includes('@client'))
    .map((item: { body: string }) => `${item.body}\n\n`)
    .sort()
    .join('');

  return printGql(addTypenameToDocument(gql(asStr)));
}

export function createGql(filepath: string, outputPath: string): void {
  fs.writeFileSync(outputPath, buildGql(filepath, fs.readFileSync(filepath, 'utf8')));
}

if (import.meta.main) {
  createGql('app/graphql/generated.ts', 'app/graphql/generated.gql');
}
