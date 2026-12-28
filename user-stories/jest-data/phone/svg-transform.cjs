// An .svg file imported as a component: a plain view carrying the props it is given.
module.exports = {
  process: () => ({
    code: `
      const React = require('react');
      const { View } = require('react-native');
      const Svg = (props) => React.createElement(View, props);
      module.exports = { __esModule: true, default: Svg };
    `,
  }),
};
