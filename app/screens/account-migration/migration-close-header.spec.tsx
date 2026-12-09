import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { MigrationCloseHeader } from '@app/screens/account-migration/migration-close-header';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Pressable } from 'react-native';

const mockIconButtonProps = jest.fn();

jest.mock('@app/components/atomic/blink-icon-button', () => ({
  BlinkIconButton: (props: Record<string, unknown> & { onPress: () => void }) => {
    mockIconButtonProps(props);
    return (
      <Pressable
        testID={props.testID as string}
        accessibilityLabel={props.accessibilityLabel as string}
        onPress={props.onPress}
      />
    );
  },
}));

loadLocale('en');

const renderHeader = async (props: React.ComponentProps<typeof MigrationCloseHeader>) =>
  render(
    <TypesafeI18n locale="en">
      <ThemeProvider theme={theme}>
        <MigrationCloseHeader {...props} />
      </ThemeProvider>
    </TypesafeI18n>,
  );

describe('MigrationCloseHeader', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders a medium close button in the grey5 colour that calls onClose', async () => {
    const onClose = jest.fn();
    await renderHeader({ onClose, testID: 'migration-close' });

    expect(mockIconButtonProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 'close',
        size: 'medium',
        backgroundColor: light.grey5,
        testID: 'migration-close',
        accessibilityLabel: 'Close',
      }),
    );

    await fireEvent.press(screen.getByLabelText('Close'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the fixed-height row but shows no button without onClose', async () => {
    const { toJSON } = await renderHeader({ testID: 'migration-close' });

    expect(mockIconButtonProps).not.toHaveBeenCalled();
    expect(screen.queryByTestId('migration-close')).toBeNull();
    expect(toJSON()).toMatchObject({
      type: 'View',
      props: {
        style: {
          minHeight: 44,
          flexDirection: 'row',
          justifyContent: 'flex-end',
          alignItems: 'center',
          paddingHorizontal: 20,
          paddingTop: 10,
        },
      },
      children: [],
    });
  });
});
