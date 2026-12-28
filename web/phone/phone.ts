// The phone behind the stand-ins. What the app stores is in localStorage, so it outlives a
// reload as it outlives a restart; a new browser context is a phone out of its box.
//
// `globalThis.storyPhone` is what a story does to the phone itself (its Back key, a link
// opened from outside), as story-contract's run in a browser asks for it (docs/web.md there).

type Listener = (value: unknown) => void;
export type Position = { latitude: number; longitude: number };

type Phone = {
  /** Links, share sheets and settings pages the app opened, for a test to read. */
  opened: string[];
  clipboard: string;
  location: Position;
  state: 'active' | 'background';
};

const holder = globalThis as { webPhone?: Phone; storyPhone?: Record<string, Listener> };

holder.webPhone ??= {
  opened: [],
  clipboard: '',
  // An emulator's own, far from every place the stories know: a story near them says so.
  location: { latitude: 37.4219983, longitude: -122.084 },
  state: 'active',
};
export const phone: Phone = holder.webPhone;

/** What a story does to the phone; each stand-in adds what it answers for. */
holder.storyPhone ??= {};
export const storyPhone: Record<string, Listener> = holder.storyPhone;

storyPhone.setLocation = (value) => {
  phone.location = value as Position;
};

/** Part of localStorage, as a map. */
export const store = (area: string) => ({
  get: (key: string) => localStorage.getItem(`${area}:${key}`),
  set: (key: string, value: string) => localStorage.setItem(`${area}:${key}`, value),
  delete: (key: string) => localStorage.removeItem(`${area}:${key}`),
  keys: () =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith(`${area}:`))
      .map((key) => key.slice(area.length + 1)),
});

/** What React and the bundler look for on any object, whether it is there or not. */
const PROBED = new Set(['then', '$$typeof', 'default', 'toJSON', 'prototype', 'displayName']);

/** A library's stand-in that fails by name on anything nobody wrote. */
export const strict = <Members extends object>(library: string, members: Members): Members =>
  new Proxy(members, {
    get: (target, name, receiver) => {
      if (typeof name !== 'string' || name in target) return Reflect.get(target, name, receiver);
      if (PROBED.has(name)) return undefined;
      throw new Error(`[web] ${library}.${name} has no stand-in (web/phone)`);
    },
  });

/** Listeners of one event. */
export const listeners = <Value>() => {
  const all = new Set<(value: Value) => void>();
  return {
    add: (listener: (value: Value) => void) => {
      all.add(listener);
      return { remove: () => void all.delete(listener) };
    },
    tell: (value: Value) => {
      for (const listener of [...all]) listener(value);
    },
  };
};
