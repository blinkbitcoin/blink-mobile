import { SUCCESS_SCREEN_EXIT_MS } from '@app/components/success-screen';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { SetLightningAddressScreen } from '@app/screens/lightning-address-screen/set-lightning-address-screen';
import type { RouteProp } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { expectFocusFill, renderedBox } from '../../../__tests__/helpers/field-fill';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
/**
 * The success Modal as rendered: the React Native Jest preset's Modal mock renders a host
 * `Modal` element while visible and nothing at all while hidden.
 */
const successModals = () => screen.container.queryAll((node) => node.type === 'Modal');
const expectSuccessModalShown = () => {
  const modals = successModals();
  expect(modals).toHaveLength(1);
  expect(modals[0].props.visible).toBe(true);
  return modals[0];
};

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

  const renderScreen = async (onboarding = true) =>
    render(
      <ContextForScreen>
        <SetLightningAddressScreen route={{ ...mockRoute, params: { onboarding } }} />
      </ContextForScreen>,
    );

  const submit = async (username: string) => {
    await fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), username);
    await act(async () => {
      await fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));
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
    await render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    await waitFor(() => {
      expect(screen.getByText(LL.SetAddressModal.receiveMoney({ bankName: 'Blink' }))).toBeTruthy();
      expect(screen.getByText(LL.SetAddressModal.itCannotBeChanged())).toBeTruthy();
      expect(screen.getByText(LL.SetAddressModal.setLightningAddress())).toBeTruthy();
      expect(screen.getByLabelText(LL.ReceiveScreen.lightningAddress())).toBeTruthy();
    });
  });

  it('Shows error when lightning address is too short', async () => {
    await render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'ab');
    await fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));

    await waitFor(() => {
      expect(screen.getByText(LL.SetAddressModal.Errors.tooShort())).toBeTruthy();
    });
  });

  it('Shows error when lightning address is invalid', async () => {
    await render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'invalid!@#');
    await fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));

    await waitFor(() => {
      expect(screen.getByText(LL.SetAddressModal.Errors.invalidCharacter())).toBeTruthy();
    });
  });

  it('Disables button when input is empty', async () => {
    await render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    const button = screen.getByRole('button', {
      name: `${LL.SetAddressModal.setLightningAddress()}, ${LL.common.confirm()}`,
    });
    expect(button).toBeDisabled();
  });

  it('Shows error when lightning address is too long', async () => {
    await render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    const longAddress = 'a'.repeat(51);
    await fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), longAddress);
    await fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));

    await waitFor(() => {
      expect(screen.getByText(LL.SetAddressModal.Errors.tooLong())).toBeTruthy();
    });
  });

  it('Does not show error when lightning address is valid (no submit)', async () => {
    await render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'validusername');

    await waitFor(() => {
      expect(screen.queryByText(LL.SetAddressModal.Errors.invalidCharacter())).toBeNull();
      expect(screen.queryByText(LL.SetAddressModal.Errors.tooShort())).toBeNull();
      expect(screen.queryByText(LL.SetAddressModal.Errors.tooLong())).toBeNull();
    });
  });

  it('shows the lightning address hostname beside the input', async () => {
    await renderScreen();

    expect(await screen.findByText('@blink.sv')).toBeTruthy();
  });

  it('sends the typed username to the mutation', async () => {
    mockUpdateUsername.mockResolvedValue(successResult);
    await renderScreen();

    await submit('satoshi');

    expect(mockUpdateUsername).toHaveBeenCalledWith({
      variables: { input: { username: 'satoshi' } },
    });
  });

  it('does not call the mutation when validation fails', async () => {
    await renderScreen();

    await submit('ab');

    expect(mockUpdateUsername).not.toHaveBeenCalled();
  });

  it('shows the address unavailable error for a USERNAME_ERROR', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [{ code: 'USERNAME_ERROR' }], user: null } },
    });
    await renderScreen();

    await submit('satoshi');

    expect(await screen.findByText(LL.SetAddressModal.Errors.addressUnavailable())).toBeTruthy();
  });

  it('shows the unknown error for any other error code', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [{ code: 'INVALID_INPUT' }], user: null } },
    });
    await renderScreen();

    await submit('satoshi');

    expect(await screen.findByText(LL.SetAddressModal.Errors.unknownError())).toBeTruthy();
  });

  it('clears a shown error as soon as the username changes', async () => {
    mockUpdateUsername.mockResolvedValue({
      data: { userUpdateUsername: { errors: [{ code: 'OTHER' }], user: null } },
    });
    await renderScreen();
    await submit('satoshi');
    expect(await screen.findByText(LL.SetAddressModal.Errors.unknownError())).toBeTruthy();

    await fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'satoshi2');

    expect(screen.queryByText(LL.SetAddressModal.Errors.unknownError())).toBeNull();
  });

  it('treats a response without data as success', async () => {
    // Looks off: an empty response (no data, no errors) is treated as a successful update.
    mockUpdateUsername.mockResolvedValue({ data: undefined });
    await renderScreen();

    await submit('satoshi');

    expectSuccessModalShown();
  });

  it('dismisses the keyboard and shows the success modal after a successful update', async () => {
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss');
    mockUpdateUsername.mockResolvedValue(successResult);
    await renderScreen();
    expect(successModals()).toHaveLength(0);

    await submit('satoshi');

    expect(dismissSpy).toHaveBeenCalled();
    expectSuccessModalShown();
    expect(screen.getByText(LL.SetAddressModal.addressSet())).toBeTruthy();
    dismissSpy.mockRestore();
  });

  it('replaces the stack with the support screen once the success screen has held, while onboarding', async () => {
    jest.useFakeTimers();
    mockUpdateUsername.mockResolvedValue(successResult);
    await renderScreen(true);
    await submit('satoshi');

    await act(() => {
      jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS - 1);
    });
    expect(mockReplace).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(mockReplace).toHaveBeenCalledWith('onboarding', {
      screen: 'supportScreen',
      params: { canGoBack: false },
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('navigates to settings once the success screen has held, outside onboarding', async () => {
    jest.useFakeTimers();
    mockUpdateUsername.mockResolvedValue(successResult);
    await renderScreen(false);
    await submit('satoshi');

    await act(() => {
      jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS);
    });

    expect(mockNavigate).toHaveBeenCalledWith('settings');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('cancels the pending navigation when the success modal is closed', async () => {
    jest.useFakeTimers();
    mockUpdateUsername.mockResolvedValue(successResult);
    await renderScreen(false);
    await submit('satoshi');

    await act(() => {
      expectSuccessModalShown().props.onRequestClose();
    });
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS * 2);
    });

    expect(successModals()).toHaveLength(0);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('offers a not now button only while onboarding, leading to support with back allowed', async () => {
    await renderScreen(true);

    await fireEvent.press(await screen.findByText(LL.common.notNow()));

    expect(mockNavigate).toHaveBeenCalledWith('onboarding', { screen: 'supportScreen' });
  });

  it('hides the not now button outside onboarding', async () => {
    await renderScreen(false);

    await screen.findByText(LL.SetAddressModal.setLightningAddress());
    expect(screen.queryByText(LL.common.notNow())).toBeNull();
  });

  it('passes the mutation loading state to the primary button', async () => {
    mockMutationLoading = true;
    await renderScreen();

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
      await renderScreen();
      await fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'satoshi');
      const cache = makeCache('user-id');

      mockMutationOptions?.update(cache, successResult);

      expect(cache.identify).toHaveBeenCalledWith({ id: 'user-id', __typename: 'User' });
      expect(cache.modify).toHaveBeenCalledWith({
        id: 'User:user-id',
        fields: { username: expect.any(Function) },
      });
      expect(cache.modify.mock.calls[0][0].fields.username()).toBe('satoshi');
    });

    it('leaves the cache alone when no user id is cached', async () => {
      await renderScreen();
      const cache = makeCache(undefined);

      mockMutationOptions?.update(cache, successResult);

      expect(cache.readQuery).toHaveBeenCalled();
      expect(cache.modify).not.toHaveBeenCalled();
    });

    it('leaves the cache alone when the mutation returned no user', async () => {
      await renderScreen();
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

  /** It does not autofocus, so it starts at rest. */
  it('fills the address field, darker while it has focus', async () => {
    await render(
      <ContextForScreen>
        <SetLightningAddressScreen route={mockRoute} />
      </ContextForScreen>,
    );
    const field = () => screen.getByPlaceholderText('SatoshiNakamoto');

    await expectFocusFill({
      startsFocused: false,
      surfaces: () => [renderedBox(field())],
      focus: () => fireEvent(field(), 'focus'),
      blur: () => fireEvent(field(), 'blur'),
    });
  });

  describe('once the address is set', () => {
    const settingsRoute: RouteProp<RootStackParamList, 'setLightningAddress'> = {
      ...mockRoute,
      params: { onboarding: false },
    };

    const setAddress = async (route = settingsRoute) => {
      await render(
        <ContextForScreen>
          <SetLightningAddressScreen route={route} />
        </ContextForScreen>,
      );
      await fireEvent.changeText(screen.getByPlaceholderText('SatoshiNakamoto'), 'satoshi');
      await act(async () => {
        await fireEvent.press(screen.getByText(LL.SetAddressModal.setLightningAddress()));
      });
    };

    beforeEach(() => {
      jest.useFakeTimers();
      jest.clearAllMocks();
      mockUpdateUsername.mockResolvedValue({
        data: {
          userUpdateUsername: { errors: [], user: { id: '1', username: 'satoshi' } },
        },
      });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('shows the success screen with the new address', async () => {
      await setAddress();

      expect(screen.getByText(LL.SetAddressModal.addressSet())).toBeTruthy();
      expect(screen.getByText(/^satoshi@/)).toBeTruthy();
    });

    it('returns to Settings once the success screen has held', async () => {
      await setAddress();

      await act(() => jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS - 1));
      expect(mockNavigate).not.toHaveBeenCalled();

      await act(() => jest.advanceTimersByTime(1));
      expect(mockNavigate).toHaveBeenCalledWith('settings');
    });

    it('moves on to support, with no way back, during onboarding', async () => {
      await setAddress(mockRoute);

      await act(() => jest.advanceTimersByTime(SUCCESS_SCREEN_EXIT_MS));

      expect(mockReplace).toHaveBeenCalledWith('onboarding', {
        screen: 'supportScreen',
        params: { canGoBack: false },
      });
    });
  });
});
