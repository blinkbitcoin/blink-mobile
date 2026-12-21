export default {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // Syntax React Native's preset leaves to the engine and Hermes cannot compile.
    // @formatjs/intl-locale 5 ships static class blocks.
    '@babel/plugin-transform-class-static-block',
    // graphql 17's ES modules re-export with `export * as`, which the preset also leaves
    // to the engine.
    '@babel/plugin-transform-export-namespace-from',
    [
      'react-native-reanimated/plugin',
      {
        globals: ['__scanCodes'],
      },
    ],
    [
      'module-resolver',
      {
        root: ['./app'],
        alias: {
          '^@app/(.+)': './app/\\1',
        },
      },
    ],
  ],
};
