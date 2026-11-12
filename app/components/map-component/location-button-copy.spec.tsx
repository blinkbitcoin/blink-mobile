import LocationButtonCopy from '@app/components/map-component/location-button-copy';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('react-native-permissions', () => ({
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    BLOCKED: 'blocked',
    UNAVAILABLE: 'unavailable',
    LIMITED: 'limited',
  },
}));

beforeEach(() => {
  loadLocale('en');
});

const renderButton = async (permissionStatus?: 'granted' | 'denied' | 'blocked', bottom = 48) => {
  const centerOnUser = jest.fn();
  const requestPermissions = jest.fn();
  const screen = await render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <LocationButtonCopy
          permissionStatus={permissionStatus}
          centerOnUser={centerOnUser}
          requestPermissions={requestPermissions}
          bottom={bottom}
        />
      </TypesafeI18n>
    </ThemeProvider>,
  );
  return { ...screen, centerOnUser, requestPermissions };
};

describe('LocationButtonCopy', () => {
  it('centres on the user once location is granted', async () => {
    const { getByTestId, centerOnUser, requestPermissions } = await renderButton('granted');

    await fireEvent.press(getByTestId('location-button'));

    expect(centerOnUser).toHaveBeenCalledTimes(1);
    expect(requestPermissions).not.toHaveBeenCalled();
  });

  it('asks for location while it has not been granted', async () => {
    const { getByTestId, centerOnUser, requestPermissions } = await renderButton('denied');

    await fireEvent.press(getByTestId('location-button'));

    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(centerOnUser).not.toHaveBeenCalled();
  });

  it('asks for location before any status is known', async () => {
    const { getByTestId, centerOnUser, requestPermissions } = await renderButton();

    await fireEvent.press(getByTestId('location-button'));

    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(centerOnUser).not.toHaveBeenCalled();
  });

  it('is a round button on the background colour', async () => {
    const { getByTestId } = await renderButton('granted');

    expect(StyleSheet.flatten(getByTestId('location-button').props.style)).toMatchObject({
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: light.backgroundDefault,
    });
  });

  it('sits at the bottom it is handed, 20 from the right edge', async () => {
    const { getByTestId } = await renderButton('granted', 96);

    expect(StyleSheet.flatten(getByTestId('location-button-anchor').props.style)).toMatchObject({
      position: 'absolute',
      bottom: 96,
      right: 20,
    });
  });

  it('is a button a screen reader can name', async () => {
    const { getByRole } = await renderButton('denied');

    expect(getByRole('button', { name: 'Show my location' })).toBeTruthy();
  });
});
