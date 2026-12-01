import fs from 'node:fs';
import { createRequire } from 'node:module';

// These packages ship CommonJS without an exports map: Node's ES-module loader
// cannot see their named exports (and rejects "@apollo/client/utilities" as a
// directory), so they load through require, typed as their imports would be.
const require = createRequire(import.meta.url);
const { gql } = require('@apollo/client') as typeof import('@apollo/client');
const { addTypenameToDocument } =
  require('@apollo/client/utilities') as typeof import('@apollo/client/utilities');
const { gqlPluckFromCodeStringSync } =
  require('@graphql-tools/graphql-tag-pluck') as typeof import('@graphql-tools/graphql-tag-pluck');
const { print: printGql } = require('graphql') as typeof import('graphql');

const filepath = 'app/graphql/generated.ts';

const result = gqlPluckFromCodeStringSync(filepath, fs.readFileSync(filepath, 'utf8'));
const asStr = result
  .filter((item: { body: string }) => !item.body.includes('@client'))
  .map((item: { body: string }) => `${item.body}\n\n`)
  .sort()
  .join('');

const withTypename = printGql(addTypenameToDocument(gql(asStr)));

fs.writeFileSync('app/graphql/generated.gql', withTypename);
