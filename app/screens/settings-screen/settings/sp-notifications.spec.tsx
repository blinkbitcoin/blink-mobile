import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { NotificationSetting } from '@app/screens/settings-screen/settings/sp-notifications';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ContextForScreen } from '../../../../__tests__/screens/helper';

let mockedQueryResult: Record<string, unknown> = {};

const buildQueryResult = (disabledCategories: string[]) => ({
  data: {
    me: {
      defaultAccount: {
        notificationSettings: {
          push: {
            enabled: true,
            disabledCategories,
          },
        },
      },
    },
  },
});

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useNotificationSettingsQuery: jest.fn(() => mockedQueryResult),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: {
      blinkInstance: { lnAddressHostname: 'blink.sv', name: 'Blink' },
    },
  }),
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
  }),
}));

describe('NotificationSetting', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    LL = i18nObject('en');
    mockedQueryResult = buildQueryResult([]);
  });

  it("shows 'All' when no categories are disabled", async () => {
    mockedQueryResult = buildQueryResult([]);

    await render(
      <ContextForScreen>
        <NotificationSetting />
      </ContextForScreen>,
    );

    expect(
      screen.getByText(
        `${LL.common.notifications()}: ${LL.NotificationSettingsScreen.statusAll()}`,
      ),
    ).toBeTruthy();
  });

  it("shows 'None' when all categories are disabled", async () => {
    mockedQueryResult = buildQueryResult(['Payments', 'Circles', 'Price', 'Marketing']);

    await render(
      <ContextForScreen>
        <NotificationSetting />
      </ContextForScreen>,
    );

    expect(
      screen.getByText(
        `${LL.common.notifications()}: ${LL.NotificationSettingsScreen.statusNone()}`,
      ),
    ).toBeTruthy();
  });

  it("shows 'Some' when only some categories are disabled", async () => {
    mockedQueryResult = buildQueryResult(['Marketing']);

    await render(
      <ContextForScreen>
        <NotificationSetting />
      </ContextForScreen>,
    );

    expect(
      screen.getByText(
        `${LL.common.notifications()}: ${LL.NotificationSettingsScreen.statusSome()}`,
      ),
    ).toBeTruthy();
  });

  /** blink-wip#2271: the card's alerts are turned on and off in card settings, so this
   *  summary of the screen's four categories leaves them out. */
  it("stays at 'All' when only the card alerts are off", async () => {
    mockedQueryResult = buildQueryResult(['CardAlerts']);

    await render(
      <ContextForScreen>
        <NotificationSetting />
      </ContextForScreen>,
    );

    expect(
      screen.getByText(
        `${LL.common.notifications()}: ${LL.NotificationSettingsScreen.statusAll()}`,
      ),
    ).toBeTruthy();
  });

  it("shows 'None' once its four categories are off, whatever else is", async () => {
    mockedQueryResult = buildQueryResult([
      'Payments',
      'Circles',
      'Price',
      'Marketing',
      'CardAlerts',
    ]);

    await render(
      <ContextForScreen>
        <NotificationSetting />
      </ContextForScreen>,
    );

    expect(
      screen.getByText(
        `${LL.common.notifications()}: ${LL.NotificationSettingsScreen.statusNone()}`,
      ),
    ).toBeTruthy();
  });

  it("shows 'Some' with the card alerts and one of its categories off", async () => {
    mockedQueryResult = buildQueryResult(['CardAlerts', 'Marketing', 'Price', 'Circles']);

    await render(
      <ContextForScreen>
        <NotificationSetting />
      </ContextForScreen>,
    );

    expect(
      screen.getByText(
        `${LL.common.notifications()}: ${LL.NotificationSettingsScreen.statusSome()}`,
      ),
    ).toBeTruthy();
  });

  it("shows 'All' when query data is unavailable", async () => {
    mockedQueryResult = { data: undefined };

    await render(
      <ContextForScreen>
        <NotificationSetting />
      </ContextForScreen>,
    );

    expect(
      screen.getByText(
        `${LL.common.notifications()}: ${LL.NotificationSettingsScreen.statusAll()}`,
      ),
    ).toBeTruthy();
  });

  it('navigates to notificationSettingsScreen on press', async () => {
    mockedQueryResult = buildQueryResult([]);

    await render(
      <ContextForScreen>
        <NotificationSetting />
      </ContextForScreen>,
    );

    await fireEvent.press(
      screen.getByText(
        `${LL.common.notifications()}: ${LL.NotificationSettingsScreen.statusAll()}`,
      ),
    );

    expect(mockNavigate).toHaveBeenCalledWith('notificationSettingsScreen');
  });
});
