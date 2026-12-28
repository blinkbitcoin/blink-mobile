import { store } from './phone.ts';

const s = store('app');
const storage = {
  getItem: async (k: string) => s.get(k),
  setItem: async (k: string, v: string) => s.set(k, v),
  removeItem: async (k: string) => s.delete(k),
  getMany: async (ks: string[]) => Object.fromEntries(ks.map((k) => [k, s.get(k)])),
  setMany: async (vs: Record<string, string>) => {
    for (const [k, v] of Object.entries(vs)) s.set(k, v);
  },
  removeMany: async (ks: string[]) => ks.forEach(s.delete),
  getAllKeys: async () => s.keys(),
  clear: async () => s.keys().forEach(s.delete),
};
export default storage;
export const createAsyncStorage = () => storage;
