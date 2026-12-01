import {
  NotificationModalContext,
  NotificationsProvider,
  useNotifications,
} from '@app/components/notifications';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const colors = { primary3: 'primary3-color' };
  return {
    Text: (props: React.ComponentProps<typeof Text>) => <Text {...props} />,
    useTheme: () => ({ theme: { colors } }),
    makeStyles: (factory: () => Record<string, object>) => () => factory(),
  };
});

jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: ({ name, size, color }: { name: string; size: number; color: string }) => (
    <View
      testID={`galoy-icon-${name}`}
      accessibilityHint={color}
      accessibilityLabel={String(size)}
    />
  ),
}));

type ModalProps = {
  isVisible: boolean;
  toggleModal: () => void;
  title?: string;
  showCloseIconButton?: boolean;
  primaryButtonTitle: string;
  primaryButtonOnPress: () => void;
  primaryButtonLoading?: boolean;
  secondaryButtonTitle?: string;
  secondaryButtonOnPress?: () => void;
  secondaryButtonLoading?: boolean;
  image?: React.ReactNode;
  body: React.ReactNode;
};

// Stand-in for CustomModal that shows every prop the provider passes it
jest.mock('@app/components/custom-modal/custom-modal', () => ({
  __esModule: true,
  default: (props: ModalProps) => (
    <View testID="modal">
      <Text testID="modal-visible">{String(props.isVisible)}</Text>
      <Text testID="modal-title">{props.title}</Text>
      <Text testID="modal-close-icon">{String(props.showCloseIconButton)}</Text>
      <Text testID="modal-primary-loading">{String(props.primaryButtonLoading)}</Text>
      <Text testID="modal-secondary-loading">{String(props.secondaryButtonLoading)}</Text>
      <Text testID="modal-secondary-title">{String(props.secondaryButtonTitle)}</Text>
      <TouchableOpacity testID="modal-toggle" onPress={props.toggleModal} />
      <TouchableOpacity testID="modal-primary" onPress={props.primaryButtonOnPress}>
        <Text>{props.primaryButtonTitle}</Text>
      </TouchableOpacity>
      <TouchableOpacity testID="modal-secondary" onPress={props.secondaryButtonOnPress} />
      <View testID="modal-image">{props.image}</View>
      <View testID="modal-body">{props.body}</View>
    </View>
  ),
}));

type Api = ReturnType<typeof useNotifications>;

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const Consumer = ({ onValue }: { onValue: (value: Api) => void }) => {
  const notifications = useNotifications();
  onValue(notifications);
  const card = notifications.cardInfo;
  return (
    <View>
      <Text testID="child">child content</Text>
      <Text testID="card-title">{card ? card.title : 'no card'}</Text>
      <Text testID="card-text">{card?.text}</Text>
      <Text testID="card-icon">{String(card?.icon)}</Text>
      <Text testID="card-loading">{String(card?.loading)}</Text>
    </View>
  );
};

/** Hands each rendered value of useNotifications to the test. */
const Probe = ({ onValue }: { onValue: (value: Api) => void }) => {
  onValue(useNotifications());
  return null;
};

const renderProvider = async () => {
  const api: { current: Api } = { current: undefined as unknown as Api };
  const utils = await render(
    <NotificationsProvider>
      <Consumer
        onValue={(value) => {
          api.current = value;
        }}
      />
    </NotificationsProvider>,
  );
  return { ...utils, api };
};

const textOf = (utils: Awaited<ReturnType<typeof render>>, testID: string) =>
  utils.getByTestId(testID).props.children;

describe('default context', () => {
  it('offers no-op notifiers and no card outside a provider', async () => {
    let value: Api | undefined;
    await render(
      <Probe
        onValue={(v) => {
          value = v;
        }}
      />,
    );

    expect(value?.cardInfo).toBeUndefined();
    expect(value?.notifyModal({ title: 't', text: 'x', primaryButtonTitle: 'ok' })).toBe(undefined);
    expect(value?.notifyCard({ title: 't', text: 'x', action: jest.fn() })).toBe(undefined);
  });

  it('is the context useNotifications reads', async () => {
    let value: Api | undefined;
    const custom = { notifyModal: jest.fn(), notifyCard: jest.fn(), cardInfo: undefined };
    await render(
      <NotificationModalContext.Provider value={custom}>
        <Probe
          onValue={(v) => {
            value = v;
          }}
        />
      </NotificationModalContext.Provider>,
    );

    expect(value).toBe(custom);
  });
});

describe('NotificationsProvider modal notifications', () => {
  it('renders its children and no modal until one is requested', async () => {
    const utils = await renderProvider();

    expect(textOf(utils, 'child')).toBe('child content');
    expect(utils.queryByTestId('modal')).toBeNull();
  });

  it('shows the requested modal with its title, body, icon and buttons', async () => {
    const utils = await renderProvider();

    await act(() => {
      utils.api.current.notifyModal({
        title: 'Heads up',
        text: 'Something happened',
        icon: 'warning',
        primaryButtonTitle: 'OK',
        secondaryButtonTitle: 'Later',
        dismissAction: jest.fn(),
      });
    });

    expect(textOf(utils, 'modal-visible')).toBe('true');
    expect(textOf(utils, 'modal-title')).toBe('Heads up');
    expect(utils.getByText('OK')).toBeTruthy();
    expect(textOf(utils, 'modal-secondary-title')).toBe('Later');
    expect(textOf(utils, 'modal-close-icon')).toBe('true');
    expect(textOf(utils, 'modal-primary-loading')).toBe('false');
    expect(textOf(utils, 'modal-secondary-loading')).toBe('false');

    const body = utils.getByText('Something happened');
    expect(body.props.type).toBe('h2');
    expect(body.props.style).toEqual({ textAlign: 'center' });

    const icon = utils.getByTestId('galoy-icon-warning');
    expect(icon.props.accessibilityHint).toBe('primary3-color');
    expect(icon.props.accessibilityLabel).toBe('100');
  });

  it('hides the close icon and the image when no dismissAction or icon is given', async () => {
    const utils = await renderProvider();

    await act(() => {
      utils.api.current.notifyModal({ title: 'T', text: 'B', primaryButtonTitle: 'OK' });
    });

    expect(textOf(utils, 'modal-close-icon')).toBe('false');
    expect(textOf(utils, 'modal-secondary-title')).toBe('undefined');
    expect(utils.getByTestId('modal-image').props.children).toBeUndefined();
  });

  it('queues modals and shows the next one after dismissing the first', async () => {
    const utils = await renderProvider();
    const firstDismiss = jest.fn();

    await act(() => {
      utils.api.current.notifyModal({
        title: 'First',
        text: '1',
        primaryButtonTitle: 'OK',
        dismissAction: firstDismiss,
      });
      utils.api.current.notifyModal({
        title: 'Second',
        text: '2',
        primaryButtonTitle: 'OK',
      });
    });
    expect(textOf(utils, 'modal-title')).toBe('First');

    await fireEvent.press(utils.getByTestId('modal-toggle'));

    expect(firstDismiss).toHaveBeenCalledTimes(1);
    expect(textOf(utils, 'modal-title')).toBe('Second');

    // Toggling a modal without a dismissAction just closes it
    await fireEvent.press(utils.getByTestId('modal-toggle'));
    expect(utils.queryByTestId('modal')).toBeNull();
  });

  it('closes the modal on primary press when it has no primary action', async () => {
    const utils = await renderProvider();

    await act(() => {
      utils.api.current.notifyModal({ title: 'T', text: 'B', primaryButtonTitle: 'OK' });
    });
    await act(async () => {
      await fireEvent.press(utils.getByTestId('modal-primary'));
    });

    expect(utils.queryByTestId('modal')).toBeNull();
  });

  it('shows primary loading while the primary action runs, then closes', async () => {
    const utils = await renderProvider();
    const pending = deferred();
    const primaryButtonAction = jest.fn(() => pending.promise);
    const dismissAction = jest.fn();

    await act(() => {
      utils.api.current.notifyModal({
        title: 'T',
        text: 'B',
        primaryButtonTitle: 'OK',
        primaryButtonAction,
        dismissAction,
      });
    });
    // Not awaited: the press resolves only once the pending action has settled.
    const press = fireEvent.press(utils.getByTestId('modal-primary'));
    await waitFor(() => expect(primaryButtonAction).toHaveBeenCalledTimes(1));

    expect(textOf(utils, 'modal-primary-loading')).toBe('true');
    expect(textOf(utils, 'modal-secondary-loading')).toBe('false');

    await act(async () => {
      pending.resolve();
      await press;
    });

    expect(utils.queryByTestId('modal')).toBeNull();
    // The primary path dismisses without calling the dismissAction
    expect(dismissAction).not.toHaveBeenCalled();
  });

  it('closes the modal on secondary press when it has no secondary action', async () => {
    const utils = await renderProvider();

    await act(() => {
      utils.api.current.notifyModal({
        title: 'T',
        text: 'B',
        primaryButtonTitle: 'OK',
        secondaryButtonTitle: 'Later',
      });
    });
    await act(async () => {
      await fireEvent.press(utils.getByTestId('modal-secondary'));
    });

    expect(utils.queryByTestId('modal')).toBeNull();
  });

  it('shows secondary loading while the secondary action runs, then closes', async () => {
    const utils = await renderProvider();
    const pending = deferred();
    const secondaryButtonAction = jest.fn(() => pending.promise);

    await act(() => {
      utils.api.current.notifyModal({
        title: 'T',
        text: 'B',
        primaryButtonTitle: 'OK',
        secondaryButtonTitle: 'Later',
        secondaryButtonAction,
      });
    });
    // Not awaited: the press resolves only once the pending action has settled.
    const press = fireEvent.press(utils.getByTestId('modal-secondary'));
    await waitFor(() => expect(secondaryButtonAction).toHaveBeenCalledTimes(1));

    expect(textOf(utils, 'modal-secondary-loading')).toBe('true');
    expect(textOf(utils, 'modal-primary-loading')).toBe('false');

    await act(async () => {
      pending.resolve();
      await press;
    });

    expect(utils.queryByTestId('modal')).toBeNull();
  });
});

describe('NotificationsProvider card notifications', () => {
  it('exposes no card until one is requested', async () => {
    const utils = await renderProvider();

    expect(utils.api.current.cardInfo).toBeUndefined();
    expect(textOf(utils, 'card-title')).toBe('no card');
  });

  it('exposes the first queued card with its details and not loading', async () => {
    const utils = await renderProvider();

    await act(() => {
      utils.api.current.notifyCard({
        title: 'Card one',
        text: 'Card body',
        icon: 'info',
        action: jest.fn(() => Promise.resolve()),
      });
      utils.api.current.notifyCard({
        title: 'Card two',
        text: 'Other',
        action: jest.fn(() => Promise.resolve()),
      });
    });

    expect(textOf(utils, 'card-title')).toBe('Card one');
    expect(textOf(utils, 'card-text')).toBe('Card body');
    expect(textOf(utils, 'card-icon')).toBe('info');
    expect(textOf(utils, 'card-loading')).toBe('false');
  });

  it('marks the card loading while its action runs, then moves to the next card', async () => {
    const utils = await renderProvider();
    const pending = deferred();
    const action = jest.fn(() => pending.promise);

    await act(() => {
      utils.api.current.notifyCard({ title: 'Card one', text: '1', action });
      utils.api.current.notifyCard({
        title: 'Card two',
        text: '2',
        action: jest.fn(() => Promise.resolve()),
      });
    });

    await act(async () => {
      utils.api.current.cardInfo?.action();
    });

    expect(action).toHaveBeenCalledTimes(1);
    expect(textOf(utils, 'card-title')).toBe('Card one');
    expect(textOf(utils, 'card-loading')).toBe('true');

    await act(async () => {
      pending.resolve();
      await pending.promise;
    });

    expect(textOf(utils, 'card-title')).toBe('Card two');
    expect(textOf(utils, 'card-loading')).toBe('false');
  });

  it('dismisses the card and calls its dismissAction', async () => {
    const utils = await renderProvider();
    const dismissAction = jest.fn();

    await act(() => {
      utils.api.current.notifyCard({
        title: 'Card one',
        text: '1',
        action: jest.fn(() => Promise.resolve()),
        dismissAction,
      });
    });
    await act(() => {
      utils.api.current.cardInfo?.dismissAction?.();
    });

    expect(dismissAction).toHaveBeenCalledTimes(1);
    expect(utils.api.current.cardInfo).toBeUndefined();
  });

  it('dismisses a card that has no dismissAction', async () => {
    const utils = await renderProvider();

    await act(() => {
      utils.api.current.notifyCard({
        title: 'Card one',
        text: '1',
        action: jest.fn(() => Promise.resolve()),
      });
    });
    await act(() => {
      utils.api.current.cardInfo?.dismissAction?.();
    });

    expect(textOf(utils, 'card-title')).toBe('no card');
  });
});
