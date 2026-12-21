import { MockedProvider } from '@apollo/client/testing/react';
import { createCache } from '@app/graphql/cache';
import { IsAuthedContextProvider } from '@app/graphql/is-authed-context';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { SwitchAccount } from '@app/screens/settings-screen/account/multi-account/switch-account';
import { fetchProfiles } from '@app/screens/settings-screen/account/multi-account/utils';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

const SwitchAccountComponent = () => (
  <MockedProvider cache={createCache()}>
    <IsAuthedContextProvider value={true}>
      <SwitchAccount />
    </IsAuthedContextProvider>
  </MockedProvider>
);

const expectedProfiles = [
  {
    accountId: 'e192afc7-ef8e-5a00-b288-cad1eb5360fb',
    email: 'user@test.com',
    identifier: 'TestUser',
    phone: '+50312345678',
    selected: true,
    token: 'mock-token-1',
    userId: '70df9822-efe0-419c-b864-c9efa99872ea',
  },
];

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    getSessionProfiles: jest.fn(),
    saveSessionProfiles: jest.fn(),
    removeSessionProfiles: jest.fn(),
    removeProfileByUserId: jest.fn(),
  },
}));

// When set, every useState setter call in the render tree is recorded here, so a test
// can observe a setState that React 19 would otherwise drop silently after unmount.
let mockStateSetterLog: unknown[] | null = null;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  const wrappers = new WeakMap<object, (value: unknown) => void>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const [state, setState] = actual.useState(initial);
      let wrapped = wrappers.get(setState);
      if (!wrapped) {
        wrapped = (value: unknown) => {
          mockStateSetterLog?.push(value);
          setState(value);
        };
        wrappers.set(setState, wrapped);
      }
      return [state, wrapped];
    },
  };
});

const mockSaveProfile = jest.fn();
let mockAppConfigToken = 'mock-token-1';

let mockSelfCustodialEntries: { id: string; createdAt: number }[] = [];
let mockPendingAccountIds = new Set<string>();
let mockActiveAccount: { id: string; type: string } | undefined = {
  id: 'custodial-active',
  type: 'custodial',
};
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, setOptions: jest.fn(), dispatch: jest.fn() }),
}));

/** The profile row reaches the logout route, which reads the lock flag from this context
 *  and pulls in native boot code with it. Nothing here exercises a logout, so only the
 *  import has to load. */
jest.mock('@app/navigation/navigation-container-wrapper', () => ({
  useAuthenticationContext: () => ({
    isAppLocked: false,
    setAppUnlocked: jest.fn(),
    setAppLocked: jest.fn(),
  }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  ...jest.requireActual('@app/hooks/use-account-registry'),
  useAccountRegistry: () => ({
    selfCustodialEntries: mockSelfCustodialEntries,
    activeAccount: mockActiveAccount,
    accounts: [],
    setActiveAccountId: jest.fn(),
    reloadSelfCustodialAccounts: jest.fn(),
  }),
}));

jest.mock('@app/screens/account-migration/hooks', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks'),
  usePendingMigrationAccounts: () => ({
    pendingAccountIds: mockPendingAccountIds,
    pendingForActiveAccount: null,
    savePendingAccount: jest.fn(),
    clearPendingAccount: jest.fn(),
    loading: false,
  }),
}));

/** Pressing a row raises the removal lock through whatever context it is rendered in,
 *  the way a confirmed removal does, so the screen's own provider is what answers. */
jest.mock('@app/screens/settings-screen/self-custodial/profile-row', () => ({
  ProfileRow: ({ entry, isFirstItem }: { entry: { id: string }; isFirstItem: boolean }) => {
    const ReactActual = jest.requireActual('react');
    const { Text } = jest.requireActual('react-native');
    const { useAccountDeleteContext } = jest.requireActual(
      '@app/screens/settings-screen/account/account-delete-context',
    );
    const { setAccountIsBeingDeleted } = useAccountDeleteContext();
    return ReactActual.createElement(
      Text,
      {
        testID: `sc-entry-${entry.id}`,
        onPress: () => setAccountIsBeingDeleted(true, entry.id),
      },
      `${entry.id}${isFirstItem ? ' (first)' : ''}`,
    );
  },
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: {
      blinkInstance: {
        authUrl: 'https://api.blink.sv',
      },
      token: mockAppConfigToken,
    },
  }),
  useSaveSessionProfile: () => ({
    saveProfile: mockSaveProfile,
  }),
}));

describe('Settings', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    loadLocale('en');
    LL = i18nObject('en');
    mockAppConfigToken = 'mock-token-1';
    mockSaveProfile.mockClear();
    mockSelfCustodialEntries = [];
    mockPendingAccountIds = new Set();
    mockActiveAccount = { id: 'custodial-active', type: 'custodial' };
    mockNavigate.mockClear();
  });

  it('Switch account shows user profiles', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);

    await render(
      <ContextForScreen>
        <SwitchAccountComponent />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByText('TestUser')).toBeTruthy();
      expect(screen.getByTestId(LL.AccountScreen.switchAccount())).toBeTruthy();
    });

    expect(KeyStoreWrapper.getSessionProfiles).toHaveBeenCalled();
    const profiles = await KeyStoreWrapper.getSessionProfiles();
    expect(profiles).toEqual(expectedProfiles);
    expect(screen.getByTestId(LL.ProfileScreen.addAccount())).toBeTruthy();
  });

  it('shows stored custodial profiles even with no current token (self-custodial active)', async () => {
    mockAppConfigToken = '';
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);

    await render(
      <ContextForScreen>
        <SwitchAccountComponent />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByText('TestUser')).toBeTruthy();
    });
    expect(mockSaveProfile).not.toHaveBeenCalled();
  });

  it('saves the active custodial profile when a token is present and none are stored yet', async () => {
    mockAppConfigToken = 'mock-token-1';
    (KeyStoreWrapper.getSessionProfiles as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(expectedProfiles);

    await render(
      <ContextForScreen>
        <SwitchAccountComponent />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(mockSaveProfile).toHaveBeenCalledWith('mock-token-1');
    });
  });

  it('hides wallets provisioned mid-migration from the switcher until activated', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);
    mockSelfCustodialEntries = [
      { id: 'sc-pending-1', createdAt: 1 },
      { id: 'sc-normal-1', createdAt: 2 },
    ];
    mockPendingAccountIds = new Set(['sc-pending-1']);

    await render(
      <ContextForScreen>
        <SwitchAccountComponent />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('sc-entry-sc-normal-1')).toBeTruthy();
    });
    expect(screen.queryByTestId('sc-entry-sc-pending-1')).toBeNull();
  });

  /** The removal runs from the rows, and without the screen's provider it would get the
   *  context's default: no cover, no blocked exits, the next account in plain view. */
  it('covers the screen when a row removes its account', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);
    mockSelfCustodialEntries = [{ id: 'sc-normal-1', createdAt: 1 }];

    await render(
      <ContextForScreen>
        <SwitchAccountComponent />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('sc-entry-sc-normal-1')).toBeTruthy();
    });
    expect(screen.queryByTestId('account-deletion-lock')).toBeNull();

    await fireEvent.press(screen.getByTestId('sc-entry-sc-normal-1'));

    expect(screen.getByTestId('account-deletion-lock')).toBeTruthy();
  });

  it('keeps a pending wallet visible once it became the active account', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);
    mockSelfCustodialEntries = [{ id: 'custodial-active', createdAt: 1 }];
    mockPendingAccountIds = new Set(['custodial-active']);

    await render(
      <ContextForScreen>
        <SwitchAccountComponent />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('sc-entry-custodial-active')).toBeTruthy();
    });
  });
});

describe('SwitchAccount', () => {
  let LL: ReturnType<typeof i18nObject>;

  const renderSwitchAccount = async () =>
    render(
      <ContextForScreen>
        <SwitchAccountComponent />
      </ContextForScreen>,
    );

  beforeEach(() => {
    loadLocale('en');
    LL = i18nObject('en');
    mockAppConfigToken = 'mock-token-1';
    mockSaveProfile.mockClear();
    mockSelfCustodialEntries = [];
    mockPendingAccountIds = new Set();
    mockActiveAccount = { id: 'custodial-active', type: 'custodial' };
    mockNavigate.mockClear();
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockReset();
  });

  it('navigates to getStarted when adding a new account', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);
    await renderSwitchAccount();
    await waitFor(() => expect(screen.getByText('TestUser')).toBeTruthy());

    await fireEvent.press(screen.getByTestId(LL.ProfileScreen.addAccount()));

    expect(mockNavigate).toHaveBeenCalledWith('getStarted');
  });

  it('renders profiles that lack an account id or a user id', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue([
      { identifier: 'OnlyUser', token: 't-1', userId: 'user-only' },
      { identifier: 'NoIds', token: 't-2' },
    ]);
    await renderSwitchAccount();

    await waitFor(() => {
      expect(screen.getByText('OnlyUser')).toBeTruthy();
      expect(screen.getByText('NoIds')).toBeTruthy();
    });
  });

  it('marks the first self-custodial row as the first item when there are no custodial profiles', async () => {
    mockAppConfigToken = '';
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue([]);
    mockSelfCustodialEntries = [
      { id: 'sc-a', createdAt: 1 },
      { id: 'sc-b', createdAt: 2 },
    ];
    await renderSwitchAccount();

    await waitFor(() => expect(screen.getByText('sc-a (first)')).toBeTruthy());
    expect(screen.getByText('sc-b')).toBeTruthy();
    // with no token there is nothing to save as a profile
    expect(mockSaveProfile).not.toHaveBeenCalled();
  });

  it('does not mark a self-custodial row first when custodial profiles are listed above it', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);
    mockSelfCustodialEntries = [{ id: 'sc-a', createdAt: 1 }];
    await renderSwitchAccount();

    await waitFor(() => expect(screen.getByText('TestUser')).toBeTruthy());
    expect(screen.getByText('sc-a')).toBeTruthy();
  });

  it('hides pending wallets when there is no active account', async () => {
    mockActiveAccount = undefined;
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);
    mockSelfCustodialEntries = [
      { id: 'sc-pending', createdAt: 1 },
      { id: 'sc-ok', createdAt: 2 },
    ];
    mockPendingAccountIds = new Set(['sc-pending']);
    await renderSwitchAccount();

    await waitFor(() => expect(screen.getByTestId('sc-entry-sc-ok')).toBeTruthy());
    expect(screen.queryByTestId('sc-entry-sc-pending')).toBeNull();
  });

  describe('when the stored profiles resolve late', () => {
    // React 19 silently drops setState after unmount, so the guard is only observable
    // through the recorded setter calls (see the react mock above).
    const isTestUserList = (value: unknown) =>
      Array.isArray(value) &&
      value.some((item) => (item as { identifier?: string })?.identifier === 'TestUser');

    const recordStateSetterCalls = () => {
      const calls: unknown[] = [];
      mockStateSetterLog = calls;
      return {
        calls,
        restore: () => {
          mockStateSetterLog = null;
        },
      };
    };

    const twoProfiles = [
      ...expectedProfiles,
      {
        ...expectedProfiles[0],
        accountId: 'a292afc7-ef8e-5a00-b288-cad1eb5360fc',
        userId: '80df9822-efe0-419c-b864-c9efa99872eb',
        identifier: 'Other',
        selected: false,
        token: 'mock-token-2',
      },
    ];

    const renderWithPendingProfiles = async () => {
      let resolveProfiles: (value: unknown) => void = () => {};
      (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockReturnValue(
        new Promise((resolve) => {
          resolveProfiles = resolve;
        }),
      );
      await renderSwitchAccount();
      await waitFor(() => expect(KeyStoreWrapper.getSessionProfiles).toHaveBeenCalled());
      return (value: unknown) => resolveProfiles(value);
    };

    it('stores the profiles once they resolve while the screen is mounted', async () => {
      const recorder = recordStateSetterCalls();
      try {
        const resolveProfiles = await renderWithPendingProfiles();

        await act(async () => {
          resolveProfiles(twoProfiles);
        });

        expect(recorder.calls.filter(isTestUserList)).toHaveLength(1);
        expect(recorder.calls).toContain('mock-token-2');
        expect(screen.getByText('TestUser')).toBeTruthy();
      } finally {
        recorder.restore();
      }
    });

    it('does not store profiles that resolve after the screen unmounted', async () => {
      const recorder = recordStateSetterCalls();
      try {
        const resolveProfiles = await renderWithPendingProfiles();

        await screen.unmount();
        recorder.calls.length = 0;
        await act(async () => {
          resolveProfiles(twoProfiles);
        });

        expect(recorder.calls.filter(isTestUserList)).toHaveLength(0);
        expect(recorder.calls).not.toContain('mock-token-2');
      } finally {
        recorder.restore();
      }
    });
  });
});

describe('fetchProfiles', () => {
  it('marks no profile as selected when there is no current token', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);

    const profiles = await fetchProfiles('');

    expect(profiles).toHaveLength(1);
    expect(profiles.some((profile) => profile.selected)).toBe(false);
  });

  it('marks only the profile whose token matches the current token as selected', async () => {
    (KeyStoreWrapper.getSessionProfiles as jest.Mock).mockResolvedValue(expectedProfiles);

    const profiles = await fetchProfiles('mock-token-1');

    expect(profiles[0].selected).toBe(true);
  });
});
