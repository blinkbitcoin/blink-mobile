/**
 * Fetches Google's libaddressinput metadata for all countries and bundles
 * it as a static JSON file used at runtime for address validation.
 *
 * Source: https://chromium-i18n.appspot.com/ssl-address
 * Same dataset Chrome and Android use for address forms.
 *
 * Usage: node scripts/fetch-address-metadata.mts
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.join(SCRIPT_DIR, '../app/utils/address-metadata/data.json');
const API_BASE_URL = 'https://chromium-i18n.appspot.com/ssl-address/data';
const BATCH_SIZE = 10;
const FALLBACK_COUNTRY_CODE = 'ZZ';

/** A country as Chromium's address-data service returns it: the fields read here. */
type RawCountry = {
  key: string;
  name: string;
  fmt?: string;
  require?: string;
  zip?: string;
  zipex?: string;
  upper?: string;
  zip_name_type?: string;
  state_name_type?: string;
  sub_keys?: string;
  sub_names?: string;
};

/** A country as app/utils/address-metadata/data.json stores it. */
type NormalizedCountry = {
  key: string;
  name: string;
  fmt?: string;
  require?: string;
  zip?: string;
  zipex?: string;
  upper?: string;
  zipNameType?: string;
  stateNameType?: string;
  subKeys?: string[];
  subNames?: string[];
};

type FetchFn = (url: string) => Promise<Response>;

export const fetchJSON = async <T,>(url: string, fetchFn: FetchFn = fetch): Promise<T> => {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return (await response.json()) as T;
};

export const normalizeCountry = ({
  key,
  name,
  fmt,
  require: requiredFields,
  zip,
  zipex,
  upper,
  zip_name_type: zipNameType,
  state_name_type: stateNameType,
  sub_keys: subKeys,
  sub_names: subNames,
}: RawCountry): NormalizedCountry => {
  const normalized: NormalizedCountry = { key, name };

  if (fmt) normalized.fmt = fmt;
  if (requiredFields) normalized.require = requiredFields;
  if (zip) normalized.zip = zip;
  if (zipex) normalized.zipex = zipex;
  if (upper) normalized.upper = upper;
  if (zipNameType) normalized.zipNameType = zipNameType;
  if (stateNameType) normalized.stateNameType = stateNameType;

  if (subKeys) {
    normalized.subKeys = subKeys.split('~');
    normalized.subNames = (subNames ?? subKeys).split('~');
  }

  return normalized;
};

export const fetchAllCountries = async (
  countryCodes: string[],
  fetchFn: FetchFn = fetch,
): Promise<RawCountry[]> => {
  const results: RawCountry[] = [];

  for (let offset = 0; offset < countryCodes.length; offset += BATCH_SIZE) {
    const batch = countryCodes.slice(offset, offset + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map((code) => fetchJSON<RawCountry>(`${API_BASE_URL}/${code}`, fetchFn)),
    );
    results.push(...batchResults);

    const fetched = Math.min(offset + BATCH_SIZE, countryCodes.length);
    process.stdout.write(`  fetched ${fetched}/${countryCodes.length}\r`);
  }

  process.stdout.write('\n');
  return results;
};

export const main = async ({
  fetchFn = fetch,
  outputPath = OUTPUT_PATH,
}: {
  fetchFn?: FetchFn;
  outputPath?: string;
} = {}) => {
  console.log('Fetching country list...');
  const root = await fetchJSON<{ countries: string }>(API_BASE_URL, fetchFn);
  const countryCodes = root.countries.split('~');

  console.log(`Fetching metadata for ${countryCodes.length} countries...`);
  const rawCountries = await fetchAllCountries(countryCodes, fetchFn);

  console.log('Fetching fallback (ZZ)...');
  const fetchedFallback = await fetchJSON<Partial<RawCountry>>(
    `${API_BASE_URL}/${FALLBACK_COUNTRY_CODE}`,
    fetchFn,
  );
  const rawFallback: RawCountry = {
    ...fetchedFallback,
    key: fetchedFallback.key ?? FALLBACK_COUNTRY_CODE,
    name: fetchedFallback.name ?? 'DEFAULT',
  };

  const countries = Object.fromEntries(
    rawCountries.map((entry) => [entry.key, normalizeCountry(entry)]),
  );

  const output = {
    generated: new Date().toISOString().split('T')[0],
    fallback: normalizeCountry(rawFallback),
    countries,
  };

  fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Done! ${Object.keys(countries).length} countries → ${outputPath}`);
};

if (import.meta.main) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
