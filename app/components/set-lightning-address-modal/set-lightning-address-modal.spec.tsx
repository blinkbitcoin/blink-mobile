import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('@rn-vui/themed', () => {
  const colors = {
    textPrimary: '#ccc',
    textMuted: '#999',
    textDisabled: '#aaa',
    neutral: '#eee',
    surfaceInteractive: '#f5f5f5',
    accent: '#fc5805',
    warning: '#ffaa00',
    textOnBackground: '#000',
    backgroundDefault: '#fff',
  };
  return {
    makeStyles: (fn: (...args: unknown[]) => Record<string, object>) => (props?: unknown) =>
      fn({ colors }, props ?? {}),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement('Text', props, children),
    useTheme: () => ({ theme: { colors, mode: 'light' } }),
  };
});

jest.mock('@app/components/atomic/blink-icon-button', () => ({
  BlinkIconButton: () => null,
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({
    title,
    accessibilityLabel,
    onPress,
    disabled,
    loading,
  }: {
    title: string;
    accessibilityLabel?: string;
    onPress: () => void;
    disabled?: boolean;
    loading?: boolean;
  }) =>
    React.createElement(
      'Text',
      {
        testID: 'primary-button',
        accessibilityLabel,
        onPress,
        accessibilityState: { disabled: Boolean(disabled), busy: Boolean(loading) },
      },
      title,
    ),
}));

jest.mock('@app/components/atomic/blink-secondary-button', () => ({
  BlinkSecondaryButton: () => null,
}));

jest.mock('@app/components/atomic/blink-error-box', () => ({
  BlinkErrorBox: ({ errorMessage }: { errorMessage: string }) =>
    React.createElement('Text', { testID: 'error-box' }, errorMessage),
}));

jest.mock('react-native-modal', () => {
  const MockModal = ({ children, isVisible }: { children: React.ReactNode; isVisible: boolean }) =>
    isVisible ? React.createElement('View', { testID: 'modal' }, children) : null;
  MockModal.displayName = 'MockModal';
  return MockModal;
});

// The gesture-handler ScrollView sets state on a timer after mount, which only adds act() noise here
jest.mock('react-native-gesture-handler', () => ({
  ScrollView: jest.requireActual('react-native').ScrollView,
}));

jest.mock('@app/utils/testProps', () => ({
  testProps: (id: string) => ({ testID: id }),
}));

type UpdateFn = (
  cache: {
    readQuery: jest.Mock;
    modify: jest.Mock;
    identify: jest.Mock;
  },
  result: { data?: unknown },
) => void;

const mockUpdateUsername = jest.fn();
let mockMutationLoading = false;
let mockMutationOptions: { update: UpdateFn } | undefined;

jest.mock('@app/graphql/generated', () => ({
  useUserUpdateUsernameMutation: (options: { update: UpdateFn }) => {
    mockMutationOptions = options;
    return [mockUpdateUsername, { loading: mockMutationLoading }];
  },
  MyUserIdDocument: { kind: 'MyUserIdDocument' },
}));

const mockUpdateCurrentProfile = jest.fn();

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { name: 'Blink', lnAddressHostname: 'blink.sv' } },
  }),
  useSaveSessionProfile: () => ({ updateCurrentProfile: mockUpdateCurrentProfile }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { confirm: () => 'Confirm' },
      ReceiveScreen: { lightningAddress: () => 'Lightning address' },
      SetAddressModal: {
        setLightningAddress: () => 'Set Lightning address',
        receiveMoney: ({ bankName }: { bankName: string }) =>
          `Receive money from ${bankName} users with this address.`,
        itCannotBeChanged: () => 'It cannot be changed later!',
        Errors: {
          tooShort: () => 'Address must be at least 3 characters long',
          tooLong: () => 'Address must be at most 50 characters long',
          invalidCharacter: () => 'Address can only contain letters, numbers, and underscores',
          addressUnavailable: () => 'Sorry, this address is already taken',
          unknownError: () => 'An unknown error occurred, please try again later',
          backupRequired: () => 'Back up your wallet before creating a Lightning address',
        },
      },
    },
  }),
}));

import {
  SetLightningAddressModal,
  SetLightningAddressModalUI,
} from '@app/components/set-lightning-address-modal';
import { SetUsernameError } from '@app/components/set-lightning-address-modal/username-validation';

const baseProps = {
  isVisible: true,
  toggleModal: jest.fn(),
  onSetLightningAddress: jest.fn(),
  loading: false,
  lnAddress: 'alice',
  hostname: 'blink.sv',
  bankName: 'Blink',
};

describe('SetLightningAddressModalUI error messages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the backup-required message for a BACKUP_REQUIRED error', async () => {
    const { getByText } = await render(
      <SetLightningAddressModalUI {...baseProps} error={SetUsernameError.BACKUP_REQUIRED} />,
    );

    expect(getByText('Back up your wallet before creating a Lightning address')).toBeTruthy();
  });

  it('shows no error box when there is no error', async () => {
    const { queryByTestId } = await render(<SetLightningAddressModalUI {...baseProps} />);

    expect(queryByTestId('error-box')).toBeNull();
  });

  it.each([
    [SetUsernameError.TOO_SHORT, 'Address must be at least 3 characters long'],
    [SetUsernameError.TOO_LONG, 'Address must be at most 50 characters long'],
    [
      SetUsernameError.INVALID_CHARACTER,
      'Address can only contain letters, numbers, and underscores',
    ],
    [SetUsernameError.ADDRESS_UNAVAILABLE, 'Sorry, this address is already taken'],
    [SetUsernameError.UNKNOWN_ERROR, 'An unknown error occurred, please try again later'],
  ])('shows the matching message for a %s error', async (error, message) => {
    const { getByTestId } = await render(
      <SetLightningAddressModalUI {...baseProps} error={error} />,
    );

    expect(getByTestId('error-box').props.children).toBe(message);
  });
});

describe('SetLightningAddressModalUI layout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the hostname suffix, the bank-specific explanation and the warning', async () => {
    const { getByText } = await render(<SetLightningAddressModalUI {...baseProps} />);

    expect(getByText('@blink.sv')).toBeTruthy();
    expect(getByText(/Receive money from Blink users with this address\./)).toBeTruthy();
    expect(getByText(/It cannot be changed later!/)).toBeTruthy();
  });

  it('shows the typed address in the input and reports edits', async () => {
    const setLnAddress = jest.fn();
    const { getByPlaceholderText } = await render(
      <SetLightningAddressModalUI {...baseProps} setLnAddress={setLnAddress} />,
    );

    const input = getByPlaceholderText('SatoshiNakamoto');
    expect(input.props.value).toBe('alice');

    await fireEvent.changeText(input, 'bob');
    expect(setLnAddress).toHaveBeenCalledWith('bob');
  });

  it('names the field, and the button apart from the title it shares its text with', async () => {
    const { getByLabelText } = await render(<SetLightningAddressModalUI {...baseProps} />);

    expect(getByLabelText('Lightning address').props.value).toBe('alice');
    expect(getByLabelText('Set Lightning address, Confirm')).toBeTruthy();
  });

  it('calls onSetLightningAddress when the primary button is pressed', async () => {
    const { getByTestId } = await render(<SetLightningAddressModalUI {...baseProps} />);

    await fireEvent.press(getByTestId('primary-button'));

    expect(baseProps.onSetLightningAddress).toHaveBeenCalledTimes(1);
  });

  it('disables the primary button while the address is empty', async () => {
    const { getByTestId } = await render(
      <SetLightningAddressModalUI {...baseProps} lnAddress="" />,
    );

    expect(getByTestId('primary-button').props.accessibilityState.disabled).toBe(true);
  });

  it('passes the loading state to the primary button', async () => {
    const { getByTestId } = await render(
      <SetLightningAddressModalUI {...baseProps} loading={true} />,
    );

    expect(getByTestId('primary-button').props.accessibilityState).toEqual({
      disabled: false,
      busy: true,
    });
  });

  it('renders nothing when not visible', async () => {
    const { queryByTestId } = await render(
      <SetLightningAddressModalUI {...baseProps} isVisible={false} />,
    );

    expect(queryByTestId('modal')).toBeNull();
  });
});

describe('SetLightningAddressModal', () => {
  const toggleModal = jest.fn();

  const renderModal = async () =>
    render(<SetLightningAddressModal isVisible={true} toggleModal={toggleModal} />);

  const typeAndSubmit = async (utils: Awaited<ReturnType<typeof renderModal>>, address: string) => {
    await fireEvent.changeText(utils.getByPlaceholderText('SatoshiNakamoto'), address);
    await act(async () => {
      await fireEvent.press(utils.getByTestId('primary-button'));
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockMutationLoading = false;
    mockMutationOptions = undefined;
  });

  it('uses the app config hostname and passes the mutation loading state', async () => {
    mockMutationLoading = true;
    const { getByText, getByTestId } = await renderModal();

    expect(getByText('@blink.sv')).toBeTruthy();
    expect(getByText(/Receive money from Blink users/)).toBeTruthy();
    expect(getByTestId('primary-button').props.accessibilityState.busy).toBe(true);
  });

  it('shows a validation error without calling the mutation for an invalid address', async () => {
    const utils = await renderModal();

    await typeAndSubmit(utils, 'ab');

    expect(mockUpdateUsername).not.toHaveBeenCalled();
    expect(utils.getByTestId('error-box').props.children).toBe(
      'Address must be at least 3 characters long',
    );
    expect(toggleModal).not.toHaveBeenCalled();
  });

  it('clears the error once the address is edited', async () => {
    const utils = await renderModal();

    await typeAndSubmit(utils, 'a!b');
    expect(utils.getByTestId('error-box').props.children).toBe(
      'Address can only contain letters, numbers, and underscores',
    );

    await fireEvent.changeText(utils.getByPlaceholderText('SatoshiNakamoto'), 'abc');
    expect(utils.queryByTestId('error-box')).toBeNull();
  });

  it('submits the username, refreshes the profile and closes on success', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [], user: { id: 'u1', username: 'alice' } } },
    });
    const utils = await renderModal();

    await typeAndSubmit(utils, 'alice');

    expect(mockUpdateUsername).toHaveBeenCalledWith({
      variables: { input: { username: 'alice' } },
    });
    expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
    expect(toggleModal).toHaveBeenCalledTimes(1);
    expect(utils.queryByTestId('error-box')).toBeNull();
  });

  it('treats a response without data as success', async () => {
    mockUpdateUsername.mockResolvedValue({ data: undefined });
    const utils = await renderModal();

    await typeAndSubmit(utils, 'alice');

    expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('shows address-unavailable for a USERNAME_ERROR and stays open', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [{ code: 'USERNAME_ERROR' }], user: null } },
    });
    const utils = await renderModal();

    await typeAndSubmit(utils, 'alice');

    expect(utils.getByTestId('error-box').props.children).toBe(
      'Sorry, this address is already taken',
    );
    expect(mockUpdateCurrentProfile).not.toHaveBeenCalled();
    expect(toggleModal).not.toHaveBeenCalled();
  });

  it('shows an unknown error for any other error code', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [{ code: 'SOMETHING_ELSE' }], user: null } },
    });
    const utils = await renderModal();

    await typeAndSubmit(utils, 'alice');

    expect(utils.getByTestId('error-box').props.children).toBe(
      'An unknown error occurred, please try again later',
    );
    expect(toggleModal).not.toHaveBeenCalled();
  });

  describe('cache update', () => {
    const makeCache = (meId?: string) => ({
      readQuery: jest.fn(() => ({ me: meId ? { id: meId } : null })),
      modify: jest.fn(),
      identify: jest.fn(({ id, __typename }) => `${__typename}:${id}`),
    });

    it("writes the typed address as the cached user's username", async () => {
      const utils = await renderModal();
      await fireEvent.changeText(utils.getByPlaceholderText('SatoshiNakamoto'), 'satoshi');
      const cache = makeCache('user-1');

      mockMutationOptions?.update(cache, {
        data: { userUpdateUsername: { errors: [], user: { id: 'user-1' } } },
      });

      expect(cache.readQuery).toHaveBeenCalledWith({
        query: { kind: 'MyUserIdDocument' },
      });
      expect(cache.identify).toHaveBeenCalledWith({ id: 'user-1', __typename: 'User' });
      const modifyArg = cache.modify.mock.calls[0][0];
      expect(modifyArg.id).toBe('User:user-1');
      expect(modifyArg.fields.username()).toBe('satoshi');
    });

    it('leaves the cache alone when the cache has no current user', async () => {
      await renderModal();
      const cache = makeCache();

      mockMutationOptions?.update(cache, {
        data: { userUpdateUsername: { errors: [], user: { id: 'user-1' } } },
      });

      expect(cache.readQuery).toHaveBeenCalled();
      expect(cache.modify).not.toHaveBeenCalled();
    });

    it('does not read the cache when the mutation returned no user', async () => {
      await renderModal();
      const cache = makeCache('user-1');

      mockMutationOptions?.update(cache, {
        data: { userUpdateUsername: { errors: [{ code: 'X' }], user: null } },
      });
      mockMutationOptions?.update(cache, { data: undefined });

      expect(cache.readQuery).not.toHaveBeenCalled();
      expect(cache.modify).not.toHaveBeenCalled();
    });
  });
});
