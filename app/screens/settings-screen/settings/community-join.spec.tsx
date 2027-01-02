import theme from '@app/rne-theme/theme';
import { JoinCommunitySetting } from '@app/screens/settings-screen/settings/community-join';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import { Linking } from 'react-native';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      support: {
        joinTheCommunity: () => 'Join the community',
      },
    },
  }),
}));

const renderRow = () =>
  render(
    <ThemeProvider theme={theme}>
      <JoinCommunitySetting />
    </ThemeProvider>,
  );

describe('JoinCommunitySetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  it('opens the Telegram community directly on tap', async () => {
    const { getByText } = await renderRow();

    await fireEvent.press(getByText('Join the community'));

    expect(Linking.openURL).toHaveBeenCalledTimes(1);
    expect(Linking.openURL).toHaveBeenCalledWith('https://t.me/blinkbtc');
  });
});
