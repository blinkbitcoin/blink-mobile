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

export type ConfigFields = Readonly<Record<string, unknown>>;

export const configRecord = (value: unknown, where: string): ConfigFields =>
  typeof value === 'object' && value !== null
    ? (value as ConfigFields)
    : fail('config', `${where} must be an object`);

export const configText = (fields: ConfigFields, key: string, fallback?: string): string => {
  const value = fields[key] ?? fallback;
  return typeof value === 'string' && value !== ''
    ? value
    : fail('config', `${key} must be a non-empty string`);
};

const positive = (fields: ConfigFields, key: string, fallback: number): number => {
  const value = fields[key] ?? fallback;
  return typeof value === 'number' && value > 0
    ? value
    : fail('config', `${key} must be a positive number`);
};

const textList = (fields: ConfigFields, key: string): readonly string[] | undefined => {
  const value = fields[key];
  const valid =
    value === undefined ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'));
  return valid
    ? (value as readonly string[] | undefined)
    : fail('config', `${key} must be a list of strings`);
};

const sourceConfig = (fields: ConfigFields): SourceConfig => {
  const pages = textList(fields, 'pages');
  const base = {
    repo: configText(fields, 'repo'),
    path: configText(fields, 'path'),
    ref: configText(fields, 'ref', 'main'),
  };
  return pages === undefined ? base : { ...base, pages };
};

export const parseImportConfig = (raw: unknown): ImportConfig => {
  const fields = configRecord(raw, 'the config');
  return {
    source: sourceConfig(configRecord(fields.source, 'source')),
    outputDir: configText(fields, 'outputDir', '.'),
    shotsLimitBytes: positive(fields, 'shotsLimitBytes', DEFAULT_SHOTS_LIMIT_BYTES),
  };
};
