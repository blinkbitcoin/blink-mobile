// The modular API over one shared instance.
const crashlytics = {
  log: (_message: string) => {},
  recordError: (_error: unknown, _jsErrorName?: string) => {},
  crash: () => {},
  isCrashlyticsCollectionEnabled: true,
  setCrashlyticsCollectionEnabled: (_enabled: boolean): Promise<null> => Promise.resolve(null),
  checkForUnsentReports: (): Promise<boolean> => Promise.resolve(false),
  deleteUnsentReports: (): Promise<void> => Promise.resolve(),
};

type Crashlytics = typeof crashlytics;

export const getCrashlytics = () => crashlytics;
export const log = (instance: Crashlytics, message: string) => instance.log(message);
export const recordError = (instance: Crashlytics, error: unknown, jsErrorName?: string) =>
  instance.recordError(error, jsErrorName);
export const crash = (instance: Crashlytics) => instance.crash();
export const setCrashlyticsCollectionEnabled = (instance: Crashlytics, enabled: boolean) =>
  instance.setCrashlyticsCollectionEnabled(enabled);
export const checkForUnsentReports = (instance: Crashlytics) => instance.checkForUnsentReports();
export const deleteUnsentReports = (instance: Crashlytics) => instance.deleteUnsentReports();

export default getCrashlytics;
