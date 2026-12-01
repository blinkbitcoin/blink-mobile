import {
  type OpenSettingsElement,
  OpenSettingsModal,
} from '@app/components/map-component/open-settings-modal';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { openSettings } from 'react-native-permissions';

jest.mock('react-native-permissions', () => ({
  openSettings: jest.fn().mockResolvedValue(undefined),
}));

const mockIcon = jest.fn();
jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: (props: Record<string, unknown>) => {
    mockIcon(props);
    return null;
  },
}));

// The modal itself has its own spec; here it renders what it is handed, only
// while it is visible, with its handlers on plain pressables.
type ModalProps = {
  isVisible: boolean;
  toggleModal: () => void;
  title: string;
  image: React.ReactNode;
  body: React.ReactNode;
  primaryButtonTitle: string;
  primaryButtonOnPress: () => void;
  secondaryButtonTitle: string;
  secondaryButtonOnPress: () => void;
};
jest.mock('@app/components/custom-modal/custom-modal', () => ({
  __esModule: true,
  default: (props: ModalProps) =>
    props.isVisible ? (
      <View testID="custom-modal">
        <Text>{props.title}</Text>
        {props.image}
        {props.body}
        <Pressable testID="primary" onPress={props.primaryButtonOnPress}>
          <Text>{props.primaryButtonTitle}</Text>
        </Pressable>
        <Pressable testID="secondary" onPress={props.secondaryButtonOnPress}>
          <Text>{props.secondaryButtonTitle}</Text>
        </Pressable>
        <Pressable testID="toggle" onPress={props.toggleModal} />
      </View>
    ) : null,
}));

const mockedOpenSettings = openSettings as jest.MockedFunction<typeof openSettings>;

const renderModal = async () => {
  const ref = React.createRef<OpenSettingsElement>();
  const screen = await render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <OpenSettingsModal ref={ref} />
      </TypesafeI18n>
    </ThemeProvider>,
  );
  return { ...screen, ref };
};

const open = async (ref: React.RefObject<OpenSettingsElement | null>) =>
  act(() => {
    ref.current?.toggleVisibility();
  });

beforeEach(() => {
  jest.clearAllMocks();
  loadLocale('en');
});

describe('OpenSettingsModal', () => {
  it('stays shut until the parent toggles it', async () => {
    const { queryByTestId, ref } = await renderModal();

    expect(queryByTestId('custom-modal')).toBeNull();

    await open(ref);

    expect(queryByTestId('custom-modal')).toBeTruthy();
  });

  it('explains why location is needed and offers the way to settings', async () => {
    const { getByText, ref } = await renderModal();

    await open(ref);

    expect(getByText('Location permissions')).toBeTruthy();
    expect(getByText('Open settings')).toBeTruthy();
    expect(getByText('Back')).toBeTruthy();
    expect(mockIcon).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'info', size: 100, color: light.primary3 }),
    );
  });

  it('closes again when the parent toggles it a second time', async () => {
    const { queryByTestId, ref } = await renderModal();

    await open(ref);
    await open(ref);

    expect(queryByTestId('custom-modal')).toBeNull();
  });

  it('closes from its back button', async () => {
    const { getByTestId, queryByTestId, ref } = await renderModal();

    await open(ref);
    await fireEvent.press(getByTestId('secondary'));

    expect(queryByTestId('custom-modal')).toBeNull();
    expect(mockedOpenSettings).not.toHaveBeenCalled();
  });

  it('closes when dismissed', async () => {
    const { getByTestId, queryByTestId, ref } = await renderModal();

    await open(ref);
    await fireEvent.press(getByTestId('toggle'));

    expect(queryByTestId('custom-modal')).toBeNull();
  });

  it('closes and opens the system settings from its primary button', async () => {
    const { getByTestId, queryByTestId, ref } = await renderModal();

    await open(ref);
    await fireEvent.press(getByTestId('primary'));

    await waitFor(() => expect(mockedOpenSettings).toHaveBeenCalledTimes(1));
    expect(queryByTestId('custom-modal')).toBeNull();
  });
});
