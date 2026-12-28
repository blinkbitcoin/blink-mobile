// react-native-fs on the virtual phone: the app's files, kept in this phone's own folder on
// the computer, so they outlive an app restart and go when the app's data is cleared.
import fs from 'node:fs';
import { dirname } from 'node:path';
import { diskPath, strict, whileAlive } from './phone';

const io = fs.promises;
const missing = (path: string) =>
  Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: 'ENOENT' });

export const fileSystem = strict(
  'react-native-fs',
  whileAlive({
    DocumentDirectoryPath: '/data/documents',
    CachesDirectoryPath: '/data/caches',
    TemporaryDirectoryPath: '/data/temp',
    exists: async (path: string) => fs.existsSync(diskPath(path)),
    mkdir: async (path: string) => void (await io.mkdir(diskPath(path), { recursive: true })),
    unlink: async (path: string) => {
      if (!fs.existsSync(diskPath(path))) throw missing(path);
      await io.rm(diskPath(path), { recursive: true, force: true });
    },
    moveFile: async (from: string, to: string) => {
      await io.mkdir(dirname(diskPath(to)), { recursive: true });
      await io.rename(diskPath(from), diskPath(to));
    },
    readFile: async (path: string, encoding: BufferEncoding = 'utf8') =>
      io.readFile(diskPath(path), encoding),
    read: async (path: string, length = 0, position = 0, encoding: BufferEncoding = 'utf8') => {
      const all = await io.readFile(diskPath(path));
      return all.subarray(position, length > 0 ? position + length : undefined).toString(encoding);
    },
    writeFile: async (path: string, contents: string, encoding: BufferEncoding = 'utf8') => {
      await io.mkdir(dirname(diskPath(path)), { recursive: true });
      await io.writeFile(diskPath(path), contents, encoding);
    },
    readDir: async (path: string) =>
      (await io.readdir(diskPath(path), { withFileTypes: true })).map((entry) => {
        const full = `${path}/${entry.name}`;
        const stat = fs.statSync(diskPath(full));
        return {
          name: entry.name,
          path: full,
          size: stat.size,
          mtime: stat.mtime,
          isFile: () => entry.isFile(),
          isDirectory: () => entry.isDirectory(),
        };
      }),
    stat: async (path: string) => {
      if (!fs.existsSync(diskPath(path))) throw missing(path);
      const stat = await io.stat(diskPath(path));
      return {
        path,
        size: stat.size,
        mtime: stat.mtime,
        ctime: stat.ctime,
        isFile: () => stat.isFile(),
        isDirectory: () => stat.isDirectory(),
      };
    },
  }),
);
