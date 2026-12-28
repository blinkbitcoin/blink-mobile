// Analytics and crash reporting only take what the app sends, and go nowhere. An error the app
// reports is written to the console, where a story that fails shows it.
const service = () => ({});

const members = {
  __esModule: true,
  default: service,
  getAnalytics: service,
  getCrashlytics: service,
  checkForUnsentReports: async () => false,
  recordError: (_service, error) => {
    // biome-ignore lint/suspicious/noConsole: the console is where a run in a browser reports
    console.warn('[web] app reported', String(error?.message ?? error));
  },
};
const ignored = () => undefined;

module.exports = new Proxy(members, {
  get: (known, name) => {
    if (name in known) return known[name];
    return typeof name === 'string' && name !== 'then' ? ignored : undefined;
  },
  has: () => true,
});
