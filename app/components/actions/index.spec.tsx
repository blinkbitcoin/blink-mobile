import { Action, ActionModals, ActionsProvider, useActionsContext } from '@app/components/actions';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

type ToggleModalProps = { isVisible: boolean; toggleModal: () => void };
type CloseModalProps = { isVisible: boolean; closeModal: () => void };

jest.mock('@app/components/set-lightning-address-modal', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    SetLightningAddressModal: ({ isVisible, toggleModal }: ToggleModalProps) => (
      <Pressable testID="ln-address-modal" onPress={toggleModal}>
        <Text>{`ln-address:${isVisible ? 'visible' : 'hidden'}`}</Text>
      </Pressable>
    ),
  };
});

jest.mock('@app/components/set-default-account-modal', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    SetDefaultAccountModal: ({ isVisible, toggleModal }: ToggleModalProps) => (
      <Pressable testID="default-account-modal" onPress={toggleModal}>
        <Text>{`default-account:${isVisible ? 'visible' : 'hidden'}`}</Text>
      </Pressable>
    ),
  };
});

jest.mock('@app/components/upgrade-account-modal', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    TrialAccountLimitsModal: ({ isVisible, closeModal }: CloseModalProps) => (
      <Pressable testID="upgrade-modal" onPress={closeModal}>
        <Text>{`upgrade:${isVisible ? 'visible' : 'hidden'}`}</Text>
      </Pressable>
    ),
  };
});

const Opener = () => {
  const { activeAction, setActiveAction } = useActionsContext();
  return (
    <>
      <Text testID="active">{activeAction ?? 'none'}</Text>
      {Object.values(Action).map((action) => (
        <Pressable key={action} testID={`open-${action}`} onPress={() => setActiveAction(action)} />
      ))}
    </>
  );
};

const renderActions = async () =>
  render(
    <ActionsProvider>
      <Opener />
      <ActionModals />
    </ActionsProvider>,
  );

describe('Action', () => {
  it('names the three actions a screen can ask for', () => {
    expect(Action).toEqual({
      SetLnAddress: 'SetLnAddress',
      SetDefaultAccount: 'SetDefaultAccount',
      UpgradeAccount: 'UpgradeAccount',
    });
  });
});

describe('useActionsContext', () => {
  it('falls back to an inert context outside the provider', async () => {
    const { result } = await renderHook(() => useActionsContext());

    expect(result.current.activeAction).toBeNull();
    expect(() => result.current.setActiveAction(Action.SetLnAddress)).not.toThrow();
    expect(result.current.activeAction).toBeNull();
  });

  it('starts with no action active inside the provider', async () => {
    const { result } = await renderHook(() => useActionsContext(), {
      wrapper: ActionsProvider,
    });

    expect(result.current.activeAction).toBeNull();
  });

  it('records the action a screen asks for', async () => {
    const { result } = await renderHook(() => useActionsContext(), {
      wrapper: ActionsProvider,
    });

    await act(() => result.current.setActiveAction(Action.UpgradeAccount));

    expect(result.current.activeAction).toBe(Action.UpgradeAccount);
  });
});

describe('ActionModals', () => {
  it('keeps every modal hidden while no action is active', async () => {
    const { getByText } = await renderActions();

    expect(getByText('ln-address:hidden')).toBeTruthy();
    expect(getByText('default-account:hidden')).toBeTruthy();
    expect(getByText('upgrade:hidden')).toBeTruthy();
  });

  it('shows only the lightning address modal for SetLnAddress', async () => {
    const { getByText, getByTestId } = await renderActions();

    await fireEvent.press(getByTestId('open-SetLnAddress'));

    expect(getByText('ln-address:visible')).toBeTruthy();
    expect(getByText('default-account:hidden')).toBeTruthy();
    expect(getByText('upgrade:hidden')).toBeTruthy();
  });

  it('shows only the default account modal for SetDefaultAccount', async () => {
    const { getByText, getByTestId } = await renderActions();

    await fireEvent.press(getByTestId('open-SetDefaultAccount'));

    expect(getByText('ln-address:hidden')).toBeTruthy();
    expect(getByText('default-account:visible')).toBeTruthy();
    expect(getByText('upgrade:hidden')).toBeTruthy();
  });

  it('shows only the upgrade modal for UpgradeAccount', async () => {
    const { getByText, getByTestId } = await renderActions();

    await fireEvent.press(getByTestId('open-UpgradeAccount'));

    expect(getByText('ln-address:hidden')).toBeTruthy();
    expect(getByText('default-account:hidden')).toBeTruthy();
    expect(getByText('upgrade:visible')).toBeTruthy();
  });

  it.each([
    ['SetLnAddress', 'ln-address-modal', 'ln-address'],
    ['SetDefaultAccount', 'default-account-modal', 'default-account'],
    ['UpgradeAccount', 'upgrade-modal', 'upgrade'],
  ])(
    'clears the active action when the %s modal closes itself',
    async (action, modalTestId, label) => {
      const { getByText, getByTestId } = await renderActions();

      await fireEvent.press(getByTestId(`open-${action}`));
      expect(getByText(`${label}:visible`)).toBeTruthy();

      await fireEvent.press(getByTestId(modalTestId));

      expect(getByText(`${label}:hidden`)).toBeTruthy();
      expect(getByTestId('active')).toHaveTextContent('none');
    },
  );
});
