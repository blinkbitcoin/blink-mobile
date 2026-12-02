export default {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // @formatjs/intl-locale 5 ships static class blocks, which React Native's preset
    // leaves to the engine; Hermes cannot compile them.
    '@babel/plugin-transform-class-static-block',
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
