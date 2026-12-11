import type { Selector } from '../domain/ir.mts';

/**
 * What a test tool looks for: visible text, an accessibility label, a regular expression the
 * whole text must match (`pattern`), or an element id.
 */
export type Target = {
  readonly by: 'text' | 'label' | 'pattern' | 'id';
  readonly value: string;
};

/** Maps the IR's selectors to what is on screen; design exports plug in here later. */
export interface SelectorStrategy {
  target(selector: Selector): Target;
}
