import { store } from './phone.ts';

export { ACCESSIBLE } from './keychain.ts';

const s = store('secure');
export default {
  get: async (k: string) => {
    const v = s.get(k);
    if (v === null) throw Object.assign(new Error('key does not present'), { code: '404' });
    return v;
  },
  set: async (k: string, v: string) => {
    s.set(k, v);
    return 'key stored successfully';
  },
  remove: async (k: string) => {
    s.delete(k);
    return 'cleared alias';
  },
  setResetOnAppUninstallTo: () => true,
};
