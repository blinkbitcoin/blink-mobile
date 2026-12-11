import { fail } from './errors.mts';
import type { ExecutionPlan } from './ir.mts';
import { slugify } from './text.mts';

/*
 * Where compiled flows, overrides and reports go, by name. A flow and an override share one
 * name per scenario, `<story id>--<scenario slug>`, so finding the override of a flow, or
 * the flow of a report line, needs no lookup. An emitter adds its own file extension.
 */

export const REPORT_FILES = {
  json: 'status.json',
  status: 'status.md',
  pending: 'pending-steps.md',
} as const;

export const flowName = (storyId: string, slug: string): string => `${storyId}--${slug}`;

/** A flow's path in the flows directory, without the emitter's extension. */
export const flowStem = (plan: Pick<ExecutionPlan, 'area' | 'storyId' | 'slug'>): string =>
  `${plan.area}/${flowName(plan.storyId, plan.slug)}`;

export const overrideFile = (storyId: string, slug: string): string =>
  `${flowName(storyId, slug)}.yaml`;

/** The slugs of a story's scenarios, in order; a name with no letters takes its position. */
export const scenarioSlugs = (storyId: string, names: readonly string[]): string[] => {
  const slugs = names.map((name, index) => slugify(name) || `scenario-${index + 1}`);
  const twice = slugs.find((slug, index) => slugs.indexOf(slug) !== index);
  if (twice !== undefined)
    fail('duplicate-scenario', `${storyId} has two scenarios named "${twice}" once slugged`);
  return slugs;
};

/** What part of the flows directory a compile limited to an area or a story may touch. */
export type FlowScope = { readonly area: string | null; readonly storyId: string | null };

export const ALL_FLOWS: FlowScope = { area: null, storyId: null };

const scopePrefix = ({ area, storyId }: FlowScope): string => {
  if (area === null) return '';
  return storyId === null ? `${area}/` : `${area}/${storyId}--`;
};

/** Whether a compile in the scope owns the path; top-level files (a config) are shared. */
export const inScope = (scope: FlowScope, path: string): boolean =>
  !path.includes('/') || path.startsWith(scopePrefix(scope));
