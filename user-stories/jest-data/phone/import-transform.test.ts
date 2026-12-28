import { transformSync } from '@babel/core';

const built = (source: string): string =>
  transformSync(source, {
    babelrc: false,
    configFile: false,
    plugins: [jest.requireActual('./import-transform.cjs')],
  })?.code ?? '';

/** What an `import(...)` gives when the built code runs with a `require` of the test's own. */
const load = (path: string, require: (path: string) => unknown): Promise<unknown> => {
  const module: { exports?: Promise<unknown> } = {};
  new Function('module', 'require', built(`module.exports = import('${path}');`))(module, require);
  return module.exports as Promise<unknown>;
};

it('loads a part of the app when it is asked for, and hands it over in a promise', async () => {
  const asked: string[] = [];
  const part = load('./language', (path) => {
    asked.push(path);
    return { __esModule: true, default: 'Hola' };
  });
  expect(asked).toEqual([]);
  expect(await part).toMatchObject({ default: 'Hola' });
  expect(asked).toEqual(['./language']);
});

it('hands over a CommonJS part as its default, as Metro does', async () => {
  expect(await load('./words', () => ({ hello: 'Hola' }))).toMatchObject({
    default: { hello: 'Hola' },
    hello: 'Hola',
  });
});

it('rejects when the part cannot be loaded', async () => {
  const missing = load('./none', () => {
    throw new Error('no such module');
  });
  await expect(missing).rejects.toThrow('no such module');
});

it('leaves every other call as it is', () => {
  expect(built("load('./language');")).toBe("load('./language');");
});
