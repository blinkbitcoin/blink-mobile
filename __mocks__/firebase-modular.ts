/**
 * Jest helper: a modular React Native Firebase module, built from a mock of the
 * namespaced instance.
 *
 * The app calls Firebase the modular way, `log(getCrashlytics(), message)`. Specs keep
 * describing the instance as they always have (`{ log, recordError }`, or a module whose
 * default export returns it); `fromNamespaced` hands that instance out through the
 * getter and turns each of its methods into the modular function, which calls the
 * method on the instance it is given. Assertions on the instance's mocks stay as they
 * are.
 *
 * Use it inside a factory, through jest.requireActual (a factory cannot close over imports):
 *   jest.mock('@react-native-firebase/crashlytics', () =>
 *     jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
 *       log: mockLog,
 *     })),
 *   );
 */
type Instance = Record<string, unknown>;
type Method = (...args: unknown[]) => unknown;

const instanceFactory = (namespaced: unknown): (() => Instance) => {
  if (typeof namespaced === 'function') return namespaced as () => Instance;
  const module = (namespaced ?? {}) as Instance;
  return () => {
    if (typeof module.default === 'function') return (module.default as () => Instance)();
    return (module.default ?? module) as Instance;
  };
};

export const fromNamespaced = (getter: string, namespaced: unknown) => {
  const getInstance = instanceFactory(namespaced);
  const exports =
    typeof namespaced === 'object' && namespaced !== null ? (namespaced as Instance) : {};
  // The namespaced default export, kept as the spec wrote it: the app only reads statics
  // off it (messaging.AuthorizationStatus), which are reachable by name too.
  const defaultExport =
    (typeof namespaced === 'function' ? namespaced : exports.default) ?? getInstance;
  // Lazy: a factory may close over `mock*` constants that are not initialised yet when
  // Jest runs it, so nothing here touches the instance until the app calls in.
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (typeof name !== 'string' || name === 'then') return undefined;
        if (name === '__esModule') return true;
        if (name === 'default') return defaultExport;
        if (name === getter) return getInstance;
        const exported = exports[name] ?? (defaultExport as Instance)[name];
        if (exported !== undefined && typeof exported !== 'function') return exported;
        return (target: Instance, ...args: unknown[]) => (target[name] as Method)(...args);
      },
    },
  );
};
