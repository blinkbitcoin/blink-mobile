import type { Navigation } from '../domain/navigation.mts';

/**
 * The app's screens and how to reach them (`src/domain/app-map.mts`), so a step names a
 * screen and the map supplies the taps, and the proposer knows what the app has.
 */
export interface AppMap {
  /** How to reach the screen a story names, or why the map cannot tell. */
  navigate(name: string): Navigation;
  /** The map as the proposer is shown it; empty when there is none. */
  describe(): string;
}
