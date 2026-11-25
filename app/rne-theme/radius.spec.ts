import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { radius } from '@app/rne-theme/radius';
import { parseSync, types as t } from '@babel/core';

/**
 * Cards, inputs, non-pill buttons, banners, toasts and list rows take their corners from
 * `radius.default` (blink-wip#2106). 8 is deprecated and 10 was an undocumented near-miss,
 * so an 8 or 10 corner — a literal, or a simple const that holds one — is allowed only on
 * the pills, tags, badges and one-offs below. Token counts are radius properties, not
 * string mentions, so a comment or an unused `radius.default` does not satisfy them.
 * The artifact under test is the style source, so source-coupling here is intentional.
 */

const REPO_ROOT = join(__dirname, '..', '..');
const APP_DIR = join(REPO_ROOT, 'app');
const RADIUS_PROPERTY = /^border\w*Radius$/;

type Binding = 'off-scale' | 'token' | 'popup' | 'other';
type Scope = Map<string, Binding>;
type RadiusHits = { offScale: number; token: number; popup: number };

const emptyHits = (): RadiusHits => ({ offScale: 0, token: 0, popup: 0 });

/**
 * Parsed with Babel (through @babel/core, already a dependency): TypeScript 7 ships no
 * compiler API to walk the source with, as main's TypeScript 5 spec does. The scan is the
 * same: lexical scopes per block, simple consts followed, comments ignored.
 */
const statementsOf = (node: t.Node): readonly t.Statement[] | undefined => {
  if (t.isProgram(node) || t.isBlockStatement(node) || t.isTSModuleBlock(node)) return node.body;
  if (t.isSwitchCase(node)) return node.consequent;
  return undefined;
};

const unwrap = (expr: t.Node): t.Node => {
  if (
    t.isParenthesizedExpression(expr) ||
    t.isTSAsExpression(expr) ||
    t.isTSSatisfiesExpression(expr) ||
    t.isTSNonNullExpression(expr) ||
    t.isTSTypeAssertion(expr)
  ) {
    return unwrap(expr.expression);
  }
  return expr;
};

const numericBinding = (value: number): Binding =>
  value === 8 || value === 10 ? 'off-scale' : 'other';

const radiusMember = (expr: t.MemberExpression): Binding => {
  if (!t.isIdentifier(expr.object) || expr.object.name !== 'radius') return 'other';
  if (expr.computed || !t.isIdentifier(expr.property)) return 'other';
  if (expr.property.name === 'default') return 'token';
  if (expr.property.name === 'popup') return 'popup';
  return 'other';
};

const lookup = (name: string, scopes: Scope[]): Binding => {
  for (const scope of [...scopes].reverse()) {
    const found = scope.get(name);
    if (found) return found;
  }
  return 'other';
};

const directBinding = (expr: t.Node): Binding | undefined => {
  const value = unwrap(expr);
  if (t.isNumericLiteral(value)) return numericBinding(value.value);
  if (t.isMemberExpression(value)) {
    const member = radiusMember(value);
    return member === 'other' ? undefined : member;
  }
  return undefined;
};

type NamedDeclaration = t.VariableDeclarator & { id: t.Identifier; init: t.Expression };

/** `export const` too: TypeScript counts an exported variable statement as one. */
const variableDeclarations = (node: t.Node): NamedDeclaration[] =>
  (statementsOf(node) ?? [])
    .map((statement) => (t.isExportNamedDeclaration(statement) ? statement.declaration : statement))
    .flatMap((statement) => (t.isVariableDeclaration(statement) ? statement.declarations : []))
    .filter(
      (declaration): declaration is NamedDeclaration =>
        t.isIdentifier(declaration.id) && declaration.init != null,
    );

const bindBlock = (node: t.Node, scope: Scope, parents: Scope[]) => {
  const declarations = variableDeclarations(node);
  for (const declaration of declarations) {
    const binding = directBinding(declaration.init);
    if (binding) scope.set(declaration.id.name, binding);
  }
  for (const declaration of declarations) {
    const init = unwrap(declaration.init);
    if (t.isIdentifier(init)) {
      scope.set(declaration.id.name, lookup(init.name, [...parents, scope]));
    }
  }
};

const resolveExpression = (expr: t.Node, scopes: Scope[]): Binding => {
  const value = unwrap(expr);
  if (t.isNumericLiteral(value)) return numericBinding(value.value);
  if (t.isIdentifier(value)) return lookup(value.name, scopes);
  if (t.isMemberExpression(value)) return radiusMember(value);
  return 'other';
};

const noteRadius = (expr: t.Node, scopes: Scope[], hits: RadiusHits) => {
  const value = unwrap(expr);
  if (t.isConditionalExpression(value)) {
    noteRadius(value.consequent, scopes, hits);
    noteRadius(value.alternate, scopes, hits);
    return;
  }
  if (t.isLogicalExpression(value)) {
    noteRadius(value.left, scopes, hits);
    noteRadius(value.right, scopes, hits);
    return;
  }
  const binding = resolveExpression(value, scopes);
  if (binding === 'off-scale') hits.offScale += 1;
  if (binding === 'token') hits.token += 1;
  if (binding === 'popup') hits.popup += 1;
};

/** A plain `key: value` property; shorthand and computed keys name no radius. */
const propertyName = (property: t.ObjectProperty): string | undefined => {
  if (property.computed || property.shorthand) return undefined;
  if (t.isIdentifier(property.key)) return property.key.name;
  if (t.isStringLiteral(property.key)) return property.key.value;
  return undefined;
};

const childrenOf = (node: t.Node): t.Node[] =>
  (t.VISITOR_KEYS[node.type] ?? []).flatMap((key) => {
    const child = (node as unknown as Record<string, unknown>)[key];
    const list = Array.isArray(child) ? child : [child];
    return list.filter((item): item is t.Node => t.isNode(item));
  });

const visitNode = (node: t.Node, scopes: Scope[], hits: RadiusHits) => {
  const statements = statementsOf(node);
  if (statements) {
    const scope: Scope = new Map();
    bindBlock(node, scope, scopes);
    const next = [...scopes, scope];
    for (const statement of statements) visitNode(statement, next, hits);
    return;
  }
  if (t.isObjectProperty(node)) {
    const name = propertyName(node);
    if (name !== undefined && RADIUS_PROPERTY.test(name)) {
      noteRadius(node.value, scopes, hits);
      return;
    }
  }
  for (const child of childrenOf(node)) visitNode(child, scopes, hits);
};

const scanSource = (source: string): RadiusHits => {
  const file = parseSync(source, {
    filename: 'radius-policy.tsx',
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
  });
  if (!file) throw new Error('radius-policy.tsx did not parse');
  const hits = emptyHits();
  visitNode(file.program, [], hits);
  return hits;
};

const scanFile = (file: string): RadiusHits => scanSource(readFileSync(file, 'utf8'));

// The radii #2106 left alone, and how many in each file: pills, tags, badges, the 32px
// icon container, the app-logo tile and a 1px divider.
const EXCEPTIONS: Record<string, number> = {
  'app/components/amount-badge/amount-badge.tsx': 1,
  'app/components/atomic/currency-pill/currency-pill.tsx': 1,
  'app/components/atomic/blink-icon-button/blink-icon-button.tsx': 1,
  'app/components/circle/circle.tsx': 1,
  'app/components/currency-input/currency-input.tsx': 1,
  'app/components/map-component/place-sheet.tsx': 1,
  'app/components/wallet-filter-dropdown/wallet-filter-dropdown.tsx': 1,
  'app/screens/send-bitcoin-screen/send-bitcoin-destination-screen.tsx': 1,
  'app/screens/totp-screen/authenticator-apps-screen.tsx': 1,
};

// The corners #2106 moved to the token, and how many in each file. A corner put back to a
// literal 12 lowers a count, which the guard on 8 and 10 can't see.
const TOKEN_CORNERS: Record<string, number> = {
  'app/components/action-button/action-button.tsx': 1,
  'app/components/action-field/action-field.tsx': 1,
  'app/components/amount-input-screen/amount-input-screen-ui.tsx': 6,
  'app/components/amount-input/amount-input-button.tsx': 1,
  'app/components/atomic/blink-error-box/blink-error-box.tsx': 1,
  'app/components/atomic/blink-info/blink-info.tsx': 2,
  'app/components/card-screen/card-action-buttons.tsx': 1,
  'app/components/card-screen/card-balance-section.tsx': 1,
  'app/components/card-screen/card-transactions-section.tsx': 1,
  'app/components/card-screen/dropdown.tsx': 2,
  'app/components/card-screen/info-card.tsx': 1,
  'app/components/card-screen/info-section.tsx': 1,
  'app/components/card-screen/input-field.tsx': 1,
  'app/components/card-screen/multi-line-field.tsx': 1,
  'app/components/card-screen/setting-item-row.tsx': 1,
  'app/components/card-screen/statement-item.tsx': 1,
  'app/components/code-input/code-input.tsx': 1,
  'app/components/currency-keyboard/currency-keyboard.tsx': 1,
  'app/components/blink-toast/blink-toast.tsx': 1,
  'app/components/icon-text-button/icon-text-button.tsx': 1,
  'app/components/info-banner/info-banner.tsx': 1,
  'app/components/invite-modal/invite-modal.tsx': 1,
  'app/components/june-challenge/card.tsx': 1,
  'app/components/map-component/add-place-panel.tsx': 2,
  'app/components/map-component/place-search-modal.tsx': 1,
  'app/components/may-challenge/card.tsx': 1,
  'app/components/mnemonic-word-input/mnemonic-word-input.tsx': 1,
  'app/components/mnemonic-words-grid/mnemonic-words-grid.tsx': 1,
  'app/components/note-input/note-input.tsx': 1,
  'app/components/notifications/notification-card-ui.tsx': 2,
  'app/components/numeric-keypad/numeric-keypad.tsx': 1,
  'app/components/option-card-group/option-card-group.tsx': 1,
  'app/components/option-selector/option-selector.tsx': 1,
  'app/components/password-input/password-input.tsx': 1,
  'app/components/phone-input/phone-input.tsx': 2,
  'app/components/receive-amount-row/receive-amount-row.tsx': 1,
  'app/components/restricted-region/restricted-region-banner.tsx': 1,
  'app/components/revealed-checkbox-list/revealed-checkbox-list.tsx': 1,
  'app/components/security-score-card/security-score-card.tsx': 1,
  'app/components/set-default-account-modal/set-default-account-modal.tsx': 1,
  'app/components/set-lightning-address-modal/set-lightning-address-modal.tsx': 1,
  'app/components/suggestion-bar/suggestion-bar.tsx': 1,
  'app/components/telegram-login/telegram-button.tsx': 1,
  'app/components/totp-export/totp-copy.tsx': 1,
  'app/components/totp-export/totp-qr.tsx': 1,
  'app/components/transaction-item/transaction-item.tsx': 2,
  'app/components/unclaimed-deposit-banner/unclaimed-deposit-banner.tsx': 1,
  'app/components/wallet-filter-dropdown/wallet-filter-dropdown.tsx': 1,
  'app/components/wallet-overview/wallet-overview.tsx': 1,
  'app/components/wallet-summary/wallet-summary.tsx': 1,
  'app/components/warning-card/warning-card.tsx': 1,
  'app/components/year-selector/year-selector.tsx': 3,
  'app/screens/account-migration/balance-pair-card.tsx': 1,
  'app/screens/account-migration/to-non-custodial/contact-support-screen.tsx': 1,
  'app/screens/account-migration/to-non-custodial/merchant-tools-screen.tsx': 1,
  'app/screens/account-type-selection/account-type-selection.tsx': 1,
  'app/screens/card-screen/card-fee-schedule-screen.tsx': 3,
  'app/screens/card-screen/card-limits-screen/card-limits-screen.tsx': 3,
  'app/screens/card-screen/card-settings-screen/card-settings-screen.tsx': 1,
  'app/screens/card-screen/card-settings-screen/close-card-modal.tsx': 1,
  'app/screens/card-screen/card-statements-screen/card-statements-screen.tsx': 2,
  'app/screens/card-screen/onboarding/card-flow/card-details-screen.tsx': 1,
  'app/screens/card-screen/onboarding/investment-flow/select-invest-screen.tsx': 1,
  'app/screens/card-screen/onboarding/investment-flow/term-sheet-screen.tsx': 1,
  'app/screens/card-screen/order-card-screens/steps/shared-styles.ts': 1,
  'app/screens/card-screen/order-card-screens/steps/shipping-step.tsx': 1,
  'app/screens/card-screen/pin-screens/card-pin-layout.tsx': 1,
  'app/screens/card-screen/replace-card-screens/steps/shared-styles.ts': 1,
  'app/screens/email-login-screen/email-login-initiate.tsx': 1,
  'app/screens/email-registration-screen/email-registration-initiate.tsx': 1,
  'app/screens/blink-address-screen/address-component.tsx': 1,
  'app/screens/home-screen/home-screen.tsx': 3,
  'app/screens/lightning-address-screen/set-lightning-address-screen.tsx': 1,
  'app/screens/people-screen/circles/circles-card-people-home.tsx': 1,
  'app/screens/people-screen/circles/invite-friends-card.tsx': 1,
  'app/screens/people-screen/circles/share-circles-card.tsx': 1,
  'app/screens/people-screen/contacts/all-contacts.tsx': 1,
  'app/screens/people-screen/contacts/contact-transactions.tsx': 4,
  'app/screens/people-screen/contacts/contacts-card.tsx': 1,
  'app/screens/phone-auth-screen/phone-login-input.tsx': 2,
  'app/screens/phone-auth-screen/phone-login-validation.tsx': 1,
  'app/screens/phone-auth-screen/phone-registration-input.tsx': 2,
  'app/screens/phone-auth-screen/phone-registration-validation.tsx': 1,
  'app/screens/redeem-lnurl-withdrawal-screen/redeem-bitcoin-detail-screen.tsx': 2,
  'app/screens/redeem-lnurl-withdrawal-screen/redeem-bitcoin-result-screen.tsx': 1,
  'app/screens/self-custodial/onboarding/manual-backup/backup-phrase-confirm-screen.tsx': 1,
  'app/screens/self-custodial/onboarding/manual-backup/backup-phrase-screen.tsx': 1,
  'app/screens/send-bitcoin-screen/amount-entry/send-wallet-summary.tsx': 1,
  'app/screens/send-bitcoin-screen/confirm-destination-modal.tsx': 1,
  'app/screens/send-bitcoin-screen/fee-tier-selector.tsx': 2,
  'app/screens/send-bitcoin-screen/send-bitcoin-completed-screen.tsx': 1,
  'app/screens/send-bitcoin-screen/send-bitcoin-confirmation-screen.tsx': 1,
  'app/screens/send-bitcoin-screen/send-bitcoin-destination-screen.tsx': 2,
  'app/screens/send-bitcoin-screen/send-bitcoin-details-screen.tsx': 1,
  'app/screens/settings-screen/account/settings/delete.tsx': 1,
  'app/screens/settings-screen/api/api-key-create-screen.tsx': 1,
  'app/screens/settings-screen/button.tsx': 2,
  'app/screens/settings-screen/group.tsx': 1,
  'app/screens/settings-screen/security-screen.tsx': 1,
  'app/screens/settings-screen/self-custodial/account-fields.tsx': 1,
  'app/screens/settings-screen/self-custodial/delete-account-confirm-modal.tsx': 1,
  'app/screens/settings-screen/settings-card.tsx': 1,
  'app/screens/totp-screen/authenticator-apps-screen.tsx': 1,
  'app/screens/totp-screen/authenticator-intro-screen.tsx': 1,
  'app/screens/totp-screen/setup-key-backup-screen.tsx': 1,
  'app/screens/transaction-detail-screen/transaction-detail-screen.tsx': 1,
  'app/screens/unclaimed-deposits/unclaimed-deposits-screen.tsx': 3,
};

// The centred popups moved to `radius.popup`: `custom-modal` and the modals that copy its
// card. A popup put back to 16 lowers a count.
const POPUP_CORNERS: Record<string, number> = {
  'app/components/custom-modal/custom-modal.tsx': 1,
  'app/components/introducing-circles-modal/introducing-circles-modal.tsx': 1,
  'app/components/invite-modal/invite-modal.tsx': 1,
  'app/components/june-challenge/modal.tsx': 1,
  'app/components/may-challenge/modal.tsx': 1,
  'app/components/set-default-account-modal/set-default-account-modal.tsx': 1,
  'app/components/stablesats-modal/stablesats-modal.tsx': 1,
  'app/screens/blink-address-screen/address-explainer-modal.tsx': 1,
  'app/screens/blink-address-screen/paycode-explainer-modal.tsx': 1,
  'app/screens/blink-address-screen/pos-explainer-modal.tsx': 1,
  'app/screens/send-bitcoin-screen/confirm-destination-modal.tsx': 1,
  'app/screens/send-bitcoin-screen/confirm-fees-modal.tsx': 1,
  'app/screens/settings-screen/account/multi-account/profile.tsx': 1,
  'app/screens/settings-screen/account/settings/delete.tsx': 1,
};

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    // Our specs sit beside their modules in app/; they are not style source.
    return /\.tsx?$/.test(name) && !/\.spec\.tsx?$/.test(name) ? [path] : [];
  });

const styleSource = (body: string) => `const styles = { ${body} }`;

describe('radius', () => {
  it('rounds the default corner at 12 and a popup at 20', () => {
    expect(radius).toEqual({ default: 12, popup: 20 });
  });

  const flagged = [
    styleSource('borderRadius: 8,'),
    styleSource('borderRadius: 10,'),
    styleSource('borderTopRightRadius: 8,'),
    styleSource('borderRadius: hasSubtitle ? 8 : 0,'),
    '/* rationale */ const styles = { borderRadius: 8 }',
    'const GROUP_RADIUS = 8\nconst styles = { borderTopLeftRadius: GROUP_RADIUS }',
    'const GROUP_RADIUS = 10\nconst styles = { borderRadius: GROUP_RADIUS }',
  ];
  flagged.forEach((source) => {
    it(`flags ${source.replace(/\s+/g, ' ').trim()}`, () => {
      expect(scanSource(source).offScale).toBeGreaterThan(0);
    });
  });

  const allowed = [
    styleSource('borderRadius: radius.default,'),
    styleSource('borderRadius: 12,'),
    styleSource('borderRadius: 100,'),
    styleSource('shadowRadius: 8,'),
    '// borderRadius: 8 was the old default',
    'const decoy = radius.default\n// radius.default\nconst styles = { borderRadius: 12 }',
    '/* radius.popup */\nconst note = radius.popup\nconst styles = { borderRadius: 16 }',
  ];
  allowed.forEach((source) => {
    it(`allows ${source.replace(/\s+/g, ' ').trim()}`, () => {
      expect(scanSource(source).offScale).toBe(0);
    });
  });

  it('does not count a decoy token next to a literal 12 or 16', () => {
    expect(
      scanSource(
        'const decoy = radius.default\n// radius.popup\nconst styles = { borderRadius: 12, borderTopLeftRadius: 16 }',
      ),
    ).toEqual({ offScale: 0, token: 0, popup: 0 });
  });

  it('counts an alias of the token as a token corner, not an 8', () => {
    expect(
      scanSource(
        'const GROUP_RADIUS = radius.default\nconst styles = { borderTopLeftRadius: GROUP_RADIUS }',
      ),
    ).toEqual({ offScale: 0, token: 1, popup: 0 });
  });

  it('uses 8 or 10 only on the documented pills, tags and badges', () => {
    const counts: Record<string, number> = {};
    for (const file of sourceFiles(APP_DIR)) {
      const hits = scanFile(file).offScale;
      if (hits) counts[relative(REPO_ROOT, file)] = hits;
    }

    expect(counts).toEqual(EXCEPTIONS);
  });

  it('keeps every corner moved to the token on it', () => {
    const counts = Object.fromEntries(
      Object.keys(TOKEN_CORNERS).map((file) => [file, scanFile(join(REPO_ROOT, file)).token]),
    );

    expect(counts).toEqual(TOKEN_CORNERS);
  });

  it('keeps every popup on the popup radius', () => {
    const counts = Object.fromEntries(
      Object.keys(POPUP_CORNERS).map((file) => [file, scanFile(join(REPO_ROOT, file)).popup]),
    );

    expect(counts).toEqual(POPUP_CORNERS);
  });
});
