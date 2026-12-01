import { OffboardOnlyBulletin } from '@app/components/offboard-only-bulletin';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';

import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';

loadLocale('en');

const wrap = (ui: React.ReactElement) => (
  <ThemeProvider>
    <TypesafeI18n locale="en">{ui}</TypesafeI18n>
  </ThemeProvider>
);

const renderBulletin = async () => render(wrap(<OffboardOnlyBulletin />));

describe('OffboardOnlyBulletin', () => {
  it('renders the title and the withdraw copy with both dates', async () => {
    const { getByText } = await renderBulletin();

    expect(getByText('Important')).toBeTruthy();
    expect(getByText(/registered in a region where we cannot offer accounts/)).toBeTruthy();
    expect(getByText(/Withdraw your funds before August 31/)).toBeTruthy();
    expect(getByText(/Receiving stops August 10/)).toBeTruthy();
  });

  it('is non-dismissible: renders no close control', async () => {
    const { queryByTestId } = await renderBulletin();

    expect(queryByTestId('close')).toBeNull();
  });

  it('is text-only: renders no button and no touchable container', async () => {
    const screen = await renderBulletin();

    /** A TouchableOpacity renders as a host View carrying a click handler; none may be present. */
    expect(
      screen.container.queryAll((node) => typeof node.props.onClick === 'function'),
    ).toHaveLength(0);
  });
});
