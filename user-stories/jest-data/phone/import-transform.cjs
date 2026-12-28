// An `import('./x')` in the app's code, as Metro builds it for a phone: the module is loaded
// when it is asked for and handed over in a promise. Babel alone leaves the call as it is, and
// Jest's sandbox refuses it, so a part the app loads on demand (a language) would never arrive.
module.exports = ({ types: t, template }) => ({
  name: 'import-on-demand',
  visitor: {
    CallExpression(path) {
      if (!t.isImport(path.node.callee)) return;
      path.replaceWith(
        template.expression.ast`
          Promise.resolve().then(() => ${this.addHelper('interopRequireWildcard')}(require(${path.node.arguments[0]})))
        `,
      );
    },
  },
});
