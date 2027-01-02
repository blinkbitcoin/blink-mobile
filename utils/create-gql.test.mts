import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildGql, createGql } from './create-gql.ts';

const scriptPath = fileURLToPath(new URL('./create-gql.ts', import.meta.url));

const source = `import { gql } from '@apollo/client';
export const UserDocument = gql\`
    query user {
  me {
    id
    username
  }
}
    \`;
export const LocalDocument = gql\`
    query local @client {
  hideBalance
}
    \`;
export const AddDocument = gql\`
    mutation add($input: AddInput!) {
  add(input: $input) {
    errors {
      message
    }
  }
}
    \`;
`;

const expected = `mutation add($input: AddInput!) {
  add(input: $input) {
    errors {
      message
      __typename
    }
    __typename
  }
}

query user {
  me {
    id
    username
    __typename
  }
}`;

let dir: string;

before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'create-gql-'));
});

after(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('buildGql', () => {
  test('sorts the documents, drops @client ones and adds __typename', () => {
    assert.equal(buildGql('generated.ts', source), expected);
  });
});

describe('createGql', () => {
  test('reads the source file and writes the .gql file', () => {
    const input = path.join(dir, 'in.ts');
    const output = path.join(dir, 'out.gql');
    fs.writeFileSync(input, source);
    createGql(input, output);
    assert.equal(fs.readFileSync(output, 'utf8'), expected);
  });

  test('throws when the source file is missing', () => {
    assert.throws(() => createGql(path.join(dir, 'missing.ts'), path.join(dir, 'x.gql')), {
      code: 'ENOENT',
    });
  });
});

describe('command line', () => {
  test('writes app/graphql/generated.gql from app/graphql/generated.ts in the working directory', () => {
    const cwd = fs.mkdtempSync(path.join(dir, 'cli-'));
    fs.mkdirSync(path.join(cwd, 'app/graphql'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'app/graphql/generated.ts'), source);
    const stdout = execFileSync(process.execPath, [scriptPath], { cwd, encoding: 'utf8' });
    assert.equal(stdout, '');
    assert.equal(fs.readFileSync(path.join(cwd, 'app/graphql/generated.gql'), 'utf8'), expected);
  });
});
