import { phone } from './phone.ts';
export default {
  getString: async () => phone.clipboard,
  setString: (t: string) => {
    phone.clipboard = t;
  },
  hasString: async () => phone.clipboard !== '',
};
