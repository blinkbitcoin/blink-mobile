// react-native-fs: the app's files, kept in localStorage as base64, so a file of any bytes
// comes back as it was and is as long as it says.
import { Buffer } from 'buffer/index.js';
import { store } from './phone.ts';

const files = store('files');

export const DocumentDirectoryPath = '/data/documents';
export const CachesDirectoryPath = '/data/caches';
export const TemporaryDirectoryPath = '/data/temp';

type Encoding = 'utf8' | 'base64' | 'ascii';

const missing = (path: string) =>
  Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: 'ENOENT' });

const bytesOf = (path: string): Buffer => {
  const kept = files.get(path);
  if (kept === null) throw missing(path);
  return Buffer.from(kept, 'base64');
};
const keep = (path: string, bytes: Buffer) => files.set(path, bytes.toString('base64'));

/** The file itself, or every file under the folder; folders are only the names in the paths. */
const under = (path: string) =>
  files.keys().filter((key) => key === path || key.startsWith(`${path}/`));

const statOf = (path: string) => {
  const isFile = files.get(path) !== null;
  return {
    path,
    name: path.slice(path.lastIndexOf('/') + 1),
    size: isFile ? bytesOf(path).length : 0,
    mtime: new Date(),
    ctime: new Date(),
    isFile: () => isFile,
    isDirectory: () => !isFile,
  };
};

export default {
  DocumentDirectoryPath,
  CachesDirectoryPath,
  TemporaryDirectoryPath,
  exists: async (path: string) => under(path).length > 0,
  mkdir: async () => {},
  unlink: async (path: string) => {
    if (under(path).length === 0) throw missing(path);
    under(path).forEach(files.delete);
  },
  moveFile: async (from: string, to: string) => {
    keep(to, bytesOf(from));
    files.delete(from);
  },
  readFile: async (path: string, encoding: Encoding = 'utf8') => bytesOf(path).toString(encoding),
  read: async (path: string, length = 0, position = 0, encoding: Encoding = 'utf8') =>
    bytesOf(path)
      .slice(position, length > 0 ? position + length : undefined)
      .toString(encoding),
  writeFile: async (path: string, text: string, encoding: Encoding = 'utf8') =>
    keep(path, Buffer.from(text, encoding)),
  appendFile: async (path: string, text: string, encoding: Encoding = 'utf8') => {
    const before = files.get(path) === null ? Buffer.alloc(0) : bytesOf(path);
    keep(path, Buffer.concat([before, Buffer.from(text, encoding)]));
  },
  readDir: async (path: string) => under(path).map(statOf),
  stat: async (path: string) => {
    if (under(path).length === 0) throw missing(path);
    return statOf(path);
  },
};
