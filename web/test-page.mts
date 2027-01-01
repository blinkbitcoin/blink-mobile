// What the tests of the web build stand in for a page with.

/** A page's localStorage, whose keys are its own properties as in a browser. */
export const fakeStorage = (): Storage => {
  const kept: Record<string, string> = {};
  const storage = {
    getItem: (key: string) => kept[key] ?? null,
    setItem: (key: string, value: string) => {
      kept[key] = String(value);
    },
    removeItem: (key: string) => {
      delete kept[key];
    },
  };
  return new Proxy(storage as Storage, {
    ownKeys: () => Object.keys(kept),
    getOwnPropertyDescriptor: (_storage, key) =>
      key in kept ? { configurable: true, enumerable: true, value: kept[String(key)] } : undefined,
  });
};

/** What a page has and Node does not, as far as story-contract's phone asks when it loads. */
export const fakePage = (): void => {
  class XMLHttpRequest {
    open() {}
  }
  const location = new URL('http://localhost:8083');
  Object.assign(globalThis, { localStorage: fakeStorage(), location, XMLHttpRequest });
};
