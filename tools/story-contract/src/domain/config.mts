import { fail } from './errors.mts';

export type SourceConfig = {
  readonly repo: string;
  readonly path: string;
  readonly ref: string;
  /** Top-level Markdown files of the source that are pages, not areas of stories. */
  readonly pages?: readonly string[];
};

/** A consumer's configuration, as its config module exports it (paths still relative). */
export type ImportConfig = {
  readonly source: SourceConfig;
  readonly outputDir: string;
  readonly shotsLimitBytes: number;
};

export const DEFAULT_SHOTS_LIMIT_BYTES = 30_000_000;

type Fields = Readonly<Record<string, unknown>>;

const record = (value: unknown, where: string): Fields =>
  typeof value === 'object' && value !== null
    ? (value as Fields)
    : fail('config', `${where} must be an object`);

const text = (fields: Fields, key: string, fallback?: string): string => {
  const value = fields[key] ?? fallback;
  return typeof value === 'string' && value !== ''
    ? value
    : fail('config', `${key} must be a non-empty string`);
};

const positive = (fields: Fields, key: string, fallback: number): number => {
  const value = fields[key] ?? fallback;
  return typeof value === 'number' && value > 0
    ? value
    : fail('config', `${key} must be a positive number`);
};

const textList = (fields: Fields, key: string): readonly string[] | undefined => {
  const value = fields[key];
  const valid =
    value === undefined ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'));
  return valid
    ? (value as readonly string[] | undefined)
    : fail('config', `${key} must be a list of strings`);
};

const sourceConfig = (fields: Fields): SourceConfig => {
  const pages = textList(fields, 'pages');
  const base = {
    repo: text(fields, 'repo'),
    path: text(fields, 'path'),
    ref: text(fields, 'ref', 'main'),
  };
  return pages === undefined ? base : { ...base, pages };
};

export const parseImportConfig = (raw: unknown): ImportConfig => {
  const fields = record(raw, 'the config');
  return {
    source: sourceConfig(record(fields.source, 'source')),
    outputDir: text(fields, 'outputDir', '.'),
    shotsLimitBytes: positive(fields, 'shotsLimitBytes', DEFAULT_SHOTS_LIMIT_BYTES),
  };
};
