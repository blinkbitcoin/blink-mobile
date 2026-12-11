import { EMPTY_APP_MAP, parseAppMap, pathsOf } from '../domain/app-map.mts';
import { navigation, renderAppMap } from '../domain/navigation.mts';
import type { AppMap } from '../ports/app-map.mts';

/*
 * An app map from its JSON form, such as the default export of a consumer's module over the
 * map it generates from the app's source. It is checked as it is read: a map naming a screen
 * or a navigator it does not have, or a path that leads back on itself, fails here.
 */

export const jsonAppMap = (raw: unknown): AppMap => {
  const data = parseAppMap(raw);
  return {
    navigate: (name, namespace) => navigation(data, name, namespace),
    namespaces: () => [
      ...new Set(data.screens.flatMap(pathsOf).flatMap((path) => path.namespaces ?? [])),
    ],
    describe: () => renderAppMap(data),
  };
};

/** A map with no screens, for a consumer without one: every navigation step is declined. */
export const emptyAppMap = (): AppMap => jsonAppMap(EMPTY_APP_MAP);
