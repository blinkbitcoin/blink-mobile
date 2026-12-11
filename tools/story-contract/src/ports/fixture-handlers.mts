import type { FixtureParams } from '../domain/ir.mts';

/**
 * What a fixture hands back to the flow that ran it: the flow reads it as
 * `${output.<fixture>.<field>}` (the account's phone number, say).
 */
export type FixtureResult = Readonly<Record<string, unknown>>;

/** Brings the app's backend into a state; fails, naming why, when it cannot. */
export type FixtureHandler = (params: FixtureParams) => Promise<FixtureResult>;

/** A consumer's fixtures by name: the default export of its `contract.fixtures` module. */
export type FixtureHandlers = Readonly<Record<string, FixtureHandler>>;
