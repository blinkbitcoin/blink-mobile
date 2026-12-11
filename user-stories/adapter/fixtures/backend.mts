/*
 * What Blink's fixtures need from the local backend (docs/local-backend.md): its public
 * GraphQL as a user, its admin GraphQL, and the outside lightning node that pays a user's
 * invoice. local-backend.mts is the real one; the tests hand the fixtures a fake.
 */

export type Variables = Readonly<Record<string, unknown>>;

export type Backend = {
  /** The public API, as the user the token is for (null: logged out). */
  graphql(token: string | null, query: string, variables?: Variables): Promise<unknown>;
  /** The admin API, as a privileged client. */
  admin(query: string, variables?: Variables): Promise<unknown>;
  /** Pays a BOLT11 invoice from the node outside Blink, as someone else would. */
  payInvoice(paymentRequest: string): Promise<void>;
};
