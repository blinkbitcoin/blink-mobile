import type { UserContact } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import { AllContactsScreen } from '@app/screens/people-screen/contacts/all-contacts';
import type { Contact, ContactListResult } from '@app/types/contact';
import { AccountType } from '@app/types/wallet';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockUseContactsQuery = jest.fn();
const mockUseIsAuthed = jest.fn();
const mockActiveAccount = jest.fn();
const mockList = jest.fn();
const mockToastShow = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useContactsQuery: (options: unknown) => mockUseContactsQuery(options),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount() }),
}));

jest.mock('@app/hooks/use-contacts', () => ({
  useContacts: () => ({ list: mockList }),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: (args: unknown) => mockToastShow(args),
}));

jest.mock('@app/hooks', () => ({
  ...jest.requireActual('@app/hooks'),
  useAppConfig: () => ({
    appConfig: { blinkInstance: { lnAddressHostname: 'blink.sv' } },
  }),
}));

/** Real translations so the empty states read like production. */
jest.mock('@app/i18n/i18n-react', () => {
  const { loadLocale } = jest.requireActual('@app/i18n/i18n-util.sync');
  const { i18nObject } = jest.requireActual('@app/i18n/i18n-util');
  loadLocale('en');
  const LL = i18nObject('en');

  return { useI18nContext: () => ({ LL, locale: 'en' }) };
});

type FocusCallback = () => undefined | (() => void);

/**
 * The screen is focused on mount and blurred on unmount. blur() and focus() let a
 * test leave and come back to the screen while it stays mounted.
 */
const mockFocus: { callback?: FocusCallback; cleanup?: () => void } = {};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
  useFocusEffect: (callback: FocusCallback) => {
    const { useEffect } = jest.requireActual('react');
    mockFocus.callback = callback;
    useEffect(() => {
      mockFocus.cleanup = callback() ?? undefined;
      return () => {
        mockFocus.cleanup?.();
        mockFocus.cleanup = undefined;
      };
    }, [callback]);
  },
}));

const blur = async () =>
  act(() => {
    mockFocus.cleanup?.();
    mockFocus.cleanup = undefined;
  });

const focus = async () =>
  act(() => {
    mockFocus.cleanup = mockFocus.callback?.() ?? undefined;
  });

const makeUserContact = (overrides: Partial<UserContact> = {}): UserContact => ({
  __typename: 'UserContact',
  id: 'contact-1',
  handle: 'alice',
  username: 'alice',
  alias: 'Alice',
  transactionsCount: 1,
  ...overrides,
});

const makeContact = (overrides: Partial<Contact> = {}): Contact => ({
  id: 'sc-1',
  displayName: 'Satoshi',
  paymentIdentifier: 'satoshi',
  transactionsCount: 3,
  sourceAccountType: AccountType.SelfCustodial,
  ...overrides,
});

const custodialQuery = (overrides: Record<string, unknown> = {}) => ({
  loading: false,
  error: undefined,
  data: undefined,
  ...overrides,
});

const withContacts = (contacts: UserContact[]) =>
  custodialQuery({ data: { me: { id: 'me', contacts } } });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <AllContactsScreen />
    </ThemeProvider>,
  );

const searchInput = () => screen.getByPlaceholderText('Search');

/** The rendered ActivityIndicator host elements. */
const spinners = () => screen.container.queryAll((node) => node.type === 'ActivityIndicator');

describe('AllContactsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsAuthed.mockReturnValue(true);
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });
    mockUseContactsQuery.mockReturnValue(custodialQuery());
  });

  describe('custodial account', () => {
    it('fetches contacts from the backend with cache-and-network when authed', async () => {
      await renderScreen();

      expect(mockUseContactsQuery).toHaveBeenCalledWith({
        skip: false,
        fetchPolicy: 'cache-and-network',
      });
      expect(mockList).not.toHaveBeenCalled();
    });

    it('skips the backend query when not authed', async () => {
      mockUseIsAuthed.mockReturnValue(false);

      await renderScreen();

      expect(mockUseContactsQuery).toHaveBeenCalledWith({
        skip: true,
        fetchPolicy: 'cache-and-network',
      });
    });

    it('treats a missing active account as custodial', async () => {
      mockActiveAccount.mockReturnValue(undefined);

      await renderScreen();

      expect(mockUseContactsQuery).toHaveBeenCalledWith({
        skip: false,
        fetchPolicy: 'cache-and-network',
      });
      expect(mockList).not.toHaveBeenCalled();
    });

    it('shows a spinner while loading with no contacts yet', async () => {
      mockUseContactsQuery.mockReturnValue(custodialQuery({ loading: true }));

      await renderScreen();

      expect(spinners()).toHaveLength(1);
      expect(spinners()[0].props.size).toBe('large');
      expect(screen.queryByText('No Contacts Found')).toBeNull();
      expect(screen.queryByPlaceholderText('Search')).toBeNull();
    });

    it('shows the no-contacts message and no search bar when the list is empty', async () => {
      await renderScreen();

      expect(screen.getByTestId('No Contacts Found')).toBeTruthy();
      expect(screen.getByText('No Contacts Found')).toBeTruthy();
      expect(
        screen.getByText(
          'Send or receive a payment using a username and contacts will automatically be added here',
        ),
      ).toBeTruthy();
      expect(screen.queryByPlaceholderText('Search')).toBeNull();
      expect(spinners()).toHaveLength(0);
    });

    it('treats a response without a user as no contacts', async () => {
      mockUseContactsQuery.mockReturnValue(custodialQuery({ data: { me: null } }));

      await renderScreen();

      expect(screen.getByText('No Contacts Found')).toBeTruthy();
    });

    it('toasts the query error message', async () => {
      mockUseContactsQuery.mockReturnValue(custodialQuery({ error: new Error('network down') }));

      await renderScreen();

      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'network down' }),
      );
      expect(mockToastShow.mock.calls[0][0].LL).toBeDefined();
    });

    it('lists each contact, completing a bare handle with the instance hostname', async () => {
      mockUseContactsQuery.mockReturnValue(
        withContacts([
          makeUserContact({ id: '1', handle: ' alice ' }),
          makeUserContact({ id: '2', handle: 'bob@other.com' }),
        ]),
      );

      await renderScreen();

      expect(screen.getByText('alice@blink.sv')).toBeTruthy();
      expect(screen.getByText('bob@other.com')).toBeTruthy();
      expect(screen.getByPlaceholderText('Search')).toBeTruthy();
      expect(screen.getByTestId('Search')).toBeTruthy();
    });

    it('shows a blank handle as nothing rather than a bare domain', async () => {
      mockUseContactsQuery.mockReturnValue(withContacts([makeUserContact({ handle: '   ' })]));

      await renderScreen();

      expect(screen.queryByText(/@/)).toBeNull();
    });

    it('shows a contact with no handle at all as nothing', async () => {
      mockUseContactsQuery.mockReturnValue(
        withContacts([makeUserContact({ handle: undefined as unknown as string })]),
      );

      await renderScreen();

      expect(screen.queryByText(/@/)).toBeNull();
      expect(screen.queryByText('No Contacts Found')).toBeNull();
    });

    it('opens the contact detail when a contact is pressed', async () => {
      const contact = makeUserContact({ handle: 'alice' });
      mockUseContactsQuery.mockReturnValue(withContacts([contact]));

      await renderScreen();
      await fireEvent.press(screen.getByText('alice@blink.sv'));

      expect(mockNavigate).toHaveBeenCalledWith('contactDetail', { contact });
    });
  });

  describe('search', () => {
    const contacts = [
      makeUserContact({ id: '1', handle: 'alice', alias: 'Wonderland' }),
      makeUserContact({ id: '2', handle: 'bob', alias: null }),
      makeUserContact({ id: '3', handle: 'carol', alias: 'Singer' }),
    ];

    beforeEach(() => {
      mockUseContactsQuery.mockReturnValue(withContacts(contacts));
    });

    it('matches the handle case-insensitively', async () => {
      await renderScreen();

      await fireEvent.changeText(searchInput(), 'BO');

      expect(screen.getByText('bob@blink.sv')).toBeTruthy();
      expect(screen.queryByText('alice@blink.sv')).toBeNull();
      expect(screen.queryByText('carol@blink.sv')).toBeNull();
      expect(searchInput().props.value).toBe('BO');
    });

    it('matches the alias case-insensitively', async () => {
      await renderScreen();

      await fireEvent.changeText(searchInput(), 'wonder');

      expect(screen.getByText('alice@blink.sv')).toBeTruthy();
      expect(screen.queryByText('bob@blink.sv')).toBeNull();
    });

    it('keeps contacts matching any of several space-separated words', async () => {
      await renderScreen();

      await fireEvent.changeText(searchInput(), '  singer   bob ');

      expect(screen.getByText('bob@blink.sv')).toBeTruthy();
      expect(screen.getByText('carol@blink.sv')).toBeTruthy();
      expect(screen.queryByText('alice@blink.sv')).toBeNull();
    });

    it('shows the no-matching message when nothing matches', async () => {
      await renderScreen();

      await fireEvent.changeText(searchInput(), 'zzz');

      expect(screen.getByText('No contacts matching your search were found.')).toBeTruthy();
      expect(screen.queryByText('alice@blink.sv')).toBeNull();
    });

    it('restores every contact when the search text is emptied', async () => {
      await renderScreen();

      await fireEvent.changeText(searchInput(), 'zzz');
      await fireEvent.changeText(searchInput(), '');

      expect(screen.getByText('alice@blink.sv')).toBeTruthy();
      expect(screen.getByText('bob@blink.sv')).toBeTruthy();
      expect(screen.getByText('carol@blink.sv')).toBeTruthy();
    });

    it('clears the search and restores every contact from the clear icon', async () => {
      await renderScreen();

      await fireEvent.changeText(searchInput(), 'bob');
      expect(screen.queryByText('alice@blink.sv')).toBeNull();

      await fireEvent.press(screen.getByTestId('icon-close'));

      expect(searchInput().props.value).toBe('');
      expect(screen.getByText('alice@blink.sv')).toBeTruthy();
      expect(screen.getByText('carol@blink.sv')).toBeTruthy();
    });
  });

  describe('self-custodial account', () => {
    beforeEach(() => {
      mockActiveAccount.mockReturnValue({ type: AccountType.SelfCustodial });
    });

    it('skips the backend query and lists contacts from the adapter as is', async () => {
      mockList.mockResolvedValue({
        contacts: [makeContact({ paymentIdentifier: 'satoshi' })],
      });

      await renderScreen();

      expect(mockUseContactsQuery).toHaveBeenCalledWith({
        skip: true,
        fetchPolicy: 'cache-and-network',
      });
      // A bare identifier is not completed with the hostname for self-custodial contacts.
      expect(await screen.findByText('satoshi')).toBeTruthy();
      expect(screen.queryByText('satoshi@blink.sv')).toBeNull();
      expect(mockList).toHaveBeenCalledTimes(1);
    });

    it('shows a spinner until the adapter answers, then the empty state', async () => {
      const pending = deferred<ContactListResult>();
      mockList.mockReturnValue(pending.promise);

      await renderScreen();

      expect(spinners()).toHaveLength(1);

      await act(async () => {
        pending.resolve({ contacts: [] });
      });

      expect(spinners()).toHaveLength(0);
      expect(screen.getByText('No Contacts Found')).toBeTruthy();
    });

    it('does not toast a query error', async () => {
      mockList.mockReturnValue(deferred<ContactListResult>().promise);
      mockUseContactsQuery.mockReturnValue(custodialQuery({ error: new Error('ignored') }));

      await renderScreen();

      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it('opens the mapped contact when pressed', async () => {
      mockList.mockResolvedValue({
        contacts: [makeContact({ id: 'sc-9', paymentIdentifier: 'nak@moto.com' })],
      });

      await renderScreen();
      await fireEvent.press(await screen.findByText('nak@moto.com'));

      expect(mockNavigate).toHaveBeenCalledWith('contactDetail', {
        contact: {
          __typename: 'UserContact',
          id: 'sc-9',
          handle: 'nak@moto.com',
          username: 'nak@moto.com',
          alias: 'Satoshi',
          transactionsCount: 3,
        },
      });
    });

    it('ignores a stale answer from an earlier focus once the screen is focused again', async () => {
      const first = deferred<ContactListResult>();
      const second = deferred<ContactListResult>();
      mockList.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

      await renderScreen();
      await blur();
      await focus();

      expect(mockList).toHaveBeenCalledTimes(2);

      // The answer from the first focus lands while the second is still pending.
      await act(async () => {
        first.resolve({
          contacts: [makeContact({ id: 'stale', paymentIdentifier: 'stale@old.com' })],
        });
      });

      expect(screen.queryByText('stale@old.com')).toBeNull();
      expect(spinners()).toHaveLength(1);

      await act(async () => {
        second.resolve({
          contacts: [makeContact({ id: 'fresh', paymentIdentifier: 'fresh@new.com' })],
        });
      });

      expect(screen.getByText('fresh@new.com')).toBeTruthy();
      expect(screen.queryByText('stale@old.com')).toBeNull();
      expect(spinners()).toHaveLength(0);
    });

    it('ignores a stale answer that arrives after the fresh one', async () => {
      const first = deferred<ContactListResult>();
      const second = deferred<ContactListResult>();
      mockList.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

      await renderScreen();
      await blur();
      await focus();

      await act(async () => {
        second.resolve({
          contacts: [makeContact({ id: 'fresh', paymentIdentifier: 'fresh@new.com' })],
        });
      });
      await act(async () => {
        first.resolve({
          contacts: [makeContact({ id: 'stale', paymentIdentifier: 'stale@old.com' })],
        });
      });

      expect(screen.getByText('fresh@new.com')).toBeTruthy();
      expect(screen.queryByText('stale@old.com')).toBeNull();
      expect(spinners()).toHaveLength(0);
    });
  });
});
