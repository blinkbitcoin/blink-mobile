import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { setDevScenario } from '@app/config/dev-scenario';
import {
  buildSchema,
  type DocumentNode,
  executeSync,
  type GraphQLFieldResolver,
  type GraphQLInputType,
  type GraphQLOutputType,
  isAbstractType,
  isEnumType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isObjectType,
  isRequiredInputField,
  Kind,
  type OperationDefinitionNode,
  parse,
  separateOperations,
  typeFromAST,
} from 'graphql';
import { of } from 'rxjs';
import { devScenarioLinksFor } from './dev-scenario-link';

/**
 * The answers the dev scenarios make up, held to the backend's schema: each is what the real
 * API could return to that request. A story built on one the API could not return stays green
 * while the app is broken against the backend.
 */
const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

const schema = buildSchema(read('schema.graphql'), { assumeValidSDL: true });

const STORIES = join(__dirname, '../../.maestro/stories');
const scenarios = [
  ...new Set(
    readdirSync(STORIES, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.yaml'))
      .flatMap((file) =>
        [
          ...readFileSync(join(STORIES, file), 'utf8').matchAll(
            /"name":"dev-scenario","on":"([^"]+)"/g,
          ),
        ].map((match) => match[1]),
      ),
  ),
].sort();

/**
 * Scenarios that still answer what the API cannot, and why. A fixed one has to leave the
 * list, so it only shrinks.
 */
const IMPOSSIBLE: Readonly<Record<string, string>> = {
  'card:lock-error':
    'cardUpdate is never null: the API fails with an error, and the app then shows its message, not the text card-127 expects',
  'card:close-error':
    'cardUpdate is never null: the API fails with an error, and the app then shows its message, not the text card-109 expects',
};

const scalar = (name: string): unknown => {
  if (name === 'Boolean') return false;
  return name === 'String' || name === 'ID' ? 'text' : 1;
};

const sampleInput = (type: GraphQLInputType): unknown => {
  if (isNonNullType(type)) return sampleInput(type.ofType);
  if (isListType(type)) return [sampleInput(type.ofType)];
  if (isEnumType(type)) return type.getValues()[0].name;
  if (!isInputObjectType(type)) return scalar(type.name);
  return Object.fromEntries(
    Object.values(type.getFields())
      .filter(isRequiredInputField)
      .map((field) => [field.name, sampleInput(field.type)]),
  );
};

const sampleVariables = (document: DocumentNode) => {
  const operation = document.definitions.find(
    (definition): definition is OperationDefinitionNode =>
      definition.kind === Kind.OPERATION_DEFINITION,
  );
  return Object.fromEntries(
    (operation?.variableDefinitions ?? [])
      .filter(({ type }) => type.kind === Kind.NON_NULL_TYPE)
      .map(({ variable, type }) => [
        variable.name.value,
        sampleInput(typeFromAST(schema, type) as GraphQLInputType),
      ]),
  );
};

const sampleOutput = (type: GraphQLOutputType): unknown => {
  if (isNonNullType(type)) return sampleOutput(type.ofType);
  if (isListType(type)) return [sampleOutput(type.ofType)];
  if (isEnumType(type)) return type.getValues()[0].name;
  if (isAbstractType(type)) return { __typename: schema.getPossibleTypes(type)[0].name };
  return isObjectType(type) ? {} : scalar(type.name);
};

const run = (
  document: DocumentNode,
  variableValues: Record<string, unknown>,
  fieldResolver: GraphQLFieldResolver<unknown, unknown>,
  rootValue: unknown = {},
) =>
  executeSync({
    schema,
    document,
    variableValues,
    rootValue,
    fieldResolver,
    typeResolver: (value) => (value as { __typename: string }).__typename,
  });

/** What in `data` the API could not have answered `document` with. */
const problemsIn = (
  document: DocumentNode,
  variables: Record<string, unknown>,
  data: unknown,
): string[] => {
  const problems: string[] = [];
  const { errors = [] } = run(
    document,
    variables,
    (source, _args, _context, { path, parentType }) => {
      const answer = source as Record<string, unknown>;
      const at = `${parentType.name}.${String(path.key)}`;
      const isNamedAsType =
        answer.__typename === undefined || answer.__typename === parentType.name;
      if (!isNamedAsType) problems.push(`${parentType.name} is named ${String(answer.__typename)}`);
      if (!(path.key in answer)) problems.push(`${at} is missing`);
      return answer[path.key];
    },
    data,
  );
  return [...new Set([...problems, ...errors.map(({ message }) => message)])];
};

const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });

const requests = Object.entries(separateOperations(parse(read('generated.gql')))).map(
  ([name, document]) => {
    const variables = sampleVariables(document);
    const real = run(document, variables, (_source, _args, _context, { returnType }) =>
      sampleOutput(returnType),
    );
    return { name, document, variables, real: real as ApolloLink.Result };
  },
);

/** Every problem in what the scenario answers; a request it leaves to the backend has none. */
const problemsOf = (scenario: string): string[] => {
  const [link] = devScenarioLinksFor('Local');
  setDevScenario(scenario);
  return requests.flatMap(({ name, document, variables, real }) => {
    const problems: string[] = [];
    ApolloLink.execute(
      ApolloLink.from([link, new ApolloLink(() => of(real))]),
      { query: document, variables },
      { client },
    )
      .subscribe({
        next: (result) => {
          if (result === real || result.errors) return;
          problems.push(...problemsIn(document, variables, result.data));
        },
        error: () => {},
      })
      .unsubscribe();
    return problems.map((problem) => `${name}: ${problem}`);
  });
};

describe('dev scenario answers', () => {
  afterEach(() => setDevScenario(null));

  it('are checked against requests the schema accepts', () => {
    expect(
      requests.flatMap(({ name, real }) => (real.errors ?? []).map((e) => [name, e.message])),
    ).toEqual([]);
  });

  // Asked twice: some scenarios fail once and then answer.
  const askedTwice = (scenario: string) => [
    ...new Set([...problemsOf(scenario), ...problemsOf(scenario)]),
  ];

  it.each(scenarios.filter((scenario) => !(scenario in IMPOSSIBLE)))(
    '%s could come from the API',
    (scenario) => {
      expect(askedTwice(scenario)).toEqual([]);
    },
  );

  it.each(Object.keys(IMPOSSIBLE))('%s is still on the list for a reason', (scenario) => {
    expect(scenarios).toContain(scenario);
    expect(askedTwice(scenario)).not.toEqual([]);
  });
});
