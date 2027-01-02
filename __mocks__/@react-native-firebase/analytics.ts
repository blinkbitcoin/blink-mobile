// The modular API over one shared instance; specs can assert on `getAnalytics().logEvent`.
const analytics = {
  logEvent: jest.fn(),
};

type Analytics = typeof analytics;

export const getAnalytics = () => analytics;
export const logEvent = (instance: Analytics, ...args: unknown[]) => instance.logEvent(...args);

export default getAnalytics;
