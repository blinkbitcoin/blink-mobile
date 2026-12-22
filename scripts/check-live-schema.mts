/**
 * Checks every request the app sends against the schema a backend serves right now, so a field
 * the backend renames or removes is found before a user finds it.
 *
 * Usage: node scripts/check-live-schema.mts <url> [--unsupported <file>] [--requests <file>]
 *
 * --unsupported names the requests that backend does not support yet, each with its reason
 * (production lacks what is not released); any other fails. Exits 1 on an unsupported request
 * and 2 when the schema could not be read, which says nothing about the requests.
 */
import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import {
  buildClientSchema,
  type GraphQLSchema,
  getIntrospectionQuery,
  type IntrospectionQuery,
  parse,
  separateOperations,
  validate,
} from 'graphql';

const TRIES = 3;
const WAIT_MS = 10_000;

type Io = {
  readonly fetch: typeof fetch;
  readonly log: (line: string) => void;
  readonly wait: (ms: number) => Promise<unknown>;
};

const readSchema = async (url: string, io: Io): Promise<GraphQLSchema> => {
  const response = await io.fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: getIntrospectionQuery() }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { data } = (await response.json()) as { data?: IntrospectionQuery };
  if (!data) throw new Error('the answer holds no schema');
  return buildClientSchema(data);
};

const readSchemaPatiently = async (url: string, io: Io, tries = TRIES): Promise<GraphQLSchema> => {
  try {
    return await readSchema(url, io);
  } catch (error) {
    if (tries === 1) throw error;
    await io.wait(WAIT_MS);
    return readSchemaPatiently(url, io, tries - 1);
  }
};

export const main = async (argv: string[], overrides: Partial<Io> = {}): Promise<number> => {
  const io: Io = { fetch, log: console.log, wait: setTimeout, ...overrides };
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      unsupported: { type: 'string' },
      requests: { type: 'string', default: 'app/graphql/generated.gql' },
    },
  });
  const [url] = positionals;
  if (!url) {
    io.log('Usage: check-live-schema <url> [--unsupported <file>] [--requests <file>]');
    return 2;
  }

  let schema: GraphQLSchema;
  try {
    schema = await readSchemaPatiently(url, io);
  } catch (error) {
    io.log(`::error::Could not read the schema of ${url}: ${(error as Error).message}`);
    return 2;
  }

  const listed: Record<string, string> = values.unsupported
    ? JSON.parse(readFileSync(values.unsupported, 'utf8'))
    : {};
  const requests = Object.entries(separateOperations(parse(readFileSync(values.requests, 'utf8'))));
  const unsupported = requests
    .map(([name, document]) => ({ name, errors: validate(schema, document) }))
    .filter(({ errors }) => errors.length > 0);
  const unlisted = unsupported.filter(({ name }) => !(name in listed));

  for (const { name, errors } of unlisted)
    io.log(
      `::error::${url} does not support ${name}: ${errors.map(({ message }) => message).join(' ')}`,
    );
  for (const name of Object.keys(listed))
    if (!unsupported.some((request) => request.name === name))
      io.log(`::notice::${name} is supported now: remove it from ${values.unsupported}`);
  if (unlisted.length > 0) return 1;

  const known = unsupported.length;
  io.log(
    known === 0
      ? `${url} supports all ${requests.length} requests`
      : `${known} of ${requests.length} requests ${known === 1 ? 'is' : 'are'} not supported yet, as listed`,
  );
  return 0;
};

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
