// Lists the i18n keys in app/i18n/en/index.ts that no code under app/ reads.
// Parses the source with TypeScript 7 (@typescript/native), the compiler
// check:types runs, through its project API.
//
// Usage: pnpm find-unused-ll-keys
import fs from 'node:fs';
import path from 'node:path';

import {
  isIdentifier,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isVariableStatement,
} from '@typescript/native/ast/is';
import { API } from '@typescript/native/sync';

type ObjectLiteral = Parameters<typeof isObjectLiteralExpression>[0] & {
  properties: readonly Parameters<typeof isPropertyAssignment>[0][];
};

const LOCALE_FILE = 'app/i18n/en/index.ts';

export function extractKeysFromObjectLiteral(
  objLiteral: ObjectLiteral,
  keyPath: string[] = [],
): string[] {
  let keys: string[] = [];

  for (const property of objLiteral.properties) {
    if (isPropertyAssignment(property) && isIdentifier(property.name)) {
      keys.push([...keyPath, property.name.text].join('.'));

      if (isObjectLiteralExpression(property.initializer)) {
        keys = keys.concat(
          extractKeysFromObjectLiteral(property.initializer as ObjectLiteral, [
            ...keyPath,
            property.name.text,
          ]),
        );
      }
    }
  }

  return keys;
}

// The api is a parameter only so the test can reach the no-project guard:
// TypeScript 7 throws from createSnapshot itself for any real file it cannot place.
export function parseLocalizationFile(
  filePath: string,
  api: Pick<API, 'createSnapshot' | 'close'> = new API({ cwd: process.cwd() }),
): string[] {
  const file = path.resolve(filePath).replaceAll('\\', '/');
  try {
    const snapshot = api.createSnapshot({ openFiles: [file] });
    const sourceFile = snapshot.getDefaultProjectForFile(file)?.program.getSourceFile(file);
    if (!sourceFile) throw new Error(`TypeScript found no project containing ${filePath}`);

    let keys: string[] = [];
    sourceFile.forEachChild((node) => {
      if (isVariableStatement(node)) {
        for (const declaration of node.declarationList.declarations) {
          if (
            isIdentifier(declaration.name) &&
            declaration.name.text === 'en' &&
            declaration.initializer &&
            isObjectLiteralExpression(declaration.initializer)
          ) {
            keys = extractKeysFromObjectLiteral(declaration.initializer as ObjectLiteral);
          }
        }
      }
    });
    return keys;
  } finally {
    api.close();
  }
}

export function scanDirectory(directory: string, callback: (filePath: string) => void): void {
  for (const file of fs.readdirSync(directory)) {
    const fullPath = path.join(directory, file);
    if (fs.statSync(fullPath).isDirectory()) {
      scanDirectory(fullPath, callback);
    } else if (/\.(tsx?|jsx?)$/.test(fullPath)) {
      callback(fullPath);
    }
  }
}

export function findUnusedKeys(localeFile: string, sourceDirectory: string): string[] {
  const localizationKeys = parseLocalizationFile(localeFile);
  const usedKeys = new Set<string>();

  scanDirectory(sourceDirectory, (filePath) => {
    const fileContent = fs.readFileSync(filePath, 'utf8');
    for (const key of localizationKeys) {
      // A call to the key with any arguments, through each name the app reads LL by.
      const patterns = [
        `LL.${key}\\(.*?\\)`,
        `translate.${key}\\(.*?\\)`,
        `translations.${key}\\(.*?\\)`,
      ];
      if (patterns.some((pattern) => new RegExp(pattern).test(fileContent))) {
        usedKeys.add(key);
      }
    }
  });

  return (
    localizationKeys
      .filter((key) => !usedKeys.has(key))
      .filter((key) => key.includes('.'))
      // sections that have complex logic and not via LL.xxx in code
      .filter((key) => !key.includes('EarnScreen'))
      .filter((key) => !key.includes('NotificationSettingsScreen'))
  );
}

if (import.meta.main) {
  // biome-ignore lint/suspicious/noConsole: the CLI script's output is this report
  console.log('Unused Keys:', findUnusedKeys(LOCALE_FILE, 'app'));
}
