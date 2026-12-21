import {
  defaultBlinkInstanceId,
  defaultPersistentState,
  MigrationStatus,
  migratePersistentState,
  type PersistentState,
} from '@app/store/persistent-state/state-migrations';
import { AccountMode } from '@app/types/account';
import { STORED_AUTH_TOKEN_FIELD, STORED_INSTANCE_FIELD } from '@app/utils/storage/stored-names';

// Backwards-compat shim for the existing happy-path tests: prior signature
// returned the migrated state directly, falling back to defaults. New API
// returns a discriminated result; this shim mirrors the old getter.
const migrateAndGetPersistentState = async (data: unknown): Promise<PersistentState> => {
  const result = await migratePersistentState(data);
  return result.status === MigrationStatus.Ok ? result.state : defaultPersistentState;
};

// A stored blob as the app sees it after loading: what fromStoredState does.
const asApp = ({
  [STORED_INSTANCE_FIELD]: blinkInstance,
  [STORED_AUTH_TOKEN_FIELD]: blinkAuthToken,
  ...rest
}: Record<string, unknown>) => ({ ...rest, blinkInstance, blinkAuthToken });

describe('state-migrations schema 10', () => {
  it('migrates schema 6 to current with activeAccountId undefined', async () => {
    const state6 = {
      schemaVersion: 6,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'test-token',
    };

    const result = await migrateAndGetPersistentState(state6);

    expect(result.schemaVersion).toBe(24);
    expect(result.blinkAuthToken).toBe('test-token');
    expect(result.blinkInstance).toEqual({ id: 'Main' });
    expect(result.activeAccountId).toBeUndefined();
  });

  it('preserves schema 7 data as-is', async () => {
    const state7 = {
      schemaVersion: 7,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'custodial-default',
    };

    const result = await migrateAndGetPersistentState(state7);

    expect(result.schemaVersion).toBe(24);
    expect(result.activeAccountId).toBe('custodial-default');
  });

  it('migrates schema 5 through to current', async () => {
    const state5 = {
      schemaVersion: 5,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'old-token',
    };

    const result = await migrateAndGetPersistentState(state5);

    expect(result.schemaVersion).toBe(24);
    expect(result.blinkAuthToken).toBe('old-token');
    expect(result.activeAccountId).toBeUndefined();
  });

  it('moves legacy single-account currency into the active self-custodial slot and clears the legacy field', async () => {
    const state9 = {
      schemaVersion: 9,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id',
      selfCustodialDefaultWalletCurrency: 'USD',
    };

    const result = await migrateAndGetPersistentState(state9);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDefaultWalletCurrency).toBeUndefined();
    expect(result.selfCustodialDefaultWalletCurrencyByAccountId).toEqual({
      'self-custodial-id': 'USD',
    });
  });

  it('preserves schema 10 per-account currency map as-is', async () => {
    const state10 = {
      schemaVersion: 10,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      selfCustodialDefaultWalletCurrencyByAccountId: {
        'self-custodial-id-1': 'USD',
        'self-custodial-id-2': 'BTC',
      },
    };

    const result = await migrateAndGetPersistentState(state10);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDefaultWalletCurrencyByAccountId).toEqual({
      'self-custodial-id-1': 'USD',
      'self-custodial-id-2': 'BTC',
    });
  });

  it('migrates schema 10 to 11 leaving the new per-account maps undefined', async () => {
    const state10 = {
      schemaVersion: 10,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
    };

    const result = await migrateAndGetPersistentState(state10);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDisplayCurrencyByAccountId).toBeUndefined();
    expect(result.selfCustodialLanguageByAccountId).toBeUndefined();
  });

  it('preserves per-account display currency and language maps when migrating v12 to v13', async () => {
    const state12 = {
      schemaVersion: 12,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      selfCustodialDisplayCurrencyByAccountId: {
        'self-custodial-id-1': 'EUR',
        'self-custodial-id-2': 'JPY',
      },
      selfCustodialLanguageByAccountId: {
        'self-custodial-id-1': 'es',
        'self-custodial-id-2': 'fr',
      },
    };

    const result = await migrateAndGetPersistentState(state12);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDisplayCurrencyByAccountId).toEqual({
      'self-custodial-id-1': 'EUR',
      'self-custodial-id-2': 'JPY',
    });
    expect(result.selfCustodialLanguageByAccountId).toEqual({
      'self-custodial-id-1': 'es',
      'self-custodial-id-2': 'fr',
    });
  });

  it('migrates a v12 state to v13 preserving themeByAccountId', async () => {
    const state12 = {
      schemaVersion: 12,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      themeByAccountId: {
        'self-custodial-id-1': 'dark' as const,
        'self-custodial-id-2': 'light' as const,
      },
    };

    const result = await migrateAndGetPersistentState(state12);

    expect(result.schemaVersion).toBe(24);
    expect(result.themeByAccountId).toEqual({
      'self-custodial-id-1': 'dark',
      'self-custodial-id-2': 'light',
    });
  });

  it('migrates a v13 state to current preserving defaultAccountModalShownByAccountId', async () => {
    const state13 = {
      schemaVersion: 13,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      defaultAccountModalShownByAccountId: {
        'self-custodial-id-1': true,
        'self-custodial-id-2': false,
      },
    };

    const result = await migrateAndGetPersistentState(state13);

    expect(result.schemaVersion).toBe(24);
    expect(result.defaultAccountModalShownByAccountId).toEqual({
      'self-custodial-id-1': true,
      'self-custodial-id-2': false,
    });
  });

  it('drops the four persisted region latches when migrating v14 to current', async () => {
    const state14 = {
      schemaVersion: 14,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      stablesatsRestrictedCustodial: true,
      stableTokenRestricted: true,
      stablesatsTransferBlocked: true,
      stableTokenTransferBlocked: true,
    };

    const result = await migrateAndGetPersistentState(state14);

    expect(result.schemaVersion).toBe(24);
    expect(result).not.toHaveProperty('stablesatsRestrictedCustodial');
    expect(result).not.toHaveProperty('stableTokenRestricted');
    expect(result).not.toHaveProperty('stablesatsTransferBlocked');
    expect(result).not.toHaveProperty('stableTokenTransferBlocked');
  });

  it('preserves completedQuizIdsByAccountId while dropping the v15 latches', async () => {
    const state15 = {
      schemaVersion: 15,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      stablesatsRestrictedCustodial: true,
      completedQuizIdsByAccountId: {
        'self-custodial-id-1': ['whatIsBitcoin', 'sat'],
      },
    };

    const result = await migrateAndGetPersistentState(state15);

    expect(result.schemaVersion).toBe(24);
    expect(result).not.toHaveProperty('stablesatsRestrictedCustodial');
    expect(result.completedQuizIdsByAccountId).toEqual({
      'self-custodial-id-1': ['whatIsBitcoin', 'sat'],
    });
  });

  it('carries completedQuizIdsByAccountId through the v16 latch drop untouched', async () => {
    const state16 = {
      schemaVersion: 16,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      completedQuizIdsByAccountId: {
        'self-custodial-id-1': ['whatIsBitcoin', 'sat'],
      },
    };

    const result = await migrateAndGetPersistentState(state16);

    expect(result.schemaVersion).toBe(24);
    expect(result.completedQuizIdsByAccountId).toEqual({
      'self-custodial-id-1': ['whatIsBitcoin', 'sat'],
    });
  });

  it('leaves the balance visibility fields undefined when migrating from v15', async () => {
    const state15 = {
      schemaVersion: 15,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
    };

    const result = await migrateAndGetPersistentState(state15);

    expect(result.schemaVersion).toBe(24);
    expect(result.alwaysHideBalance).toBeUndefined();
    expect(result.balanceHidden).toBeUndefined();
  });

  it('carries the balance visibility fields through the v16 latch drop untouched', async () => {
    const state16 = {
      schemaVersion: 16,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      alwaysHideBalance: true,
      balanceHidden: true,
    };

    const result = await migrateAndGetPersistentState(state16);

    expect(result.schemaVersion).toBe(24);
    expect(result.alwaysHideBalance).toBe(true);
    expect(result.balanceHidden).toBe(true);
  });

  it('drops the four persisted region latches when migrating v16 to current', async () => {
    const state16 = {
      schemaVersion: 16,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      stablesatsRestrictedCustodial: true,
      stableTokenRestricted: true,
      stablesatsTransferBlocked: true,
      stableTokenTransferBlocked: true,
    };

    const result = await migrateAndGetPersistentState(state16);

    expect(result.schemaVersion).toBe(24);
    expect(result).not.toHaveProperty('stablesatsRestrictedCustodial');
    expect(result).not.toHaveProperty('stableTokenRestricted');
    expect(result).not.toHaveProperty('stablesatsTransferBlocked');
    expect(result).not.toHaveProperty('stableTokenTransferBlocked');
  });

  it('carries a whole v18 state to current, bumping only the schema version', async () => {
    const state18 = {
      schemaVersion: 18,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      alwaysHideBalance: true,
      balanceHidden: false,
      completedQuizIdsByAccountId: {
        'self-custodial-id-1': ['whatIsBitcoin', 'sat'],
      },
      selfCustodialAccountModeByAccountId: {
        'self-custodial-id-1': AccountMode.Enhanced,
      },
    };

    const result = await migrateAndGetPersistentState(state18);

    expect(result).toEqual(asApp({ ...state18, schemaVersion: 24 }));
  });

  it('leaves txLastSeenByAccountId undefined when migrating from v20', async () => {
    const state20 = {
      schemaVersion: 20,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
    };

    const result = await migrateAndGetPersistentState(state20);

    expect(result.schemaVersion).toBe(24);
    expect(result.txLastSeenByAccountId).toBeUndefined();
  });

  it('carries txLastSeenByAccountId through the v21 migration untouched', async () => {
    const state21 = {
      schemaVersion: 22,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      txLastSeenByAccountId: {
        'self-custodial-id-1': { btcId: 'btc-1', usdId: 'usd-1' },
      },
    };

    const result = await migrateAndGetPersistentState(state21);

    expect(result.schemaVersion).toBe(24);
    expect(result.txLastSeenByAccountId).toEqual({
      'self-custodial-id-1': { btcId: 'btc-1', usdId: 'usd-1' },
    });
  });

  it('leaves selfCustodialFiatRates undefined when migrating from v21', async () => {
    const state21 = {
      schemaVersion: 21,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
    };

    const result = await migrateAndGetPersistentState(state21);

    // Nothing to backfill: an empty field reads as "never fetched", which is what makes
    // the first launch on this version go and get a feed.
    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialFiatRates).toBeUndefined();
  });

  it('leaves selfCustodialFiatCurrencies undefined when migrating from v22', async () => {
    const state22 = {
      schemaVersion: 22,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      selfCustodialFiatRates: { rates: [{ coin: 'USD', value: 100_000 }], fetchedAt: 1 },
    };

    const result = await migrateAndGetPersistentState(state22);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialFiatCurrencies).toBeUndefined();
    // The rates written under v22 survive the bump; they are the cold-start price.
    expect(result.selfCustodialFiatRates).toEqual({
      rates: [{ coin: 'USD', value: 100_000 }],
      fetchedAt: 1,
    });
  });

  it('carries a whole v21 state to current, bumping only the schema version', async () => {
    const state21 = {
      schemaVersion: 21,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      alwaysHideBalance: true,
      txLastSeenByAccountId: {
        'self-custodial-id-1': { btcId: 'btc-1', usdId: 'usd-1' },
      },
    };

    const result = await migrateAndGetPersistentState(state21);

    expect(result).toEqual(asApp({ ...state21, schemaVersion: 24 }));
  });

  it('leaves completedQuizIdsByAccountId undefined when migrating from v14', async () => {
    const state14 = {
      schemaVersion: 14,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
    };

    const result = await migrateAndGetPersistentState(state14);

    expect(result.schemaVersion).toBe(24);
    expect(result.completedQuizIdsByAccountId).toBeUndefined();
  });

  it('carries no latch fields forward when migrating from a pre-latch v13 state', async () => {
    const state13 = {
      schemaVersion: 13,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
    };

    const result = await migrateAndGetPersistentState(state13);

    expect(result.schemaVersion).toBe(24);
    expect(result).not.toHaveProperty('stablesatsRestrictedCustodial');
  });

  it('migrates a v16 state to current, leaving the account mode undefined', async () => {
    const state16 = {
      schemaVersion: 16,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
    };

    const result = await migrateAndGetPersistentState(state16);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialAccountModeByAccountId).toBeUndefined();
  });

  it('migrates a v18 state to current leaving the Anon pause marker unset', async () => {
    const state18 = {
      schemaVersion: 18,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      selfCustodialAccountModeByAccountId: { 'self-custodial-id-1': 'anon' },
    };

    const result = await migrateAndGetPersistentState(state18);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialAccountModeByAccountId).toEqual({
      'self-custodial-id-1': 'anon',
    });
    expect(result.stableBalanceAnonPausedByAccountId).toBeUndefined();
  });

  it('carries a v19 state to current, preserving the stored account modes', async () => {
    const state19 = {
      schemaVersion: 19,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      selfCustodialAccountModeByAccountId: {
        'self-custodial-id-1': 'anon',
        'self-custodial-id-2': 'enhanced',
      },
      completedQuizIdsByAccountId: {
        'self-custodial-id-1': ['whatIsBitcoin', 'sat'],
      },
    };

    const result = await migrateAndGetPersistentState(state19);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialAccountModeByAccountId).toEqual({
      'self-custodial-id-1': 'anon',
      'self-custodial-id-2': 'enhanced',
    });
    expect(result.completedQuizIdsByAccountId).toEqual({
      'self-custodial-id-1': ['whatIsBitcoin', 'sat'],
    });
  });

  /** Deliberately not backfilled from the chosen mode: an account that picked one before
   *  this version has never told the server, and claiming otherwise would suppress the
   *  push it is still owed. */
  it('migrates a v19 state to current leaving the server-confirmed mode unset', async () => {
    const state19 = {
      schemaVersion: 19,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      selfCustodialAccountModeByAccountId: {
        'self-custodial-id-1': AccountMode.Enhanced,
      },
    };

    const result = await migrateAndGetPersistentState(state19);

    expect(result.selfCustodialServerAccountModeByAccountId).toBeUndefined();
  });

  it('carries a whole v20 state to current, bumping only the schema version', async () => {
    const state20 = {
      schemaVersion: 20,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      selfCustodialAccountModeByAccountId: {
        'self-custodial-id-1': AccountMode.Anon,
      },
      selfCustodialServerAccountModeByAccountId: {
        'self-custodial-id-1': AccountMode.Enhanced,
      },
      stableBalanceAnonPausedByAccountId: { 'self-custodial-id-1': true },
    };

    const result = await migrateAndGetPersistentState(state20);

    expect(result).toEqual(asApp({ ...state20, schemaVersion: 24 }));
  });

  /**
   * The rung the ladder had no direct test for. 23 is the version that adds the
   * owed-wipe marker, so a v23 blob is the one shape that must arrive at 24 with
   * every field it came with and nothing invented.
   */
  it('carries a whole v23 state to current, bumping only the schema version', async () => {
    const state23 = {
      schemaVersion: 23,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      txLastSeenByAccountId: {
        'self-custodial-id-1': { btcId: 'btc-tx', usdId: 'usd-tx' },
      },
      selfCustodialFiatRates: { rates: [{ coin: 'USD', value: 100_000 }], fetchedAt: 1 },
    };

    const result = await migrateAndGetPersistentState(state23);

    expect(result).toEqual(asApp({ ...state23, schemaVersion: 24 }));
    // Nothing is owed until a reinstall says so.
    expect(result.pendingReinstallKeyMaterialWipe).toBeUndefined();
  });

  it('keeps an owed reinstall wipe across a migration, rather than quietly retiring it', async () => {
    const state24 = {
      schemaVersion: 24,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: '',
      pendingReinstallKeyMaterialWipe: true,
    };

    const result = await migrateAndGetPersistentState(state24);

    expect(result.pendingReinstallKeyMaterialWipe).toBe(true);
  });
});

/** Split from the block above only to stay inside the max-lines-per-function cap; the
 *  two halves are one suite in spirit. */
describe('state-migrations — whole-chain and legacy attribution', () => {
  it('returns default state for invalid data', async () => {
    const result = await migrateAndGetPersistentState({ schemaVersion: 999 });

    expect(result).toEqual(defaultPersistentState);
  });

  it('returns default state for null data', async () => {
    const result = await migrateAndGetPersistentState(null);

    expect(result).toEqual(defaultPersistentState);
  });

  it('migrates schema 4 through to current', async () => {
    const state4 = {
      schemaVersion: 4,
      hasShownStableSatsWelcome: false,
      isUsdDisabled: false,
      [STORED_INSTANCE_FIELD]: {
        id: 'Main',
        name: 'Blink',
        graphqlUri: 'https://api.blink.sv/graphql',
        graphqlWsUri: 'wss://ws.blink.sv/graphql',
        authUrl: 'https://api.blink.sv',
        posUrl: 'https://pay.blink.sv',
        kycUrl: 'https://kyc.blink.sv',
        lnAddressHostname: 'blink.sv',
        blockExplorer: 'https://mempool.space/tx/',
        sparkExplorer: 'https://sparkscan.io/tx/',
        fiatUrl: 'https://fiat.blink.sv',
      },
      [STORED_AUTH_TOKEN_FIELD]: 'token-v4',
      isAnalyticsEnabled: true,
    };

    const result = await migrateAndGetPersistentState(state4);

    expect(result.schemaVersion).toBe(24);
    expect(result.blinkAuthToken).toBe('token-v4');
    expect(result.blinkInstance).toEqual({ id: 'Main' });
    expect(result.activeAccountId).toBeUndefined();
  });

  it('migrates schema 3 through full chain to current', async () => {
    const state3 = {
      schemaVersion: 3,
      hasShownStableSatsWelcome: false,
      isUsdDisabled: false,
      [STORED_INSTANCE_FIELD]: {
        id: 'Main',
        name: 'Blink',
        graphqlUri: 'https://api.blink.sv/graphql',
        graphqlWsUri: 'wss://ws.blink.sv/graphql',
        authUrl: 'https://api.blink.sv',
        posUrl: 'https://pay.blink.sv',
        kycUrl: 'https://kyc.blink.sv',
        lnAddressHostname: 'blink.sv',
        blockExplorer: 'https://mempool.space/tx/',
        sparkExplorer: 'https://sparkscan.io/tx/',
        fiatUrl: 'https://fiat.blink.sv',
      },
      [STORED_AUTH_TOKEN_FIELD]: 'token-v3',
      isAnalyticsEnabled: true,
    };

    const result = await migrateAndGetPersistentState(state3);

    expect(result.schemaVersion).toBe(24);
    expect(result.blinkAuthToken).toBe('token-v3');
    expect(result.blinkInstance).toEqual({ id: 'Main' });
    expect(result.activeAccountId).toBeUndefined();
  });

  it('default state has the current schema version', () => {
    expect(defaultPersistentState.schemaVersion).toBe(24);
    expect(defaultPersistentState.activeAccountId).toBeUndefined();
    expect(defaultPersistentState.selfCustodialDefaultWalletCurrencyByAccountId).toBeUndefined();
  });

  it("attributes legacy 'USD' from schema 8 to the active self-custodial slot and clears the legacy field", async () => {
    const state8 = {
      schemaVersion: 8,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id',
      selfCustodialDefaultWalletCurrency: 'USD',
    };

    const result = await migrateAndGetPersistentState(state8);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDefaultWalletCurrency).toBeUndefined();
    expect(result.selfCustodialDefaultWalletCurrencyByAccountId).toEqual({
      'self-custodial-id': 'USD',
    });
    expect(result.activeAccountId).toBe('self-custodial-id');
  });

  it("attributes legacy 'BTC' from schema 8 to the active self-custodial slot and clears the legacy field", async () => {
    const state8 = {
      schemaVersion: 8,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id',
      selfCustodialDefaultWalletCurrency: 'BTC',
    };

    const result = await migrateAndGetPersistentState(state8);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDefaultWalletCurrency).toBeUndefined();
    expect(result.selfCustodialDefaultWalletCurrencyByAccountId).toEqual({
      'self-custodial-id': 'BTC',
    });
  });

  it('leaves selfCustodialDefaultWalletCurrency undefined when absent from schema 8', async () => {
    const state8 = {
      schemaVersion: 8,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
    };

    const result = await migrateAndGetPersistentState(state8);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDefaultWalletCurrency).toBeUndefined();
    expect(result.selfCustodialDefaultWalletCurrencyByAccountId).toBeUndefined();
  });

  it('clears the legacy field on schema 9 → 11 even when no active account is set', async () => {
    const state9 = {
      schemaVersion: 9,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      selfCustodialDefaultWalletCurrency: 'USD',
    };

    const result = await migrateAndGetPersistentState(state9);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDefaultWalletCurrency).toBeUndefined();
    expect(result.selfCustodialDefaultWalletCurrencyByAccountId).toBeUndefined();
  });

  it('clears the legacy field when active is custodial — preference cannot be attributed', async () => {
    const state10 = {
      schemaVersion: 10,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'custodial-default',
      selfCustodialDefaultWalletCurrency: 'USD',
    };

    const result = await migrateAndGetPersistentState(state10);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDefaultWalletCurrency).toBeUndefined();
    expect(result.selfCustodialDefaultWalletCurrencyByAccountId).toBeUndefined();
  });

  it('does NOT overwrite an existing per-account entry with the legacy value', async () => {
    const state10 = {
      schemaVersion: 10,
      [STORED_INSTANCE_FIELD]: { id: 'Main' },
      [STORED_AUTH_TOKEN_FIELD]: 'token',
      activeAccountId: 'self-custodial-id-1',
      selfCustodialDefaultWalletCurrency: 'USD',
      selfCustodialDefaultWalletCurrencyByAccountId: {
        'self-custodial-id-1': 'BTC',
        'self-custodial-id-2': 'USD',
      },
    };

    const result = await migrateAndGetPersistentState(state10);

    expect(result.schemaVersion).toBe(24);
    expect(result.selfCustodialDefaultWalletCurrency).toBeUndefined();
    expect(result.selfCustodialDefaultWalletCurrencyByAccountId).toEqual({
      'self-custodial-id-1': 'BTC',
      'self-custodial-id-2': 'USD',
    });
  });

  describe('migratePersistentState — discriminated result', () => {
    it("returns status='failed' with the thrown Error and the original rawData when a migration throws", async () => {
      // Schema 3 with a stored instance name not in BLINK_INSTANCES triggers
      // migrate3ToCurrent's `throw new Error("Blink instance not found")`.
      const corruptedState3 = {
        schemaVersion: 3,
        hasShownStableSatsWelcome: false,
        isUsdDisabled: false,
        [STORED_INSTANCE_FIELD]: { id: 'Main', name: 'DefinitelyNotARealInstance' },
        [STORED_AUTH_TOKEN_FIELD]: 'token-v3',
        isAnalyticsEnabled: true,
      };

      const result = await migratePersistentState(corruptedState3);

      expect(result.status).toBe(MigrationStatus.Failed);
      if (result.status === MigrationStatus.Failed) {
        expect(result.error).toBeInstanceOf(Error);
        expect(result.error.message).toContain('Blink instance not found');
        expect(result.rawData).toEqual(corruptedState3);
      }
    });

    it("returns status='failed', not 'no-data', for an unrecognized schemaVersion", async () => {
      // A blob we can't read is not a fresh install: a downgrade from a future
      // schema must not be treated as a reinstall (which wipes the keychain).
      const futureBlob = { schemaVersion: 999, [STORED_INSTANCE_FIELD]: { id: 'Main' } };
      const result = await migratePersistentState(futureBlob);

      expect(result.status).toBe(MigrationStatus.Failed);
      if (result.status === MigrationStatus.Failed) {
        expect(result.error.message).toContain('schemaVersion');
        // rawData must travel with the failure so the caller can quarantine it
        expect(result.rawData).toBe(futureBlob);
      }
    });

    it("returns status='no-data' only for a genuinely absent blob", async () => {
      expect(await migratePersistentState(null)).toEqual({
        status: MigrationStatus.NoData,
      });
      expect(await migratePersistentState(undefined)).toEqual({
        status: MigrationStatus.NoData,
      });
    });

    it('wraps a non-Error rejection into an Error when a migration throws a primitive', async () => {
      const state = {
        schemaVersion: 3,
        hasShownStableSatsWelcome: false,
        isUsdDisabled: false,
        [STORED_INSTANCE_FIELD]: { id: 'Main', name: 'definitely-not-real' },
        [STORED_AUTH_TOKEN_FIELD]: 'token',
        isAnalyticsEnabled: false,
      };

      const result = await migratePersistentState(state);

      expect(result.status).toBe(MigrationStatus.Failed);
      if (result.status === MigrationStatus.Failed) {
        expect(result.error).toBeInstanceOf(Error);
      }
    });

    it('wraps a thrown string into an Error carrying that string as its message', async () => {
      const state = {
        schemaVersion: 4,
        [STORED_INSTANCE_FIELD]: {
          get name(): string {
            // eslint-disable-next-line no-throw-literal
            throw 'primitive failure';
          },
        },
        [STORED_AUTH_TOKEN_FIELD]: 'token',
      };

      const result = await migratePersistentState(state);

      expect(result.status).toBe(MigrationStatus.Failed);
      if (result.status === MigrationStatus.Failed) {
        expect(result.error).toBeInstanceOf(Error);
        expect(result.error.message).toBe('primitive failure');
        expect(result.rawData).toBe(state);
      }
    });

    it('names an undefined schemaVersion in the unrecognized-version error', async () => {
      const result = await migratePersistentState({ [STORED_AUTH_TOKEN_FIELD]: 'token' });

      expect(result).toEqual({
        status: MigrationStatus.Failed,
        error: new Error('Unrecognized persistent state schemaVersion: undefined'),
        rawData: { [STORED_AUTH_TOKEN_FIELD]: 'token' },
      });
    });
  });
});

describe('state-migrations schema 4 blink instance mapping', () => {
  const state4With = (instance: Record<string, unknown>) => ({
    schemaVersion: 4,
    hasShownStableSatsWelcome: false,
    isUsdDisabled: false,
    [STORED_INSTANCE_FIELD]: instance,
    [STORED_AUTH_TOKEN_FIELD]: 'token-v4',
    isAnalyticsEnabled: true,
  });

  it('maps the legacy BBW instance to Main', async () => {
    const result = await migratePersistentState(
      state4With({ id: 'BBW', name: 'BBW', graphqlUri: 'https://old' }),
    );

    expect(result).toEqual({
      status: MigrationStatus.Ok,
      state: {
        schemaVersion: 24,
        blinkAuthToken: 'token-v4',
        blinkInstance: { id: 'Main' },
      },
    });
  });

  it('keeps the whole Custom instance object, re-tagged with id Custom', async () => {
    const custom = {
      id: 'Whatever',
      name: 'Custom',
      graphqlUri: 'https://custom.example/graphql',
      lnAddressHostname: 'custom.example',
    };

    const result = await migratePersistentState(state4With(custom));

    expect(result.status).toBe(MigrationStatus.Ok);
    if (result.status === MigrationStatus.Ok) {
      expect(result.state.blinkInstance).toEqual({ ...custom, id: 'Custom' });
      expect(result.state.blinkAuthToken).toBe('token-v4');
    }
  });

  it('maps a named built-in instance such as Staging to its id', async () => {
    const result = await migratePersistentState(state4With({ id: 'Staging', name: 'Staging' }));

    expect(result.status).toBe(MigrationStatus.Ok);
    if (result.status === MigrationStatus.Ok) {
      expect(result.state.blinkInstance).toEqual({ id: 'Staging' });
    }
  });

  it('drops the legacy v4 flags, keeping only token and instance', async () => {
    const result = await migratePersistentState(state4With({ id: 'Local', name: 'Local' }));

    expect(result.status).toBe(MigrationStatus.Ok);
    if (result.status === MigrationStatus.Ok) {
      expect(result.state).toEqual({
        schemaVersion: 24,
        blinkAuthToken: 'token-v4',
        blinkInstance: { id: 'Local' },
      });
    }
  });

  it('passes an unknown instance name through as its id', async () => {
    // Looks off: an unknown name is cast to "Staging" | "Local" and stored as an id
    // no instance resolves, instead of failing or falling back to Main.
    const result = await migratePersistentState(state4With({ id: 'Gone', name: 'Gone' }));

    expect(result.status).toBe(MigrationStatus.Ok);
    if (result.status === MigrationStatus.Ok) {
      expect(result.state.blinkInstance).toEqual({ id: 'Gone' });
    }
  });

  it('fails a BBW state when no Blink instance exists to map it onto', async () => {
    let isolated: typeof import('@app/store/persistent-state/state-migrations') | undefined;
    jest.isolateModules(() => {
      jest.doMock('@app/config', () => ({ BLINK_INSTANCES: [] }));
      isolated = jest.requireActual('@app/store/persistent-state/state-migrations');
    });
    if (!isolated) throw new Error('state-migrations failed to load in isolation');

    const state = state4With({ id: 'BBW', name: 'BBW' });
    const result = await isolated.migratePersistentState(state);

    expect(result).toEqual({
      status: MigrationStatus.Failed,
      error: new Error('Blink instance not found'),
      rawData: state,
    });
    jest.dontMock('@app/config');
  });
});

describe('defaultBlinkInstanceId', () => {
  it('starts a release build on production', () => {
    expect(defaultBlinkInstanceId(false)).toBe('Main');
  });

  it('starts a debug build on staging, so development and E2E never default to production', () => {
    expect(defaultBlinkInstanceId(true)).toBe('Staging');
  });
});
