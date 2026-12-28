export const RESULTS = {
  UNAVAILABLE: 'unavailable',
  BLOCKED: 'blocked',
  DENIED: 'denied',
  GRANTED: 'granted',
  LIMITED: 'limited',
};
const names = (p: string) => new Proxy({}, { get: (_t, n) => `${p}.permission.${String(n)}` });
export const PERMISSIONS = { ANDROID: names('android'), IOS: names('ios') };
export const check = async () => RESULTS.GRANTED;
export const request = async () => RESULTS.GRANTED;
export const openSettings = async () => {};
