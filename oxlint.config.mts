// The React and React Compiler rules, from the shared preset, without Expo's.
// Biome lints the rest.
import { createOxlintConfig } from '@blinkbitcoin/app-tooling/presets/oxlint';
import { defineConfig } from 'oxlint';

export default defineConfig(
  createOxlintConfig({
    stack: 'bare',
    ignores: ['app/graphql/generated.ts', 'app/i18n/i18n-*.ts', 'app/i18n/raw-i18n/**'],
  }),
);
