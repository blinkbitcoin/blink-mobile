// The modular API over one shared instance.
const crashlytics = {
  log: (_message: string) => {},
  recordError: (_error: unknown) => {},
  crash: () => {},
};

type Crashlytics = typeof crashlytics;

export const getCrashlytics = () => crashlytics;
export const log = (instance: Crashlytics, message: string) => instance.log(message);
export const recordError = (instance: Crashlytics, error: unknown) => instance.recordError(error);
export const crash = (instance: Crashlytics) => instance.crash();

export default getCrashlytics;
