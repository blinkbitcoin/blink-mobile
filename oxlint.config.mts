// The React and React Compiler rules, from the shared preset, without Expo's.
// Biome lints the rest.
import { createOxlintConfig } from '@blinkbitcoin/app-tooling/presets/oxlint';
import { defineConfig } from 'oxlint';

const shared = createOxlintConfig({
  stack: 'bare',
  ignores: ['app/graphql/generated.ts', 'app/i18n/i18n-*.ts', 'app/i18n/raw-i18n/**'],
});

export default defineConfig({
  ...shared,
  rules: {
    ...shared.rules,
    // A gql`...` statement registers a GraphQL document for codegen; its value is unused
    // on purpose.
    'no-unused-expressions': [
      'warn',
      { allowShortCircuit: true, enforceForJSX: true, allowTaggedTemplates: true },
    ],
  },
});
