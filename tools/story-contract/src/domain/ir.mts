/**
 * The platform-neutral plan a scenario resolves to. Import does not use it yet; it is here
 * so the resolver, emitters and runners of later phases share one vocabulary.
 */

/** How a step names what it acts on. `designId` is the extension point for design exports. */
export type Selector =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'a11yLabel'; readonly value: string }
  | { readonly kind: 'designId'; readonly value: string };

export type Action =
  | { readonly kind: 'launch'; readonly clearState: boolean }
  | { readonly kind: 'tap'; readonly target: Selector }
  | { readonly kind: 'type'; readonly target: Selector; readonly text: string }
  | { readonly kind: 'expectVisible'; readonly target: Selector }
  | { readonly kind: 'openLink'; readonly url: string }
  | { readonly kind: 'background' };

/** Something a scenario needs from the device or the backend before it can run. */
export type Requirement = { readonly kind: string; readonly reason: string };

export type StatusKind = 'green' | 'red' | 'pending' | 'blocked' | 'device-only-skipped';

export type Status = { readonly kind: StatusKind; readonly reason: string };

export type ExecutionPlan = {
  readonly storyId: string;
  readonly scenario: string;
  readonly scenarioHash: string;
  readonly actions: readonly Action[];
  readonly requirements: readonly Requirement[];
};
