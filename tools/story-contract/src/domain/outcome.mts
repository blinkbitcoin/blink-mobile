import type { ExecutionPlan, PlanFixture } from './ir.mts';
import type { PendingStep } from './resolution.mts';
import type { Stale } from './review.mts';
import type { Status } from './status.mts';

/** What resolving one variant of a scenario (the scenario in one namespace) came to. */
export type ScenarioOutcome = {
  readonly storyId: string;
  readonly area: string;
  /** Its namespace (`unclassified` when nothing classified it), or null when there are none. */
  readonly namespace: string | null;
  /** What classified it: `overlay`, `rule: <name>`, or null. */
  readonly classifiedBy: string | null;
  readonly scenario: string;
  readonly slug: string;
  readonly status: Status;
  /** Its plan, unless it is pending or needs review. */
  readonly plan: ExecutionPlan | null;
  readonly pending: readonly PendingStep[];
  /** Which resolver answered (`library`, `override <file>`), or null when none did. */
  readonly by: string | null;
  /** The fixture the variant starts in (phase 3), or null. */
  readonly fixture: PlanFixture;
  /** The reviewed entry for it that went stale, which makes it needs-review; else null. */
  readonly stale: Stale | null;
};
