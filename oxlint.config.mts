// The React and React Compiler rules, from the shared preset, without Expo's.
// Biome lints the rest.
import { createOxlintConfig } from '@blinkbitcoin/app-tooling/presets/oxlint';
import { defineConfig } from 'oxlint';
import {
  DEFAULT_OPTIONS as A11Y_DEFAULTS,
  type Options as A11yOptions,
} from './scripts/oxlint-a11y.mts';

const shared = createOxlintConfig({
  stack: 'bare',
  ignores: [
    'app/graphql/generated.ts',
    'app/graphql/generated-schema.ts',
    'app/i18n/i18n-*',
    'app/i18n/raw-i18n/**',
    // A package of its own, with its own lint (tools/story-contract/README.md).
    'tools/story-contract/**',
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
  // confetti pieces: a fixed celebration palette that reads the same in both modes
  'app/components/confetti/**',
];

// Shrink-only baseline for import-boundaries/layers: the files that crossed a layer when
// the rule came in from main (where it is a warning CI does not fail on). Remove a file
// as soon as it is fixed; never add one. scripts/oxlint-import-boundaries.test.mts (run
// by `make ci`) fails when a listed file no longer crosses a layer, so the list only
// shrinks. Generated from the findings, sorted.
export const LAYERS_BASELINE = [
  'app/components/amount-input-screen/amount-input-screen.tsx',
  'app/components/amount-input/amount-input-modal.tsx',
  'app/components/amount-input/amount-input.tsx',
  'app/components/card-screen/shipping-address-form.tsx',
  'app/components/contextual-info/contextual-info.tsx',
  'app/components/june-challenge/modal.tsx',
  'app/components/map-component/index.tsx',
  'app/components/may-challenge/modal.tsx',
  'app/components/modal-nfc/modal-nfc.tsx',
  'app/components/receive-amount-row/receive-amount-row.tsx',
  'app/components/transfer-amount-input/amount-input-screen.tsx',
  'app/components/upgrade-account-modal/trial-account-limits-modal.tsx',
  'app/custodial/providers/two-factor-enforcement.tsx',
  'app/graphql/client.tsx',
  'app/graphql/transactions.ts',
  'app/hooks/use-display-currency.ts',
  'app/hooks/use-email-reverification.ts',
  'app/screens/account-migration/hooks/use-migration-account.ts',
  'app/screens/account-migration/hooks/use-migration-balances-preview.ts',
  'app/screens/account-migration/hooks/use-migration-ln-address-transfer.ts',
  'app/screens/account-migration/hooks/use-migration-receive-confirmation.ts',
  'app/screens/account-migration/hooks/use-migration-support-details.ts',
  'app/screens/account-migration/hooks/use-migration-transfer.ts',
  'app/screens/account-migration/to-non-custodial/download-history-screen.tsx',
  'app/screens/authentication-screen/unlock-screen.ts',
  'app/screens/authentication-screen/use-forgotten-pin-escape.ts',
  'app/screens/conversion-flow/conversion-details-screen.tsx',
  'app/screens/conversion-flow/hooks/self-custodial/use-conversion.ts',
  'app/screens/conversion-flow/stable-token-convert-to-btc-modal.tsx',
  'app/screens/home-screen/home-screen.tsx',
  'app/screens/home-screen/hooks/use-two-factor-session-prompt.ts',
  'app/screens/people-screen/contacts/all-contacts.tsx',
  'app/screens/people-screen/contacts/contact-transactions.tsx',
  'app/screens/people-screen/contacts/contacts-card.tsx',
  'app/screens/receive-bitcoin-screen/receive-screen.tsx',
  'app/screens/redeem-lnurl-withdrawal-screen/hooks/use-lnurl-withdraw-redemption.ts',
  'app/screens/send-bitcoin-screen/hooks/use-fee-rail.ts',
  'app/screens/send-bitcoin-screen/hooks/use-onchain-fee-tier-options.ts',
  'app/screens/send-bitcoin-screen/hooks/use-onchain-fee-tiers.ts',
  'app/screens/send-bitcoin-screen/merchant-selection-screen.tsx',
  'app/screens/send-bitcoin-screen/payment-destination/merchant.ts',
  'app/screens/send-bitcoin-screen/payment-destination/resolve-destination.ts',
  'app/screens/send-bitcoin-screen/payment-destination/spark.ts',
  'app/screens/send-bitcoin-screen/scanning-qrcode-screen.tsx',
  'app/screens/send-bitcoin-screen/send-bitcoin-confirmation-screen.tsx',
  'app/screens/send-bitcoin-screen/send-bitcoin-destination-screen.tsx',
  'app/screens/send-bitcoin-screen/use-fee.ts',
  'app/screens/send-bitcoin-screen/use-save-lnaddress-contact.ts',
  'app/screens/settings-screen/account/account-screen.tsx',
  'app/screens/settings-screen/account/banner-vertical.tsx',
  'app/screens/settings-screen/account/banner.tsx',
  'app/screens/settings-screen/account/id.tsx',
  'app/screens/settings-screen/settings-screen.tsx',
  'app/screens/settings-screen/settings/account-ln-address.tsx',
  'app/screens/settings-screen/settings/advanced-export-csv.tsx',
  'app/screens/settings-screen/settings/advanced-export-logs.tsx',
  'app/screens/settings-screen/settings/backup-wallet.tsx',
  'app/screens/settings-screen/settings/community-need-help.tsx',
  'app/screens/settings-screen/settings/stable-balance.tsx',
  'app/screens/settings-screen/settings/use-self-custodial-lightning-address.ts',
  'app/screens/settings-screen/settings/view-backup-phrase.tsx',
  'app/screens/settings-screen/totp.tsx',
  'app/screens/settings-screen/two-factor-banner.tsx',
  'app/screens/stable-balance-settings-screen/hooks/use-stable-balance-toggle.ts',
  'app/screens/stable-balance-settings-screen/stable-balance-settings-screen.tsx',
  'app/screens/totp-screen/authenticator-intro-screen.tsx',
  'app/screens/totp-screen/login-method-code-screen.tsx',
  'app/screens/totp-screen/totp-delete-validate.tsx',
  'app/screens/totp-screen/totp-registration-validate.tsx',
  'app/screens/transaction-detail-screen/transaction-detail-screen.tsx',
  'app/screens/transaction-history/transaction-history-screen.tsx',
  'app/screens/two-factor-enforcement/non-custodial-screen.tsx',
  'app/screens/two-factor-enforcement/protection-required-screen.tsx',
  'app/screens/two-factor-enforcement/setup-screen.tsx',
  'app/screens/unclaimed-deposits/hooks/use-recommended-fee-tiers.ts',
  'app/screens/unclaimed-deposits/unclaimed-deposits-screen.tsx',
  'app/screens/unclaimed-deposits/utils.ts',
  'app/self-custodial/components/stale-cloud-bundle-bulletin.tsx',
  'app/self-custodial/hooks/use-payment-request.ts',
  'app/self-custodial/payment-details/lightning.ts',
  'app/self-custodial/payment-details/lnurl.ts',
  'app/self-custodial/payment-details/onchain.ts',
  'app/self-custodial/payment-details/send-helpers.ts',
  'app/self-custodial/payment-details/spark.ts',
  'app/self-custodial/payment-details/wrap-destination.ts',
  'app/types/amounts.ts',
  'app/types/payment.ts',
  'app/types/scan-context.types.ts',
  'app/types/transaction.ts',
  'app/types/two-factor-enforcement.ts',
  'app/types/wallet.ts',
  'app/types/wallets.types.ts',
  'app/utils/analytics.ts',
];

// a11y/accessible-name (scripts/oxlint-a11y.mts): this app's controls, inputs, images and
// text on top of React Native's. Each list replaces the rule's default, so the defaults
// are spread in. `namedComponents` name themselves where they are written, so a use of
// one needs no name from its caller; add one only when its own source passes the rule.
export const A11Y_OPTIONS: Partial<A11yOptions> = {
  images: [...A11Y_DEFAULTS.images, 'BlinkIcon'],
  inputs: [
    ...A11Y_DEFAULTS.inputs,
    'Input',
    'BlinkInput',
    'CurrencyInput',
    'InputField',
    'MnemonicWordInput',
    'PasswordInput',
    'SingleLinePlaceholderInput',
  ],
  textComponents: [
    ...A11Y_DEFAULTS.textComponents,
    'RNText',
    'Animated.Text',
    'ListItem.Title',
    'ListItem.Subtitle',
  ],
  namedComponents: [
    'AddToWalletButton',
    'AmountBadge',
    'AmountInputButton',
    'BlinkErrorBox',
    'CardTransactionItem',
    'ClusterMarker',
    'CloseCross',
    'CurrencyKeyboard',
    'CurrencyPill',
    'HiddenBalancePlaceholder',
    'KeypadKey',
    'MemoizedTransactionItem',
    'NfcHeaderButton',
    'PlaceLabelMarker',
    'PlaceMarker',
    'SendBitcoinDetailsExtraInfo',
    'ToastRow',
    'UnseenTxAmountBadge',
    'WalletToggleButton',
    'YearOptionItem',
  ],
  labelFunctions: ['labelledTestProps'],
};

export default defineConfig({
  ...shared,
  jsPlugins: [
    ...shared.jsPlugins,
    './scripts/oxlint-a11y.mts',
    './scripts/oxlint-color-tokens.mts',
    './scripts/oxlint-import-boundaries.mts',
  ],
  overrides: [
    ...shared.overrides,
    {
      files: STATIC_ALLOWED,
      rules: { 'color-tokens/no-static': 'off' },
    },
    {
      files: LAYERS_BASELINE,
      rules: { 'import-boundaries/layers': 'off' },
    },
  ],
  rules: {
    ...shared.rules,
    // Every control, text input and meaningful non-text element has an accessible name:
    // what a screen reader reads, and what E2E flows find it by (docs/e2e-testing.md).
    // No baseline: a decorative element is marked so (accessible={false}), not exempted.
    'a11y/accessible-name': ['error', A11Y_OPTIONS],
    // The colour token migration (scripts/oxlint-color-tokens.mts): appearance-named
    // tokens are deprecated, and static* ones are for the files above only.
    'color-tokens/no-legacy': 'warn',
    'color-tokens/no-static': 'error',
    // Layers and account namespaces (scripts/oxlint-import-boundaries.mts, "Code
    // Organization" in docs/architecture.md): crossing the namespaces is an error, as in
    // main. Crossing a layer is main's warning; here an error, with the files that did so
    // when it came in exempted by LAYERS_BASELINE above.
    'import-boundaries/no-cross-namespace': 'error',
    'import-boundaries/layers': 'error',
    // A gql`...` statement registers a GraphQL document for codegen; its value is unused
    // on purpose.
    'no-unused-expressions': [
      'warn',
      { allowShortCircuit: true, enforceForJSX: true, allowTaggedTemplates: true },
    ],
  },
});
