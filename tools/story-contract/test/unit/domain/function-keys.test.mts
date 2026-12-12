import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Range } from '../../../src/domain/coverage.mts';
import type { FunctionHits } from '../../../src/domain/coverage-merge.mts';
import { functionKeys, textOf } from '../../../src/domain/function-keys.mts';

const range = (from: [number, number], to: [number, number]): Range => ({
  start: { line: from[0], column: from[1] },
  end: { line: to[0], column: to[1] },
});

const fn = (name: string, loc: Range): FunctionHits => ({
  name,
  line: loc.start.line,
  loc,
  hits: 0,
});

describe('textOf', () => {
  it('takes what a range covers, on one line or several', () => {
    const source = 'const a = () => 1;\nfunction b() {\n  return 2;\n}\n';
    assert.equal(textOf(source, range([1, 10], [1, 17])), '() => 1');
    assert.equal(textOf(source, range([2, 0], [4, 1])), 'function b() {\n  return 2;\n}');
    assert.equal(textOf(source, range([9, 0], [9, 3])), '');
  });
});

describe('functionKeys', () => {
  const SOURCE = [
    'export const main = () => {', // 1
    '  items.map((item) => item.id);', // 2
    '  const onPress = () => setOpen(false);', // 3
    '};', // 4
    'const onPress = () => close();', // 5
    'items.map((item) => item.id);', // 6
  ].join('\n');

  it('keys a function by its name when the name is its own in the file', () => {
    assert.deepEqual(functionKeys('app/a.ts', [fn('main', range([1, 20], [4, 1]))], SOURCE), [
      'app/a.ts#main',
    ]);
  });

  it('keys unnamed functions, and repeated names, by their text, so moving them keeps the key', () => {
    const keys = functionKeys(
      'app/a.ts',
      [
        fn('(anonymous_1)', range([2, 12], [2, 30])),
        fn('onPress', range([3, 18], [3, 38])),
        fn('onPress', range([5, 16], [5, 29])),
        fn('(anonymous_4)', range([6, 10], [6, 28])),
      ],
      SOURCE,
    );
    assert.match(String(keys[0]), /^app\/a\.ts#\(anonymous\):[0-9a-f]{8}$/);
    assert.match(String(keys[1]), /^app\/a\.ts#onPress:[0-9a-f]{8}$/);
    assert.notEqual(keys[1], keys[2]);
    // The same text twice: told apart by order.
    assert.equal(keys[3], `${keys[0]}~2`);

    // Moved down a line and reindented: the same key. Changed: another.
    const moved = `// a comment\n    ${SOURCE.split('\n')[1]?.trim()}`;
    assert.deepEqual(
      functionKeys('app/a.ts', [fn('(anonymous_9)', range([2, 14], [2, 32]))], moved),
      [keys[0]],
    );
    const changed = '  items.map((item) => item.name);';
    assert.notDeepEqual(
      functionKeys('app/a.ts', [fn('(anonymous_1)', range([1, 12], [1, 32]))], changed),
      [keys[0]],
    );
  });

  it('falls back to the line when the file cannot be read', () => {
    assert.deepEqual(
      functionKeys(
        'app/a.ts',
        [fn('(anonymous_1)', range([2, 12], [2, 30])), fn('main', range([1, 0], [4, 1]))],
        null,
      ),
      ['app/a.ts#(anonymous)@2', 'app/a.ts#main'],
    );
  });
});
