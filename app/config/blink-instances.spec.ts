import { BLINK_INSTANCES, resolveBlinkInstanceOrDefault } from '@app/config';

it('get a full object with BBW', () => {
  const res = resolveBlinkInstanceOrDefault({ id: 'Main' });

  expect(res).toBe(BLINK_INSTANCES[0]);
});

it('get a full object with Staging', () => {
  const res = resolveBlinkInstanceOrDefault({ id: 'Staging' });

  expect(res).toBe(BLINK_INSTANCES[1]);
});

it('get a full object with Local', () => {
  const res = resolveBlinkInstanceOrDefault({ id: 'Local' });

  expect(res).toBe(BLINK_INSTANCES[2]);
});

it('falls back to the Main instance for an unknown standard id', () => {
  const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

  const res = resolveBlinkInstanceOrDefault({ id: 'Nonexistent' } as never);

  expect(res).toBe(BLINK_INSTANCES[0]);
  expect(consoleErrorSpy).toHaveBeenCalledWith('instance not found');
  consoleErrorSpy.mockRestore();
});

it('get a full object with Custom', () => {
  const CustomInstance = {
    id: 'Custom',
    name: 'Custom',
    graphqlUri: 'https://api.custom.com/graphql',
    graphqlWsUri: 'ws://ws.custom.com/graphql',
    authUrl: 'https://api.custom.com',
    posUrl: 'https://pay.custom.com/',
    kycUrl: 'https://kyc.custom.com/',
    fiatUrl: 'https://fiat.custom.com/',
    lnAddressHostname: 'custom.com',
    blockExplorer: 'https://mempool.space/tx/',
    sparkExplorer: 'https://sparkscan.io/tx/',
  } as const;

  const res = resolveBlinkInstanceOrDefault(CustomInstance);

  expect(res).toEqual(CustomInstance);
});

it('backfills fields missing from a persisted Custom instance with Main defaults', () => {
  // A Custom instance saved by an older app version predates newly added
  // fields (fiatUrl, sparkExplorer, ...) and so lacks those keys entirely.
  const staleCustomInstance = {
    id: 'Custom',
    name: 'Custom',
    graphqlUri: 'https://api.custom.com/graphql',
    graphqlWsUri: 'ws://ws.custom.com/graphql',
    authUrl: 'https://api.custom.com',
    posUrl: 'https://pay.custom.com/',
    kycUrl: 'https://kyc.custom.com/',
    lnAddressHostname: 'custom.com',
    blockExplorer: 'https://mempool.space/tx/',
  } as never;

  const res = resolveBlinkInstanceOrDefault(staleCustomInstance);

  expect(res.sparkExplorer).toBe(BLINK_INSTANCES[0].sparkExplorer);
  expect(res.fiatUrl).toBe(BLINK_INSTANCES[0].fiatUrl);
  // the persisted custom values are kept
  expect(res.id).toBe('Custom');
  expect(res.name).toBe('Custom');
  expect(res.graphqlUri).toBe('https://api.custom.com/graphql');
  expect(res.blockExplorer).toBe('https://mempool.space/tx/');
});

it('backfills fields persisted as blank strings on a Custom instance', () => {
  // The developer screen seeds every URL input with "" when the current instance
  // is not Custom and saves them verbatim. Keeping those blanks would override
  // the Main defaults: an empty kycUrl/fiatUrl empties the WebView entry
  // allowlist and locks KYC and buy/sell out behind a generic error.
  const customInstanceWithBlanks = {
    id: 'Custom',
    name: 'Custom',
    graphqlUri: 'https://api.custom.com/graphql',
    graphqlWsUri: 'ws://ws.custom.com/graphql',
    authUrl: 'https://api.custom.com',
    posUrl: '',
    kycUrl: '',
    fiatUrl: '   ',
    lnAddressHostname: 'custom.com',
    blockExplorer: 'https://mempool.space/tx/',
    sparkExplorer: 'https://sparkscan.io/tx/',
  } as never;

  const res = resolveBlinkInstanceOrDefault(customInstanceWithBlanks);

  expect(res.kycUrl).toBe(BLINK_INSTANCES[0].kycUrl);
  expect(res.fiatUrl).toBe(BLINK_INSTANCES[0].fiatUrl);
  expect(res.posUrl).toBe(BLINK_INSTANCES[0].posUrl);
  // non-blank persisted values are still kept
  expect(res.id).toBe('Custom');
  expect(res.graphqlUri).toBe('https://api.custom.com/graphql');
  expect(res.lnAddressHostname).toBe('custom.com');
});

it('backfills fields persisted as undefined on a Custom instance', () => {
  const customInstanceWithUndefined = {
    id: 'Custom',
    name: 'Custom',
    graphqlUri: 'https://api.custom.com/graphql',
    graphqlWsUri: 'ws://ws.custom.com/graphql',
    authUrl: 'https://api.custom.com',
    posUrl: 'https://pay.custom.com/',
    kycUrl: 'https://kyc.custom.com/',
    lnAddressHostname: 'custom.com',
    blockExplorer: 'https://mempool.space/tx/',
    sparkExplorer: undefined,
    fiatUrl: undefined,
  } as never;

  const res = resolveBlinkInstanceOrDefault(customInstanceWithUndefined);

  expect(res.sparkExplorer).toBe(BLINK_INSTANCES[0].sparkExplorer);
  expect(res.fiatUrl).toBe(BLINK_INSTANCES[0].fiatUrl);
});

describe('Local instance host resolution', () => {
  type NativeSetup = {
    turboModule?: { getConstants?: () => { scriptURL?: string } } | null;
    nativeSourceCode?: { scriptURL?: string };
    os?: 'android' | 'ios';
  };

  const loadLocalInstance = ({ turboModule, nativeSourceCode, os = 'ios' }: NativeSetup) => {
    let local: (typeof BLINK_INSTANCES)[number] | undefined;
    jest.isolateModules(() => {
      jest.doMock('react-native', () => ({
        TurboModuleRegistry: { getEnforcing: () => turboModule },
        NativeModules: { SourceCode: nativeSourceCode },
        Platform: { OS: os },
      }));
      const mod = jest.requireActual<typeof import('@app/config/blink-instances')>(
        '@app/config/blink-instances',
      );
      local = mod.BLINK_INSTANCES[2];
    });
    jest.dontMock('react-native');
    if (local === undefined) throw new Error('BLINK_INSTANCES[2] was not loaded');
    return local;
  };

  it("uses the host of the turbo module's script URL", () => {
    const local = loadLocalInstance({
      turboModule: {
        getConstants: () => ({ scriptURL: 'http://192.168.1.20:8081/index.bundle' }),
      },
    });

    expect(local).toEqual({
      id: 'Local',
      name: 'Local',
      graphqlUri: 'http://192.168.1.20:8082/graphql',
      graphqlWsUri: 'ws://192.168.1.20:8082/graphqlws',
      authUrl: 'http://192.168.1.20:8082',
      posUrl: 'http://192.168.1.20:3000',
      kycUrl: 'http://192.168.1.20:3000',
      lnAddressHostname: '192.168.1.20:3000',
      blockExplorer: 'https://mempool.space/signet/tx/',
      sparkExplorer: 'https://sparkscan.io/tx/',
      fiatUrl: 'http://192.168.1.20:3000',
    });
  });

  it("falls back to the legacy native module's script URL", () => {
    const local = loadLocalInstance({
      turboModule: null,
      nativeSourceCode: { scriptURL: 'http://10.0.2.2:8081/index.bundle' },
    });

    expect(local.graphqlUri).toBe('http://10.0.2.2:8082/graphql');
  });

  it('falls back to the legacy native module when the turbo module has no constants', () => {
    const local = loadLocalInstance({
      turboModule: {},
      nativeSourceCode: { scriptURL: 'https://dev.example:8081/index.bundle' },
    });

    expect(local.authUrl).toBe('http://dev.example:8082');
  });

  it('uses localhost when no script URL is known', () => {
    const local = loadLocalInstance({ turboModule: { getConstants: () => ({}) } });

    expect(local.graphqlUri).toBe('http://localhost:8082/graphql');
  });

  it.each([
    ['android', 'assets://index.android.bundle', '10.0.2.2'],
    ['ios', 'file:///Blink.app/main.jsbundle', 'localhost'],
  ] as const)(
    "finds the computer's backend from JavaScript built into the %s app",
    (os, scriptURL, host) => {
      const local = loadLocalInstance({ turboModule: { getConstants: () => ({ scriptURL }) }, os });

      expect(local.graphqlUri).toBe(`http://${host}:8082/graphql`);
      expect(local.graphqlWsUri).toBe(`ws://${host}:8082/graphqlws`);
    },
  );

  it('uses localhost when the script URL has no scheme', () => {
    const local = loadLocalInstance({
      turboModule: { getConstants: () => ({ scriptURL: 'index.bundle' }) },
    });

    expect(local.lnAddressHostname).toBe('localhost:3000');
  });

  it('uses localhost when the script URL cannot be parsed', () => {
    const local = loadLocalInstance({
      turboModule: { getConstants: () => ({ scriptURL: 'http://' }) },
    });

    expect(local.lnAddressHostname).toBe('localhost:3000');
  });

  it("puts the backend one port above Metro's, so each worktree finds its own", () => {
    const local = loadLocalInstance({
      turboModule: {
        getConstants: () => ({ scriptURL: 'http://localhost:24891/index.bundle?platform=android' }),
      },
    });

    expect(local.graphqlUri).toBe('http://localhost:24892/graphql');
    expect(local.graphqlWsUri).toBe('ws://localhost:24892/graphqlws');
    expect(local.authUrl).toBe('http://localhost:24892');
  });

  it("uses the port above Metro's default when the script URL names no port", () => {
    const local = loadLocalInstance({
      turboModule: { getConstants: () => ({ scriptURL: 'http://devbox/index.bundle' }) },
    });

    expect(local.authUrl).toBe('http://devbox:8082');
  });

  it('reads the host of a script URL without a port, leaving its path out', () => {
    const local = loadLocalInstance({
      turboModule: { getConstants: () => ({ scriptURL: 'http://devbox/index.bundle' }) },
    });

    expect(local.posUrl).toBe('http://devbox:3000');
  });
});
