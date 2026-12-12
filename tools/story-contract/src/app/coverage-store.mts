import type { FileMaps, SessionRecord } from '../domain/coverage.mts';
import { toBytes, toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';

/*
 * Where the fixture service keeps what the app sends, under the consumer's raw coverage
 * directory: each file's maps by their hash (`maps/<hash>.json`) and each session's record
 * (`sessions/<session>.json`). Hashes and session ids are tokens, checked before they get here.
 */

const MAP = /^maps\/([\w-]+)\.json$/;
const SESSION = /^sessions\/[\w-]+\.json$/;

export const coverageStore = (fs: FileSystem, directory: string) => {
  const readJson = async (file: string): Promise<unknown> =>
    // Each was just listed, so each is there to read.
    JSON.parse(toText((await fs.read(`${directory}/${file}`)) as Uint8Array));
  const writeJson = (file: string, value: unknown) =>
    fs.write(`${directory}/${file}`, toBytes(JSON.stringify(value)));
  return {
    /** Deletes everything kept: a run collects afresh. */
    clear: async (): Promise<void> => {
      for (const file of await fs.list(directory)) await fs.remove(`${directory}/${file}`);
    },
    saveMaps: (hash: string, maps: FileMaps) => writeJson(`maps/${hash}.json`, maps),
    saveSession: (record: SessionRecord) => writeJson(`sessions/${record.session}.json`, record),
    /** Every file's maps by hash, and every session, as the service wrote them. */
    load: async () => {
      const files = await fs.list(directory);
      const maps = new Map<string, FileMaps>();
      for (const file of files) {
        const hash = MAP.exec(file)?.[1];
        if (hash !== undefined) maps.set(hash, (await readJson(file)) as FileMaps);
      }
      const sessions = await Promise.all(files.filter((file) => SESSION.test(file)).map(readJson));
      return { maps, sessions: sessions as SessionRecord[] };
    },
  };
};

export type CoverageStore = ReturnType<typeof coverageStore>;
