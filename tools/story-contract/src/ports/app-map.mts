import type { Navigation } from '../domain/navigation.mts';

/**
 * The app's screens and how to reach them (`src/domain/app-map.mts`), so a step names a
 * screen and the map supplies the taps, and the proposer knows what the app has.
 */
export interface AppMap {
  /**
   * How a scenario in the namespace reaches the screen a story names, or why the map cannot
   * tell; null: a scenario with no namespace, which takes only paths that hold for every one.
   */
  navigate(name: string, namespace: string | null): Navigation;
  /** Every namespace a path holds for, each once, in order. */
  namespaces(): readonly string[];
  /** The map as the proposer is shown it; empty when there is none. */
  describe(): string;
}
