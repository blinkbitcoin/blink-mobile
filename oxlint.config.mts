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

// static* colour tokens never invert with the theme (see app/rne-theme/colors.ts). Main
// allows them on the QR, camera and earns screens and in the atomic components that
// paint on coloured surfaces, and only warns in the files that used them before the
// guard (until design rules on each one, blinkbitcoin/blink-wip#2039). oxlint runs
// with --deny-warnings here, so those files are exempt instead. Remove a file from
// STATIC_UNDER_REVIEW once it no longer uses a static* token.
export const STATIC_ALLOWED = [
  'app/rne-theme/colors.ts',
  'app/screens/receive-bitcoin-screen/**',
  'app/screens/send-bitcoin-screen/scanning-qrcode-screen.tsx',
  'app/components/totp-export/totp-qr.tsx',
  'app/screens/earns-screen/**',
  'app/screens/earns-map-screen/**',
  'app/components/atomic/switch/**',
  'app/components/atomic/blink-currency-bubble/**',
  'app/components/atomic/blink-currency-bubble-text/**',
  'app/components/atomic/currency-pill/**',
  '__tests__/**',
  '**/*.spec.ts',
  '**/*.spec.tsx',
];

export const STATIC_UNDER_REVIEW = [
  'app/components/amount-badge/amount-badge.tsx',
  'app/components/blink-card/blink-card.tsx',
  'app/components/card-screen/add-to-wallet-button.tsx',
  'app/components/card-screen/card-status-layout.tsx',
  'app/components/card-screen/card-transaction-item.tsx',
  'app/components/card-screen/feature-item.tsx',
  'app/components/circle/circle.tsx',
  'app/components/expiration-time-chooser/expiration-time-modal.tsx',
  'app/components/blink-toast/blink-toast.tsx',
  'app/components/invite-modal/invite-modal.tsx',
  'app/components/map-component/cluster-marker.tsx',
  'app/components/map-component/map-search-bar.tsx',
  'app/components/map-component/pin-shape.tsx',
  'app/components/map-component/place-sheet.tsx',
  'app/components/menu-select/item.tsx',
  'app/components/mnemonic-word-input/mnemonic-word-input.tsx',
  'app/components/mountain-header/mountain-header.tsx',
  'app/components/pagination/pagination-item.tsx',
  'app/components/price-history/price-history.tsx',
  'app/components/security-score-card/security-score-card.tsx',
  'app/components/transaction-item/transaction-item.tsx',
  'app/navigation/root-navigator.tsx',
  'app/screens/account-migration/to-non-custodial/keep-receiving-screen.tsx',
  'app/screens/account-migration/to-non-custodial/merchant-tools-screen.tsx',
  'app/screens/account-migration/to-non-custodial/migration-required-screen.tsx',
  'app/screens/account-migration/to-non-custodial/migration-transferring-funds-screen.tsx',
  'app/screens/card-screen/card-add-to-mobile-wallet-screen.tsx',
  'app/screens/card-screen/card-personal-details-screen/card-personal-details-screen.tsx',
  'app/screens/card-screen/card-status-screen.tsx',
  'app/screens/card-screen/onboarding/card-flow/card-subscription-screen.tsx',
  'app/screens/card-screen/onboarding/card-flow/loading-card-screen.tsx',
  'app/screens/card-screen/onboarding/card-flow/preapproved-screen.tsx',
  'app/screens/card-screen/onboarding/card-flow/processing-screen.tsx',
  'app/screens/card-screen/onboarding/card-flow/welcome-onboard-screen.tsx',
  'app/screens/card-screen/onboarding/investment-flow/company-valuation-screen.tsx',
  'app/screens/card-screen/onboarding/investment-flow/welcome-invest-screen.tsx',
  'app/screens/card-screen/order-card-screens/order-card-screen.tsx',
  'app/screens/card-screen/order-card-screens/steps/confirm-step.tsx',
  'app/screens/card-screen/order-card-screens/steps/shipping-step.tsx',
  'app/screens/card-screen/replace-card-screens/replace-card-screen.tsx',
  'app/screens/card-screen/replace-card-screens/steps/confirm-step.tsx',
  'app/screens/card-screen/replace-card-screens/steps/delivery-step.tsx',
  'app/screens/get-started-screen/get-started-screen.tsx',
  'app/screens/people-screen/circles/use-circles-card.tsx',
  'app/screens/self-custodial/onboarding/backup-method-screen.tsx',
  'app/screens/self-custodial/onboarding/cloud-backup-screen.tsx',
  'app/screens/self-custodial/onboarding/manual-backup/backup-phrase-confirm-screen.tsx',
  'app/screens/self-custodial/onboarding/manual-backup/bundle-export-screen.tsx',
  'app/screens/self-custodial/onboarding/restore/restore-method-screen.tsx',
  'app/screens/send-bitcoin-screen/merchant-selection-screen.tsx',
  'app/screens/send-bitcoin-screen/send-bitcoin-completed-screen.tsx',
  'app/screens/send-bitcoin-screen/send-bitcoin-destination-screen.tsx',
  'app/screens/settings-screen/account/multi-account/profile.tsx',
  'app/screens/settings-screen/api/api-key-secret-reveal.tsx',
  'app/screens/settings-screen/default-wallet.tsx',
  'app/screens/settings-screen/self-custodial/profile-row.tsx',
  'app/screens/settings-screen/settings-screen.tsx',
  'app/screens/settings-screen/transaction-limits-screen.tsx',
  'app/screens/totp-screen/authenticator-apps-screen.tsx',
  'app/screens/totp-screen/authenticator-intro-screen.tsx',
  'app/screens/totp-screen/authenticator-protected-screen.tsx',
  'app/screens/totp-screen/setup-key-backup-screen.tsx',
  'app/screens/two-factor-enforcement/non-custodial-screen.tsx',
  'app/screens/two-factor-enforcement/setup-screen.tsx',
  'app/screens/unclaimed-deposits/deposit-error-message.tsx',
];

export default defineConfig({
  ...shared,
  jsPlugins: [...shared.jsPlugins, './scripts/oxlint-color-tokens.mts'],
  overrides: [
    ...shared.overrides,
    {
      files: [...STATIC_ALLOWED, ...STATIC_UNDER_REVIEW],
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
