/* react-native-fs, as the app meets it. */
import { factoryReset, killApp } from './phone';
import { outcome, outOfTheBox, startWith } from './testing';

let RNFS: typeof import('react-native-fs');
const FOLDER = '/data/documents/notes';
const FILE = `${FOLDER}/a.txt`;

beforeEach(() => {
  outOfTheBox();
  RNFS = startWith('react-native-fs').default;
});
afterAll(factoryReset);

describe('the app’s files', () => {
  it('are there after they were written, in folders made on the way', async () => {
    expect(await RNFS.exists(FILE)).toBe(false);
    await RNFS.writeFile(FILE, 'hello');
    expect(await RNFS.exists(FILE)).toBe(true);
    expect(await RNFS.readFile(FILE)).toBe('hello');
    expect(await RNFS.readFile(FILE, 'base64')).toBe('aGVsbG8=');
  });

  it('take text given as base64 for the bytes it stands for', async () => {
    await RNFS.writeFile(FILE, 'aGVsbG8=', 'base64');
    expect(await RNFS.readFile(FILE)).toBe('hello');
  });

  it('are read in part: from a place, for a length, or to the end', async () => {
    await RNFS.writeFile(FILE, 'hello');
    expect(await RNFS.read(FILE, 2, 1)).toBe('el');
    expect(await RNFS.read(FILE)).toBe('hello');
    expect(await RNFS.read(FILE, 1, 0, 'base64')).toBe('aA==');
  });

  it('go where they are moved, into a folder that was not there', async () => {
    await RNFS.writeFile(FILE, 'hello');
    const to = `${RNFS.CachesDirectoryPath}/new/b.txt`;
    await RNFS.moveFile(FILE, to);
    expect(await RNFS.exists(FILE)).toBe(false);
    expect(await RNFS.readFile(to)).toBe('hello');
  });

  it('are listed with what each is', async () => {
    await RNFS.writeFile(FILE, 'hello');
    await RNFS.mkdir(`${FOLDER}/inner`);
    const listed = await RNFS.readDir(FOLDER);
    const [file, folder] = ['a.txt', 'inner'].map((name) =>
      listed.find((entry) => entry.name === name),
    );
    expect(file).toMatchObject({ path: FILE, size: 5 });
    expect(file?.mtime?.getTime()).toBeGreaterThan(0);
    expect([file?.isFile(), file?.isDirectory()]).toEqual([true, false]);
    expect([folder?.isFile(), folder?.isDirectory()]).toEqual([false, true]);
  });

  it('say what they are, one by one', async () => {
    await RNFS.writeFile(FILE, 'hello');
    const file = await RNFS.stat(FILE);
    expect(file).toMatchObject({ path: FILE, size: 5 });
    expect([file.isFile(), file.isDirectory()]).toEqual([true, false]);
  });

  it('are gone once deleted, a folder with all in it', async () => {
    await RNFS.writeFile(FILE, 'hello');
    await RNFS.unlink(FOLDER);
    expect(await RNFS.exists(FILE)).toBe(false);
  });

  it('outlive a start of the app, and not a clean install', async () => {
    await RNFS.writeFile(FILE, 'hello');
    killApp();
    RNFS = startWith('react-native-fs').default;
    expect(await RNFS.exists(FILE)).toBe(true);
    outOfTheBox();
    RNFS = startWith('react-native-fs').default;
    expect(await RNFS.exists(FILE)).toBe(false);
  });

  it('are not touched by what a killed app left running', async () => {
    await RNFS.writeFile(FILE, 'hello');
    killApp();
    expect(await outcome(RNFS.writeFile(FILE, 'too late'))).toBe('nothing');
    expect(await startWith('react-native-fs').default.readFile(FILE)).toBe('hello');
  });
});

describe('a file that is not there', () => {
  it.each([
    ['read', () => RNFS.readFile(FILE)],
    ['deleted', () => RNFS.unlink(FILE)],
    ['looked up', () => RNFS.stat(FILE)],
  ])('cannot be %s', async (_what, call) => {
    await expect(call()).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
