import type { Resolution } from '../domain/resolution.mts';
import type { Scenario } from '../domain/story.mts';

/** A scenario as a resolver sees it: its story, its slug, its namespace and its steps. */
export type ScenarioInput = {
  readonly storyId: string;
  readonly slug: string;
  /** The namespace it runs in, which picks its paths in the app map; null for none. */
  readonly namespace: string | null;
  readonly scenario: Scenario;
  /**
   * Resolve as if the screen had already drawn, for testing a step on its own (an absence
   * check needs a step before it to show the screen drew); never set when compiling.
   */
  readonly drawn?: boolean;
};

/** Turns a scenario into a plan, or says which steps it cannot resolve, or abstains. */
export interface StepResolver {
  resolve(input: ScenarioInput): Promise<Resolution>;
}
