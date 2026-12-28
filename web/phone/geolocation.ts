import { phone } from './phone.ts';

const at = (ok: (p: object) => void) => ok({ coords: phone.location });
export default {
  setRNConfiguration: () => {},
  requestAuthorization: (ok?: () => void) => ok?.(),
  getCurrentPosition: at,
  watchPosition: (ok: (p: object) => void) => {
    at(ok);
    return 1;
  },
  clearWatch: () => {},
  stopObserving: () => {},
};
