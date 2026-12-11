/** The file operations the use-cases need. Paths are absolute or relative to the process. */
export interface FileSystem {
  /** The file's bytes, or null when there is no such file. */
  read(path: string): Promise<Uint8Array | null>;
  /** Writes the file, creating its directory. */
  write(path: string, bytes: Uint8Array): Promise<void>;
  remove(path: string): Promise<void>;
  /** Every file under the directory, recursively, as paths relative to it; [] when it is missing. */
  list(directory: string): Promise<string[]>;
  /** A new empty directory for scratch work. */
  makeTempDir(prefix: string): Promise<string>;
  /** Deletes a directory makeTempDir returned, with everything in it. */
  removeTempDir(path: string): Promise<void>;
}
