import { fail } from '../domain/errors.mts';
import type { Selector } from '../domain/ir.mts';
import type { SelectorStrategy, Target } from '../ports/selector-strategy.mts';

/**
 * Text and accessibility labels as they are. A design id has no strategy yet: the design
 * export (SVG/Figma) that maps it to the screen is a later phase (docs/roadmap.md).
 */
const TARGETS: Readonly<Record<Selector['kind'], (value: string) => Target>> = {
  text: (value) => ({ by: 'text', value }),
  a11yLabel: (value) => ({ by: 'label', value }),
  designId: (value) =>
    fail(
      'unsupported',
      `designId selectors are not supported yet ("${value}"): a design-export strategy comes later`,
    ),
};

export const defaultSelectorStrategy = (): SelectorStrategy => ({
  target: (selector) => TARGETS[selector.kind](selector.value),
});
