import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { SetLightningAddressScreen } from '@app/screens/lightning-address-screen/set-lightning-address-screen';
import type { RouteProp } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Keyboard, Modal } from 'react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace }),
}));

type MutationOptions = {
  update: (
    cache: {
      readQuery: jest.Mock;
      modify: jest.Mock;
      identify: jest.Mock;
    },
    result: { data?: unknown },
  ) => void;
};
const mockUpdateUsername = jest.fn();
let mockMutationLoading = false;
let mockMutationOptions: MutationOptions | undefined;
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserUpdateUsernameMutation: (options: MutationOptions) => {
    mockMutationOptions = options;
    return [mockUpdateUsername, { loading: mockMutationLoading }];
  },
}));

const mockRoute: RouteProp<RootStackParamList, 'setLightningAddress'> = {
  key: 'set-address',
  name: 'setLightningAddress',
  params: { onboarding: true },
};

describe('SetLightningAddressScreen', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    loadLocale('en');
    LL = i18nObject('en');
    mockNavigate.mockReset();
    mockReplace.mockReset();
    mockUpdateUsername.mockReset();
    mockMutationLoading = false;
    mockMutationOptions = undefined;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const renderScreen = (onboarding = true) =>
    render(
      <ContextForScreen>
        <SetLightningAddressScreen route={{ ...mockRoute, params: { onboarding } }} />
      </ContextForScreen>,
    );

  const submit = async (username: string) => {
    fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), username);
    await act(async () => {
      fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));
    });
  };

  const successResult = {
    data: {
      userUpdateUsername: {
        errors: [],
        user: { id: 'user-id', username: 'satoshi' },
      },
    },
  };

  it('Renders screen texts', async () => {
    render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByText(LL.SetAddressModal.receiveMoney({ bankName: 'Blink' }))).toBeTruthy();
      expect(screen.getByText(LL.SetAddressModal.itCannotBeChanged())).toBeTruthy();
      expect(screen.getByText(LL.SetAddressModal.setLightningAddress())).toBeTruthy();
    });
  });

  it('Shows error when lightning address is too short', async () => {
    render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'ab');
    fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));

    await waitFor(() => {
      expect(screen.getByText(LL.SetAddressModal.Errors.tooShort())).toBeTruthy();
    });
  });

  it('Shows error when lightning address is invalid', async () => {
    render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'invalid!@#');
    fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));

    await waitFor(() => {
      expect(screen.getByText(LL.SetAddressModal.Errors.invalidCharacter())).toBeTruthy();
    });
  });

  it('Disables button when input is empty', () => {
    render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    const button = screen.getByText(LL.SetAddressModal.setLightningAddress());
    expect(button).toBeDisabled();
  });

  it('Shows error when lightning address is too long', async () => {
    render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    const longAddress = 'a'.repeat(51);
    fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), longAddress);
    fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));

    await waitFor(() => {
      expect(screen.getByText(LL.SetAddressModal.Errors.tooLong())).toBeTruthy();
    });
  });

  it('Does not show error when lightning address is valid (no submit)', async () => {
    render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'validusername');

    await waitFor(() => {
      expect(screen.queryByText(LL.SetAddressModal.Errors.invalidCharacter())).toBeNull();
      expect(screen.queryByText(LL.SetAddressModal.Errors.tooShort())).toBeNull();
      expect(screen.queryByText(LL.SetAddressModal.Errors.tooLong())).toBeNull();
    });
  });

  it('shows the lightning address hostname beside the input', async () => {
    renderScreen();

    expect(await screen.findByText('@blink.sv')).toBeTruthy();
  });

  it('sends the typed username to the mutation', async () => {
    mockUpdateUsername.mockResolvedValue(successResult);
    renderScreen();

    await submit('satoshi');

    expect(mockUpdateUsername).toHaveBeenCalledWith({
      variables: { input: { username: 'satoshi' } },
    });
  });

  it('does not call the mutation when validation fails', async () => {
    renderScreen();

    await submit('ab');

    expect(mockUpdateUsername).not.toHaveBeenCalled();
  });

  it('shows the address unavailable error for a USERNAME_ERROR', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [{ code: 'USERNAME_ERROR' }], user: null } },
    });
    renderScreen();

    await submit('satoshi');

    expect(await screen.findByText(LL.SetAddressModal.Errors.addressUnavailable())).toBeTruthy();
  });

  it('shows the unknown error for any other error code', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [{ code: 'INVALID_INPUT' }], user: null } },
    });
    renderScreen();

    await submit('satoshi');

    expect(await screen.findByText(LL.SetAddressModal.Errors.unknownError())).toBeTruthy();
  });

  it('clears a shown error as soon as the username changes', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [{ code: 'OTHER' }], user: null } },
    });
    renderScreen();
    await submit('satoshi');
    expect(await screen.findByText(LL.SetAddressModal.Errors.unknownError())).toBeTruthy();

    fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'satoshi2');

    expect(screen.queryByText(LL.SetAddressModal.Errors.unknownError())).toBeNull();
  });

  it('treats a response without data as success', async () => {
    // Looks off: an empty response (no data, no errors) is treated as a successful update.
    mockUpdateUsername.mockResolvedValue({ data: undefined });
    renderScreen();

    await submit('satoshi');

    expect(screen.UNSAFE_getByType(Modal).props.visible).toBe(true);
  });

  it('dismisses the keyboard and shows the success modal after a successful update', async () => {
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss');
    mockUpdateUsername.mockResolvedValue(successResult);
    renderScreen();
    expect(screen.UNSAFE_getByType(Modal).props.visible).toBe(false);

    await submit('satoshi');

    expect(dismissSpy).toHaveBeenCalled();
    expect(screen.UNSAFE_getByType(Modal).props.visible).toBe(true);
    expect(screen.getByText(LL.common.success())).toBeTruthy();
    dismissSpy.mockRestore();
  });

  it('replaces the stack with the support screen 2s after success while onboarding', async () => {
    jest.useFakeTimers();
    mockUpdateUsername.mockResolvedValue(successResult);
    renderScreen(true);
    await submit('satoshi');

    act(() => {
      jest.advanceTimersByTime(1999);
    });
    expect(mockReplace).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(mockReplace).toHaveBeenCalledWith('onboarding', {
      screen: 'supportScreen',
      params: { canGoBack: false },
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('navigates to settings 2s after success outside onboarding', async () => {
    jest.useFakeTimers();
    mockUpdateUsername.mockResolvedValue(successResult);
    renderScreen(false);
    await submit('satoshi');

    act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(mockNavigate).toHaveBeenCalledWith('settings');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('cancels the pending navigation when the success modal is closed', async () => {
    jest.useFakeTimers();
    mockUpdateUsername.mockResolvedValue(successResult);
    renderScreen(false);
    await submit('satoshi');

    act(() => {
      screen.UNSAFE_getByType(Modal).props.onRequestClose();
    });
    act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(screen.UNSAFE_getByType(Modal).props.visible).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('offers a not now button only while onboarding, leading to support with back allowed', async () => {
    renderScreen(true);

    fireEvent.press(await screen.findByText(LL.common.notNow()));

    expect(mockNavigate).toHaveBeenCalledWith('onboarding', { screen: 'supportScreen' });
  });

  it('hides the not now button outside onboarding', async () => {
    renderScreen(false);

    await screen.findByText(LL.SetAddressModal.setLightningAddress());
    expect(screen.queryByText(LL.common.notNow())).toBeNull();
  });

  it('passes the mutation loading state to the primary button', async () => {
    mockMutationLoading = true;
    renderScreen();

    await waitFor(() => {
      expect(screen.queryByText(LL.SetAddressModal.setLightningAddress())).toBeNull();
    });
  });

  describe('cache update', () => {
    const makeCache = (userId?: string) => ({
      readQuery: jest.fn().mockReturnValue({ me: userId ? { id: userId } : null }),
      modify: jest.fn(),
      identify: jest.fn().mockReturnValue('User:user-id'),
    });

    it('writes the new username onto the cached user', async () => {
      renderScreen();
      fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'satoshi');
      const cache = makeCache('user-id');

      mockMutationOptions?.update(cache, successResult);

      expect(cache.identify).toHaveBeenCalledWith({ id: 'user-id', __typename: 'User' });
      expect(cache.modify).toHaveBeenCalledWith({
        id: 'User:user-id',
        fields: { username: expect.any(Function) },
      });
      expect(cache.modify.mock.calls[0][0].fields.username()).toBe('satoshi');
    });

    it('leaves the cache alone when no user id is cached', () => {
      renderScreen();
      const cache = makeCache(undefined);

      mockMutationOptions?.update(cache, successResult);

      expect(cache.readQuery).toHaveBeenCalled();
      expect(cache.modify).not.toHaveBeenCalled();
    });

    it('leaves the cache alone when the mutation returned no user', () => {
      renderScreen();
      const cache = makeCache('user-id');

      mockMutationOptions?.update(cache, {
        data: {
          userUpdateUsername: { errors: [{ code: 'USERNAME_ERROR' }], user: null },
        },
      });
      mockMutationOptions?.update(cache, { data: undefined });

      expect(cache.readQuery).not.toHaveBeenCalled();
      expect(cache.modify).not.toHaveBeenCalled();
    });
  });
});
