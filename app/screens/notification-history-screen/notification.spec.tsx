import { BLINK_DEEP_LINK_PREFIX } from '@app/config';
import { Icon, type StatefulNotificationsQuery } from '@app/graphql/generated';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { Notification } from '@app/screens/notification-history-screen/notification';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';

import { UNMAPPED_ICON } from '../../../__tests__/screens/notification-history-screen/helpers';

/**
 * `timeAgo` reads the wall clock, so the relative-time assertion only stays
 * stable if both the clock and the notification timestamp are pinned.
 */
const FIXED_NOW_MS = Date.UTC(2026, 0, 15, 12, 0, 0);
const THIRTY_SECONDS_AGO = Math.floor(FIXED_NOW_MS / 1000) - 30;
const ACKNOWLEDGED_AT = Math.floor(FIXED_NOW_MS / 1000) - 60;

/** A notification as the history query returns it, the shape the row is typed from. */
type HistoryNotification = NonNullable<
  StatefulNotificationsQuery['me']
>['statefulNotificationsWithoutBulletinEnabled']['nodes'][number];

const makeNotification = (overrides: Partial<HistoryNotification> = {}): HistoryNotification => ({
  __typename: 'StatefulNotification',
  id: 'notification-1',
  title: 'Self-custodial accounts have arrived',
  body: 'Move your funds to a wallet where only you hold the keys.',
  createdAt: THIRTY_SECONDS_AGO,
  acknowledgedAt: null,
  bulletinEnabled: false,
  icon: null,
  action: null,
  ...overrides,
});

const renderNotification = async (notification: HistoryNotification) =>
  render(
    <ThemeProvider theme={theme}>
      <Notification {...notification} />
    </ThemeProvider>,
  );

describe('Notification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: FIXED_NOW_MS });
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders title, body and relative time', async () => {
    const notification = makeNotification();
    const { getByText } = await renderNotification(notification);

    expect(getByText(notification.title)).toBeTruthy();
    expect(getByText(notification.body)).toBeTruthy();
    expect(getByText('a few seconds ago')).toBeTruthy();
  });

  it('constrains the text column to the row width so long text wraps', async () => {
    const { getByTestId } = await renderNotification(makeNotification());

    const contentStyle = StyleSheet.flatten(getByTestId('notification-content').props.style);
    expect(contentStyle).toMatchObject({ flex: 1 });
  });

  it('renders the mapped blink icon when the notification has one', async () => {
    const { getByTestId } = await renderNotification(makeNotification({ icon: Icon.Bell }));

    expect(getByTestId('icon-bell')).toBeTruthy();
  });

  it('maps every underscore of the icon enum to an icon that has an asset', async () => {
    const { getByTestId } = await renderNotification(
      makeNotification({ icon: Icon.WarningWithBackground }),
    );

    expect(getByTestId('icon-warning-with-background')).toBeTruthy();
  });

  it('falls back to the default ionicon when the notification has no icon', async () => {
    const { getByTestId } = await renderNotification(makeNotification());

    expect(getByTestId('notification-default-icon')).toBeTruthy();
  });

  it('falls back to the default ionicon when the icon has no asset', async () => {
    const { getByTestId, queryByTestId } = await renderNotification(
      makeNotification({ icon: UNMAPPED_ICON }),
    );

    expect(getByTestId('notification-default-icon')).toBeTruthy();
    expect(queryByTestId(`icon-${UNMAPPED_ICON.toLowerCase()}`)).toBeNull();
  });

  it('renders unacknowledged text and icon in the primary color', async () => {
    const notification = makeNotification({ icon: Icon.Bell });
    const { getByText, getByTestId } = await renderNotification(notification);

    expect(getByText(notification.body)).toHaveStyle({ color: light.textOnBackground });
    expect(getByTestId('icon-bell').props.color).toBe(light.textOnBackground);
  });

  it('renders acknowledged text greyed out', async () => {
    const notification = makeNotification({ acknowledgedAt: ACKNOWLEDGED_AT });
    const { getByText } = await renderNotification(notification);

    expect(getByText(notification.body)).toHaveStyle({ color: light.textMuted });
  });

  it('greys out the icon variant once acknowledged', async () => {
    const notification = makeNotification({
      icon: Icon.Bell,
      acknowledgedAt: ACKNOWLEDGED_AT,
    });
    const { getByTestId } = await renderNotification(notification);

    expect(getByTestId('icon-bell').props.color).toBe(light.textMuted);
  });

  it('greys out the text when acknowledgedAt arrives after mount', async () => {
    const notification = makeNotification();
    const { getByText, rerender } = await renderNotification(notification);

    expect(getByText(notification.body)).toHaveStyle({ color: light.textOnBackground });

    await rerender(
      <ThemeProvider theme={theme}>
        <Notification {...notification} acknowledgedAt={ACKNOWLEDGED_AT} />
      </ThemeProvider>,
    );

    expect(getByText(notification.body)).toHaveStyle({ color: light.textMuted });
  });

  it('opens the blink deep link when pressed with a deep link action', async () => {
    const notification = makeNotification({
      action: {
        __typename: 'OpenDeepLinkAction',
        deepLink: '/settings',
        label: 'Open settings',
      },
    });
    const { getByText } = await renderNotification(notification);

    await fireEvent.press(getByText(notification.title));

    expect(Linking.openURL).toHaveBeenCalledWith(`${BLINK_DEEP_LINK_PREFIX}/settings`);
  });

  it('opens the external url when pressed with an external link action', async () => {
    const notification = makeNotification({
      action: {
        __typename: 'OpenExternalLinkAction',
        url: 'https://www.blink.sv',
        label: 'Learn more',
      },
    });
    const { getByText } = await renderNotification(notification);

    await fireEvent.press(getByText(notification.title));

    expect(Linking.openURL).toHaveBeenCalledWith('https://www.blink.sv');
  });

  it('does not open anything when pressed without an action', async () => {
    const notification = makeNotification();
    const { getByText } = await renderNotification(notification);

    await fireEvent.press(getByText(notification.title));

    expect(Linking.openURL).not.toHaveBeenCalled();
  });
});
