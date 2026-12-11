/*
 * POSIX path arithmetic for the domain, which may not use `node:path`: joining a relative
 * specifier to a directory and back, so a generated module's imports can be written for one
 * directory and moved to another.
 */

const segments = (path: string): string[] => path.split('/').filter((part) => part !== '');

/** The absolute path a relative specifier names from an absolute directory. */
export const resolvePath = (directory: string, specifier: string): string => {
  const parts = segments(directory);
  for (const part of segments(specifier)) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return `/${parts.join('/')}`;
};

/** A relative import specifier from an absolute directory to an absolute file. */
export const relativeSpecifier = (directory: string, target: string): string => {
  const from = segments(directory);
  const to = segments(target);
  let shared = 0;
  while (shared < from.length && from[shared] === to[shared]) shared++;
  const up = from.slice(shared).map(() => '..');
  const relative = [...up, ...to.slice(shared)].join('/');
  return up.length === 0 ? `./${relative}` : relative;
};

/** The directory of an absolute file. */
export const directoryOf = (file: string): string => file.slice(0, file.lastIndexOf('/')) || '/';

export const baseName = (file: string): string => file.slice(file.lastIndexOf('/') + 1);
