import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

interface SourceCodeTurboModule {
  getConstants(): {
    scriptURL: string;
  };
}

/** The URL Metro served the bundle from, in a debug build; undefined otherwise. */
const scriptURL = (): string | undefined => {
  const turboModule = TurboModuleRegistry.getEnforcing<SourceCodeTurboModule>('SourceCode');
  const turboScriptURL = turboModule?.getConstants?.()?.scriptURL;

  const { scriptURL: nativeScriptURL } = NativeModules.SourceCode || {};
  return turboScriptURL || nativeScriptURL;
};

/** The bundle URL parsed, or undefined when there is none or it is not a full URL. */
const parsedScriptURL = (): URL | undefined => {
  const urlToUse = scriptURL();
  // JavaScript built into the app has an address too (assets://..., file://...), but no
  // server behind it.
  if (!urlToUse || !/^https?:/.test(urlToUse)) return undefined;
  try {
    return new URL(urlToUse);
  } catch {
    return undefined;
  }
};

// this is used for local development
// will typically return localhost, which an Android emulator reaches as 10.0.2.2
const scriptHostname = (): string =>
  parsedScriptURL()?.hostname || (Platform.OS === 'android' ? '10.0.2.2' : 'localhost');

/** Metro's default port; the local backend's follows it (LOCAL_API_OFFSET). */
const METRO_DEFAULT_PORT = 8081;

/**
 * The local backend (dev/bin/backend.sh) listens one port above Metro: the family's
 * port table puts Metro at APP_PORT_BASE+1 and the mock API at +2, and every
 * worktree gets its own base (`pnpm exec ports`). Reading Metro's port off the bundle
 * URL is how the app finds its own worktree's backend; CI's are 8081 and 8082.
 */
const LOCAL_API_OFFSET = 1;

const localApiPort = (): number => {
  const metroPort = Number(parsedScriptURL()?.port || METRO_DEFAULT_PORT);
  return metroPort + LOCAL_API_OFFSET;
};

// sparkscan indexes spark transfers by their UUID id; there is no signet
// flavor, so every instance points at the mainnet explorer
export const SPARK_EXPLORER_TX_URL = 'https://sparkscan.io/tx/';

export const possibleBlinkInstanceNames = ['Main', 'Staging', 'Local', 'Custom'] as const;
export type BlinkInstanceName = (typeof possibleBlinkInstanceNames)[number];

export type StandardInstance = {
  id: 'Main' | 'Staging' | 'Local';
};

export type CustomInstance = {
  id: 'Custom';
  name: string;
  graphqlUri: string;
  graphqlWsUri: string;
  authUrl: string;
  kycUrl: string;
  posUrl: string;
  lnAddressHostname: string;
  blockExplorer: string;
  sparkExplorer: string;
  fiatUrl: string;
};

export type BlinkInstanceInput = StandardInstance | CustomInstance;

export type BlinkInstance = {
  id: BlinkInstanceName;
  name: string;
  graphqlUri: string;
  graphqlWsUri: string;
  authUrl: string;
  kycUrl: string;
  posUrl: string;
  lnAddressHostname: string;
  blockExplorer: string;
  sparkExplorer: string;
  fiatUrl: string;
};

export const resolveBlinkInstanceOrDefault = (input: BlinkInstanceInput): BlinkInstance => {
  if (input.id === 'Custom') {
    // A Custom instance persisted by an older app version lacks fields added
    // since it was saved (e.g. fiatUrl, sparkExplorer) — backfill those from
    // the Main instance defaults while keeping every persisted custom value.
    //
    // A blank string counts as absent, not as a custom value: the developer
    // screen seeds every URL input with "" when the current instance is not
    // Custom and saves them verbatim, so a user who switches to Custom while
    // filling in only some fields would otherwise persist "" over the defaults.
    // For kycUrl/fiatUrl that empties the WebView entry allowlist and locks KYC
    // and buy/sell out behind a generic error (see webview.tsx entryOrigins).
    const persistedFields = Object.fromEntries(
      Object.entries(input).filter(
        ([, value]) => value !== undefined && !(typeof value === 'string' && value.trim() === ''),
      ),
    );
    return { ...BLINK_INSTANCES[0], ...persistedFields, id: 'Custom' };
  }

  const instance = BLINK_INSTANCES.find((instance) => instance.id === input.id);

  // branch only to please typescript. Array,find have T | undefined as return type
  if (instance === undefined) {
    // biome-ignore lint/suspicious/noConsole: intentional diagnostic for an unknown persisted instance id
    console.error('instance not found'); // should not happen
    return BLINK_INSTANCES[0];
  }

  return instance;
};

export const BLINK_INSTANCES: readonly BlinkInstance[] = [
  {
    id: 'Main',
    name: 'Blink',
    graphqlUri: 'https://api.blink.sv/graphql',
    graphqlWsUri: 'wss://ws.blink.sv/graphql',
    authUrl: 'https://api.blink.sv',
    posUrl: 'https://pay.blink.sv',
    kycUrl: 'https://kyc.blink.sv',
    lnAddressHostname: 'blink.sv',
    blockExplorer: 'https://mempool.space/tx/',
    sparkExplorer: SPARK_EXPLORER_TX_URL,
    fiatUrl: 'https://fiat.blink.sv',
  },
  {
    id: 'Staging',
    name: 'Staging',
    graphqlUri: 'https://api.staging.blink.sv/graphql',
    graphqlWsUri: 'wss://ws.staging.blink.sv/graphql',
    authUrl: 'https://api.staging.blink.sv',
    posUrl: 'https://pay.staging.blink.sv',
    kycUrl: 'https://kyc.staging.blink.sv',
    lnAddressHostname: 'pay.staging.blink.sv',
    blockExplorer: 'https://mempool.space/signet/tx/',
    sparkExplorer: SPARK_EXPLORER_TX_URL,
    fiatUrl: 'https://fiat.staging.blink.sv',
  },
  {
    id: 'Local',
    name: 'Local',
    graphqlUri: `http://${scriptHostname()}:${localApiPort()}/graphql`,
    graphqlWsUri: `ws://${scriptHostname()}:${localApiPort()}/graphqlws`,
    authUrl: `http://${scriptHostname()}:${localApiPort()}`,
    posUrl: `http://${scriptHostname()}:3000`,
    kycUrl: `http://${scriptHostname()}:3000`,
    lnAddressHostname: `${scriptHostname()}:3000`,
    blockExplorer: 'https://mempool.space/signet/tx/',
    sparkExplorer: SPARK_EXPLORER_TX_URL,
    fiatUrl: `http://${scriptHostname()}:3000`,
  },
] as const;
