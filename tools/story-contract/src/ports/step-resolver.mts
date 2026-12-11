import type { Resolution } from '../domain/resolution.mts';
import type { Scenario } from '../domain/story.mts';

/** A scenario as a resolver sees it: its story, its slug, its namespace and its steps. */
export type ScenarioInput = {
  readonly storyId: string;
  readonly slug: string;
  /** The namespace it runs in, which picks its paths in the app map; null for none. */
  readonly namespace: string | null;
  readonly scenario: Scenario;
};

/** Turns a scenario into a plan, or says which steps it cannot resolve, or abstains. */
export interface StepResolver {
  resolve(input: ScenarioInput): Promise<Resolution>;
}
