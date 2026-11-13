// The React and React Compiler rules, from the shared preset, without Expo's.
// Biome lints the rest.
import { createOxlintConfig } from '@blinkbitcoin/app-tooling/presets/oxlint';
import { defineConfig } from 'oxlint';

const shared = createOxlintConfig({
  stack: 'bare',
  ignores: [
    'app/graphql/generated.ts',
    'app/graphql/generated-schema.ts',
    'app/i18n/i18n-*',
    'app/i18n/raw-i18n/**',
  ],
});

// static* colour tokens never invert with the theme (see app/rne-theme/colors.ts). As
// in main, they are allowed only in code whose surface never inverts: the QR code and
// camera, the earn section (not light/dark aware), and components that paint on a
// fixed-colour surface. Any other use needs an `oxlint-disable-next-line
// color-tokens/no-static -- <reason>` comment that says why it must not invert.
export const STATIC_ALLOWED = [
  'app/rne-theme/colors.ts',
  '__tests__/**',
  '**/*.spec.ts',
  '**/*.spec.tsx',
  // QR code and camera
  'app/screens/receive-bitcoin-screen/**',
  'app/screens/send-bitcoin-screen/scanning-qrcode-screen.tsx',
  'app/components/totp-export/totp-qr.tsx',
  'app/components/invite-modal/**',
  // earn section, which is not light/dark aware
  'app/screens/earns-screen/**',
  'app/screens/earns-map-screen/**',
  'app/components/mountain-header/**',
  'app/components/pagination/**',
  // components that paint on a fixed-colour surface
  'app/components/atomic/switch/**',
  'app/components/atomic/blink-currency-bubble/**',
  'app/components/atomic/blink-currency-bubble-text/**',
  'app/components/atomic/currency-pill/**',
  'app/components/blink-card/**',
  'app/screens/people-screen/circles/use-circles-card.tsx',
  'app/components/map-component/pin-shape.tsx',
  'app/components/map-component/cluster-marker.tsx',
  // wallet-brand button: Apple/Google set its colours
  'app/components/card-screen/add-to-wallet-button.tsx',
];

export default defineConfig({
  ...shared,
  jsPlugins: [...shared.jsPlugins, './scripts/oxlint-color-tokens.mts'],
  overrides: [
    ...shared.overrides,
    {
      files: STATIC_ALLOWED,
      rules: { 'color-tokens/no-static': 'off' },
    },
  ],
  rules: {
    ...shared.rules,
    // The colour token migration (scripts/oxlint-color-tokens.mts): appearance-named
    // tokens are deprecated, and static* ones are for the files above only.
    'color-tokens/no-legacy': 'warn',
    'color-tokens/no-static': 'error',
    // A gql`...` statement registers a GraphQL document for codegen; its value is unused
    // on purpose.
    'no-unused-expressions': [
      'warn',
      { allowShortCircuit: true, enforceForJSX: true, allowTaggedTemplates: true },
    ],
  },
});
