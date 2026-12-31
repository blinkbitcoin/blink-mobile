import theme from '@app/rne-theme/theme';
import { ContactsCard } from '@app/screens/people-screen/contacts/contacts-card';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type * as React from 'react';

const mockNavigate = jest.fn();
const mockRootNavigate = jest.fn();
const mockGetParent = jest.fn(() => ({ navigate: mockRootNavigate }));
const mockUseContactsCardQuery = jest.fn();
const mockUseIsAuthed = jest.fn();
const mockUseAccountRegistry = jest.fn();
const mockUseSelfCustodialWallet = jest.fn();
const mockListContacts = jest.fn();
const mockToastShow = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useContactsCardQuery: (options: unknown) => mockUseContactsCardQuery(options),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

jest.mock('@app/self-custodial/bridge', () => ({
  listContacts: (...args: unknown[]) => mockListContacts(...args),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { lnAddressHostname: 'blink.sv' } },
  }),
}));

/** Focus is modelled as mount: the callback runs once and its cleanup runs on unmount. */
jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate, getParent: mockGetParent }),
    useFocusEffect: (callback: () => undefined | (() => void)) =>
      ReactActual.useEffect(callback, [callback]),
  };
});

/** The buttons have their own specs; here they only have to be pressable. */
jest.mock('@app/components/atomic/blink-icon-button', () => {
  const { Pressable } = jest.requireActual('react-native');
  return {
    BlinkIconButton: ({ onPress, name }: { onPress: () => void; name: string }) => (
      <Pressable testID={`icon-button-${name}`} onPress={onPress} />
    ),
  };
});

jest.mock('@app/components/atomic/blink-secondary-button', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    BlinkSecondaryButton: ({ title, onPress }: { title: string; onPress: () => void }) => (
      <Pressable onPress={onPress}>
        <Text>{title}</Text>
      </Pressable>
    ),
  };
});

/** Real translations so headings read like production. */
jest.mock('@app/i18n/i18n-react', () => {
  const { loadLocale } = jest.requireActual('@app/i18n/i18n-util.sync');
  const { i18nObject } = jest.requireActual('@app/i18n/i18n-util');
  loadLocale('en');
  const LL = i18nObject('en');

  return { useI18nContext: () => ({ LL, locale: 'en' }) };
});

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
};

const spinners = () => screen.container.queryAll((node) => node.type === 'ActivityIndicator');

const deferred = <T,>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const gqlContact = (id: string, handle: string, transactionsCount: number) => ({
  __typename: 'UserContact' as const,
  id,
  handle,
  username: handle,
  alias: null,
  transactionsCount,
});

const sdkContact = (id: string, paymentIdentifier: string) => ({
  id,
  name: `Name ${id}`,
  paymentIdentifier,
  createdAt: 0,
  updatedAt: 0,
});

const queryResult = (overrides: Record<string, unknown> = {}) => ({
  loading: false,
  data: undefined,
  error: undefined,
  ...overrides,
});

const custodial = () =>
  mockUseAccountRegistry.mockReturnValue({
    activeAccount: { type: AccountType.Custodial },
  });

const selfCustodial = () =>
  mockUseAccountRegistry.mockReturnValue({
    activeAccount: { type: AccountType.SelfCustodial },
  });

const renderCard = async () =>
  render(
    <ThemeProvider theme={theme}>
      <ContactsCard />
    </ThemeProvider>,
  );

describe('ContactsCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsAuthed.mockReturnValue(true);
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: undefined });
    mockUseContactsCardQuery.mockReturnValue(queryResult());
    custodial();
  });

  describe('custodial account', () => {
    it('queries contacts from the network while showing cached ones', async () => {
      await renderCard();

      expect(mockUseContactsCardQuery).toHaveBeenCalledWith({
        skip: false,
        fetchPolicy: 'cache-and-network',
      });
      expect(mockListContacts).not.toHaveBeenCalled();
    });

    it('skips the query when the user is not signed in', async () => {
      mockUseIsAuthed.mockReturnValue(false);

      await renderCard();

      expect(mockUseContactsCardQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: true }),
      );
    });

    it('treats a missing active account as custodial', async () => {
      mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });

      await renderCard();

      expect(screen.getByText('Frequent Contacts')).toBeTruthy();
      expect(mockUseContactsCardQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: false }),
      );
    });

    it('shows a spinner while the query loads', async () => {
      mockUseContactsCardQuery.mockReturnValue(queryResult({ loading: true }));

      await renderCard();

      expect(screen.getByText('Frequent Contacts')).toBeTruthy();
      expect(spinners()).toHaveLength(1);
      expect(screen.queryByText('No Contacts Found')).toBeNull();
    });

    it('says there are no contacts when the query has no data yet', async () => {
      await renderCard();

      expect(screen.getByText('No Contacts Found')).toBeTruthy();
      expect(screen.queryByText('View all contacts')).toBeNull();
    });

    it('says there are no contacts when the user has no `me`', async () => {
      mockUseContactsCardQuery.mockReturnValue(queryResult({ data: { me: null } }));

      await renderCard();

      expect(screen.getByText('No Contacts Found')).toBeTruthy();
    });

    it('lists the three contacts with the most transactions, most first', async () => {
      mockUseContactsCardQuery.mockReturnValue(
        queryResult({
          data: {
            me: {
              id: 'me',
              contacts: [
                gqlContact('1', 'one@blink.sv', 1),
                gqlContact('2', 'two@blink.sv', 9),
                gqlContact('3', 'three@blink.sv', 5),
                gqlContact('4', 'four@blink.sv', 7),
              ],
            },
          },
        }),
      );

      await renderCard();

      const handles = screen
        .getAllByText(/@blink\.sv$/)
        .map((node) => node.props.children as string);
      expect(handles).toEqual(['two@blink.sv', 'four@blink.sv', 'three@blink.sv']);
      expect(screen.queryByText('one@blink.sv')).toBeNull();
    });

    it('completes a bare handle with the instance hostname and trims it', async () => {
      mockUseContactsCardQuery.mockReturnValue(
        queryResult({
          data: {
            me: {
              id: 'me',
              contacts: [
                gqlContact('1', '  alice ', 3),
                gqlContact('2', 'bob@other.com', 2),
                gqlContact('3', '   ', 1),
              ],
            },
          },
        }),
      );

      await renderCard();

      expect(screen.getByText('alice@blink.sv')).toBeTruthy();
      expect(screen.getByText('bob@other.com')).toBeTruthy();
      // A blank handle renders as empty text rather than a bare "@blink.sv".
      expect(screen.queryByText('@blink.sv')).toBeNull();
      expect(screen.getAllByTestId('icon-button-send')).toHaveLength(3);
    });

    it('renders an empty handle when the contact has none', async () => {
      mockUseContactsCardQuery.mockReturnValue(
        queryResult({
          data: {
            me: { id: 'me', contacts: [{ ...gqlContact('1', 'x', 1), handle: null }] },
          },
        }),
      );

      await renderCard();

      expect(screen.getAllByTestId('icon-button-send')).toHaveLength(1);
      expect(screen.queryByText(/@/)).toBeNull();
    });

    it('opens the send flow on the root stack with the untrimmed handle', async () => {
      mockUseContactsCardQuery.mockReturnValue(
        queryResult({
          data: { me: { id: 'me', contacts: [gqlContact('1', ' alice ', 1)] } },
        }),
      );

      await renderCard();
      await fireEvent.press(screen.getByTestId('icon-button-send'));

      expect(mockRootNavigate).toHaveBeenCalledWith('sendBitcoinDestination', {
        username: ' alice ',
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens all contacts from the view-all button', async () => {
      mockUseContactsCardQuery.mockReturnValue(
        queryResult({
          data: { me: { id: 'me', contacts: [gqlContact('1', 'a@blink.sv', 1)] } },
        }),
      );

      await renderCard();
      await fireEvent.press(screen.getByText('View all contacts'));

      expect(mockNavigate).toHaveBeenCalledWith('allContacts');
    });

    it('toasts the query error', async () => {
      mockUseContactsCardQuery.mockReturnValue(queryResult({ error: new Error('network down') }));

      await renderCard();

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'network down' }),
      );
    });
  });

  describe('self-custodial account', () => {
    beforeEach(() => {
      selfCustodial();
    });

    it('skips the network query and heads the card as all contacts', async () => {
      await renderCard();

      expect(mockUseContactsCardQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: true }),
      );
      expect(screen.getByText('All Contacts')).toBeTruthy();
    });

    it('does not load contacts before the wallet sdk is ready', async () => {
      await renderCard();

      expect(mockListContacts).not.toHaveBeenCalled();
      expect(screen.getByText('No Contacts Found')).toBeTruthy();
    });

    it('does not toast a query error', async () => {
      mockUseContactsCardQuery.mockReturnValue(queryResult({ error: new Error('boom') }));

      await renderCard();

      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it("ignores the query's loading state", async () => {
      mockUseContactsCardQuery.mockReturnValue(queryResult({ loading: true }));

      await renderCard();

      expect(screen.getByText('No Contacts Found')).toBeTruthy();
    });

    it('loads the three most recent contacts from the sdk and lists their handles as-is', async () => {
      const sdk = { name: 'sdk' };
      mockUseSelfCustodialWallet.mockReturnValue({ sdk });
      const pending = deferred<ReturnType<typeof sdkContact>[]>();
      mockListContacts.mockReturnValue(pending.promise);

      await renderCard();

      expect(mockListContacts).toHaveBeenCalledWith(sdk, { limit: 3 });
      expect(spinners()).toHaveLength(1);

      await act(async () => {
        pending.resolve([sdkContact('a', 'alice'), sdkContact('b', 'bob@spark.io')]);
      });

      // Bare handles are not completed with the hostname for self-custodial contacts.
      expect(screen.getByText('alice')).toBeTruthy();
      expect(screen.getByText('bob@spark.io')).toBeTruthy();
      expect(screen.queryByText('alice@blink.sv')).toBeNull();

      await fireEvent.press(screen.getAllByTestId('icon-button-send')[0]);
      expect(mockRootNavigate).toHaveBeenCalledWith('sendBitcoinDestination', {
        username: 'alice',
      });
    });

    it('says there are no contacts when the sdk returns none', async () => {
      mockUseSelfCustodialWallet.mockReturnValue({ sdk: {} });
      mockListContacts.mockResolvedValue([]);

      await renderCard();
      await act(async () => {});

      expect(screen.getByText('No Contacts Found')).toBeTruthy();
    });

    it('drops a result that arrives after the wallet sdk changed', async () => {
      const first = deferred<ReturnType<typeof sdkContact>[]>();
      const second = deferred<ReturnType<typeof sdkContact>[]>();
      mockListContacts.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      mockUseSelfCustodialWallet.mockReturnValue({ sdk: { name: 'old' } });

      const view = await renderCard();

      mockUseSelfCustodialWallet.mockReturnValue({ sdk: { name: 'new' } });
      await view.rerender(
        <ThemeProvider theme={theme}>
          <ContactsCard />
        </ThemeProvider>,
      );
      expect(mockListContacts).toHaveBeenCalledTimes(2);

      await act(async () => {
        second.resolve([sdkContact('n', 'new-contact')]);
      });
      await act(async () => {
        first.resolve([sdkContact('o', 'old-contact')]);
      });

      expect(screen.getByText('new-contact')).toBeTruthy();
      expect(screen.queryByText('old-contact')).toBeNull();
    });

    it('keeps loading when a stale request settles before the current one', async () => {
      const first = deferred<ReturnType<typeof sdkContact>[]>();
      const second = deferred<ReturnType<typeof sdkContact>[]>();
      mockListContacts.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      mockUseSelfCustodialWallet.mockReturnValue({ sdk: { name: 'old' } });

      const view = await renderCard();

      mockUseSelfCustodialWallet.mockReturnValue({ sdk: { name: 'new' } });
      await view.rerender(
        <ThemeProvider theme={theme}>
          <ContactsCard />
        </ThemeProvider>,
      );

      await act(async () => {
        first.resolve([sdkContact('o', 'old-contact')]);
      });

      expect(spinners()).toHaveLength(1);
      expect(screen.queryByText('No Contacts Found')).toBeNull();
      expect(screen.queryByText('old-contact')).toBeNull();

      await act(async () => {
        second.resolve([sdkContact('n', 'new-contact')]);
      });

      expect(spinners()).toHaveLength(0);
      expect(screen.getByText('new-contact')).toBeTruthy();
      expect(screen.queryByText('old-contact')).toBeNull();
    });
  });
});
