import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTranslationFromDisk } from 'typesafe-i18n/exporter';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RAW_EXPORT_PATH = `${__dirname}/../app/i18n/raw-i18n`;

export type TranslationReader = (locale: string) => Promise<{ translations: unknown }>;

const writeToFile = async (translation: unknown, locale: string, directory: string) => {
  const filePath = `${directory}/${locale}.json`;
  const data = `${JSON.stringify(translation, null, 4)}\n`;
  fs.writeFile(filePath, data, (err) => {
    if (err) {
      // biome-ignore lint/suspicious/noConsole: the CLI reports a failed write before it throws
      console.error(err);
      throw err;
    }
  });
};

export const exportTranslationsForLocale = async (
  locale: string,
  directory: string,
  readTranslation: TranslationReader = readTranslationFromDisk,
) => {
  const mapping = await readTranslation(locale);
  const translation = Array.isArray(mapping.translations)
    ? mapping.translations[0]
    : mapping.translations;
  if (translation) {
    await writeToFile(translation, locale, directory);
    return true;
  }
  return false;
};

export const resolveArgs = (argv: readonly string[]) => {
  const locale = argv[2] || 'en';
  const fallbackExportDirectory =
    locale === 'en'
      ? `${DEFAULT_RAW_EXPORT_PATH}/source`
      : `${DEFAULT_RAW_EXPORT_PATH}/translations`;
  const exportDirectory = argv[3] || fallbackExportDirectory;
  return { locale, exportDirectory };
};

if (import.meta.main) {
  const { locale, exportDirectory } = resolveArgs(process.argv);
  exportTranslationsForLocale(locale, exportDirectory);
}
