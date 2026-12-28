/*
 * Network faults: what a story may break between the app and the backend under test, with
 * no code in the app. One set of rules, applied in two places that must agree: the Jest
 * adapter's virtual phone applies them to the app's requests in process, and the story proxy
 * (proxy.mts) applies them in front of the backend for an app on an emulator.
 *
 * A request is told apart by its GraphQL operation name, which the app sends with every
 * request, also when it sends a hash in place of the query's text. So a rule can say which
 * requests, never which fields.
 */

/**
 * What happens to the requests a rule is about: those it names, or all when it names none.
 * `refuse`: the connection drops, as with no server there. `hold`: no answer ever comes.
 * `answer`: the request gets the rule's own answer and never reaches the backend, for what
 * the backend under test cannot be brought to say; it always names its operations.
 */
export type Rule =
  | { readonly operations?: readonly string[]; readonly effect: 'refuse' | 'hold' }
  | {
      readonly operations: readonly string[];
      readonly effect: 'answer';
      /** The reply's JSON body, sent with status 200 as a GraphQL answer is. */
      readonly answer: unknown;
    };

/**
 * How long the app's requests must have been at rest before a fault comes on, and how long
 * that is waited for. A story's "Blink is down" is an outage under an app that has loaded
 * what its screen shows; turned on at once it would land among the requests of the login
 * just done, and the story would pass or fail by which of them were through.
 */
export const QUIET_MS = 500;
export const QUIET_LIMIT_MS = 15_000;

/** The operation name a GraphQL request body carries, or null for anything else. */
export const operationOf = (body: string): string | null => {
  try {
    const name: unknown = JSON.parse(body)?.operationName;
    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
};

/** What the rules do to a request, the first rule that is about it deciding. */
/** The rule a request falls under, the first that matches, or none. */
export const ruleOn = (rules: readonly Rule[], operation: string | null): Rule | null =>
  rules.find(
    (rule) => !rule.operations || (operation !== null && rule.operations.includes(operation)),
  ) ?? null;

/** Whether a connection that stays open (the live updates' socket) is cut and refused too. */
export const cutsConnections = (rules: readonly Rule[]): boolean =>
  rules.some((rule) => !rule.operations && rule.effect === 'refuse');
