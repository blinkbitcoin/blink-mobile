// A consumer's Babel transformer, as metro-transformer.test.mts hands files to it: it parses
// the source, as a real one would after its own plugins, and says what it was given.
const babel = require('@babel/core');

module.exports = {
  transform: async (args) => ({
    upstream: args,
    ast: babel.parseSync(args.src, { filename: args.filename, babelrc: false, configFile: false }),
  }),
  getCacheKey: () => 'upstream-key',
};
