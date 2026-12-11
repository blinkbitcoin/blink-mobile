import { fail } from '../domain/errors.mts';
import type { FixtureParams } from '../domain/ir.mts';
import type { FixtureHandlers, FixtureResult } from '../ports/fixture-handlers.mts';

/*
 * One fixture request, as a flow's fixture script sends it: `{ name, params }`, where params
 * are the plan's, every value text. Anything else is refused before a handler runs.
 */

export type FixtureRequest = { readonly name: string; readonly params: FixtureParams };

const isTextRecord = (value: unknown): value is FixtureParams =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((item) => typeof item === 'string');

/** The request in a body, or a fixture error saying what is wrong with it. */
export const parseFixtureRequest = (body: unknown): FixtureRequest => {
  const { name, params = {} } = (body ?? {}) as { name?: unknown; params?: unknown };
  if (typeof name !== 'string' || name === '')
    fail('fixture', 'a fixture request names its fixture: { "name": …, "params": { … } }');
  if (!isTextRecord(params)) fail('fixture', `fixture "${name}": params must map names to text`);
  return { name, params };
};

/** Runs the named fixture; one the consumer does not have fails, listing those it does. */
export const runFixture = async (
  handlers: FixtureHandlers,
  { name, params }: FixtureRequest,
): Promise<FixtureResult> => {
  const handler = Object.hasOwn(handlers, name) ? handlers[name] : undefined;
  if (handler === undefined) {
    const known = Object.keys(handlers).join(', ') || 'none';
    return fail('fixture', `no fixture "${name}" (the fixtures: ${known})`);
  }
  return handler(params);
};

/** A fixtures module's default export, checked: an object of functions, at least one. */
export const fixtureHandlersOf = (file: string, raw: unknown): FixtureHandlers => {
  const entries = typeof raw === 'object' && raw !== null ? Object.entries(raw) : [];
  const valid = entries.length > 0 && entries.every(([, handler]) => typeof handler === 'function');
  return valid
    ? (raw as FixtureHandlers)
    : fail(
        'config',
        `${file} must export by default its fixtures: { <name>: async (params) => … }`,
      );
};
