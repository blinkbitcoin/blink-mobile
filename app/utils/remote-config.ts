import { getRemoteConfig, getValue } from '@react-native-firebase/remote-config';

import { logError } from './log-error';

/**
 * Firebase Remote Config stores only JSON-encoded strings. These helpers parse
 * them back and surface ops misconfigurations via `logError`, so a silent
 * revert to baked-in defaults is observable.
 */

const SCOPE = 'remote-config';

export const serializeRemoteConfigDefault = (value: unknown): string => JSON.stringify(value);

const tryParseJson = <T>(raw: string, fallback: T, key: string): T => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logError({
      scope: SCOPE,
      error: new Error(`Invalid JSON for "${key}": ${reason}`),
      context: { key, rawSnippet: raw.slice(0, 100) },
    });
    return fallback;
  }
};

const describeShape = (value: unknown): string => {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const getRemoteConfigList = <T>(key: string, fallback: T[]): T[] => {
  const parsed = tryParseJson<unknown>(getValue(getRemoteConfig(), key).asString(), fallback, key);
  if (Array.isArray(parsed)) return parsed as T[];
  if (parsed !== fallback) {
    logError({
      scope: SCOPE,
      error: new Error(`Expected JSON array for "${key}"`),
      context: { key, actualShape: describeShape(parsed) },
    });
  }
  return fallback;
};

export const getRemoteConfigStringList = (key: string, fallback: string[]): string[] => {
  const raw = getRemoteConfigList<unknown>(key, fallback);
  if (raw === fallback) return fallback;

  const strings: string[] = [];
  let droppedCount = 0;
  for (const entry of raw) {
    if (typeof entry === 'string') {
      strings.push(entry.toUpperCase());
    } else {
      droppedCount += 1;
    }
  }
  if (droppedCount > 0) {
    logError({
      scope: SCOPE,
      error: new Error(`Dropped ${droppedCount} non-string entries from "${key}"`),
      context: { key, droppedCount, totalEntries: raw.length },
    });
  }
  return strings;
};

/**
 * Reads a scalar number, keeping `fallback` when the remote value is not usable.
 * `asNumber()` answers 0 for anything it cannot parse, and for a duration a real zero
 * means "no wait at all". A key that was never set answers with its registered default,
 * which is not a misconfiguration, so only a set-but-unusable value is reported.
 */
export const getRemoteConfigPositiveNumber = (key: string, fallback: number): number => {
  const value = getValue(getRemoteConfig(), key);
  const parsed = value.asNumber();
  if (Number.isFinite(parsed) && parsed > 0) return parsed;

  const raw = value.asString();
  if (raw) {
    logError({
      scope: SCOPE,
      error: new Error(`Expected a positive number for "${key}"`),
      context: { key, rawSnippet: raw.slice(0, 100) },
    });
  }
  return fallback;
};

export const getRemoteConfigObject = <T extends object>(key: string, fallback: T): T => {
  const parsed = tryParseJson<unknown>(getValue(getRemoteConfig(), key).asString(), fallback, key);
  if (isPlainObject(parsed)) return parsed as T;
  if (parsed !== fallback) {
    logError({
      scope: SCOPE,
      error: new Error(`Expected JSON object for "${key}"`),
      context: { key, actualShape: describeShape(parsed) },
    });
  }
  return fallback;
};

/**
 * Reads a JSON object of numeric values, merging it over `defaults`. Only keys
 * present in `defaults` whose remote value is a finite number are applied;
 * invalid values are dropped (and logged) so a config typo can never leak a
 * non-number into the UI. Unknown keys are ignored silently — newer configs
 * may carry keys this app version does not know yet.
 */
export const getRemoteConfigNumericObject = <T extends Record<string, number>>(
  key: string,
  defaults: T,
): T => {
  const parsed = getRemoteConfigObject<Record<string, unknown>>(key, defaults);
  if (parsed === (defaults as Record<string, unknown>)) return defaults;

  const merged: Record<string, number> = { ...defaults };
  const droppedKeys: string[] = [];
  for (const entryKey of Object.keys(defaults)) {
    if (entryKey in parsed) {
      const entryValue = parsed[entryKey];
      if (typeof entryValue === 'number' && Number.isFinite(entryValue)) {
        merged[entryKey] = entryValue;
      } else {
        droppedKeys.push(entryKey);
      }
    }
  }
  if (droppedKeys.length > 0) {
    logError({
      scope: SCOPE,
      error: new Error(`Dropped ${droppedKeys.length} non-numeric entries from "${key}"`),
      context: { key, droppedKeys },
    });
  }
  return merged as T;
};

/**
 * Reads a JSON object of string values, merging it over `defaults` the way
 * `getRemoteConfigNumericObject` does: only keys present in `defaults` whose remote
 * value is a non-empty string are applied, anything else keeps its default and is
 * logged, and unknown keys are ignored silently.
 */
export const getRemoteConfigStringObject = <T extends Record<string, string>>(
  key: string,
  defaults: T,
): T => {
  const parsed = getRemoteConfigObject<Record<string, unknown>>(key, defaults);
  if (parsed === (defaults as Record<string, unknown>)) return defaults;

  const merged: Record<string, string> = { ...defaults };
  const droppedKeys: string[] = [];
  for (const entryKey of Object.keys(defaults)) {
    if (entryKey in parsed) {
      const entryValue = parsed[entryKey];
      if (typeof entryValue === 'string' && entryValue.trim() !== '') {
        merged[entryKey] = entryValue.trim();
      } else {
        droppedKeys.push(entryKey);
      }
    }
  }
  if (droppedKeys.length > 0) {
    logError({
      scope: SCOPE,
      error: new Error(`Dropped ${droppedKeys.length} non-string entries from "${key}"`),
      context: { key, droppedKeys },
    });
  }
  return merged as T;
};
