// Metro's own transform worker, except that it leaves `Platform.OS` in the code. Metro writes
// the platform it builds for in its place, which here would tell the app it runs on "web";
// who is told what is decided by the `Platform` each file is given (metro.config.mts).
const { createRequire } = require('node:module');

const worker = createRequire(require.resolve('metro'))('metro-transform-worker');

module.exports = {
  ...worker,
  transform: (config, root, file, data, options) =>
    worker.transform(config, root, file, data, { ...options, inlinePlatform: false }),
};
