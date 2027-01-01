/*
 * What Blink's fixtures need from the local backend (docs/local-backend.md): its public
 * GraphQL as a user, its admin GraphQL, the outside lightning node that pays a user's
 * invoice, and its database, where a closed test account gives its username back. local-backend.mts is the real one; the tests hand the fixtures a fake.
 */

export type Variables = Readonly<Record<string, unknown>>;

export type Backend = {
  /** The public API, as the user the token is for (null: logged out). */
  graphql(token: string | null, query: string, variables?: Variables): Promise<unknown>;
  /** The admin API, as a privileged client. */
  admin(query: string, variables?: Variables): Promise<unknown>;
  /** Pays a BOLT11 invoice from the node outside Blink, as someone else would. */
  payInvoice(paymentRequest: string): Promise<void>;
  /**
   * Clears the username of the closed account with the id, so a fresh test account can take
   * it: Blink's API keeps a closed account's username for good.
   */
  releaseUsername(accountId: string): Promise<void>;
  /**
   * Starts the backend's count of logins from this computer over. Every test account logs in
   * from here, and past its limit the backend refuses them all for hours.
   */
  startLoginCountOver(): Promise<void>;
  /** Creates a fresh Level 0 trial (device) account via /auth/create/device-account and returns its session token. */
  createDeviceAccount(): Promise<string>;
  /** Marks a local custodial phone user eligible for quiz rewards (mobile carrier + SV residential IP). */
  enableQuizRewards(phone: string): Promise<void>;
  /**
   * Completes the account that pays the quiz rewards, which a fresh stack has half made, so it
   * can take money and pay; answers its Bitcoin wallet, still empty.
   */
  completeQuizPayer(): Promise<string>;
  /** Marks every Learn quiz question completed for a local custodial phone user in MongoDB. */
  completeAllQuizzes(phone: string): Promise<void>;
};
